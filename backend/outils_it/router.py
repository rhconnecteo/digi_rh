import logging
import os
from datetime import date, timedelta
from uuid import UUID

import psycopg
from parcours_guard import ensure_parcours_open
from fastapi import BackgroundTasks, APIRouter, HTTPException, status
from psycopg.rows import dict_row

from auth import CurrentUser
from database import psycopg_connection_url
from workflow_notifications import notify_workflow
from outils_it.schemas import (
    CollaborateurOutilsITResponse,
    DossierOutilsSaveRequest,
    OutilCatalogCreate,
    OutilCatalogResponse,
    OutilCatalogUpdate,
)

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/outils-it", tags=["Création Outils"])


def _tool_deadline(hire_date: date | None) -> date | None:
    if hire_date is None:
        return None
    deadline = hire_date
    remaining = 15
    while remaining:
        deadline += timedelta(days=1)
        if deadline.weekday() < 5:
            remaining -= 1
    return deadline


def _get_database_url() -> str:
    database_url = os.getenv("DATABASE_URL")
    if not database_url:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="La variable DATABASE_URL n'est pas configurée.",
        )
    return psycopg_connection_url(database_url)


def _require_it(user: dict[str, object]) -> None:
    if user.get("role") not in {"it", "admin"}:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Seuls les comptes IT et administrateur peuvent accéder à cet espace.",
        )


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


@router.get("", response_model=list[CollaborateurOutilsITResponse])
def list_it_collaborators(user: CurrentUser) -> list[CollaborateurOutilsITResponse]:
    _require_it(user)
    try:
        with psycopg.connect(_get_database_url(), row_factory=dict_row) as connection:
            rows = connection.execute(
                """
                SELECT
                    ic.id AS collaborateur_id,
                    EXISTS (SELECT 1 FROM public.visites_nouvelles_embauches v WHERE v.identification_id=ic.id AND v.resultat='Inapte') AS inapte,
                    ic.matricule_cnto AS matricule,
                    ic.nom,
                    ic.prenom,
                    cf.fonction,
                    cf.pole,
                    ic.date_embauche,
                    ic.login,
                    ic.mail_cnto,
                    d.id AS dossier_id,
                    d.date_creation,
                    d.date_deadline,
                    d.ne_pas_creer_outils,
                    d.date_fin AS dossier_date_fin,
                    d.updated_at AS dossier_updated_at,
                    dio.id AS dossier_outil_id,
                    dio.outil_id,
                    cio.nom AS outil_nom,
                    dio.ticket,
                    dio.statut AS outil_statut,
                    dio.date_debut,
                    dio.date_fin AS outil_date_fin
                FROM identification_collaborateur AS ic
                LEFT JOIN LATERAL (
                    SELECT cf.fonction, cf.pole
                    FROM creation_fpr AS cf
                    WHERE ic.nom_fpr IS NOT NULL
                      AND LOWER(BTRIM(cf.nom_fpr)) = LOWER(BTRIM(ic.nom_fpr))
                    ORDER BY cf.created_at DESC NULLS LAST
                    LIMIT 1
                ) AS cf ON TRUE
                LEFT JOIN dossiers_it AS d
                    ON d.collaborateur_id = ic.id
                LEFT JOIN dossier_it_outils AS dio
                    ON dio.dossier_id = d.id AND dio.actif = TRUE
                LEFT JOIN catalogue_outils_it AS cio
                    ON cio.id = dio.outil_id
                ORDER BY ic.nom ASC, ic.prenom ASC, cio.nom ASC
                """
            ).fetchall()
    except HTTPException:
        raise
    except psycopg.Error as error:
        raise _database_error(error, "la récupération des dossiers IT") from error

    collaborators: dict[UUID, dict[str, object]] = {}
    for row in rows:
        collaborator_id = row["collaborateur_id"]
        collaborator = collaborators.get(collaborator_id)
        if collaborator is None:
            collaborator = {
                "id": collaborator_id,
                "inapte": row["inapte"],
                "matricule": row["matricule"],
                "nom": row["nom"],
                "prenom": row["prenom"],
                "fonction": row["fonction"],
                "pole": row["pole"],
                "date_embauche": row["date_embauche"],
                "login": row["login"],
                "mail_cnto": row["mail_cnto"],
                "dossier": None,
            }
            collaborators[collaborator_id] = collaborator

        if row["dossier_id"] is None:
            continue

        dossier = collaborator["dossier"]
        if dossier is None:
            dossier = {
                "id": row["dossier_id"],
                "date_creation": row["date_creation"],
                "date_deadline": row["date_deadline"],
                "ne_pas_creer_outils": row["ne_pas_creer_outils"],
                "date_fin": row["dossier_date_fin"],
                "etat": "En cours",
                "statut_suivi": "En cours",
                "outils": [],
                "updated_at": row["dossier_updated_at"],
            }
            collaborator["dossier"] = dossier

        if row["dossier_outil_id"] is not None:
            dossier["outils"].append(
                {
                    "id": row["dossier_outil_id"],
                    "outil_id": row["outil_id"],
                    "nom": row["outil_nom"],
                    "ticket": row["ticket"],
                    "statut": row["outil_statut"],
                    "date_debut": row["date_debut"],
                    "date_fin": row["outil_date_fin"],
                }
            )

    for collaborator in collaborators.values():
        dossier = collaborator["dossier"]
        if dossier is None:
            continue
        tools = dossier["outils"]
        is_complete = dossier["ne_pas_creer_outils"] or (
            bool(tools) and all(tool["statut"] == "Terminé" for tool in tools)
        )
        dossier["etat"] = "Terminé" if is_complete else "En cours"
        deadline = _tool_deadline(collaborator["date_embauche"])
        dossier["date_deadline"] = deadline
        finished_at = dossier["date_fin"]
        if is_complete and deadline and finished_at:
            dossier["statut_suivi"] = (
                "Respecté" if finished_at <= deadline else "Non respecté"
            )

        elif not is_complete and deadline and date.today() > deadline:
            dossier["statut_suivi"] = "Non respecté"

    return [
        CollaborateurOutilsITResponse(**collaborator)
        for collaborator in collaborators.values()
    ]


@router.get("/catalogue", response_model=list[OutilCatalogResponse])
def list_tool_catalog(user: CurrentUser) -> list[OutilCatalogResponse]:
    _require_it(user)
    try:
        with psycopg.connect(_get_database_url(), row_factory=dict_row) as connection:
            rows = connection.execute(
                """
                SELECT id, nom, actif
                FROM catalogue_outils_it
                ORDER BY LOWER(nom), nom
                """
            ).fetchall()
    except HTTPException:
        raise
    except psycopg.Error as error:
        raise _database_error(error, "la récupération du catalogue") from error
    return [OutilCatalogResponse(**row) for row in rows]


@router.post(
    "/catalogue",
    response_model=OutilCatalogResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_catalog_tool(
    payload: OutilCatalogCreate,
    user: CurrentUser,
) -> OutilCatalogResponse:
    _require_it(user)
    try:
        with psycopg.connect(_get_database_url(), row_factory=dict_row) as connection:
            row = connection.execute(
                """
                INSERT INTO catalogue_outils_it (nom)
                VALUES (%s)
                RETURNING id, nom, actif
                """,
                (payload.nom,),
            ).fetchone()
    except HTTPException:
        raise
    except psycopg.errors.UniqueViolation as error:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Cet outil existe déjà dans le catalogue.",
        ) from error
    except psycopg.Error as error:
        raise _database_error(error, "l’ajout de l’outil") from error
    return OutilCatalogResponse(**row)


@router.patch(
    "/catalogue/{outil_id}",
    response_model=OutilCatalogResponse,
)
def update_catalog_tool(
    outil_id: int,
    payload: OutilCatalogUpdate,
    user: CurrentUser,
) -> OutilCatalogResponse:
    _require_it(user)
    try:
        with psycopg.connect(_get_database_url(), row_factory=dict_row) as connection:
            row = connection.execute(
                """
                UPDATE catalogue_outils_it
                SET nom = COALESCE(%s, nom),
                    actif = COALESCE(%s, actif),
                    updated_at = NOW()
                WHERE id = %s
                RETURNING id, nom, actif
                """,
                (payload.nom, payload.actif, outil_id),
            ).fetchone()
    except HTTPException:
        raise
    except psycopg.errors.UniqueViolation as error:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Un outil portant ce nom existe déjà dans le catalogue.",
        ) from error
    except psycopg.Error as error:
        raise _database_error(error, "la mise à jour de l’outil") from error
    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Cet outil est introuvable.",
        )
    return OutilCatalogResponse(**row)


@router.delete(
    "/catalogue/{outil_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
def delete_catalog_tool(
    outil_id: int,
    user: CurrentUser,
) -> None:
    _require_it(user)
    try:
        with psycopg.connect(_get_database_url(), row_factory=dict_row) as connection:
            row = connection.execute(
                """
                DELETE FROM catalogue_outils_it
                WHERE id = %s
                RETURNING id
                """,
                (outil_id,),
            ).fetchone()
    except psycopg.errors.ForeignKeyViolation as error:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=(
                "Cet outil est déjà utilisé dans un dossier IT. "
                "Désactivez-le pour le retirer des nouveaux dossiers sans perdre l’historique."
            ),
        ) from error
    except HTTPException:
        raise
    except psycopg.Error as error:
        raise _database_error(error, "la suppression de l’outil") from error
    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Cet outil est introuvable.",
        )


@router.put("/collaborateurs/{collaborateur_id}", status_code=status.HTTP_204_NO_CONTENT)
def save_it_case(
    background_tasks: BackgroundTasks,
    collaborateur_id: UUID,
    payload: DossierOutilsSaveRequest,
    user: CurrentUser,
) -> None:
    _require_it(user)
    user_id = int(user["id"])
    tools = [] if payload.ne_pas_creer_outils else payload.outils
    completed_dates: list[date] = []
    for tool in tools:
        if tool.statut == "Terminé":
            completed_dates.append(tool.date_fin or date.today())

    if payload.ne_pas_creer_outils:
        dossier_date_fin = date.today()
    elif tools and len(completed_dates) == len(tools):
        dossier_date_fin = max(completed_dates)
    else:
        dossier_date_fin = None

    try:
        with psycopg.connect(_get_database_url(), row_factory=dict_row) as connection:
            with connection.transaction():
                collaborator = connection.execute(
                    """
                    SELECT id, matricule_cnto, date_embauche, nom_fpr
                    FROM identification_collaborateur
                    WHERE id = %s
                    FOR UPDATE
                    """,
                    (collaborateur_id,),
                ).fetchone()
                if collaborator is None:
                    raise HTTPException(
                        status_code=status.HTTP_404_NOT_FOUND,
                        detail="Ce collaborateur est introuvable.",
                    )

                ensure_parcours_open(connection,identification_id=collaborateur_id)
                previous = connection.execute('SELECT date_fin, ne_pas_creer_outils FROM dossiers_it WHERE collaborateur_id = %s', (collaborateur_id,)).fetchone()
                dossier_id = connection.execute(
                    """
                    INSERT INTO dossiers_it (
                        collaborateur_id, matricule, date_creation, date_deadline,
                        ne_pas_creer_outils, date_fin, created_by, updated_by
                    )
                    VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
                    ON CONFLICT (collaborateur_id) DO UPDATE SET
                        matricule = EXCLUDED.matricule,
                        date_creation = EXCLUDED.date_creation,
                        date_deadline = EXCLUDED.date_deadline,
                        ne_pas_creer_outils = EXCLUDED.ne_pas_creer_outils,
                        date_fin = EXCLUDED.date_fin,
                        updated_by = EXCLUDED.updated_by,
                        updated_at = NOW()
                    RETURNING id
                    """,
                    (
                        collaborateur_id,
                        collaborator["matricule_cnto"],
                        payload.date_creation,
                        _tool_deadline(collaborator["date_embauche"]),
                        payload.ne_pas_creer_outils,
                        dossier_date_fin,
                        user_id,
                        user_id,
                    ),
                ).fetchone()["id"]

                requested_tool_ids = [tool.outil_id for tool in tools]
                completed = connection.execute("SELECT outil_id FROM dossier_it_outils WHERE dossier_id=%s AND actif=TRUE AND statut=%s",(dossier_id,"Terminé")).fetchall()
                if completed and (payload.ne_pas_creer_outils or any(t["outil_id"] not in requested_tool_ids for t in completed)):
                    raise HTTPException(409,"Un outil terminé ne peut pas être retiré.")
                if requested_tool_ids:
                    valid_tools = connection.execute(
                        """
                        SELECT id
                        FROM catalogue_outils_it
                        WHERE id = ANY(%s)
                          AND (
                              actif = TRUE OR id IN (
                                  SELECT outil_id
                                  FROM dossier_it_outils
                                  WHERE dossier_id = %s
                              )
                          )
                        """,
                        (requested_tool_ids, dossier_id),
                    ).fetchall()
                    if len(valid_tools) != len(requested_tool_ids):
                        raise HTTPException(
                            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                            detail="Un outil sélectionné est introuvable ou désactivé.",
                        )

                if not payload.ne_pas_creer_outils:
                    connection.execute(
                        """
                        UPDATE dossier_it_outils
                        SET actif = FALSE, updated_at = NOW()
                        WHERE dossier_id = %s AND actif = TRUE
                        """,
                        (dossier_id,),
                    )
                    for tool in tools:
                        date_fin = (
                            (tool.date_fin or date.today())
                            if tool.statut == "Terminé"
                            else None
                        )
                        connection.execute(
                            """
                            INSERT INTO dossier_it_outils (
                                dossier_id, outil_id, ticket, statut,
                                date_debut, date_fin, actif
                            )
                            VALUES (%s, %s, %s, %s, %s, %s, TRUE)
                            ON CONFLICT (dossier_id, outil_id) DO UPDATE SET
                                ticket = EXCLUDED.ticket,
                                statut = EXCLUDED.statut,
                                date_debut = EXCLUDED.date_debut,
                                date_fin = EXCLUDED.date_fin,
                                actif = TRUE,
                                updated_at = NOW()
                            """,
                            (
                                dossier_id,
                                tool.outil_id,
                                tool.ticket,
                                tool.statut,
                                tool.date_debut,
                                date_fin,
                            ),
                        )
    except HTTPException:
        raise
    except psycopg.Error as error:
        raise _database_error(error, "l’enregistrement du dossier IT") from error

    if tools and dossier_date_fin and (not previous or not previous['date_fin'] or previous['ne_pas_creer_outils']):
        background_tasks.add_task(notify_workflow, _get_database_url(), 'tools', collaborator['matricule_cnto'], collaborator['nom_fpr'])
