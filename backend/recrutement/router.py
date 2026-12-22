import logging
import os
from datetime import date

import psycopg
from fastapi import APIRouter, HTTPException, status
from psycopg.rows import dict_row

from auth import CurrentUser, authorized_pole_filter, user_has_authorized_pole
from database import connect_application, psycopg_connection_url
from recrutement.schemas import (
    ProcessusRecrutementRequest,
    ProcessusRecrutementResponse,
)
from recrutement.service import (
    calculate_deadline,
    is_recruitment_closed,
    serialize_recruitment,
)

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/recrutement", tags=["Recrutement"])

RECRUITMENT_COLUMNS = (
    "duree_reel, date_deadline, facebook, nombre_f, entretien_prevu_f, "
    "entretien_realise_f, linkedin, nombre_l, entretien_prevu_l, "
    "entretien_realise_l, success_corner, nombre_sc, entretien_prevu_sc, "
    "entretien_realise_sc, interne, nombre_i, entretien_prevu_i, "
    "entretien_realise_i, speed_recruting, nombre_sr, entretien_prevu_sr, "
    "entretien_realise_sr, centre_formation, nombre_cf, entretien_prevu_cf, "
    "entretien_realise_cf, annuler, date_annulation, commentaire_annulation, "
    "phasing, date_cloture, commentaires"
)

RECRUITMENT_VALUES = (
    "duree_reel",
    "date_deadline",
    "facebook",
    "nombre_f",
    "entretien_prevu_f",
    "entretien_realise_f",
    "linkedin",
    "nombre_l",
    "entretien_prevu_l",
    "entretien_realise_l",
    "success_corner",
    "nombre_sc",
    "entretien_prevu_sc",
    "entretien_realise_sc",
    "interne",
    "nombre_i",
    "entretien_prevu_i",
    "entretien_realise_i",
    "speed_recruting",
    "nombre_sr",
    "entretien_prevu_sr",
    "entretien_realise_sr",
    "centre_formation",
    "nombre_cf",
    "entretien_prevu_cf",
    "entretien_realise_cf",
    "annuler",
    "date_annulation",
    "commentaire_annulation",
    "phasing",
    "date_cloture",
    "commentaires",
)

FPR_COLUMNS = """
    cf.demandeur,
    cf.date_demande,
    cf.date_embauche,
    cf.pole,
    cf.fonction,
    cf.statut AS statut_fpr,
    cf.niveau,
    cf.nombre_a_recruter,
    cf.type_de_recrutement,
    cf.raison_recrutement
"""

ELIGIBLE_FPR = """
    cf.statut_fpr = 'Validée'
    AND NULLIF(BTRIM(cf.signature_demandeur_base64), '') IS NOT NULL
    AND NULLIF(BTRIM(cf.signature_finance_base64), '') IS NOT NULL
    AND NULLIF(BTRIM(cf.signature_rh_base64), '') IS NOT NULL
    AND (
        (cf.validateur_final = 'dg' AND NULLIF(BTRIM(cf.signature_dg_base64), '') IS NOT NULL)
        OR (cf.validateur_final = 'dirop' AND NULLIF(BTRIM(cf.signature_dirop_base64), '') IS NOT NULL)
        OR (COALESCE(cf.validateur_final, '') NOT IN ('dg', 'dirop') AND
            (NULLIF(BTRIM(cf.signature_dg_base64), '') IS NOT NULL OR NULLIF(BTRIM(cf.signature_dirop_base64), '') IS NOT NULL))
    )
"""

RECRUITMENT_SELECT = f"""
    SELECT pr.id, pr.nom_fpr, {", ".join(f"pr.{column}" for column in RECRUITMENT_COLUMNS.split(", "))},
        pr.created_at, pr.updated_at, {FPR_COLUMNS}
    FROM processus_recrutement AS pr
    LEFT JOIN creation_fpr AS cf ON cf.nom_fpr = pr.nom_fpr
"""


def _get_database_url() -> str:
    database_url = os.getenv("DATABASE_URL")
    if not database_url:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="La variable DATABASE_URL n'est pas configurée.",
        )
    return psycopg_connection_url(database_url)


@router.get("", response_model=list[ProcessusRecrutementResponse])
def list_recruitment_processes(user: CurrentUser) -> list[ProcessusRecrutementResponse]:
    try:
        with connect_application(_get_database_url(), row_factory=dict_row) as connection:
            query = RECRUITMENT_SELECT + f" WHERE ({ELIGIBLE_FPR}) AND COALESCE(cf.type_de_recrutement,'') NOT IN ('Nomination au poste','CDD-sation','CDI-sation')"
            parameters: tuple[object, ...] = ()
            pole_filter = authorized_pole_filter(user, "cf.pole")
            if pole_filter:
                query += f" AND ({pole_filter[0]})"
                parameters = tuple(pole_filter[1])
            rows = connection.execute(
                query + " ORDER BY pr.updated_at DESC NULLS LAST, pr.nom_fpr ASC",
                parameters,
            ).fetchall()
    except HTTPException:
        raise
    except psycopg.OperationalError as error:
        logger.exception("PostgreSQL is unavailable while listing recruitment processes.")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="La base PostgreSQL est indisponible.",
        ) from error
    except psycopg.Error as error:
        logger.exception("PostgreSQL failed while listing recruitment processes.")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="La récupération des recrutements a échoué.",
        ) from error

    return [
        ProcessusRecrutementResponse(**serialize_recruitment(row))
        for row in rows
    ]


@router.post("", response_model=ProcessusRecrutementResponse)
def save_recruitment_process(
    payload: ProcessusRecrutementRequest,
    user: CurrentUser,
) -> ProcessusRecrutementResponse:
    if user["role"] not in {"rh", "hrbp"}:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Seuls le RH et le HRBP peuvent modifier le suivi du recrutement.",
        )
    database_url = _get_database_url()

    try:
        with connect_application(database_url, row_factory=dict_row) as connection:
            with connection.transaction():
                connection.execute(
                    "SELECT pg_advisory_xact_lock(hashtextextended(%s, 0))",
                    (payload.nom_fpr,),
                )
                fpr_rows = connection.execute(
                    f"""
                    SELECT demandeur, date_demande, date_embauche, pole, fonction,
                           statut AS statut_fpr, niveau, nombre_a_recruter,
                           type_de_recrutement, raison_recrutement
                    FROM creation_fpr AS cf
                    WHERE nom_fpr = %s AND ({ELIGIBLE_FPR}) AND COALESCE(cf.type_de_recrutement,'') NOT IN ('Nomination au poste','CDD-sation','CDI-sation')
                    """,
                    (payload.nom_fpr,),
                ).fetchall()

                if not fpr_rows:
                    raise HTTPException(
                        status_code=status.HTTP_404_NOT_FOUND,
                        detail="Aucune FPR validée et entièrement signée ne correspond à ce nom.",
                    )
                if not user_has_authorized_pole(user, fpr_rows[0]["pole"]):
                    raise HTTPException(
                        status_code=status.HTTP_404_NOT_FOUND,
                        detail="Aucune FPR ne correspond à ce nom.",
                    )
                if len(fpr_rows) > 1:
                    raise HTTPException(
                        status_code=status.HTTP_409_CONFLICT,
                        detail=(
                            "Plusieurs FPR portent ce nom. Le nom_fpr doit être "
                            "unique pour relier un seul suivi de recrutement."
                        ),
                    )

                try:
                    deadline = calculate_deadline(
                        fpr_rows[0]["date_demande"], payload.duree_reel
                    )
                except ValueError as error:
                    raise HTTPException(
                        status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                        detail=str(error),
                    ) from error

                values = payload.model_dump()
                values["date_deadline"] = deadline
                values["date_annulation"] = date.today() if payload.annuler else None
                if not payload.annuler and (payload.phasing or "").casefold() == "embauche":
                    values["date_cloture"] = payload.date_cloture or date.today()
                else:
                    values["date_cloture"] = None

                existing_rows = connection.execute(
                    """
                    SELECT id, annuler, phasing FROM processus_recrutement
                    WHERE nom_fpr = %s
                    ORDER BY updated_at DESC NULLS LAST
                    LIMIT 2
                    FOR UPDATE
                    """,
                    (payload.nom_fpr,),
                ).fetchall()

                if len(existing_rows) > 1:
                    raise HTTPException(
                        status_code=status.HTTP_409_CONFLICT,
                        detail=(
                            "Plusieurs suivis existent déjà pour cette FPR. "
                            "Conservez un seul processus_recrutement par nom_fpr."
                        ),
                    )

                if existing_rows:
                    if is_recruitment_closed(
                        existing_rows[0]["annuler"],
                        existing_rows[0]["phasing"],
                    ):
                        raise HTTPException(
                            status_code=status.HTTP_409_CONFLICT,
                            detail=(
                                "Ce recrutement est clôturé et ne peut plus être modifié."
                            ),
                        )

                    assignments = ", ".join(
                        f"{column} = %s" for column in RECRUITMENT_VALUES
                    )
                    row = connection.execute(
                        f"""
                        UPDATE processus_recrutement
                        SET {assignments}, updated_at = NOW()
                        WHERE id = %s
                        RETURNING *
                        """,
                        tuple(values[column] for column in RECRUITMENT_VALUES)
                        + (existing_rows[0]["id"],),
                    ).fetchone()
                else:
                    insert_columns = ", ".join(
                        ("nom_fpr", *RECRUITMENT_VALUES)
                    )
                    placeholders = ", ".join(
                        ["%s"] * (len(RECRUITMENT_VALUES) + 1)
                    )
                    row = connection.execute(
                        f"""
                        INSERT INTO processus_recrutement ({insert_columns})
                        VALUES ({placeholders})
                        RETURNING *
                        """,
                        (payload.nom_fpr,)
                        + tuple(values[column] for column in RECRUITMENT_VALUES),
                    ).fetchone()

                result = dict(row)
                result.update(fpr_rows[0])
    except HTTPException:
        raise
    except psycopg.OperationalError as error:
        logger.exception("PostgreSQL is unavailable while saving recruitment.")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="La base PostgreSQL est indisponible.",
        ) from error
    except psycopg.Error as error:
        logger.exception("PostgreSQL failed while saving recruitment.")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="L'enregistrement du recrutement a échoué.",
        ) from error

    return ProcessusRecrutementResponse(**serialize_recruitment(result))
