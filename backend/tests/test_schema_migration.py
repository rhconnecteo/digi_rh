"""PostgreSQL integration tests use a newly created, isolated temporary database.

Set DIGI_RH_TEST_DATABASE_URL to a local PostgreSQL administrator DSN to run
them. They never modify the database named in that DSN.
"""
import os
from unittest.mock import patch
from uuid import uuid4

import psycopg
from psycopg import sql
from psycopg.conninfo import make_conninfo
import pytest

from database import connect_application
from schema_migration import APPLICATION_TABLES, migrate_application_schema


def test_connection_search_path_is_application_local():
    with patch("database.psycopg.connect") as connect:
        connect_application(
            "postgresql+psycopg://user@localhost/test?options=-c%20statement_timeout%3D3000"
        )
        args, kwargs = connect.call_args
        assert args[0].startswith("postgresql://")
        assert kwargs["options"] == "-c statement_timeout=3000 -c search_path=mouvement_plus,public"


@pytest.fixture
def database_url():
    server_url = os.getenv("DIGI_RH_TEST_DATABASE_URL")
    if not server_url:
        pytest.skip("DIGI_RH_TEST_DATABASE_URL non configurée")
    name = f"digi_rh_migration_{uuid4().hex}"
    with psycopg.connect(server_url, autocommit=True) as server:
        server.execute(sql.SQL("CREATE DATABASE {}").format(sql.Identifier(name)))
        try:
            yield make_conninfo(server_url, dbname=name)
        finally:
            server.execute(sql.SQL("DROP DATABASE {}").format(sql.Identifier(name)))


def provision(database_url):
    with psycopg.connect(database_url) as db:
        db.execute("CREATE TABLE public.base (id integer PRIMARY KEY)")
        db.execute("INSERT INTO public.base VALUES (1)")
        db.execute("CREATE TABLE public.other_application (id integer PRIMARY KEY)")
        db.execute("INSERT INTO public.other_application VALUES (42)")
        for table in APPLICATION_TABLES:
            db.execute(
                sql.SQL("CREATE TABLE {} (id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, base_id integer REFERENCES public.base(id))")
                .format(sql.Identifier("public", table))
            )
            db.execute(
                sql.SQL("INSERT INTO {} (base_id) VALUES (1)").format(sql.Identifier("public", table))
            )
        db.execute("CREATE SCHEMA audit")
        db.execute("CREATE TABLE audit.evenements (id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY)")
        db.execute("INSERT INTO audit.evenements DEFAULT VALUES")
        db.execute("CREATE TABLE audit.other_application (id integer PRIMARY KEY)")
        db.execute("CREATE TABLE public.external_fk (id integer REFERENCES public.utilisateurs(id))")
        db.execute("INSERT INTO public.external_fk VALUES (1)")


def test_move_preserves_tables_rows_constraints_identity_and_other_apps(database_url):
    provision(database_url)
    with psycopg.connect(database_url) as db:
        before = {
            table: db.execute("SELECT to_regclass(%s)::oid", (f"public.{table}",)).fetchone()[0]
            for table in APPLICATION_TABLES
        }
        audit_oid = db.execute("SELECT 'audit.evenements'::regclass::oid").fetchone()[0]
    migrate_application_schema(database_url)
    migrate_application_schema(database_url)  # second execution must not duplicate or overwrite
    with connect_application(database_url) as db:
        assert db.execute("SELECT current_schema()").fetchone()[0] == "mouvement_plus"
        for table, oid in before.items():
            assert db.execute("SELECT to_regclass(%s)", (f"public.{table}",)).fetchone()[0] is None
            assert db.execute("SELECT to_regclass(%s)::oid", (f"mouvement_plus.{table}",)).fetchone()[0] == oid
            assert db.execute(sql.SQL("SELECT base_id FROM {}").format(sql.Identifier(table))).fetchall() == [(1,)]
        assert db.execute("SELECT 'mouvement_plus.evenements'::regclass::oid").fetchone()[0] == audit_oid
        assert db.execute("SELECT COUNT(*) FROM mouvement_plus.evenements").fetchone()[0] == 1
        assert db.execute("SELECT id FROM public.base").fetchall() == [(1,)]
        assert db.execute("SELECT id FROM public.other_application").fetchall() == [(42,)]
        assert db.execute("SELECT to_regclass('audit.other_application') IS NOT NULL").fetchone()[0]
        assert db.execute("INSERT INTO utilisateurs (base_id) VALUES (1) RETURNING id").fetchone()[0] == 2
        with pytest.raises(psycopg.errors.ForeignKeyViolation), db.transaction():
            db.execute("INSERT INTO utilisateurs (base_id) VALUES (999)")
        with pytest.raises(psycopg.errors.ForeignKeyViolation), db.transaction():
            db.execute("DELETE FROM utilisateurs WHERE id=1")
        db.execute("CREATE TABLE new_module_table (id integer)")
        assert db.execute("SELECT to_regclass('mouvement_plus.new_module_table') IS NOT NULL").fetchone()[0]
    with psycopg.connect(database_url) as db:
        # Other applications retain their own search_path.
        assert db.execute("SELECT current_schema()").fetchone()[0] == "public"


def test_collision_leaves_all_source_tables_untouched(database_url):
    provision(database_url)
    with psycopg.connect(database_url) as db:
        db.execute("CREATE SCHEMA mouvement_plus")
        db.execute("CREATE TABLE mouvement_plus.utilisateurs (id integer PRIMARY KEY)")
        db.execute("INSERT INTO mouvement_plus.utilisateurs VALUES (5)")
    with pytest.raises(RuntimeError, match="Migration ambiguë"):
        migrate_application_schema(database_url)
    with psycopg.connect(database_url) as db:
        for table in APPLICATION_TABLES:
            assert db.execute("SELECT to_regclass(%s) IS NOT NULL", (f"public.{table}",)).fetchone()[0]
        assert db.execute("SELECT id FROM mouvement_plus.utilisateurs").fetchall() == [(5,)]
        assert db.execute("SELECT id FROM public.utilisateurs").fetchall() == [(1,)]
        assert db.execute("SELECT to_regclass('audit.evenements') IS NOT NULL").fetchone()[0]


class FakeMigrationConnection:
    """Minimal catalog responses to test which DDL is issued and in what order."""
    def __init__(self, relations):
        self.relations = relations
        self.ddl = []

    def execute(self, statement, parameters=None):
        statement = statement if isinstance(statement, str) else statement.as_string()
        if "SELECT c.relkind" in statement:
            kind = self.relations.get(parameters)
            result = (kind,) if kind else None
        elif "has_schema_privilege" in statement:
            result = (True, True)
        else:
            self.ddl.append(statement)
            result = None
        return type("Result", (), {"fetchone": lambda self: result})()


def _fake_move(relations):
    db = FakeMigrationConnection(relations)
    with patch("schema_migration.psycopg.connect") as connect:
        connect.return_value.__enter__.return_value = db
        migrate_application_schema("postgresql://localhost/test")
    return db.ddl


def test_only_allowlisted_tables_are_transferred():
    relations = {
        ("public", "base"): "r",
        ("public", "other_application"): "r",
        ("public", "identification_collaborateur"): "r",
        ("public", "processus_recrutement"): "r",
        ("public", "utilisateurs"): "r",
        ("mouvement_plus", "creation_fpr"): "r",
        ("audit", "evenements"): "r",
        ("audit", "other_application"): "r",
    }
    ddl = _fake_move(relations)
    moved = [statement for statement in ddl if statement.startswith("ALTER TABLE")]
    assert set(moved) == {
        'ALTER TABLE "public"."identification_collaborateur" SET SCHEMA "mouvement_plus"',
        'ALTER TABLE "public"."processus_recrutement" SET SCHEMA "mouvement_plus"',
        'ALTER TABLE "public"."utilisateurs" SET SCHEMA "mouvement_plus"',
        'ALTER TABLE "audit"."evenements" SET SCHEMA "mouvement_plus"',
    }


def test_duplicate_is_detected_before_any_table_move():
    db = FakeMigrationConnection({
        ("public", "base"): "r",
        ("public", "identification_collaborateur"): "r",
        ("public", "processus_recrutement"): "r",
        ("public", "utilisateurs"): "r",
        ("mouvement_plus", "utilisateurs"): "r",
    })
    with patch("schema_migration.psycopg.connect") as connect:
        connect.return_value.__enter__.return_value = db
        with pytest.raises(RuntimeError, match="Migration ambiguë"):
            migrate_application_schema("postgresql://localhost/test")
    assert not any(statement.startswith("ALTER TABLE") for statement in db.ddl)
