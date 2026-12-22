from contextlib import asynccontextmanager
import os
import asyncio
from contextlib import suppress
from period_reminders import reminder_loop
from pathlib import Path

import psycopg
from dotenv import load_dotenv
from fastapi import Depends, FastAPI
from fastapi.openapi.docs import get_redoc_html, get_swagger_ui_html
from fastapi.responses import JSONResponse

from rh_mouvements import router as rh_mouvements_router, ensure_schema as ensure_rh_mouvements_schema
from audit import ensure_audit_schema, audit_middleware, router as audit_router
from auth import ensure_auth_schema
from auth import get_current_user
from auth import require_fpr_workspace_role
from auth import router as auth_router
from creation_fpr.migrations import ensure_creation_fpr_schema
from creation_fpr.router import router as creation_fpr_router
from database import psycopg_connection_url
from schema_migration import migrate_application_schema
from docs_auth import verify_docs_credentials
from identification_collaborateur.router import router as identification_collaborateur_router
from identification_collaborateur.migrations import ensure_identification_collaborateur_schema
from outils_it.migrations import ensure_it_tools_schema
from outils_it.router import router as outils_it_router
from outils_it.feedback_router import router as test_outils_router
from recrutement.migrations import ensure_recruitment_schema
from recrutement.router import router as recrutement_router

load_dotenv(Path(__file__).resolve().parent / ".env")


@asynccontextmanager
async def lifespan(_app: FastAPI):
    database_url = os.getenv("DATABASE_URL")
    if not database_url:
        raise RuntimeError("La variable DATABASE_URL n'est pas configurée.")

    # Move tables before module migrations can create empty replacements.
    migrate_application_schema(database_url)

    try:
        ensure_auth_schema(database_url)
    except psycopg.Error as error:
        raise RuntimeError(
            "La migration de utilisateurs a échoué. Vérifiez la connexion et les "
            f"droits PostgreSQL. Détail PostgreSQL : {error}"
        ) from error

    try:
        ensure_creation_fpr_schema(psycopg_connection_url(database_url))
    except psycopg.Error as error:
        raise RuntimeError(
            "La migration de creation_fpr a échoué. "
            "Vérifiez que l'utilisateur PostgreSQL peut modifier son schéma. "
            f"Détail PostgreSQL : {error}"
        ) from error

    try:
        ensure_recruitment_schema(psycopg_connection_url(database_url))
    except psycopg.Error as error:
        raise RuntimeError(
            "La migration de processus_recrutement a échoué. "
            "Vérifiez que la table existe et que l'utilisateur PostgreSQL "
            f"peut modifier son schéma. Détail PostgreSQL : {error}"
        ) from error

    try:
        ensure_identification_collaborateur_schema(
            psycopg_connection_url(database_url)
        )
    except psycopg.Error as error:
        raise RuntimeError(
            "La migration de identification_collaborateur a échoué. "
            "Vérifiez que la table existe et que l'utilisateur PostgreSQL "
            f"peut modifier son schéma. Détail PostgreSQL : {error}"
        ) from error

    try:
        ensure_it_tools_schema(psycopg_connection_url(database_url))
    except psycopg.Error as error:
        raise RuntimeError(
            "La migration de l'espace Création Outils a échoué. "
            "Vérifiez les droits PostgreSQL et la présence des tables "
            f"collaborateur et utilisateur. Détail PostgreSQL : {error}"
        ) from error

    ensure_rh_mouvements_schema()
    ensure_audit_schema()
    reminder_task = asyncio.create_task(reminder_loop(database_url))
    try:
        yield
    finally:
        reminder_task.cancel()
        with suppress(asyncio.CancelledError):
            await reminder_task


app = FastAPI(
    title="FPR API",
    lifespan=lifespan,
    docs_url=None,
    redoc_url=None,
    openapi_url=None,
)
app.include_router(
    creation_fpr_router,
    dependencies=[Depends(require_fpr_workspace_role)],
)
app.include_router(auth_router)
app.include_router(audit_router)
app.middleware("http")(audit_middleware)
app.include_router(rh_mouvements_router)
app.include_router(
    recrutement_router,
    dependencies=[
        Depends(get_current_user),
        Depends(require_fpr_workspace_role),
    ],
)
app.include_router(
    identification_collaborateur_router,
    dependencies=[Depends(get_current_user)],
)
app.include_router(
    outils_it_router,
    dependencies=[Depends(get_current_user)],
)
app.include_router(
    test_outils_router,
    dependencies=[Depends(get_current_user)],
)


@app.get("/openapi.json", include_in_schema=False)
def openapi_documentation(
    _credentials: None = Depends(verify_docs_credentials),
) -> JSONResponse:
    return JSONResponse(app.openapi())


@app.get("/docs", include_in_schema=False)
def swagger_documentation(
    _credentials: None = Depends(verify_docs_credentials),
):
    return get_swagger_ui_html(
        openapi_url="/openapi.json",
        title=f"{app.title} - Swagger UI",
    )


@app.get("/redoc", include_in_schema=False)
def redoc_documentation(
    _credentials: None = Depends(verify_docs_credentials),
):
    return get_redoc_html(
        openapi_url="/openapi.json",
        title=f"{app.title} - ReDoc",
    )
