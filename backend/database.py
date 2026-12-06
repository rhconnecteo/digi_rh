def psycopg_connection_url(database_url: str) -> str:
    for sqlalchemy_prefix in ("postgresql+psycopg://", "postgres+psycopg://"):
        if database_url.startswith(sqlalchemy_prefix):
            return "postgresql://" + database_url.removeprefix(sqlalchemy_prefix)
    return database_url
