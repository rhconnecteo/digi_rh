import os

import psycopg
from psycopg.conninfo import conninfo_to_dict

APPLICATION_SCHEMA = "mouvement_plus"


def psycopg_connection_url(database_url: str) -> str:
    for sqlalchemy_prefix in ("postgresql+psycopg://", "postgres+psycopg://"):
        if database_url.startswith(sqlalchemy_prefix):
            return "postgresql://" + database_url.removeprefix(sqlalchemy_prefix)
    return database_url


def connect_application(database_url: str, **kwargs):
    """Scope the search path to Digi_RH connections only.

    public remains available for shared PostgreSQL extension functions and
    public.base; application tables reside in mouvement_plus.
    """
    url = psycopg_connection_url(database_url)
    options = conninfo_to_dict(url).get("options", os.getenv("PGOPTIONS", ""))
    options = kwargs.pop("options", options) or ""
    return psycopg.connect(
        url,
        options=f"{options} -c search_path={APPLICATION_SCHEMA},public".strip(),
        **kwargs,
    )
