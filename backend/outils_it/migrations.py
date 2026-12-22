import psycopg
from database import connect_application


INITIAL_TOOLS = (
    "S3",
    "Sentinel Mada",
    "Ability",
    "Angaza",
    "ARTEC",
    "BDC 1",
    "BDC 2",
    "ECMS",
    "Klaod",
    "Novacare (Astellia)",
    "Pentaho",
    "Sage",
    "Sandvine",
    "SIMS Telma",
    "Sms Connect",
    "Utiba 2Tmv",
    "RBS NEW",
    "POS",
    "LOAN",
    "Lynx",
    "BO",
    "Vocalcom",
    "Zendesk",
    "Moodle",
    "Charlie",
    "Viber",
    "Skype",
    "Whatsapp",
    "Outlook",
    "Mail Office 365",
    "Office 365",
    "Facebook",
    "Dlreporting",
    "Nextcloud",
    "OGC Telma",
    "Success Corner",
    "Scoring Tool",
    "Jupiter",
    "Dataviz",
    "Plateforme Mcb",
    "Utiba Mvola",
    "Billrun",
    "CBS Free",
    "Numlex",
    "Sentinel Free",
    "Web Provisionning",
    "CBS Comores",
    "CPS",
    "Sentinel Comores",
    "Sims Telco",
    "VMS",
    "REQ",
    "S2 Mayotte",
    "S2 Réunion",
    "S2 Run",
    "S2 May",
    "Sav Only",
    "Helios",
    "UPYA",
    "Visio",
    "Service Now",
    "YouTube",
    "INOCX",
    "Centraltest",
    "Linkedin",
    "SAGE RH",
    "Adobe",
    "Canva",
    "Instagram",
    "Mojo",
    "Aithor",
    "SugarCRM",
    "E-koragna",
    "Google Sheet",
    "Google Collab",
    "Looker Studio",
    "App Sheet",
    "Whois.com",
    "DOLIBAR Callity",
    "Bot Agent",
    "Cogneed",
    "CRM Client",
    "Odigo",
    "I Advize",
    "KEYYO",
    "SAGE 1000",
    "BAYA",
    "Winscp",
    "Python",
)


def ensure_it_tools_schema(database_url: str) -> None:
    with connect_application(database_url) as connection:
        with connection.transaction():
            connection.execute(
                """
                CREATE TABLE IF NOT EXISTS catalogue_outils_it (
                    id BIGSERIAL PRIMARY KEY,
                    nom TEXT NOT NULL,
                    actif BOOLEAN NOT NULL DEFAULT TRUE,
                    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                )
                """
            )
            connection.execute(
                """
                CREATE UNIQUE INDEX IF NOT EXISTS catalogue_outils_it_nom_unique
                ON catalogue_outils_it (LOWER(BTRIM(nom)))
                """
            )
            connection.execute(
                """
                CREATE TABLE IF NOT EXISTS dossiers_it (
                    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                    collaborateur_id UUID NOT NULL UNIQUE
                        REFERENCES identification_collaborateur(id) ON DELETE CASCADE,
                    matricule TEXT,
                    date_creation DATE NOT NULL DEFAULT CURRENT_DATE,
                    date_deadline DATE,
                    ne_pas_creer_outils BOOLEAN NOT NULL DEFAULT FALSE,
                    date_fin DATE,
                    created_by BIGINT REFERENCES utilisateurs(id) ON DELETE SET NULL,
                    updated_by BIGINT REFERENCES utilisateurs(id) ON DELETE SET NULL,
                    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                )
                """
            )
            connection.execute(
                """
                ALTER TABLE dossiers_it
                ADD COLUMN IF NOT EXISTS matricule TEXT
                """
            )
            connection.execute(
                """
                UPDATE dossiers_it AS d
                SET matricule = ic.matricule_cnto
                FROM identification_collaborateur AS ic
                WHERE d.collaborateur_id = ic.id
                  AND d.matricule IS DISTINCT FROM ic.matricule_cnto
                """
            )
            connection.execute(
                """
                CREATE INDEX IF NOT EXISTS dossiers_it_matricule_idx
                ON dossiers_it (matricule)
                """
            )
            connection.execute(
                """
                CREATE TABLE IF NOT EXISTS dossier_it_outils (
                    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                    dossier_id UUID NOT NULL
                        REFERENCES dossiers_it(id) ON DELETE CASCADE,
                    outil_id BIGINT NOT NULL
                        REFERENCES catalogue_outils_it(id) ON DELETE RESTRICT,
                    ticket TEXT,
                    statut TEXT NOT NULL DEFAULT 'En cours'
                        CHECK (statut IN ('En cours', 'Terminé')),
                    date_debut DATE,
                    date_fin DATE,
                    actif BOOLEAN NOT NULL DEFAULT TRUE,
                    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                    UNIQUE (dossier_id, outil_id)
                )
                """
            )
            connection.execute(
                """
                CREATE INDEX IF NOT EXISTS dossier_it_outils_dossier_idx
                ON dossier_it_outils (dossier_id)
                """
            )
            connection.execute(
                """
                CREATE TABLE IF NOT EXISTS retours_outils_it (
                    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                    dossier_outil_id UUID NOT NULL UNIQUE
                        REFERENCES dossier_it_outils(id) ON DELETE CASCADE,
                    statut TEXT NOT NULL DEFAULT 'À tester'
                        CHECK (statut IN ('À tester', 'Fonctionne', 'Ne fonctionne pas')),
                    commentaire TEXT,
                    updated_by BIGINT REFERENCES utilisateurs(id) ON DELETE SET NULL,
                    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                )
                """
            )
            connection.execute(
                """
                CREATE TABLE IF NOT EXISTS retours_mail_connecteo (
                    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                    collaborateur_id UUID NOT NULL UNIQUE
                        REFERENCES identification_collaborateur(id) ON DELETE CASCADE,
                    statut TEXT NOT NULL DEFAULT 'À tester'
                        CHECK (statut IN ('À tester', 'Fonctionne', 'Ne fonctionne pas')),
                    commentaire TEXT,
                    updated_by BIGINT REFERENCES utilisateurs(id) ON DELETE SET NULL,
                    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                )
                """
            )
            for name in INITIAL_TOOLS:
                connection.execute(
                    """
                    INSERT INTO catalogue_outils_it (nom)
                    VALUES (%s)
                    ON CONFLICT DO NOTHING
                    """,
                    (name,),
                )
