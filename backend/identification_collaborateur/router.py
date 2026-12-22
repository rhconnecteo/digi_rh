import logging
import os
from uuid import UUID

import psycopg
from parcours_guard import ensure_parcours_open
from fastapi import BackgroundTasks, APIRouter, HTTPException, Query, Request, status
from psycopg.rows import dict_row

from auth import (
    CurrentUser,
    authorized_poles_for_user,
)
from database import connect_application, psycopg_connection_url
from workflow_notifications import notify_workflow
from identification_collaborateur.schemas import (
    CompteCollaborateurBatchRequest,
    CompteCollaborateurRequest,
    IdentificationCollaborateurLieResponse,
    IdentificationCollaborateurRequest,
    IdentificationCollaborateurResponse,
    RattachementCollaborateurBatchRequest,
    RattachementCollaborateurRequest,
)
from identification_collaborateur.xlsx_reader import read_xlsx_rows

logger = logging.getLogger(__name__)
router = APIRouter(
    prefix="/api/identification-collaborateur",
    tags=["Identification collaborateur"],
)

DATA_COLUMNS = tuple(IdentificationCollaborateurRequest.model_fields)
SELECT_COLUMNS = ", ".join(("id", *DATA_COLUMNS, "created_at", "updated_at"))
SELF_EDITABLE_COLUMNS = tuple(
    column
    for column in DATA_COLUMNS
    if column
    not in {
        "nom_fpr",
        "matricule_groupe",
        "matricule_cnto",
        "date_embauche",
        "statut",
        "login_yas_besoin",
        "mail_yas_besoin",
        "login_session",
        "login",
        "mail_yas",
        "mail_cnto",
    }
)


def _require_rh(user: dict[str, object]) -> None:
    if user["role"] not in {"rh", "hrbp"}:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Cette étape est réservée aux comptes RH et HRBP.",
        )


def _require_collaborator(user: dict[str, object]) -> None:
    if user["role"] != "collaborateur":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Cette fiche est réservée au compte Collaborateur.",
        )


def _my_profile_rows(connection, username: str) -> list[dict[str, object]]:
    profile_columns = ", ".join(
        f"ic.{column}"
        for column in ("id", *DATA_COLUMNS, "created_at", "updated_at")
    )
    return connection.execute(
        f"""
        SELECT {profile_columns}, cf.fonction
        FROM identification_collaborateur AS ic
        LEFT JOIN creation_fpr AS cf
          ON LOWER(BTRIM(cf.nom_fpr)) = LOWER(BTRIM(ic.nom_fpr))
        WHERE ic.login = %s
        ORDER BY ic.created_at DESC NULLS LAST
        LIMIT 2
        """,
        (username,),
    ).fetchall()


def _one_my_profile(
    connection,
    username: str,
) -> dict[str, object] | None:
    rows = _my_profile_rows(connection, username)
    if len(rows) > 1:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Plusieurs fiches correspondent au login de ce compte. Contactez le RH.",
        )
    return rows[0] if rows else None


def _get_database_url() -> str:
    database_url = os.getenv("DATABASE_URL")
    if not database_url:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="La variable DATABASE_URL n'est pas configurée.",
        )
    return psycopg_connection_url(database_url)


def _resolve_fpr_name(
    connection,
    user: dict[str, object],
    nom_fpr: str | None,
) -> str:
    allowed_poles = authorized_poles_for_user(user)
    if not nom_fpr or not nom_fpr.strip() or allowed_poles == []:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Aucune FPR ne correspond à ce nom.",
        )
    query = """
        SELECT nom_fpr
        FROM creation_fpr
        WHERE LOWER(BTRIM(nom_fpr)) = LOWER(%s)
    """
    parameters: list[object] = [nom_fpr.strip()]
    if allowed_poles is not None:
        query += " AND LOWER(BTRIM(pole)) = ANY(%s::text[])"
        parameters.append([pole.lower() for pole in allowed_poles])
    fprs = connection.execute(
        query + " ORDER BY nom_fpr ASC LIMIT 2",
        parameters,
    ).fetchall()
    if not fprs:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Aucune FPR ne correspond à ce nom.",
        )
    if len(fprs) > 1:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Plusieurs FPR portent ce nom ; le rattachement est ambigu.",
        )
    return fprs[0]["nom_fpr"]


def _validate_hire_date(connection, collaborator, fpr, hire_date):
    request = connection.execute("SELECT date_demande FROM creation_fpr WHERE LOWER(BTRIM(nom_fpr))=LOWER(%s) ORDER BY created_at DESC NULLS LAST LIMIT 1", (fpr,)).fetchone()
    label = collaborator.get("matricule_cnto") or str(collaborator["id"])
    if request and request["date_demande"] and hire_date < request["date_demande"]:
        raise HTTPException(422, f"{label} : la date d'embauche précède la demande FPR.")
    birth = connection.execute("SELECT date_naissance FROM identification_collaborateur WHERE id=%s", (collaborator["id"],)).fetchone()
    birth = birth["date_naissance"] if birth else None
    if birth and hire_date.year - birth.year - ((hire_date.month, hire_date.day) < (birth.month, birth.day)) < 18:
        raise HTTPException(422, f"{label} : le collaborateur doit avoir au moins 18 ans à l'embauche.")


def _ensure_fpr_access(connection, user: dict[str, object], nom_fpr: str | None) -> None:
    _resolve_fpr_name(connection, user, nom_fpr)


def _ensure_collaborator_access(
    connection,
    user: dict[str, object],
    collaborator: dict[str, object],
) -> None:
    nom_fpr = collaborator.get("nom_fpr")
    if user["role"] in {"admin", "rh", "hrbp", "hro"} and (
        not isinstance(nom_fpr, str) or not nom_fpr.strip()
    ):
        return
    _ensure_fpr_access(connection, user, nom_fpr)


@router.get("/liees", response_model=list[IdentificationCollaborateurLieResponse])
def list_linked_identifications(
    user: CurrentUser,
    nom_fpr: str | None = Query(default=None, min_length=1),
) -> list[IdentificationCollaborateurLieResponse]:
    try:
        with connect_application(_get_database_url(), row_factory=dict_row) as connection:
            pole_filter = authorized_poles_for_user(user)
            if nom_fpr:
                resolved_fpr_name = _resolve_fpr_name(connection, user, nom_fpr)
                fpr_join = """
                    LEFT JOIN creation_fpr AS cf
                      ON LOWER(BTRIM(cf.nom_fpr)) = LOWER(BTRIM(ic.nom_fpr))
                """
                parameters: list[object] = []
                if pole_filter is not None:
                    fpr_join += " AND LOWER(BTRIM(cf.pole)) = ANY(%s::text[])"
                    parameters.append([pole.lower() for pole in pole_filter])
                parameters.append(resolved_fpr_name)
                rows = connection.execute(
                    f"""
                    SELECT ic.id, ic.nom_fpr, ic.matricule_groupe, ic.matricule_cnto,
                           ic.date_embauche, ic.statut, ic.nom, ic.prenom,
                           cf.fonction, ic.login, ic.mail_cnto
                    FROM identification_collaborateur AS ic
                    {fpr_join}
                    WHERE LOWER(BTRIM(ic.nom_fpr)) = LOWER(%s)
                    ORDER BY ic.created_at DESC NULLS LAST, ic.nom ASC, ic.prenom ASC
                    """,
                    parameters,
                ).fetchall()
            elif pole_filter == []:
                rows = []
            else:
                fpr_join = """
                    JOIN LATERAL (
                        SELECT cf.fonction
                        FROM creation_fpr AS cf
                        WHERE LOWER(BTRIM(cf.nom_fpr)) = LOWER(BTRIM(ic.nom_fpr))
                """
                parameters = []
                if pole_filter is not None:
                    fpr_join += " AND LOWER(BTRIM(cf.pole)) = ANY(%s::text[])"
                    parameters.append([pole.lower() for pole in pole_filter])
                fpr_join += """
                        ORDER BY cf.created_at DESC NULLS LAST
                        LIMIT 1
                    ) AS cf ON TRUE
                """
                rows = connection.execute(
                    f"""
                    SELECT ic.id, ic.nom_fpr, ic.matricule_groupe, ic.matricule_cnto,
                           ic.date_embauche, ic.statut, ic.nom, ic.prenom,
                           cf.fonction, ic.login, ic.mail_cnto
                    FROM identification_collaborateur AS ic
                    {fpr_join}
                    WHERE NULLIF(BTRIM(ic.nom_fpr), '') IS NOT NULL
                    ORDER BY ic.created_at DESC NULLS LAST, ic.nom ASC, ic.prenom ASC
                    """,
                    parameters,
                ).fetchall()
    except HTTPException:
        raise
    except psycopg.OperationalError as error:
        logger.exception("PostgreSQL is unavailable while listing FPR-linked collaborators.")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="La base PostgreSQL est indisponible.",
        ) from error
    except psycopg.Error as error:
        logger.exception("PostgreSQL failed while listing FPR-linked collaborators.")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="La récupération des collaborateurs liés a échoué.",
        ) from error

    return [IdentificationCollaborateurLieResponse(**row) for row in rows]


@router.get("/export/xlsx")
def export_linked_xlsx(user: CurrentUser, nom_fpr: str | None = Query(default=None)):
    from io import BytesIO
    from openpyxl import Workbook
    from openpyxl.styles import Font, PatternFill
    from fastapi.responses import StreamingResponse
    _require_rh(user)
    poles = authorized_poles_for_user(user)
    with connect_application(_get_database_url(), row_factory=dict_row) as connection:
        columns = ", ".join("ic."+c for c in DATA_COLUMNS)
        params = []
        where = ["NULLIF(BTRIM(ic.nom_fpr), '') IS NOT NULL"]
        if nom_fpr:
            where.append("LOWER(BTRIM(ic.nom_fpr))=LOWER(%s)")
            params.append(_resolve_fpr_name(connection,user,nom_fpr))
        if poles is not None:
            where.append("LOWER(BTRIM(cf.pole))=ANY(%s::text[])")
            params.append([p.lower() for p in poles])
        rows = connection.execute(f"""SELECT {columns}, cf.fonction, cf.pole, cf.direction
            FROM identification_collaborateur ic JOIN LATERAL (
            SELECT fonction,pole,direction FROM creation_fpr
            WHERE LOWER(BTRIM(nom_fpr))=LOWER(BTRIM(ic.nom_fpr))
            ORDER BY created_at DESC NULLS LAST LIMIT 1) cf ON true
            WHERE {' AND '.join(where)} ORDER BY ic.nom,ic.prenom""",params).fetchall()
    wb=Workbook()
    ws=wb.active
    ws.title="Collaborateurs liés"
    keys=(*DATA_COLUMNS,"fonction","pole","direction")
    ws.append([{"matricule_cnto":"Matricule CONNECTEO","cnaps":"Numéro CNAPS","nom_fpr":"Référence FPR","cin":"Numéro CIN"}.get(k,k.replace("_"," ").capitalize()) for k in keys])
    for cell in ws[1]:
        cell.font=Font(bold=True,color="FFFFFF")
        cell.fill=PatternFill("solid",fgColor="0B7A5E")
    for row in rows:
        ws.append([row.get(k) for k in keys])
        for cell in ws[ws.max_row]:
            if isinstance(cell.value,str):
                cell.data_type="s"
    ws.freeze_panes="A2"
    ws.auto_filter.ref=ws.dimensions
    for col in ws.columns:
        ws.column_dimensions[col[0].column_letter].width=min(42,max(16,len(str(col[0].value))+3))
    out=BytesIO()
    wb.save(out)
    out.seek(0)
    return StreamingResponse(out,media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",headers={"Content-Disposition":'attachment; filename="collaborateurs_lies.xlsx"',"Cache-Control":"no-store"})


@router.get("", response_model=list[IdentificationCollaborateurResponse])
def list_identifications(
    user: CurrentUser,
    nom_fpr: str | None = Query(default=None, min_length=1),
) -> list[IdentificationCollaborateurResponse]:
    if user["role"] not in {"rh", "hrbp", "hro"}:
        raise HTTPException(403, "Accès réservé aux comptes RH, HRBP et HRO.")
    try:
        with connect_application(_get_database_url(), row_factory=dict_row) as connection:
            conditions = []
            parameters: list[object] = []
            if nom_fpr == "__non_rattache__":
                rows = connection.execute(
                    f"""
                    SELECT {SELECT_COLUMNS}
                    FROM identification_collaborateur
                    WHERE NULLIF(BTRIM(nom_fpr), '') IS NULL
                    ORDER BY created_at DESC NULLS LAST, nom ASC, prenom ASC
                    """
                ).fetchall()
            elif nom_fpr:
                resolved_fpr_name = _resolve_fpr_name(connection, user, nom_fpr)
                conditions.append("LOWER(BTRIM(nom_fpr)) = LOWER(%s)")
                parameters.append(resolved_fpr_name)
                rows = connection.execute(
                    f"""
                    SELECT {SELECT_COLUMNS}
                    FROM identification_collaborateur
                    WHERE {' AND '.join(conditions)}
                    ORDER BY created_at DESC NULLS LAST, nom ASC, prenom ASC
                    """,
                    parameters,
                ).fetchall()
            else:
                pole_filter = authorized_poles_for_user(user)
                where_clause = ""
                if pole_filter is not None:
                    if user["role"] in {"rh", "hrbp", "hro"}:
                        if pole_filter:
                            where_clause = """
                                WHERE NULLIF(BTRIM(identification_collaborateur.nom_fpr), '') IS NULL
                                   OR EXISTS (
                                      SELECT 1 FROM creation_fpr AS cf
                                      WHERE LOWER(BTRIM(cf.nom_fpr)) =
                                            LOWER(BTRIM(identification_collaborateur.nom_fpr))
                                        AND LOWER(BTRIM(cf.pole)) = ANY(%s::text[])
                                   )
                            """
                            parameters = [[pole.lower() for pole in pole_filter]]
                        else:
                            where_clause = (
                                "WHERE NULLIF(BTRIM(identification_collaborateur.nom_fpr), '') IS NULL"
                            )
                    elif not pole_filter:
                        where_clause = "WHERE FALSE"
                    else:
                        where_clause = """
                            WHERE nom_fpr IS NOT NULL
                              AND EXISTS (
                                  SELECT 1 FROM creation_fpr AS cf
                                  WHERE LOWER(BTRIM(cf.nom_fpr)) =
                                        LOWER(BTRIM(identification_collaborateur.nom_fpr))
                                    AND LOWER(BTRIM(cf.pole)) = ANY(%s::text[])
                              )
                        """
                        parameters = [[pole.lower() for pole in pole_filter]]
                rows = connection.execute(
                    f"""
                    SELECT {SELECT_COLUMNS}
                    FROM identification_collaborateur
                    {where_clause}
                    ORDER BY created_at DESC NULLS LAST, nom ASC, prenom ASC
                    """,
                    parameters,
                ).fetchall()
    except HTTPException:
        raise
    except psycopg.OperationalError as error:
        logger.exception("PostgreSQL is unavailable while listing collaborators.")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="La base PostgreSQL est indisponible.",
        ) from error
    except psycopg.Error as error:
        logger.exception("PostgreSQL failed while listing collaborators.")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="La récupération des collaborateurs a échoué.",
        ) from error

    return [IdentificationCollaborateurResponse(**row) for row in rows]


@router.get(
    "/me",
    response_model=IdentificationCollaborateurResponse | None,
)
def get_my_identification(
    user: CurrentUser,
) -> IdentificationCollaborateurResponse | None:
    try:
        with connect_application(_get_database_url(), row_factory=dict_row) as connection:
            row = _one_my_profile(connection, str(user["username"]))
    except HTTPException:
        raise
    except psycopg.OperationalError as error:
        logger.exception("PostgreSQL is unavailable while loading a collaborator profile.")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="La base PostgreSQL est indisponible.",
        ) from error
    except psycopg.Error as error:
        logger.exception("PostgreSQL failed while loading a collaborator profile.")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="La récupération de votre fiche a échoué.",
        ) from error
    return IdentificationCollaborateurResponse(**row) if row else None


@router.post(
    "/me",
    response_model=IdentificationCollaborateurResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_my_identification(
    payload: IdentificationCollaborateurRequest,
    user: CurrentUser,
) -> IdentificationCollaborateurResponse:
    _require_collaborator(user)
    username = str(user["username"])
    values = payload.model_dump()
    values.update(
        {
            "nom_fpr": None,
            "matricule_groupe": None,
            "date_embauche": None,
            "login": username,
            "mail_yas": None,
            "mail_cnto": None,
        }
    )
    try:
        with connect_application(_get_database_url(), row_factory=dict_row) as connection:
            with connection.transaction():
                connection.execute(
                    "SELECT pg_advisory_xact_lock(hashtextextended(%s, 0))",
                    (f"collaborator-profile:{username}",),
                )
                if _one_my_profile(connection, username):
                    raise HTTPException(
                        status_code=status.HTTP_409_CONFLICT,
                        detail="Votre fiche collaborateur existe déjà. Actualisez la page.",
                    )
                created = connection.execute(
                    f"""
                    INSERT INTO identification_collaborateur ({", ".join(DATA_COLUMNS)})
                    VALUES ({", ".join(["%s"] * len(DATA_COLUMNS))})
                    RETURNING {SELECT_COLUMNS}
                    """,
                    tuple(values[column] for column in DATA_COLUMNS),
                ).fetchone()
    except HTTPException:
        raise
    except psycopg.OperationalError as error:
        logger.exception("PostgreSQL is unavailable while creating a collaborator profile.")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="La base PostgreSQL est indisponible.",
        ) from error
    except psycopg.Error as error:
        logger.exception("PostgreSQL failed while creating a collaborator profile.")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="L'enregistrement de votre fiche a échoué.",
        ) from error
    if created is None:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Votre fiche n'a pas été retournée après son enregistrement.",
        )
    return IdentificationCollaborateurResponse(**created)


@router.put("/me", response_model=IdentificationCollaborateurResponse)
def update_my_identification(
    payload: IdentificationCollaborateurRequest,
    user: CurrentUser,
) -> IdentificationCollaborateurResponse:
    _require_collaborator(user)
    values = payload.model_dump()
    assignments = ", ".join(f"{column} = %s" for column in SELF_EDITABLE_COLUMNS)
    try:
        with connect_application(_get_database_url(), row_factory=dict_row) as connection:
            with connection.transaction():
                collaborator = _one_my_profile(connection, str(user["username"]))
                if collaborator is None:
                    raise HTTPException(
                        status_code=status.HTTP_404_NOT_FOUND,
                        detail="Votre fiche n'existe pas encore. Enregistrez-la d'abord.",
                    )
                updated = connection.execute(
                    f"""
                    UPDATE identification_collaborateur
                    SET {assignments}, updated_at = NOW()
                    WHERE id = %s
                    RETURNING {SELECT_COLUMNS}
                    """,
                    tuple(values[column] for column in SELF_EDITABLE_COLUMNS)
                    + (collaborator["id"],),
                ).fetchone()
    except HTTPException:
        raise
    except psycopg.OperationalError as error:
        logger.exception("PostgreSQL is unavailable while updating a collaborator profile.")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="La base PostgreSQL est indisponible.",
        ) from error
    except psycopg.Error as error:
        logger.exception("PostgreSQL failed while updating a collaborator profile.")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="La mise à jour de votre fiche a échoué.",
        ) from error
    if updated is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Votre fiche collaborateur est introuvable.",
        )
    return IdentificationCollaborateurResponse(**updated)


def _find_collaborator_by_matricule(
    connection,
    matricule: str,
    user: dict[str, object],
) -> dict:
    rows = connection.execute(
        f"SELECT {SELECT_COLUMNS} FROM identification_collaborateur WHERE UPPER(matricule_cnto) = %s LIMIT 2",
        (matricule.upper(),),
    ).fetchall()
    if not rows:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Aucun collaborateur ne correspond au matricule {matricule}.",
        )
    if len(rows) > 1:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Le matricule {matricule} correspond à plusieurs collaborateurs.",
        )
    _ensure_collaborator_access(connection, user, rows[0])
    return rows[0]


def _pole_requires_hro_login(pole: object) -> bool:
    return isinstance(pole, str) and pole.strip().upper() in {
        "YAS",
        "OPEN FIELD",
        "MVOLA",
    }


def _ensure_hiring_closed(connection, nom_fpr):
    from recrutement.router import ELIGIBLE_FPR
    row = connection.execute(
        f"""SELECT 1 FROM creation_fpr cf
        JOIN processus_recrutement pr ON pr.nom_fpr = cf.nom_fpr
        WHERE LOWER(BTRIM(cf.nom_fpr)) = LOWER(BTRIM(%s))
          AND ({ELIGIBLE_FPR})
          AND COALESCE(pr.annuler, FALSE) = FALSE
          AND LOWER(BTRIM(pr.phasing)) = 'embauche'
          AND pr.date_cloture IS NOT NULL
        LIMIT 1""", (nom_fpr,),
    ).fetchone()
    if not row:
        raise HTTPException(status_code=409, detail="Le recrutement doit être clôturé pour embauche avant le rattachement HRBP ou la création du compte HRO.")


def _hro_login_required(connection, nom_fpr: str | None) -> bool:
    if not nom_fpr or not nom_fpr.strip():
        return False
    poles = connection.execute(
        """
        SELECT pole
        FROM creation_fpr
        WHERE LOWER(BTRIM(nom_fpr)) = LOWER(BTRIM(%s))
        """,
        (nom_fpr,),
    ).fetchall()
    return any(_pole_requires_hro_login(row["pole"]) for row in poles)


@router.post("/import/xlsx")
async def import_xlsx(
    request: Request,
    user: CurrentUser,
) -> dict[str, list[list[str]]]:
    if user["role"] not in {"rh", "hrbp", "hro"}:
        raise HTTPException(403, "Accès réservé aux comptes RH, HRBP et HRO.")
    content_length = request.headers.get("content-length")
    if content_length:
        try:
            if int(content_length) > 10 * 1024 * 1024:
                raise HTTPException(
                    status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                    detail="Le fichier Excel dépasse la limite de 10 Mo.",
                )
        except ValueError:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="La taille du fichier Excel est invalide.",
            ) from None
    content = bytearray()
    async for chunk in request.stream():
        content.extend(chunk)
        if len(content) > 10 * 1024 * 1024:
            raise HTTPException(
                status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                detail="Le fichier Excel dépasse la limite de 10 Mo.",
            )
    try:
        rows = read_xlsx_rows(bytes(content))
    except ValueError as error:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(error),
        ) from error
    return {"rows": rows}


@router.put("/rattachement/batch", response_model=list[IdentificationCollaborateurResponse])
def update_rattachements_batch(
    payload: RattachementCollaborateurBatchRequest,
    user: CurrentUser,
) -> list[IdentificationCollaborateurResponse]:
    _require_rh(user)
    try:
        with connect_application(_get_database_url(), row_factory=dict_row) as connection:
            with connection.transaction():
                selected_fpr_name = (
                    _resolve_fpr_name(connection, user, payload.nom_fpr)
                    if payload.nom_fpr
                    else None
                )

                updated_rows = []
                for item in payload.collaborateurs:
                    collaborator = _find_collaborator_by_matricule(
                        connection,
                        item.matricule,
                        user,
                    )
                    current_fpr_name = collaborator.get("nom_fpr")
                    nom_fpr = (
                        _resolve_fpr_name(connection, user, current_fpr_name)
                        if isinstance(current_fpr_name, str) and current_fpr_name.strip()
                        else selected_fpr_name
                    )
                    if not nom_fpr:
                        raise HTTPException(
                            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                            detail=(
                                f"Sélectionnez une FPR pour le collaborateur "
                                f"{item.matricule}, qui n'est pas encore rattaché."
                            ),
                        )
                    _ensure_hiring_closed(connection, nom_fpr)
                    _validate_hire_date(connection, collaborator, nom_fpr, item.date_embauche)
                    updated = connection.execute(
                        f"""
                        UPDATE identification_collaborateur
                        SET nom_fpr = %s,
                            matricule_groupe = COALESCE(%s, matricule_groupe),
                            date_embauche = %s,
                            formation_necessaire = %s,
                            updated_at = NOW()
                        WHERE id = %s
                        RETURNING {SELECT_COLUMNS}
                        """,
                        (nom_fpr, item.matricule_groupe, item.date_embauche, item.formation_necessaire, collaborator["id"]),
                    ).fetchone()
                    updated_rows.append(updated)
    except HTTPException:
        raise
    except psycopg.OperationalError as error:
        logger.exception("PostgreSQL is unavailable while bulk assigning collaborators.")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="La base PostgreSQL est indisponible.",
        ) from error
    except psycopg.Error as error:
        logger.exception("PostgreSQL failed while bulk assigning collaborators.")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Le rattachement groupé des collaborateurs a échoué.",
        ) from error
    return [IdentificationCollaborateurResponse(**row) for row in updated_rows]


@router.put("/compte/batch", response_model=list[IdentificationCollaborateurResponse])
def update_comptes_batch(
    background_tasks: BackgroundTasks,
    payload: CompteCollaborateurBatchRequest,
    user: CurrentUser,
) -> list[IdentificationCollaborateurResponse]:
    if user["role"] not in {"rh", "hrbp", "hro"}:
        raise HTTPException(403, "Accès réservé aux comptes RH, HRBP et HRO.")
    mail_events = []
    try:
        with connect_application(_get_database_url(), row_factory=dict_row) as connection:
            with connection.transaction():
                updated_rows = []
                for item in payload.collaborateurs:
                    collaborator = _find_collaborator_by_matricule(
                        connection,
                        item.matricule,
                        user,
                    )
                    ensure_parcours_open(connection,identification_id=collaborator['id'])
                    _ensure_hiring_closed(connection, collaborator['nom_fpr'])
                    updated = connection.execute(
                        f"""
                        UPDATE identification_collaborateur
                        SET login_yas_besoin = COALESCE(%s, login_yas_besoin),
                            mail_yas_besoin = COALESCE(%s, mail_yas_besoin),
                            login_session = COALESCE(NULLIF(TRIM(login_session), ''), %s),
                            login = COALESCE(NULLIF(TRIM(login), ''), %s),
                            mail_yas = COALESCE(NULLIF(TRIM(mail_yas), ''), %s),
                            mail_cnto = COALESCE(NULLIF(TRIM(mail_cnto), ''), %s),
                            updated_at = NOW()
                        WHERE id = %s
                        RETURNING {SELECT_COLUMNS}
                        """,
                        (item.login_yas_besoin, item.mail_yas_besoin, item.login_session, item.login, item.mail_yas, item.mail_cnto, collaborator["id"]),
                    ).fetchone()
                    updated_rows.append(updated)
                    if updated['mail_cnto'] and not collaborator['mail_cnto']:
                        mail_events.append(updated)
    except HTTPException:
        raise
    except psycopg.OperationalError as error:
        logger.exception("PostgreSQL is unavailable while bulk updating collaborator accounts.")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="La base PostgreSQL est indisponible.",
        ) from error
    except psycopg.Error as error:
        logger.exception("PostgreSQL failed while bulk updating collaborator accounts.")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="La mise à jour groupée des comptes a échoué.",
        ) from error
    for row in mail_events:
        background_tasks.add_task(notify_workflow, _get_database_url(), 'mail', row['matricule_cnto'], row['nom_fpr'])
    return [IdentificationCollaborateurResponse(**row) for row in updated_rows]


@router.post(
    "",
    response_model=IdentificationCollaborateurResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_identification(
    payload: IdentificationCollaborateurRequest,
    user: CurrentUser,
) -> IdentificationCollaborateurResponse:
    _require_rh(user)
    try:
        with connect_application(_get_database_url(), row_factory=dict_row) as connection:
            with connection.transaction():
                values = payload.model_dump()
                if payload.nom_fpr:
                    values["nom_fpr"] = _resolve_fpr_name(
                        connection,
                        user,
                        payload.nom_fpr,
                    )
                values["mail_yas"] = None
                created = connection.execute(
                    f"""
                    INSERT INTO identification_collaborateur ({", ".join(DATA_COLUMNS)})
                    VALUES ({", ".join(["%s"] * len(DATA_COLUMNS))})
                    RETURNING {SELECT_COLUMNS}
                    """,
                    tuple(values[column] for column in DATA_COLUMNS),
                ).fetchone()
    except HTTPException:
        raise
    except psycopg.OperationalError as error:
        logger.exception("PostgreSQL is unavailable while creating a collaborator.")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="La base PostgreSQL est indisponible.",
        ) from error
    except psycopg.Error as error:
        logger.exception("PostgreSQL failed while creating a collaborator.")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="L'enregistrement du collaborateur a échoué.",
        ) from error

    if created is None:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Le collaborateur n'a pas été retourné après son enregistrement.",
        )
    return IdentificationCollaborateurResponse(**created)


@router.put("/{collaborateur_id}/rattachement", response_model=IdentificationCollaborateurResponse)
def update_rattachement(
    collaborateur_id: UUID,
    payload: RattachementCollaborateurRequest,
    user: CurrentUser,
) -> IdentificationCollaborateurResponse:
    _require_rh(user)
    try:
        with connect_application(_get_database_url(), row_factory=dict_row) as connection:
            with connection.transaction():
                collaborator = connection.execute(
                    """
                    SELECT nom_fpr
                    FROM identification_collaborateur
                    WHERE id = %s
                    FOR UPDATE
                    """,
                    (collaborateur_id,),
                ).fetchone()
                if collaborator is None:
                    raise HTTPException(
                        status_code=status.HTTP_404_NOT_FOUND,
                        detail="Collaborateur introuvable.",
                    )
                _ensure_collaborator_access(connection, user, collaborator)
                existing_fpr_name = collaborator.get("nom_fpr")
                if (
                    isinstance(existing_fpr_name, str)
                    and existing_fpr_name.strip()
                    and _resolve_fpr_name(connection, user, existing_fpr_name)
                    != _resolve_fpr_name(connection, user, payload.nom_fpr)
                ):
                    raise HTTPException(
                        status_code=status.HTTP_409_CONFLICT,
                        detail=(
                            "Ce collaborateur a déjà une FPR. "
                            "Son rattachement ne peut pas être remplacé."
                        ),
                    )

                resolved_fpr_name = _resolve_fpr_name(connection, user, payload.nom_fpr)
                _ensure_hiring_closed(connection, resolved_fpr_name)
                _validate_hire_date(connection, collaborator, resolved_fpr_name, payload.date_embauche)
                updated = connection.execute(
                    f"""
                    UPDATE identification_collaborateur
                    SET nom_fpr = %s,
                        matricule_groupe = %s,
                        date_embauche = %s,
                        formation_necessaire = %s,
                        updated_at = NOW()
                    WHERE id = %s
                    RETURNING {SELECT_COLUMNS}
                    """,
                    (
                        resolved_fpr_name,
                        payload.matricule_groupe,
                        payload.date_embauche,
                        payload.formation_necessaire,
                        collaborateur_id,
                    ),
                ).fetchone()
    except HTTPException:
        raise
    except psycopg.OperationalError as error:
        logger.exception("PostgreSQL is unavailable while updating collaborator FPR.")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="La base PostgreSQL est indisponible.",
        ) from error
    except psycopg.Error as error:
        logger.exception("PostgreSQL failed while updating collaborator FPR.")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Le rattachement du collaborateur a échoué.",
        ) from error
    return IdentificationCollaborateurResponse(**updated)


@router.put("/{collaborateur_id}/compte", response_model=IdentificationCollaborateurResponse)
def update_compte(
    background_tasks: BackgroundTasks,
    collaborateur_id: UUID,
    payload: CompteCollaborateurRequest,
    user: CurrentUser,
) -> IdentificationCollaborateurResponse:
    if user["role"] not in {"rh", "hrbp", "hro"}:
        raise HTTPException(403, "Accès réservé aux comptes RH, HRBP et HRO.")
    try:
        with connect_application(_get_database_url(), row_factory=dict_row) as connection:
            with connection.transaction():
                collaborator = connection.execute(
                    """
                    SELECT nom_fpr, login, mail_cnto
                    FROM identification_collaborateur
                    WHERE id = %s
                    FOR UPDATE
                    """,
                    (collaborateur_id,),
                ).fetchone()
                if collaborator is None:
                    raise HTTPException(
                        status_code=status.HTTP_404_NOT_FOUND,
                        detail="Collaborateur introuvable.",
                    )
                _ensure_collaborator_access(connection, user, collaborator)
                ensure_parcours_open(connection,identification_id=collaborateur_id)
                _ensure_hiring_closed(connection, collaborator['nom_fpr'])
                updated = connection.execute(
                    f"""
                    UPDATE identification_collaborateur
                    SET login_yas_besoin = COALESCE(%s, login_yas_besoin),
                        mail_yas_besoin = COALESCE(%s, mail_yas_besoin),
                        login_session = COALESCE(%s, login_session),
                        login = COALESCE(%s, login),
                        mail_yas = COALESCE(%s, mail_yas),
                        mail_cnto = COALESCE(%s, mail_cnto),
                        updated_at = NOW()
                    WHERE id = %s
                    RETURNING {SELECT_COLUMNS}
                    """,
                    (
                        payload.login_yas_besoin,
                        payload.mail_yas_besoin,
                        payload.login_session,
                        payload.login,
                        payload.mail_yas,
                        payload.mail_cnto,
                        collaborateur_id,
                    ),
                ).fetchone()
    except HTTPException:
        raise
    except psycopg.OperationalError as error:
        logger.exception("PostgreSQL is unavailable while updating collaborator account.")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="La base PostgreSQL est indisponible.",
        ) from error
    except psycopg.Error as error:
        logger.exception("PostgreSQL failed while updating collaborator account.")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="La mise à jour du compte collaborateur a échoué.",
        ) from error

    if updated is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Collaborateur introuvable.",
        )
    if updated['mail_cnto'] and not collaborator['mail_cnto']:
        background_tasks.add_task(notify_workflow, _get_database_url(), 'mail', updated['matricule_cnto'], updated['nom_fpr'])
    return IdentificationCollaborateurResponse(**updated)
