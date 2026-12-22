import psycopg
from database import connect_application


def ensure_identification_collaborateur_schema(database_url: str) -> None:
    with connect_application(database_url) as connection:
        with connection.transaction():
            connection.execute(
                """
                ALTER TABLE identification_collaborateur
                ALTER COLUMN nom_fpr DROP NOT NULL
                """
            )
            connection.execute(
                """
                ALTER TABLE identification_collaborateur
                ADD COLUMN IF NOT EXISTS lieu_delivrance_cin TEXT
                """
            )
            connection.execute(
                """
                ALTER TABLE identification_collaborateur
                ADD COLUMN IF NOT EXISTS mail_yas TEXT
                """
            )
            connection.execute(
                """
                ALTER TABLE identification_collaborateur
                ADD COLUMN IF NOT EXISTS autre_dialecte TEXT
                """
            )

            connection.execute("ALTER TABLE identification_collaborateur ADD COLUMN IF NOT EXISTS login_session TEXT")

            connection.execute("ALTER TABLE identification_collaborateur ADD COLUMN IF NOT EXISTS login_yas_besoin BOOLEAN, ADD COLUMN IF NOT EXISTS mail_yas_besoin BOOLEAN")
