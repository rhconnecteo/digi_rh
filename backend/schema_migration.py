"""Move only Digi_RH-owned relations into mouvement_plus, preserving their OIDs."""
import psycopg
from psycopg import sql

from database import APPLICATION_SCHEMA, psycopg_connection_url

# Never enumerate and move all of public: other applications share this database.
APPLICATION_TABLES = (
    "fonction_fpr",
    "creation_fpr",
    "historique_refus_fpr",
    "processus_recrutement",
    "identification_collaborateur",
    "utilisateurs",
    "fpr_users",  # historical account table; preserve it if present
    "catalogue_outils_it",
    "dossiers_it",
    "dossier_it_outils",
    "retours_outils_it",
    "retours_mail_connecteo",
    "affiliations_sante",
    "affiliations_ascoma",
    "visites_nouvelles_embauches",
    "visites_embauche",
    "mouvements_internes",
    "suivi_pe_pp",
    "historique_pe_pp",
    "suivi_formation",
    "rappels_pe_pp",
    # Old bigint archives created by earlier versions, if present.
    "mouvements_internes_legacy_bigint",
    "affiliations_sante_legacy_bigint",
    "visites_embauche_legacy_bigint",
    "visites_nouvelles_embauches_legacy_bigint",
)
SOURCES = tuple(("public", table) for table in APPLICATION_TABLES) + (
    ("audit", "evenements"),
)


def _relation_kind(connection, schema: str, table: str):
    row = connection.execute(
        """SELECT c.relkind FROM pg_catalog.pg_class c
           JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
           WHERE n.nspname = %s AND c.relname = %s""",
        (schema, table),
    ).fetchone()
    return row[0] if row else None


def migrate_application_schema(database_url: str) -> None:
    """Atomic and idempotent schema transfer, before any module initialization.

    No copy, truncate, DROP TABLE, column extraction or database-wide search_path
    change. PostgreSQL moves indexes, constraints and owned sequences with tables.
    If a source and a destination both exist, abort rather than guessing which
    data is authoritative.
    """
    with psycopg.connect(psycopg_connection_url(database_url)) as connection:
        connection.execute("SET LOCAL lock_timeout = '15s'")
        connection.execute("SELECT pg_catalog.pg_advisory_xact_lock(72841056)")
        connection.execute(
            sql.SQL("CREATE SCHEMA IF NOT EXISTS {}").format(sql.Identifier(APPLICATION_SCHEMA))
        )
        can_use, can_create = connection.execute(
            """SELECT pg_catalog.has_schema_privilege(current_user, %s, 'USAGE'),
                      pg_catalog.has_schema_privilege(current_user, %s, 'CREATE')""",
            (APPLICATION_SCHEMA, APPLICATION_SCHEMA),
        ).fetchone()
        if not (can_use and can_create):
            raise RuntimeError(f"Droits USAGE et CREATE requis sur {APPLICATION_SCHEMA}.")
        if _relation_kind(connection, "public", "base") not in ("r", "p"):
            raise RuntimeError("La table de référence public.base est absente.")
        for required in ("identification_collaborateur", "processus_recrutement"):
            if not (_relation_kind(connection, "public", required) or
                    _relation_kind(connection, APPLICATION_SCHEMA, required)):
                raise RuntimeError(f"La table requise {required} est absente de la base.")

        pending = []
        for source_schema, table in SOURCES:
            source = _relation_kind(connection, source_schema, table)
            target = _relation_kind(connection, APPLICATION_SCHEMA, table)
            if source and target:
                raise RuntimeError(
                    f"Migration ambiguë : {source_schema}.{table} et "
                    f"{APPLICATION_SCHEMA}.{table} existent tous les deux. "
                    "Aucune table n'a été écrasée. Vérifiez les deux relations."
                )
            if any(kind is not None and kind not in ("r", "p") for kind in (source, target)):
                raise RuntimeError(f"Relation inattendue pour {source_schema}.{table}.")
            if source:
                pending.append((source_schema, table))

        for source_schema, table in pending:
            connection.execute(
                sql.SQL("ALTER TABLE {} SET SCHEMA {}").format(
                    sql.Identifier(source_schema, table),
                    sql.Identifier(APPLICATION_SCHEMA),
                )
            )
