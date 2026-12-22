"""Journal des opérations HTTP, consultable exclusivement par les administrateurs."""
import logging
import os
import time
from uuid import uuid4

import psycopg
from psycopg.rows import dict_row
from fastapi import APIRouter, HTTPException, Request
from starlette.concurrency import run_in_threadpool

from auth import CurrentUser, get_current_user
from database import connect_application, psycopg_connection_url

router = APIRouter(prefix="/api/audit", tags=["Audit"])
logger = logging.getLogger(__name__)


def connect():
    return connect_application(psycopg_connection_url(os.environ["DATABASE_URL"]), row_factory=dict_row)


def ensure_audit_schema():
    with connect() as db:
        db.execute("""
            CREATE TABLE IF NOT EXISTS mouvement_plus.evenements (
                id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
                date_evenement timestamptz NOT NULL DEFAULT now(),
                requete_id uuid NOT NULL,
                utilisateur_id text,
                utilisateur text,
                role text,
                methode text NOT NULL,
                route text NOT NULL,
                statut_http integer NOT NULL,
                duree_ms integer NOT NULL
            )
        """)
        db.execute("ALTER TABLE mouvement_plus.evenements ADD COLUMN IF NOT EXISTS cible text")
        db.execute("CREATE INDEX IF NOT EXISTS audit_evenements_date_idx ON mouvement_plus.evenements (date_evenement DESC)")


def record_event(actor, method, route, status, elapsed, cible=None):
    with connect() as db:
        db.execute("""
            INSERT INTO mouvement_plus.evenements
            (requete_id, utilisateur_id, utilisateur, role, methode, route, statut_http, duree_ms, cible)
            VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s)
        """, (uuid4(), str(actor["id"]) if actor else None,
              actor.get("display_name") if actor else None,
              actor.get("role") if actor else None, method, route, status, elapsed, cible))


async def audit_middleware(request: Request, call_next):
    if request.method not in {"GET", "POST", "PUT", "PATCH", "DELETE"} or not request.url.path.startswith("/api/"):
        return await call_next(request)
    if request.method == "GET" and (request.url.path.startswith("/api/audit/") or request.url.path == "/api/auth/me" or request.url.path.startswith("/api/notifications")):
        return await call_next(request)
    actor = None
    try:
        actor = await run_in_threadpool(get_current_user, request)
    except HTTPException:
        pass
    except Exception:
        logger.exception("Impossible d’identifier l’auteur de la requête")
    started = time.monotonic()
    status = 500
    try:
        response = await call_next(request)
        status = response.status_code
        return response
    finally:
        route = getattr(request.scope.get("route"), "path", None) or "/api/inconnue"
        params = request.path_params
        # Ne jamais enregistrer le corps, les mots de passe ou les données médicales.
        cible = " · ".join(str(params[k])[:120] for k in ("organisme","identifiant","collaborateur_id","fpr_id","user_id","beneficiaire","signature_role") if k in params) or None
        try:
            await run_in_threadpool(record_event, actor, request.method, route, status,
                                    int((time.monotonic() - started) * 1000), cible)
        except Exception:
            logger.exception("Impossible d'enregistrer un événement d'audit")


@router.get("/evenements")
def list_events(user: CurrentUser, limit: int = 100, offset: int = 0, include_total: bool = False):
    if user["role"] != "admin":
        raise HTTPException(status_code=403, detail="Accès réservé à l'administrateur.")
    if not 1 <= limit <= 500 or offset < 0:
        raise HTTPException(status_code=422, detail="Pagination invalide.")
    with connect() as db:
        if include_total:
            # Both the page and total must reflect the same PostgreSQL snapshot.
            db.execute("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY")
        rows = db.execute("""
            SELECT * FROM mouvement_plus.evenements ORDER BY date_evenement DESC, id DESC
            LIMIT %s OFFSET %s
        """, (limit, offset)).fetchall()
        if include_total:
            total = db.execute("SELECT COUNT(*) AS total FROM mouvement_plus.evenements").fetchone()["total"]
            return {"items": rows, "total": total}
        return rows
