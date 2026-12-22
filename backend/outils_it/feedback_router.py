import logging
import os
from uuid import UUID

import psycopg
from parcours_guard import ensure_parcours_open
from fastapi import APIRouter, BackgroundTasks, HTTPException, status
from creation_fpr.notifications import send_application_notification, EmailConfigurationError, EmailDeliveryError
from psycopg.rows import dict_row

from auth import CurrentUser
from outils_it.router import _tool_deadline
from database import connect_application, psycopg_connection_url
from outils_it.schemas import (
    CollaborateurRetourOutilsResponse,
    RetourCommentaireRequest,
    RetourCommentaireResponse,
)

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/test-outils", tags=["Test d'outil et retour"])
PRIVILEGED_ROLES = {"admin", "rh", "it", "dirop"}


def _require_feedback_manager(user):
    if user.get("role") != "manager":
        raise HTTPException(status_code=403, detail="Ce module est réservé au supérieur hiérarchique.")

FPR_LATERAL_JOIN = """
    LEFT JOIN LATERAL (
        SELECT cf.fonction, cf.direction AS rattachement, cf.pole,
               cf.superieur_hierarchique
        FROM creation_fpr AS cf
        WHERE ic.nom_fpr IS NOT NULL
          AND LOWER(BTRIM(cf.nom_fpr)) = LOWER(BTRIM(ic.nom_fpr))
        ORDER BY cf.created_at DESC NULLS LAST
        LIMIT 1
    ) AS fpr ON TRUE
"""

MANAGER_ACCESS_CONDITION = """
    fpr.superieur_hierarchique IS NOT NULL
    AND (
        SELECT COUNT(*)
        FROM utilisateurs AS candidates
        WHERE candidates.is_active = TRUE
          AND candidates.role = 'manager'
          AND candidates.registration_status = 'approved'
          AND LOWER(BTRIM(candidates.matricule)) =
              LOWER(BTRIM(fpr.superieur_hierarchique))
    ) = 1
    AND EXISTS (
        SELECT 1
        FROM utilisateurs AS manager
        WHERE manager.id = %s
          AND manager.is_active = TRUE
          AND manager.role = 'manager'
          AND manager.registration_status = 'approved'
          AND NULLIF(BTRIM(manager.matricule), '') IS NOT NULL
          AND LOWER(BTRIM(manager.matricule)) =
              LOWER(BTRIM(fpr.superieur_hierarchique))
    )
"""


def _get_database_url() -> str:
    database_url = os.getenv("DATABASE_URL")
    if not database_url:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="La variable DATABASE_URL n'est pas configurée.",
        )
    return psycopg_connection_url(database_url)


def _database_error(error: psycopg.Error, action: str) -> HTTPException:
    logger.exception("PostgreSQL failed while %s.", action)
    if isinstance(error, psycopg.OperationalError):
        return HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="La base PostgreSQL est indisponible.",
        )
    return HTTPException(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        detail=f"{action.capitalize()} a échoué.",
    )


def _ensure_feedback_access(
    connection,
    user: dict[str, object],
    collaborateur_id: UUID,
) -> None:
    _require_feedback_manager(user)

    authorized = connection.execute(
        f"""
        SELECT 1
        FROM identification_collaborateur AS ic
        {FPR_LATERAL_JOIN}
        WHERE ic.id = %s
          AND ({MANAGER_ACCESS_CONDITION})
        """,
        (collaborateur_id, int(user["id"])),
    ).fetchone()
    if authorized is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Ce collaborateur n’est pas accessible à votre compte.",
        )


def _notify_feedback(collaborateur_id: UUID, actor_id: int) -> None:
    try:
        with connect_application(_get_database_url(), row_factory=dict_row) as connection:
            recipients = connection.execute(
                """
                SELECT DISTINCT email FROM utilisateurs
                WHERE is_active = TRUE AND registration_status = 'approved'
                  AND LOWER(BTRIM(role)) IN ('it', 'informatique', 'rh', 'ressources humaines', 'dirop', 'direction operationnelle')
                  AND id <> %s AND email IS NOT NULL
                  AND email NOT LIKE '%%.invalid'
                """, (actor_id,),
            ).fetchall()
        # Keep personal information and comments inside the authenticated application.
        addresses = [r["email"] for r in recipients if r["email"]]
        if addresses:
            send_application_notification(
                addresses, "Welcome+ — anomalie IT signalée",
                "Un dysfonctionnement concernant un outil IT ou une adresse e-mail professionnelle a été signalé.\nMerci de consulter la fiche de vérification dans Welcome+ afin de prendre connaissance du signalement et d’assurer son suivi.\nLes informations du collaborateur et les commentaires sont disponibles dans votre espace sécurisé.",
            )
    except (psycopg.Error, HTTPException, EmailConfigurationError, EmailDeliveryError):
        logger.exception("Impossible d'envoyer la notification de vérification IT.")


@router.get("", response_model=list[CollaborateurRetourOutilsResponse])
def list_tool_feedback(user: CurrentUser) -> list[CollaborateurRetourOutilsResponse]:
    if user.get("role") not in PRIVILEGED_ROLES | {"manager"}:
        raise HTTPException(status_code=403, detail="Accès non autorisé.")
    try:
        with connect_application(_get_database_url(), row_factory=dict_row) as connection:
            query = f"""
                SELECT
                    ic.id AS collaborateur_id,
                    ic.matricule_cnto AS matricule,
                    ic.nom,
                    ic.prenom,
                    ic.date_embauche, ic.nom_fpr, d.ne_pas_creer_outils,
                    fpr.fonction,
                    fpr.rattachement,
                    fpr.pole,
                    ic.login,
                    ic.mail_cnto AS mail_connecteo,
                    dio.id AS outil_dossier_id,
                    cat.nom AS outil_nom,
                    dio.ticket,
                    dio.statut AS statut_creation,
                    dio.date_debut, dio.date_fin,
                    roi.statut AS retour_outil_statut,
                    roi.commentaire AS retour_outil_commentaire,
                    roi.updated_at AS retour_outil_updated_at,
                    rmc.statut AS retour_mail_statut,
                    rmc.commentaire AS retour_mail_commentaire,
                    rmc.updated_at AS retour_mail_updated_at
                FROM identification_collaborateur AS ic
                {FPR_LATERAL_JOIN}
                LEFT JOIN dossiers_it AS d
                    ON d.collaborateur_id = ic.id
                LEFT JOIN dossier_it_outils AS dio
                    ON dio.dossier_id = d.id AND dio.actif = TRUE
                LEFT JOIN catalogue_outils_it AS cat
                    ON cat.id = dio.outil_id
                LEFT JOIN retours_outils_it AS roi
                    ON roi.dossier_outil_id = dio.id
                LEFT JOIN retours_mail_connecteo AS rmc
                    ON rmc.collaborateur_id = ic.id
                WHERE TRUE
            """
            parameters: tuple[object, ...] = ()
            if user.get("role") not in PRIVILEGED_ROLES:
                query += f" AND ({MANAGER_ACCESS_CONDITION})"
                parameters = (int(user["id"]),)

            rows = connection.execute(
                query + " ORDER BY ic.nom ASC, ic.prenom ASC, cat.nom ASC",
                parameters,
            ).fetchall()
    except HTTPException:
        raise
    except psycopg.Error as error:
        raise _database_error(error, "la récupération des retours outils") from error

    collaborators: dict[UUID, dict[str, object]] = {}
    for row in rows:
        collaborator_id = row["collaborateur_id"]
        collaborator = collaborators.get(collaborator_id)
        if collaborator is None:
            collaborator = {
                "id": collaborator_id,
                "matricule": row["matricule"],
                "nom": row["nom"],
                "prenom": row["prenom"],
                "date_embauche": row["date_embauche"],
                "nom_fpr": row["nom_fpr"],
                "date_deadline": _tool_deadline(row["date_embauche"]),
                "aucun_outil_requis": bool(row["ne_pas_creer_outils"]),
                "fonction": row["fonction"],
                "rattachement": row["rattachement"],
                "pole": row["pole"],
                "login": row["login"],
                "mail_connecteo": row["mail_connecteo"],
                "outils": [],
                "retour_mail_connecteo": None,
            }
            collaborators[collaborator_id] = collaborator

        if row["retour_mail_statut"] is not None:
            collaborator["retour_mail_connecteo"] = {
                "statut": row["retour_mail_statut"],
                "commentaire": row["retour_mail_commentaire"],
                "updated_at": row["retour_mail_updated_at"],
            }

        if row["outil_dossier_id"] is not None:
            tool_feedback = None
            if row["retour_outil_statut"] is not None:
                tool_feedback = {
                    "statut": row["retour_outil_statut"],
                    "commentaire": row["retour_outil_commentaire"],
                    "updated_at": row["retour_outil_updated_at"],
                }
            collaborator["outils"].append(
                {
                    "id": row["outil_dossier_id"],
                    "nom": row["outil_nom"],
                    "ticket": row["ticket"],
                    "statut_creation": row["statut_creation"],
                    "date_debut": row["date_debut"],
                    "date_fin": row["date_fin"],
                    "retour": tool_feedback,
                }
            )

    return [
        CollaborateurRetourOutilsResponse(**collaborator)
        for collaborator in collaborators.values()
    ]


@router.put(
    "/{collaborateur_id}/outils/{outil_dossier_id}",
    response_model=RetourCommentaireResponse,
)
def save_tool_feedback(
    collaborateur_id: UUID,
    outil_dossier_id: UUID,
    payload: RetourCommentaireRequest,
    user: CurrentUser,
    background_tasks: BackgroundTasks,
) -> RetourCommentaireResponse:
    try:
        with connect_application(_get_database_url(), row_factory=dict_row) as connection:
            with connection.transaction():
                _ensure_feedback_access(connection, user, collaborateur_id)
                ensure_parcours_open(connection,identification_id=collaborateur_id)
                assignment = connection.execute(
                    """
                    SELECT dio.id
                    FROM dossier_it_outils AS dio
                    JOIN dossiers_it AS d ON d.id = dio.dossier_id
                    WHERE dio.id = %s
                      AND d.collaborateur_id = %s
                      AND dio.actif = TRUE
                    FOR UPDATE OF dio
                    """,
                    (outil_dossier_id, collaborateur_id),
                ).fetchone()
                if assignment is None:
                    raise HTTPException(
                        status_code=status.HTTP_404_NOT_FOUND,
                        detail="Cet outil n’est pas associé à ce collaborateur.",
                    )

                row = connection.execute(
                    """
                    INSERT INTO retours_outils_it (
                        dossier_outil_id, statut, commentaire, updated_by
                    )
                    VALUES (%s, %s, %s, %s)
                    ON CONFLICT (dossier_outil_id) DO UPDATE SET
                        statut = EXCLUDED.statut,
                        commentaire = EXCLUDED.commentaire,
                        updated_by = EXCLUDED.updated_by,
                        updated_at = NOW()
                    RETURNING statut, commentaire, updated_at
                    """,
                    (
                        outil_dossier_id,
                        payload.statut,
                        payload.commentaire,
                        int(user["id"]),
                    ),
                ).fetchone()
    except HTTPException:
        raise
    except psycopg.Error as error:
        raise _database_error(error, "l’enregistrement du retour outil") from error
    if payload.statut == 'Ne fonctionne pas':
        background_tasks.add_task(_notify_feedback, collaborateur_id, int(user['id']))
    return RetourCommentaireResponse(**row)


@router.put(
    "/{collaborateur_id}/mail-connecteo",
    response_model=RetourCommentaireResponse,
)
def save_mail_feedback(
    collaborateur_id: UUID,
    payload: RetourCommentaireRequest,
    user: CurrentUser,
    background_tasks: BackgroundTasks,
) -> RetourCommentaireResponse:
    try:
        with connect_application(_get_database_url(), row_factory=dict_row) as connection:
            with connection.transaction():
                _ensure_feedback_access(connection, user, collaborateur_id)
                ensure_parcours_open(connection,identification_id=collaborateur_id)
                row = connection.execute(
                    """
                    INSERT INTO retours_mail_connecteo (
                        collaborateur_id, statut, commentaire, updated_by
                    )
                    VALUES (%s, %s, %s, %s)
                    ON CONFLICT (collaborateur_id) DO UPDATE SET
                        statut = EXCLUDED.statut,
                        commentaire = EXCLUDED.commentaire,
                        updated_by = EXCLUDED.updated_by,
                        updated_at = NOW()
                    RETURNING statut, commentaire, updated_at
                    """,
                    (
                        collaborateur_id,
                        payload.statut,
                        payload.commentaire,
                        int(user["id"]),
                    ),
                ).fetchone()
    except HTTPException:
        raise
    except psycopg.Error as error:
        raise _database_error(error, "l’enregistrement du retour e-mail") from error
    if payload.statut == 'Ne fonctionne pas':
        background_tasks.add_task(_notify_feedback, collaborateur_id, int(user['id']))
    return RetourCommentaireResponse(**row)
