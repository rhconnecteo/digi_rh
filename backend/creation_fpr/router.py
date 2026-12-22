import logging
import os
import re
from typing import Literal
from uuid import UUID

import psycopg
from fastapi import BackgroundTasks, APIRouter, HTTPException, Query, status
from fastapi.responses import Response
from psycopg.rows import dict_row

from auth import CurrentUser, authorized_pole_filter, user_has_authorized_pole
from creation_fpr.pdf import build_creation_fpr_pdf
from creation_fpr.notifications import (
    EmailConfigurationError,
    EmailDeliveryError,
    send_preparation_notification,
    send_signature_notification,
)
from creation_fpr.schemas import (
    CreationFprRequest,
    CreationFprResponse,
    FonctionFprCreateRequest,
    FonctionFprOption,
    PreparationRhUpdateRequest,
    SignaturePreviewRequest,
    SignatureUpdateRequest,
)
from creation_fpr.service import calculate_hiring_date, generate_fpr_reference
from database import connect_application, psycopg_connection_url
from workflow_notifications import notify_workflow, safely_notify

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/creation-fpr", tags=["Création FPR"])

_FPR_FIELDS = (
    "demandeur",
    "compte_demandeur_id",
    "date_demande",
    "nom_fpr",
    "direction",
    "pole",
    "fonction",
    "niveau",
    "superieur_hierarchique",
    "lieu_travail",
    "nb_subordonnes",
    "motif_demande",
    "type_de_recrutement",
    "nombre_a_recruter",
    "effectif_actuel_poste",
    "type_contrat",
    "statut",
    "motif_refus",
    "duree",
    "duree_contrat",
    "date_embauche",
    "raison_recrutement",
    "res_apurement_backlog",
    "res_sur_demande_do",
    "res_augmentation_ca",
    "res_reorganisation_pole",
    "res_developpement_activite",
    "risque_baisse_revenu",
    "risque_non_atteinte_objectifs",
    "effectif_dir_cdi",
    "effectif_dir_cdd",
    "effectif_dir_interimaire",
    "effectif_dir_stages",
    "effectif_budget_cdi",
    "effectif_budget_cdd",
    "effectif_budget_interimaire",
    "effectif_budget_stages",
    "recu_fiche_poste",
    "recu_planning_integration",
    "prevu_budget",
    "periode_budget",
    "statut_validation_responsable",
    "nom_responsable",
    "signature_responsable_base64",
    "date_signature_responsable",
    "statut_validation_demandeur",
    "nom_demandeur",
    "signature_demandeur_base64",
    "signature_demandeur_scale",
    "signature_demandeur_offset_x",
    "signature_demandeur_offset_y",
    "date_signature_demandeur",
    "statut_validation_dirop",
    "nom_dirop",
    "signature_dirop_base64",
    "signature_dirop_scale",
    "signature_dirop_offset_x",
    "signature_dirop_offset_y",
    "date_signature_dirop",
    "statut_validation_dg",
    "nom_dg",
    "signature_dg_base64",
    "signature_dg_scale",
    "signature_dg_offset_x",
    "signature_dg_offset_y",
    "date_signature_dg",
    "statut_validation_rh",
    "nom_rh",
    "signature_rh_base64",
    "signature_rh_scale",
    "signature_rh_offset_x",
    "signature_rh_offset_y",
    "date_signature_rh",
    "statut_validation_finance",
    "nom_finance",
    "signature_finance_base64",
    "signature_finance_scale",
    "signature_finance_offset_x",
    "signature_finance_offset_y",
    "date_signature_finance",
    "statut_validation_direction",
    "nom_direction",
    "signature_direction_base64",
    "date_signature_direction",
    "date_reception_hrbp",
    "preparation_rh_complete",
    "validateur_final",
    "statut_fpr",
    "created_at",
    "updated_at",
)
_LIST_FIELDS = tuple(
    field for field in _FPR_FIELDS if not field.startswith("signature_")
)
_SIGNATURES = (
    ("demandeur", "signature_demandeur_base64", "statut_validation_demandeur"),
    ("finance", "signature_finance_base64", "statut_validation_finance"),
    ("rh", "signature_rh_base64", "statut_validation_rh"),
    ("dg", "signature_dg_base64", "statut_validation_dg"),
    ("dirop", "signature_dirop_base64", "statut_validation_dirop"),
)
_SIGNATURE_SEQUENCE = (
    ("demandeur",),
    ("finance",),
    ("rh",),
    ("dg", "dirop"),
)
_SIGNATURE_REQUIRED_GROUPS = (
    ("signature_demandeur_base64",),
    ("signature_finance_base64",),
    ("signature_rh_base64",),
    ("signature_dg_base64", "signature_dirop_base64"),
)
_SIGNATURE_COMPLETE_SQL = " AND ".join(
    "(" + " OR ".join(f"{signature_field} IS NOT NULL" for signature_field in group) + ")"
    for group in _SIGNATURE_REQUIRED_GROUPS
)
_SIGNATURE_FIELDS = {
    "demandeur": (
        "signature_demandeur_base64",
        "statut_validation_demandeur",
        "nom_demandeur",
        "date_signature_demandeur",
        "compte_demandeur_id",
    ),
    "rh": (
        "signature_rh_base64",
        "statut_validation_rh",
        "nom_rh",
        "date_signature_rh",
        "compte_rh_id",
    ),
    "dirop": (
        "signature_dirop_base64",
        "statut_validation_dirop",
        "nom_dirop",
        "date_signature_dirop",
        "compte_dirop_id",
    ),
    "dg": (
        "signature_dg_base64",
        "statut_validation_dg",
        "nom_dg",
        "date_signature_dg",
        "compte_dg_id",
    ),
    "finance": (
        "signature_finance_base64",
        "statut_validation_finance",
        "nom_finance",
        "date_signature_finance",
        "compte_finance_id",
    ),
}
_SIGNATURE_LAYOUT_FIELDS = {
    role: (
        f"signature_{role}_scale",
        f"signature_{role}_offset_x",
        f"signature_{role}_offset_y",
    )
    for role in _SIGNATURE_FIELDS
}
_RH_PREPARATION_FIELDS = (
    "res_apurement_backlog",
    "res_sur_demande_do",
    "res_augmentation_ca",
    "res_reorganisation_pole",
    "res_developpement_activite",
    "risque_baisse_revenu",
    "risque_non_atteinte_objectifs",
    "effectif_dir_cdi",
    "effectif_dir_cdd",
    "effectif_dir_interimaire",
    "effectif_dir_stages",
    "effectif_budget_cdi",
    "effectif_budget_cdd",
    "effectif_budget_interimaire",
    "effectif_budget_stages",
    "recu_fiche_poste",
    "recu_planning_integration",
    "prevu_budget",
    "periode_budget",
    "validateur_final",
)
_SIGNATURE_COLUMNS = tuple(field for _, field, _ in _SIGNATURES)
_SIGNATURE_ROLES_BY_STAGE = {
    role: stage_index
    for stage_index, roles in enumerate(_SIGNATURE_SEQUENCE)
    for role in roles
}
_SIGNATURE_ROLE_LABELS = {
    "demandeur": "Demandeur",
    "finance": "Finance",
    "rh": "RH",
    "dg": "DG",
    "dirop": "DIROP",
}


def _next_signature_roles(fpr: dict[str, object]) -> tuple[str, ...]:
    for stage in _signature_sequence_for_fpr(fpr):
        if not any(fpr[_SIGNATURE_FIELDS[role][0]] for role in stage):
            return stage
    return ()


def _signature_sequence_for_fpr(
    fpr: dict[str, object],
) -> tuple[tuple[str, ...], ...]:
    final_role = fpr.get("validateur_final")
    final_stage = (final_role,) if final_role in {"dg", "dirop"} else ("dg", "dirop")
    return (*_SIGNATURE_SEQUENCE[:-1], final_stage)


def _notify_next_signature_stage(
    database_url: str,
    fpr: dict[str, object],
) -> None:
    next_roles = _next_signature_roles(fpr)
    if not next_roles:
        return

    try:
        with connect_application(
            psycopg_connection_url(database_url),
            row_factory=dict_row,
        ) as connection:
            if next_roles == ("demandeur",):
                recipients = connection.execute(
                    """
                    SELECT email
                    FROM utilisateurs
                    WHERE id = %s AND role = 'demandeur' AND is_active = TRUE
                    """,
                    (fpr["compte_demandeur_id"],),
                ).fetchall()
            else:
                placeholders = ", ".join(["%s"] * len(next_roles))
                recipients = connection.execute(
                    f"""
                    SELECT email
                    FROM utilisateurs
                    WHERE role IN ({placeholders})
                        AND is_active = TRUE
                    ORDER BY nom_utilisateur
                    """,
                    next_roles,
                ).fetchall()
    except psycopg.Error as error:
        logger.exception("Could not load the next FPR signer email addresses.")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=(
                "La signature est enregistrée, mais les adresses des prochains "
                "signataires n'ont pas pu être récupérées."
            ),
        ) from error

    recipient_emails = [recipient["email"] for recipient in recipients if recipient["email"]]
    if not recipient_emails:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=(
                "La signature est enregistrée, mais aucun compte signataire actif "
                "avec une adresse e-mail n'est configuré pour l'étape suivante."
            ),
        )

    stage_label = " ou ".join(_SIGNATURE_ROLE_LABELS[role] for role in next_roles)
    try:
        send_signature_notification(
            recipient_emails,
            str(fpr["nom_fpr"] or fpr["id"]),
            str(fpr["id"]),
            stage_label,
        )
    except (EmailConfigurationError, EmailDeliveryError) as error:
        logger.exception("Could not send the next FPR signature notification.")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"La signature est enregistrée, mais l'e-mail n'a pas été envoyé : {error}",
        ) from error


def _notify_rh_preparation(database_url: str, fpr: dict[str, object]) -> None:
    try:
        with connect_application(
            psycopg_connection_url(database_url),
            row_factory=dict_row,
        ) as connection:
            recipients = connection.execute(
                """
                SELECT email
                FROM utilisateurs
                WHERE role = 'rh' AND is_active = TRUE
                ORDER BY nom_utilisateur
                """
            ).fetchall()
    except psycopg.Error as error:
        logger.exception("Could not load RH email addresses for FPR preparation.")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="La FPR est créée, mais les adresses des comptes RH n'ont pas pu être récupérées.",
        ) from error

    recipient_emails = [recipient["email"] for recipient in recipients if recipient["email"]]
    if not recipient_emails:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="La FPR est créée, mais aucun compte RH actif avec une adresse e-mail n'est configuré.",
        )

    try:
        send_preparation_notification(
            recipient_emails,
            str(fpr["nom_fpr"] or fpr["id"]),
            str(fpr["id"]),
        )
    except (EmailConfigurationError, EmailDeliveryError) as error:
        logger.exception("Could not send the RH FPR preparation notification.")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"La FPR est créée, mais l'e-mail de préparation RH n'a pas été envoyé : {error}",
        ) from error


@router.get("", response_model=list[CreationFprResponse])
def list_creation_fpr(current_user: CurrentUser) -> list[CreationFprResponse]:
    database_url = os.getenv("DATABASE_URL")
    if not database_url:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="La variable DATABASE_URL n'est pas configurée.",
        )

    try:
        pole_filter = authorized_pole_filter(current_user)
        with connect_application(
            psycopg_connection_url(database_url),
            row_factory=dict_row,
        ) as connection:
            fields = ", ".join(_LIST_FIELDS)
            rows = connection.execute(
                f"""
                SELECT
                    id, {fields},
                    (
                        {_SIGNATURE_COMPLETE_SQL}
                    ) AS signatures_complete
                FROM creation_fpr
                {"WHERE " + pole_filter[0] if pole_filter else ""}
                ORDER BY date_demande DESC, nom_fpr ASC
                """,
                pole_filter[1] if pole_filter else (),
            ).fetchall()
    except psycopg.OperationalError as error:
        logger.exception("PostgreSQL is unavailable while listing FPRs.")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="La base PostgreSQL est indisponible.",
        ) from error
    except psycopg.Error as error:
        logger.exception("PostgreSQL failed while listing FPRs.")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="La récupération des FPR a échoué dans la base de données.",
        ) from error

    return [CreationFprResponse(**row) for row in rows]


@router.get("/fonctions", response_model=list[FonctionFprOption])
def list_fonctions_fpr(current_user: CurrentUser) -> list[FonctionFprOption]:
    database_url = os.getenv("DATABASE_URL")
    if not database_url:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="La variable DATABASE_URL n'est pas configurée.",
        )

    try:
        pole_filter = authorized_pole_filter(current_user)
        with connect_application(
            psycopg_connection_url(database_url),
            row_factory=dict_row,
        ) as connection:
            rows = connection.execute(
                f"""
                SELECT fonction, rattachement AS direction, pole, niveau
                FROM fonction_fpr
                WHERE NULLIF(BTRIM(fonction), '') IS NOT NULL
                    AND NULLIF(BTRIM(rattachement), '') IS NOT NULL
                    AND NULLIF(BTRIM(pole), '') IS NOT NULL
                    AND NULLIF(BTRIM(niveau), '') IS NOT NULL
                    {"AND " + pole_filter[0] if pole_filter else ""}
                ORDER BY fonction, rattachement, pole, niveau
                """,
                pole_filter[1] if pole_filter else (),
            ).fetchall()
    except psycopg.OperationalError as error:
        logger.exception("PostgreSQL is unavailable while listing FPR functions.")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="La base PostgreSQL est indisponible.",
        ) from error
    except psycopg.Error as error:
        logger.exception("PostgreSQL failed while listing FPR functions.")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="La récupération des fonctions FPR a échoué dans la base de données.",
        ) from error

    return [FonctionFprOption(**row) for row in rows]


@router.post(
    "/fonctions",
    response_model=FonctionFprOption,
    status_code=status.HTTP_201_CREATED,
)
def create_fonction_fpr(
    payload: FonctionFprCreateRequest,
    current_user: CurrentUser,
) -> FonctionFprOption:
    if current_user["role"] != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Seule l'administration peut ajouter une fonction au catalogue.",
        )

    database_url = os.getenv("DATABASE_URL")
    if not database_url:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="La variable DATABASE_URL n'est pas configurée.",
        )

    try:
        with connect_application(
            psycopg_connection_url(database_url),
            row_factory=dict_row,
        ) as connection:
            existing = connection.execute(
                """
                SELECT 1
                FROM fonction_fpr
                WHERE fonction = %s
                    AND niveau = %s
                    AND statut IS NOT DISTINCT FROM %s
                    AND rattachement = %s
                    AND pole = %s
                LIMIT 1
                """,
                (
                    payload.fonction,
                    payload.niveau,
                    payload.statut,
                    payload.direction,
                    payload.pole,
                ),
            ).fetchone()
            if existing is not None:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="Cette fonction existe déjà avec le même niveau, statut, direction et pôle.",
                )

            created = connection.execute(
                """
                INSERT INTO fonction_fpr (fonction, niveau, statut, rattachement, pole)
                VALUES (%s, %s, %s, %s, %s)
                RETURNING fonction, rattachement AS direction, pole, niveau
                """,
                (
                    payload.fonction,
                    payload.niveau,
                    payload.statut,
                    payload.direction,
                    payload.pole,
                ),
            ).fetchone()
    except psycopg.OperationalError as error:
        logger.exception("PostgreSQL is unavailable while adding an FPR function.")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="La base PostgreSQL est indisponible.",
        ) from error
    except psycopg.Error as error:
        logger.exception("PostgreSQL failed while adding an FPR function.")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="L'ajout de la fonction au catalogue a échoué.",
        ) from error

    if created is None:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="La fonction n'a pas été retournée après son enregistrement.",
        )
    return FonctionFprOption(**created)


@router.get("/{fpr_id}", response_model=CreationFprResponse)
def get_creation_fpr(fpr_id: UUID, current_user: CurrentUser) -> CreationFprResponse:
    database_url = os.getenv("DATABASE_URL")
    if not database_url:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="La variable DATABASE_URL n'est pas configurée.",
        )
    try:
        pole_filter = authorized_pole_filter(current_user)
        where_clause = "id = %s"
        parameters: tuple[object, ...] = (fpr_id,)
        if pole_filter:
            where_clause += f" AND {pole_filter[0]}"
            parameters += tuple(pole_filter[1])
        with connect_application(
            psycopg_connection_url(database_url),
            row_factory=dict_row,
        ) as connection:
            row = connection.execute(
                f"""
                SELECT id, {", ".join(_FPR_FIELDS)},
                    ({_SIGNATURE_COMPLETE_SQL}) AS signatures_complete
                FROM creation_fpr
                WHERE {where_clause}
                """,
                parameters,
            ).fetchone()
    except psycopg.OperationalError as error:
        logger.exception("PostgreSQL is unavailable while retrieving an FPR.")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="La base PostgreSQL est indisponible.",
        ) from error
    except psycopg.Error as error:
        logger.exception("PostgreSQL failed while retrieving an FPR.")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="La récupération de la FPR a échoué dans la base de données.",
        ) from error
    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="La FPR demandée n'existe pas.",
        )
    return CreationFprResponse(**row)


@router.post(
    "",
    response_model=CreationFprResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_creation_fpr(
    background_tasks: BackgroundTasks,
    payload: CreationFprRequest,
    current_user: CurrentUser,
) -> CreationFprResponse:
    internal = payload.type_de_recrutement in {"Nomination au poste", "CDD-sation", "CDI-sation"}
    if internal:
        if current_user["role"] not in ("rh", "admin"):
            raise HTTPException(403, "Les mouvements internes sont réservés aux RH et administrateurs.")
    else:
        if current_user["role"] != "demandeur":
            raise HTTPException(403, "Seul le demandeur peut créer une FPR de recrutement.")
        requester_poles = current_user.get("poles")
        allowed_poles = {pole.strip().lower() for pole in (requester_poles or []) if isinstance(pole, str) and pole.strip()}
        if not payload.pole or payload.pole.strip().lower() not in allowed_poles:
            raise HTTPException(403, "Vous ne pouvez créer une FPR que dans un pôle attribué à votre compte.")
    database_url = os.getenv("DATABASE_URL")
    if not database_url:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="La variable DATABASE_URL n'est pas configurée.",
        )

    database_url = psycopg_connection_url(database_url)

    try:
        date_embauche = payload.date_embauche if payload.date_embauche is not None else calculate_hiring_date(payload.date_demande, payload.duree)
    except ValueError as error:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=str(error),
        ) from error

    try:
        with connect_application(database_url, row_factory=dict_row) as connection:
            function_option = connection.execute(
                """
                SELECT fonction, rattachement AS direction, pole, niveau
                FROM fonction_fpr
                WHERE fonction = %s
                    AND rattachement = %s
                    AND pole = %s
                    AND niveau = %s
                LIMIT 1
                """,
                (payload.fonction, payload.direction, payload.pole, payload.niveau),
            ).fetchone()
            if function_option is None:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                    detail="La fonction sélectionnée ne correspond pas au catalogue.",
                )

            values = payload.model_dump()
            values.update(
                fonction=function_option["fonction"],
                direction=function_option["direction"],
                pole=function_option["pole"],
                niveau=function_option["niveau"],
                nom_fpr=generate_fpr_reference(
                    function_option["fonction"],
                    payload.date_demande,
                    function_option["pole"],
                ),
            )
            values["demandeur"] = current_user["display_name"]
            values["compte_demandeur_id"] = current_user["id"]
            values["date_embauche"] = date_embauche
            values["statut_fpr"] = "En attente de préparation RH"
            insert_fields = tuple(values)
            fields_sql = ", ".join(insert_fields)
            placeholders = ", ".join(["%s"] * len(insert_fields))
            return_fields = ", ".join(_FPR_FIELDS)
            created_fpr = connection.execute(
                f"""
                INSERT INTO creation_fpr ({fields_sql})
                VALUES ({placeholders})
                RETURNING id, {return_fields},
                    (
                        {_SIGNATURE_COMPLETE_SQL}
                    ) AS signatures_complete
                """,
                tuple(values[field] for field in insert_fields),
            ).fetchone()
    except psycopg.OperationalError as error:
        logger.exception("PostgreSQL is unavailable while creating an FPR.")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="La base PostgreSQL est indisponible.",
        ) from error
    except psycopg.Error as error:
        logger.exception("PostgreSQL failed while creating an FPR.")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="L'enregistrement de la FPR a échoué dans la base de données.",
        ) from error

    if created_fpr is None:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="La FPR n'a pas été retournée après son enregistrement.",
        )

    background_tasks.add_task(safely_notify, _notify_rh_preparation, database_url, created_fpr)
    return CreationFprResponse(**created_fpr)


@router.put(
    "/{fpr_id}/preparation-rh",
    response_model=CreationFprResponse,
)
def update_creation_fpr_rh_preparation(
    background_tasks: BackgroundTasks,
    fpr_id: UUID,
    payload: PreparationRhUpdateRequest,
    current_user: CurrentUser,
) -> CreationFprResponse:
    if current_user["role"] != "rh":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Seul le rôle RH peut compléter la préparation de la FPR.",
        )

    database_url = os.getenv("DATABASE_URL")
    if not database_url:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="La variable DATABASE_URL n'est pas configurée.",
        )

    try:
        with connect_application(
            psycopg_connection_url(database_url),
            row_factory=dict_row,
        ) as connection:
            existing_fpr = connection.execute(
                f"""
                SELECT pole, preparation_rh_complete, {", ".join(_SIGNATURE_COLUMNS)}
                FROM creation_fpr
                WHERE id = %s
                FOR UPDATE
                """,
                (fpr_id,),
            ).fetchone()
            if existing_fpr is None:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="La FPR demandée n'existe pas.",
                )
            if not user_has_authorized_pole(current_user, existing_fpr["pole"]):
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="La FPR demandée n'existe pas.",
                )
            if any(existing_fpr[field] for field in _SIGNATURE_COLUMNS):
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="La préparation RH ne peut plus être modifiée après le début des signatures.",
                )
            values = payload.model_dump()
            updates = [f"{field} = %s" for field in _RH_PREPARATION_FIELDS]
            updates.extend(
                (
                    "preparation_rh_complete = TRUE",
                    "statut_fpr = 'En attente de signature Demandeur'",
                    "updated_at = NOW()",
                )
            )
            return_fields = ", ".join(_FPR_FIELDS)
            updated_fpr = connection.execute(
                f"""
                UPDATE creation_fpr
                SET {", ".join(updates)}
                WHERE id = %s
                RETURNING id, {return_fields},
                    ({_SIGNATURE_COMPLETE_SQL}) AS signatures_complete
                """,
                tuple(values[field] for field in _RH_PREPARATION_FIELDS) + (fpr_id,),
            ).fetchone()
    except psycopg.OperationalError as error:
        logger.exception("PostgreSQL is unavailable while saving RH FPR preparation.")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="La base PostgreSQL est indisponible.",
        ) from error
    except psycopg.Error as error:
        logger.exception("PostgreSQL failed while saving RH FPR preparation.")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="L'enregistrement de la préparation RH a échoué.",
        ) from error

    if updated_fpr is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="La FPR demandée n'existe pas.",
        )
    if updated_fpr.get('signatures_complete') and updated_fpr.get('statut_fpr') == 'Validée':
        background_tasks.add_task(notify_workflow, psycopg_connection_url(database_url), 'recruitment', updated_fpr['nom_fpr'])
    elif updated_fpr.get('statut_fpr') != 'Refusée':
        background_tasks.add_task(safely_notify, _notify_next_signature_stage, database_url, updated_fpr)
    return CreationFprResponse(**updated_fpr)


@router.put("/{fpr_id}/signatures/{signature_role}", response_model=CreationFprResponse)
def update_creation_fpr_signature(
    background_tasks: BackgroundTasks,
    fpr_id: UUID,
    signature_role: str,
    payload: SignatureUpdateRequest,
    current_user: CurrentUser,
) -> CreationFprResponse:
    if signature_role not in _SIGNATURE_FIELDS:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Le rôle de signature demandé n'existe pas.",
        )
    if current_user["role"] != signature_role:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Votre compte n'est pas autorisé à signer avec ce rôle.",
        )
    if signature_role == "rh" and payload.date_reception_hrbp is None:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="La date de réception HRBP est obligatoire pour la validation RH.",
        )
    if signature_role != "rh" and payload.date_reception_hrbp is not None:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Seule la validation RH peut enregistrer la date de réception HRBP.",
        )

    signature_field, status_field, signer_field, date_field, account_field = (
        _SIGNATURE_FIELDS[signature_role]
    )
    signature_stage = _SIGNATURE_ROLES_BY_STAGE[signature_role]

    database_url = os.getenv("DATABASE_URL")
    if not database_url:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="La variable DATABASE_URL n'est pas configurée.",
        )

    try:
        with connect_application(
            psycopg_connection_url(database_url),
            row_factory=dict_row,
        ) as connection:
            existing_fpr = connection.execute(
                f"""
                SELECT {", ".join(signature_field for _, signature_field, _ in _SIGNATURES)},
                    compte_demandeur_id, pole, preparation_rh_complete, validateur_final, statut_fpr,
                    statut_validation_demandeur, statut_validation_finance, statut_validation_rh, statut_validation_dg, statut_validation_dirop
                FROM creation_fpr
                WHERE id = %s
                FOR UPDATE
                """,
                (fpr_id,),
            ).fetchone()
            if existing_fpr is None:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="La FPR demandée n'existe pas.",
                )
            if not user_has_authorized_pole(current_user, existing_fpr["pole"]):
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="La FPR demandée n'existe pas.",
                )
            if existing_fpr.get("statut_fpr") == "Refusée" or any(existing_fpr.get("statut_validation_" + role) == "Non accordé" for role in _SIGNATURE_FIELDS):
                raise HTTPException(409, "Cette FPR est refusée. Les signatures sont bloquées.")
            if not existing_fpr["preparation_rh_complete"]:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="La préparation RH doit être validée avant le début des signatures.",
                )
            if (
                signature_role == "demandeur"
                and existing_fpr["compte_demandeur_id"] is not None
                and existing_fpr["compte_demandeur_id"] != current_user["id"]
            ):
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Seul le compte Demandeur ayant créé la FPR peut la signer.",
                )
            signature_sequence = _signature_sequence_for_fpr(existing_fpr)
            if signature_role not in signature_sequence[signature_stage]:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Seul le valideur final choisi par RH peut signer cette FPR.",
                )
            previous_stages = signature_sequence[:signature_stage]
            if any(
                not any(
                    existing_fpr[_SIGNATURE_FIELDS[role][0]]
                    for role in stage
                )
                for stage in previous_stages
            ):
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="Les validations précédentes doivent être enregistrées avant la vôtre.",
                )
            if any(
                existing_fpr[_SIGNATURE_FIELDS[role][0]]
                for role in signature_sequence[signature_stage]
            ):
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="La validation de cette étape est déjà enregistrée et ne peut pas être remplacée.",
                )

            updates = [
                f"{signature_field} = %s",
                f"{status_field} = %s",
                f"{signer_field} = %s",
                f"{date_field} = %s",
                f"{account_field} = %s",
            ]
            layout_fields = _SIGNATURE_LAYOUT_FIELDS[signature_role]
            updates.extend(f"{field} = %s" for field in layout_fields)
            values: list[object] = [
                payload.signature_base64,
                payload.statut_validation,
                current_user["display_name"],
                payload.date_signature,
                current_user["id"],
                payload.signature_scale,
                payload.signature_offset_x,
                payload.signature_offset_y,
            ]
            if signature_role == "rh":
                updates.append("date_reception_hrbp = %s")
                values.append(payload.date_reception_hrbp)
            if payload.statut_validation == "Non accordé":
                updates.extend(["statut_fpr = %s", "motif_refus = %s"])
                values.extend(["Refusée", payload.motif_refus])
            values.append(fpr_id)
            return_fields = ", ".join(_FPR_FIELDS)
            updated_fpr = connection.execute(
                f"""
                UPDATE creation_fpr
                SET {", ".join(updates)}, updated_at = NOW()
                WHERE id = %s
                RETURNING id, {return_fields},
                    (
                        {_SIGNATURE_COMPLETE_SQL}
                    ) AS signatures_complete
                """,
                values,
            ).fetchone()
            if updated_fpr and updated_fpr["signatures_complete"]:
                final_status = (
                    "Validée"
                    if all(
                        updated_fpr[_SIGNATURE_FIELDS[role][1]] == "Accordé"
                        for role in ("demandeur", "finance", "rh")
                    )
                    and updated_fpr[
                        _SIGNATURE_FIELDS[
                            "dg" if updated_fpr["signature_dg_base64"] else "dirop"
                        ][1]
                    ] == "Accordé"
                    else "Refusée"
                )
                return_fields = ", ".join(_FPR_FIELDS)
                updated_fpr = connection.execute(
                    f"""
                    UPDATE creation_fpr
                    SET statut_fpr = %s, updated_at = NOW()
                    WHERE id = %s
                    RETURNING id, {return_fields},
                        ({_SIGNATURE_COMPLETE_SQL}) AS signatures_complete
                    """,
                    (final_status, fpr_id),
                ).fetchone()
    except psycopg.OperationalError as error:
        logger.exception("PostgreSQL is unavailable while saving an FPR signature.")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="La base PostgreSQL est indisponible.",
        ) from error
    except psycopg.Error as error:
        logger.exception("PostgreSQL failed while saving an FPR signature.")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="L'enregistrement de la signature a échoué dans la base de données.",
        ) from error

    if updated_fpr is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="La FPR demandée n'existe pas.",
        )

    if updated_fpr.get('signatures_complete') and updated_fpr.get('statut_fpr') == 'Validée':
        background_tasks.add_task(notify_workflow, psycopg_connection_url(database_url), 'recruitment', updated_fpr['nom_fpr'])
    elif updated_fpr.get('statut_fpr') == 'Refusée':
        background_tasks.add_task(safely_notify, _notify_refusal, database_url, updated_fpr, signature_role)
    else:
        background_tasks.add_task(safely_notify, _notify_next_signature_stage, database_url, updated_fpr)
    return CreationFprResponse(**updated_fpr)


@router.post("/{fpr_id}/pdf/preview")
def preview_creation_fpr_signature(
    fpr_id: UUID,
    payload: SignaturePreviewRequest,
    current_user: CurrentUser,
) -> Response:
    signature_role = current_user["role"]
    if signature_role not in _SIGNATURE_FIELDS:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Votre compte n'est pas autorisé à signer cette FPR.",
        )

    signature_stage = _SIGNATURE_ROLES_BY_STAGE[signature_role]
    database_url = os.getenv("DATABASE_URL")
    if not database_url:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="La variable DATABASE_URL n'est pas configurée.",
        )

    try:
        pole_filter = authorized_pole_filter(current_user)
        where_clause = "id = %s"
        parameters: tuple[object, ...] = (fpr_id,)
        if pole_filter:
            where_clause += f" AND {pole_filter[0]}"
            parameters += tuple(pole_filter[1])
        with connect_application(
            psycopg_connection_url(database_url),
            row_factory=dict_row,
        ) as connection:
            fpr = connection.execute(
                f"SELECT * FROM creation_fpr WHERE {where_clause}",
                parameters,
            ).fetchone()
    except psycopg.OperationalError as error:
        logger.exception("PostgreSQL is unavailable while preparing an FPR preview.")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="La base PostgreSQL est indisponible.",
        ) from error
    except psycopg.Error as error:
        logger.exception("PostgreSQL failed while preparing an FPR preview.")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="La récupération de la FPR pour l'aperçu a échoué.",
        ) from error

    if fpr is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="La FPR demandée n'existe pas.",
        )
    if fpr.get("statut_fpr") == "Refusée" or any(fpr.get("statut_validation_" + role) == "Non accordé" for role in _SIGNATURE_FIELDS):
        raise HTTPException(409, "Cette FPR est refusée. Les signatures sont bloquées.")
    if not fpr["preparation_rh_complete"]:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="La préparation RH doit être validée avant le début des signatures.",
        )
    if (
        signature_role == "demandeur"
        and fpr["compte_demandeur_id"] is not None
        and fpr["compte_demandeur_id"] != current_user["id"]
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Seul le compte Demandeur ayant créé la FPR peut la signer.",
        )
    signature_sequence = _signature_sequence_for_fpr(fpr)
    if signature_role not in signature_sequence[signature_stage]:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Seul le valideur final choisi par RH peut signer cette FPR.",
        )
    if any(
        not any(fpr[_SIGNATURE_FIELDS[role][0]] for role in stage)
        for stage in signature_sequence[:signature_stage]
    ):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Les validations précédentes doivent être enregistrées avant la vôtre.",
        )
    if any(
        fpr[_SIGNATURE_FIELDS[role][0]]
        for role in signature_sequence[signature_stage]
    ):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="La validation de cette étape est déjà enregistrée.",
        )

    preview_fpr = dict(fpr)
    signature_field, status_field, signer_field, date_field, _ = (
        _SIGNATURE_FIELDS[signature_role]
    )
    scale_field, offset_x_field, offset_y_field = _SIGNATURE_LAYOUT_FIELDS[signature_role]
    preview_fpr.update(
        {
            signature_field: payload.signature_base64,
            status_field: payload.statut_validation,
            signer_field: current_user["display_name"],
            date_field: payload.date_signature,
            scale_field: payload.signature_scale,
            offset_x_field: payload.signature_offset_x,
            offset_y_field: payload.signature_offset_y,
        }
    )
    if signature_role == "rh" and payload.date_reception_hrbp:
        preview_fpr["date_reception_hrbp"] = payload.date_reception_hrbp

    pdf_content = build_creation_fpr_pdf(preview_fpr)
    safe_name = re.sub(r"[^A-Za-z0-9._-]+", "-", str(fpr["nom_fpr"])).strip("-")
    return Response(
        content=pdf_content,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'inline; filename="{safe_name}-preview.pdf"'
        },
    )


@router.get("/{fpr_id}/pdf")
def download_creation_fpr_pdf(
    fpr_id: UUID,
    current_user: CurrentUser,
    disposition: Literal["inline", "attachment"] = Query(default="attachment"),
) -> Response:
    database_url = os.getenv("DATABASE_URL")
    if not database_url:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="La variable DATABASE_URL n'est pas configurée.",
        )

    try:
        pole_filter = authorized_pole_filter(current_user)
        where_clause = "id = %s"
        parameters: tuple[object, ...] = (fpr_id,)
        if pole_filter:
            where_clause += f" AND {pole_filter[0]}"
            parameters += tuple(pole_filter[1])
        with connect_application(
            psycopg_connection_url(database_url),
            row_factory=dict_row,
        ) as connection:
            fpr = connection.execute(
                f"SELECT * FROM creation_fpr WHERE {where_clause}",
                parameters,
            ).fetchone()
    except psycopg.OperationalError as error:
        logger.exception("PostgreSQL is unavailable while preparing an FPR PDF.")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="La base PostgreSQL est indisponible.",
        ) from error
    except psycopg.Error as error:
        logger.exception("PostgreSQL failed while preparing an FPR PDF.")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="La récupération de la FPR pour le PDF a échoué.",
        ) from error

    if fpr is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="La FPR demandée n'existe pas.",
        )

    signatures_complete = all(
        any(fpr[field] for field in group)
        for group in _SIGNATURE_REQUIRED_GROUPS
    )
    if not signatures_complete and disposition != "inline":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Le téléchargement du PDF final est disponible après les quatre étapes de signature.",
        )

    pdf_content = build_creation_fpr_pdf(fpr)
    safe_name = re.sub(r"[^A-Za-z0-9._-]+", "-", str(fpr["nom_fpr"])).strip("-")
    return Response(
        content=pdf_content,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'{disposition}; filename="{safe_name}.pdf"'
        },
    )

@router.put("/{fpr_id}/correction", response_model=CreationFprResponse)
def correct_refused_fpr(fpr_id: UUID, payload: CreationFprRequest, current_user: CurrentUser, background_tasks: BackgroundTasks):
    database_url = psycopg_connection_url(os.environ["DATABASE_URL"])
    with connect_application(database_url, row_factory=dict_row) as connection:
        old = connection.execute("SELECT * FROM creation_fpr WHERE id=%s FOR UPDATE", (fpr_id,)).fetchone()
        if not old:
            raise HTTPException(404, "FPR introuvable.")
        if current_user["role"] != "admin" and (current_user["role"] != "demandeur" or old["compte_demandeur_id"] != current_user["id"]):
            raise HTTPException(403, "Correction réservée au demandeur propriétaire.")
        if old["statut_fpr"] != "Refusée" and not any(old.get("statut_validation_" + role) == "Non accordé" for role in _SIGNATURE_FIELDS):
            raise HTTPException(409, "Seule une FPR refusée peut être corrigée.")
        if not user_has_authorized_pole(current_user, payload.pole):
            raise HTTPException(403, "Pôle non autorisé.")
        if payload.type_de_recrutement not in ("Nouveau poste", "Rajout", "Remplacement"):
            raise HTTPException(422, "Motif de recrutement invalide.")
        if not connection.execute("SELECT 1 FROM fonction_fpr WHERE fonction=%s AND rattachement=%s AND pole=%s AND niveau=%s", (payload.fonction,payload.direction,payload.pole,payload.niveau)).fetchone():
            raise HTTPException(422, "Fonction hors catalogue.")
        connection.execute("""CREATE TABLE IF NOT EXISTS historique_refus_fpr (
            id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
            fpr_id uuid NOT NULL REFERENCES creation_fpr(id),
            archive_le timestamptz NOT NULL DEFAULT now(),
            version_refusee jsonb NOT NULL)""")
        connection.execute("INSERT INTO historique_refus_fpr(fpr_id,version_refusee) SELECT id,to_jsonb(creation_fpr) FROM creation_fpr WHERE id=%s", (fpr_id,))
        values = payload.model_dump(exclude={"nom_fpr"})
        values["date_embauche"] = payload.date_embauche or calculate_hiring_date(payload.date_demande,payload.duree)
        values.update(preparation_rh_complete=False, statut_fpr="En attente de préparation RH", motif_refus=None, date_reception_hrbp=None)
        for role, fields in _SIGNATURE_FIELDS.items():
            for field in fields:
                if field != "compte_demandeur_id":
                    values[field] = None
            for field, default in zip(_SIGNATURE_LAYOUT_FIELDS[role], (0.65,0.0,0.0)):
                values[field] = default
        for role in ("responsable","direction"):
            for field in (f"signature_{role}_base64",f"statut_validation_{role}",f"nom_{role}",f"date_signature_{role}"):
                values[field] = None
        updated = connection.execute(f"UPDATE creation_fpr SET {', '.join(field + '=%s' for field in values)}, updated_at=now() WHERE id=%s RETURNING id,{', '.join(_FPR_FIELDS)}, FALSE AS signatures_complete", (*values.values(),fpr_id)).fetchone()
    background_tasks.add_task(safely_notify, _notify_rh_preparation, database_url, updated)
    return CreationFprResponse(**updated)

def _notify_refusal(database_url, fpr, role):
    from creation_fpr.notifications import send_application_notification
    with connect_application(psycopg_connection_url(database_url), row_factory=dict_row) as connection:
        row = connection.execute("SELECT * FROM creation_fpr WHERE id=%s", (fpr["id"],)).fetchone()
        ids = {row.get("compte_demandeur_id")}
        for stage in _signature_sequence_for_fpr(row)[:_SIGNATURE_ROLES_BY_STAGE[role]]:
            for previous in stage:
                ids.add(row.get(_SIGNATURE_FIELDS[previous][4]))
        ids.discard(None)
        recipients = connection.execute("SELECT DISTINCT email FROM utilisateurs WHERE id=ANY(%s) AND is_active AND email IS NOT NULL", (list(ids),)).fetchall()
    if recipients:
        send_application_notification([r["email"] for r in recipients], f"FPR {fpr['nom_fpr']} — refusée", f"Refus par {_SIGNATURE_ROLE_LABELS[role]}.\nMotif : {fpr.get('motif_refus') or 'Non renseigné'}\nLe demandeur doit corriger la FPR dans Welcome+.")

