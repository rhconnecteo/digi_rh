import psycopg


def ensure_recruitment_schema(database_url: str) -> None:
    with psycopg.connect(database_url) as connection:
        connection.execute(
            """
            ALTER TABLE processus_recrutement
            ADD COLUMN IF NOT EXISTS date_cloture DATE
            """
        )
