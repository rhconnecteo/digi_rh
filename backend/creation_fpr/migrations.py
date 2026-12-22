import psycopg
from database import connect_application


_ADDITIONAL_COLUMNS = """
    ADD COLUMN IF NOT EXISTS change_ref TEXT,
    ADD COLUMN IF NOT EXISTS code_site TEXT,
    ADD COLUMN IF NOT EXISTS direction TEXT,
    ADD COLUMN IF NOT EXISTS pole TEXT,
    ADD COLUMN IF NOT EXISTS fonction TEXT,
    ADD COLUMN IF NOT EXISTS niveau TEXT,
    ADD COLUMN IF NOT EXISTS superieur_hierarchique TEXT,
    ADD COLUMN IF NOT EXISTS lieu_travail TEXT,
    ADD COLUMN IF NOT EXISTS nb_subordonnes INTEGER DEFAULT 0,
    ADD COLUMN IF NOT EXISTS motif_demande TEXT,
    ADD COLUMN IF NOT EXISTS type_de_recrutement TEXT,
    ADD COLUMN IF NOT EXISTS nombre_a_recruter INTEGER DEFAULT 1,
    ADD COLUMN IF NOT EXISTS effectif_actuel_poste INTEGER DEFAULT 0,
    ADD COLUMN IF NOT EXISTS type_contrat TEXT,
    ADD COLUMN IF NOT EXISTS statut TEXT,
    ADD COLUMN IF NOT EXISTS motif_refus TEXT,
    ADD COLUMN IF NOT EXISTS duree INTEGER,
    ADD COLUMN IF NOT EXISTS duree_contrat TEXT,
    ADD COLUMN IF NOT EXISTS date_embauche DATE,
    ADD COLUMN IF NOT EXISTS raison_recrutement TEXT,
    ADD COLUMN IF NOT EXISTS res_apurement_backlog BOOLEAN DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS res_sur_demande_do BOOLEAN DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS res_augmentation_ca BOOLEAN DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS res_reorganisation_pole BOOLEAN DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS res_developpement_activite BOOLEAN DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS risque_baisse_revenu BOOLEAN DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS risque_non_atteinte_objectifs BOOLEAN DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS effectif_dir_cdi INTEGER,
    ADD COLUMN IF NOT EXISTS effectif_dir_cdd INTEGER,
    ADD COLUMN IF NOT EXISTS effectif_dir_interimaire INTEGER,
    ADD COLUMN IF NOT EXISTS effectif_dir_stages INTEGER,
    ADD COLUMN IF NOT EXISTS effectif_budget_cdi INTEGER,
    ADD COLUMN IF NOT EXISTS effectif_budget_cdd INTEGER,
    ADD COLUMN IF NOT EXISTS effectif_budget_interimaire INTEGER,
    ADD COLUMN IF NOT EXISTS effectif_budget_stages INTEGER,
    ADD COLUMN IF NOT EXISTS recu_fiche_poste BOOLEAN DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS recu_planning_integration BOOLEAN DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS prevu_budget BOOLEAN,
    ADD COLUMN IF NOT EXISTS periode_budget TEXT,
    ADD COLUMN IF NOT EXISTS statut_validation_responsable TEXT
        CHECK (statut_validation_responsable IN ('Accordé', 'Non accordé')),
    ADD COLUMN IF NOT EXISTS nom_responsable TEXT,
    ADD COLUMN IF NOT EXISTS signature_responsable_base64 TEXT,
    ADD COLUMN IF NOT EXISTS date_signature_responsable DATE,
    ADD COLUMN IF NOT EXISTS statut_validation_demandeur TEXT
        CHECK (statut_validation_demandeur IN ('Accordé', 'Non accordé')),
    ADD COLUMN IF NOT EXISTS nom_demandeur TEXT,
    ADD COLUMN IF NOT EXISTS signature_demandeur_base64 TEXT,
    ADD COLUMN IF NOT EXISTS date_signature_demandeur DATE,
    ADD COLUMN IF NOT EXISTS statut_validation_dirop TEXT
        CHECK (statut_validation_dirop IN ('Accordé', 'Non accordé')),
    ADD COLUMN IF NOT EXISTS nom_dirop TEXT,
    ADD COLUMN IF NOT EXISTS signature_dirop_base64 TEXT,
    ADD COLUMN IF NOT EXISTS date_signature_dirop DATE,
    ADD COLUMN IF NOT EXISTS statut_validation_dg TEXT
        CHECK (statut_validation_dg IN ('Accordé', 'Non accordé')),
    ADD COLUMN IF NOT EXISTS nom_dg TEXT,
    ADD COLUMN IF NOT EXISTS signature_dg_base64 TEXT,
    ADD COLUMN IF NOT EXISTS date_signature_dg DATE,
    ADD COLUMN IF NOT EXISTS compte_demandeur_id BIGINT REFERENCES utilisateurs(id),
    ADD COLUMN IF NOT EXISTS compte_rh_id BIGINT REFERENCES utilisateurs(id),
    ADD COLUMN IF NOT EXISTS compte_dirop_id BIGINT REFERENCES utilisateurs(id),
    ADD COLUMN IF NOT EXISTS compte_dg_id BIGINT REFERENCES utilisateurs(id),
    ADD COLUMN IF NOT EXISTS compte_finance_id BIGINT REFERENCES utilisateurs(id),
    ADD COLUMN IF NOT EXISTS statut_validation_rh TEXT
        CHECK (statut_validation_rh IN ('Accordé', 'Non accordé')),
    ADD COLUMN IF NOT EXISTS nom_rh TEXT,
    ADD COLUMN IF NOT EXISTS signature_rh_base64 TEXT,
    ADD COLUMN IF NOT EXISTS date_signature_rh DATE,
    ADD COLUMN IF NOT EXISTS statut_validation_finance TEXT
        CHECK (statut_validation_finance IN ('Accordé', 'Non accordé')),
    ADD COLUMN IF NOT EXISTS nom_finance TEXT,
    ADD COLUMN IF NOT EXISTS signature_finance_base64 TEXT,
    ADD COLUMN IF NOT EXISTS date_signature_finance DATE,
    ADD COLUMN IF NOT EXISTS statut_validation_direction TEXT
        CHECK (statut_validation_direction IN ('Accordé', 'Non accordé')),
    ADD COLUMN IF NOT EXISTS nom_direction TEXT,
    ADD COLUMN IF NOT EXISTS signature_direction_base64 TEXT,
    ADD COLUMN IF NOT EXISTS date_signature_direction DATE,
    ADD COLUMN IF NOT EXISTS signature_demandeur_scale DOUBLE PRECISION NOT NULL DEFAULT 0.65,
    ADD COLUMN IF NOT EXISTS signature_demandeur_offset_x DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    ADD COLUMN IF NOT EXISTS signature_demandeur_offset_y DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    ADD COLUMN IF NOT EXISTS signature_finance_scale DOUBLE PRECISION NOT NULL DEFAULT 0.65,
    ADD COLUMN IF NOT EXISTS signature_finance_offset_x DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    ADD COLUMN IF NOT EXISTS signature_finance_offset_y DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    ADD COLUMN IF NOT EXISTS signature_rh_scale DOUBLE PRECISION NOT NULL DEFAULT 0.65,
    ADD COLUMN IF NOT EXISTS signature_rh_offset_x DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    ADD COLUMN IF NOT EXISTS signature_rh_offset_y DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    ADD COLUMN IF NOT EXISTS signature_dg_scale DOUBLE PRECISION NOT NULL DEFAULT 0.65,
    ADD COLUMN IF NOT EXISTS signature_dg_offset_x DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    ADD COLUMN IF NOT EXISTS signature_dg_offset_y DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    ADD COLUMN IF NOT EXISTS signature_dirop_scale DOUBLE PRECISION NOT NULL DEFAULT 0.65,
    ADD COLUMN IF NOT EXISTS signature_dirop_offset_x DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    ADD COLUMN IF NOT EXISTS signature_dirop_offset_y DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    ADD COLUMN IF NOT EXISTS date_reception_hrbp DATE,
    ADD COLUMN IF NOT EXISTS preparation_rh_complete BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS validateur_final TEXT
        CHECK (validateur_final IN ('dg', 'dirop')),
    ADD COLUMN IF NOT EXISTS statut_fpr TEXT DEFAULT 'En cours',
    ADD COLUMN IF NOT EXISTS fichier_scan_url TEXT,
    ADD COLUMN IF NOT EXISTS created_at TIMESTAMP DEFAULT NOW(),
    ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP DEFAULT NOW()
"""


def ensure_creation_fpr_schema(database_url: str) -> None:
    with connect_application(database_url) as connection:
        connection.execute(
            """
            CREATE TABLE IF NOT EXISTS fonction_fpr (
                fonction VARCHAR(255),
                niveau VARCHAR(100),
                statut VARCHAR(100),
                rattachement VARCHAR(255),
                pole VARCHAR(255)
            )
            """
        )
        connection.execute(
            """
            CREATE TABLE IF NOT EXISTS creation_fpr (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                demandeur TEXT,
                date_demande DATE NOT NULL,
                nom_fpr TEXT,
                change_ref TEXT,
                code_site TEXT,
                direction TEXT,
                pole TEXT,
                fonction TEXT,
                niveau TEXT,
                superieur_hierarchique TEXT,
                lieu_travail TEXT,
                nb_subordonnes INTEGER DEFAULT 0,
                motif_demande TEXT,
                type_de_recrutement TEXT,
                nombre_a_recruter INTEGER DEFAULT 1,
                effectif_actuel_poste INTEGER DEFAULT 0,
                type_contrat TEXT,
                statut TEXT,
                motif_refus TEXT,
                duree INTEGER,
                duree_contrat TEXT,
                date_embauche DATE,
                raison_recrutement TEXT,
                res_apurement_backlog BOOLEAN DEFAULT FALSE,
                res_sur_demande_do BOOLEAN DEFAULT FALSE,
                res_augmentation_ca BOOLEAN DEFAULT FALSE,
                res_reorganisation_pole BOOLEAN DEFAULT FALSE,
                res_developpement_activite BOOLEAN DEFAULT FALSE,
                risque_baisse_revenu BOOLEAN DEFAULT FALSE,
                risque_non_atteinte_objectifs BOOLEAN DEFAULT FALSE,
                effectif_dir_cdi INTEGER,
                effectif_dir_cdd INTEGER,
                effectif_dir_interimaire INTEGER,
                effectif_dir_stages INTEGER,
                effectif_budget_cdi INTEGER,
                effectif_budget_cdd INTEGER,
                effectif_budget_interimaire INTEGER,
                effectif_budget_stages INTEGER,
                recu_fiche_poste BOOLEAN DEFAULT FALSE,
                recu_planning_integration BOOLEAN DEFAULT FALSE,
                prevu_budget BOOLEAN,
                periode_budget TEXT,
                statut_validation_responsable TEXT
                    CHECK (statut_validation_responsable IN ('Accordé', 'Non accordé')),
                nom_responsable TEXT,
                signature_responsable_base64 TEXT,
                date_signature_responsable DATE,
                statut_validation_demandeur TEXT
                    CHECK (statut_validation_demandeur IN ('Accordé', 'Non accordé')),
                nom_demandeur TEXT,
                signature_demandeur_base64 TEXT,
                date_signature_demandeur DATE,
                statut_validation_dirop TEXT
                    CHECK (statut_validation_dirop IN ('Accordé', 'Non accordé')),
                nom_dirop TEXT,
                signature_dirop_base64 TEXT,
                date_signature_dirop DATE,
                statut_validation_dg TEXT
                    CHECK (statut_validation_dg IN ('Accordé', 'Non accordé')),
                nom_dg TEXT,
                signature_dg_base64 TEXT,
                date_signature_dg DATE,
                compte_demandeur_id BIGINT REFERENCES utilisateurs(id),
                compte_rh_id BIGINT REFERENCES utilisateurs(id),
                compte_dirop_id BIGINT REFERENCES utilisateurs(id),
                compte_dg_id BIGINT REFERENCES utilisateurs(id),
                compte_finance_id BIGINT REFERENCES utilisateurs(id),
                statut_validation_rh TEXT
                    CHECK (statut_validation_rh IN ('Accordé', 'Non accordé')),
                nom_rh TEXT,
                signature_rh_base64 TEXT,
                date_signature_rh DATE,
                statut_validation_finance TEXT
                    CHECK (statut_validation_finance IN ('Accordé', 'Non accordé')),
                nom_finance TEXT,
                signature_finance_base64 TEXT,
                date_signature_finance DATE,
                statut_validation_direction TEXT
                    CHECK (statut_validation_direction IN ('Accordé', 'Non accordé')),
                nom_direction TEXT,
                signature_direction_base64 TEXT,
                date_signature_direction DATE,
                date_reception_hrbp DATE,
                preparation_rh_complete BOOLEAN NOT NULL DEFAULT FALSE,
                validateur_final TEXT
                    CHECK (validateur_final IN ('dg', 'dirop')),
                statut_fpr TEXT DEFAULT 'En cours',
                fichier_scan_url TEXT,
                created_at TIMESTAMP DEFAULT NOW(),
                updated_at TIMESTAMP DEFAULT NOW()
            )
            """
        )
        connection.execute(f"ALTER TABLE creation_fpr {_ADDITIONAL_COLUMNS}")
        connection.execute(
            """
            UPDATE creation_fpr
            SET preparation_rh_complete = TRUE
            WHERE signature_demandeur_base64 IS NOT NULL
                OR signature_finance_base64 IS NOT NULL
                OR signature_rh_base64 IS NOT NULL
                OR signature_dirop_base64 IS NOT NULL
                OR signature_dg_base64 IS NOT NULL
            """
        )
        _migrate_account_references(connection)


def _migrate_account_references(connection: psycopg.Connection) -> None:
    columns = (
        "compte_demandeur_id",
        "compte_rh_id",
        "compte_dirop_id",
        "compte_dg_id",
        "compte_finance_id",
    )
    for column in columns:
        column_type = connection.execute(
            """
            SELECT data_type
            FROM information_schema.columns
            WHERE table_schema = current_schema()
                AND table_name = 'creation_fpr'
                AND column_name = %s
            """,
            (column,),
        ).fetchone()
        if column_type is None:
            raise RuntimeError(f"La colonne creation_fpr.{column} est absente.")

        if column_type[0] == "uuid":
            migrated_column = f"{column}_utilisateur_id"
            connection.execute(
                f"ALTER TABLE creation_fpr ADD COLUMN {migrated_column} BIGINT "
                "REFERENCES utilisateurs(id)"
            )
            connection.execute(
                f"""
                UPDATE creation_fpr AS fpr
                SET {migrated_column} = utilisateur.id
                FROM fpr_users AS ancien
                JOIN utilisateurs AS utilisateur
                    ON utilisateur.nom_utilisateur = ancien.username
                WHERE fpr.{column} = ancien.id
                """
            )
            unmatched = connection.execute(
                f"""
                SELECT COUNT(*) FROM creation_fpr
                WHERE {column} IS NOT NULL AND {migrated_column} IS NULL
                """
            ).fetchone()[0]
            if unmatched:
                raise RuntimeError(
                    f"{unmatched} référence(s) dans creation_fpr.{column} "
                    "ne correspondent à aucun compte utilisateurs."
                )
            connection.execute(f"ALTER TABLE creation_fpr DROP COLUMN {column}")
            connection.execute(
                f"ALTER TABLE creation_fpr RENAME COLUMN {migrated_column} TO {column}"
            )
        elif column_type[0] != "bigint":
            raise RuntimeError(
                f"Type inattendu pour creation_fpr.{column}: {column_type[0]}."
            )

        foreign_key_exists = connection.execute(
            """
            SELECT 1
            FROM information_schema.key_column_usage
            WHERE table_schema = current_schema()
                AND table_name = 'creation_fpr'
                AND column_name = %s
                AND position_in_unique_constraint IS NOT NULL
            """,
            (column,),
        ).fetchone()
        if not foreign_key_exists:
            connection.execute(
                f"""
                ALTER TABLE creation_fpr
                ADD CONSTRAINT creation_fpr_{column}_fkey
                FOREIGN KEY ({column}) REFERENCES utilisateurs(id)
                """
            )
