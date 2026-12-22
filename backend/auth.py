import base64
import binascii
import hashlib
import hmac
import json
import os
import re
import secrets
import time
import unicodedata
from typing import Annotated, Literal
from urllib.parse import urlsplit, urlunsplit

import psycopg
from fastapi import BackgroundTasks, APIRouter, Depends, HTTPException, Request, Response, status
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator
from psycopg.rows import dict_row

from database import connect_application, psycopg_connection_url


router = APIRouter(prefix="/api/auth", tags=["Authentification"])
SESSION_COOKIE = "fpr_session"
SESSION_DURATION_SECONDS = 8 * 60 * 60
FprRole = Literal[
    "demandeur",
    "rh",
    "hrbp",
    "hro",
    "dirop",
    "dg",
    "finance",
    "collaborateur",
    "it",
    "manager",
    "formateur",
    "hse",
]
AUTHORIZED_POLES = (
    "SUPPORT",
    "MVOLA",
    "YAS",
    "TERSEA",
    "COMETE",
    "COMEX",
    "OPEN FIELD",
)


def _session_cookie_name(request: Request) -> str:
    instance = request.headers.get("x-fpr-instance")
    if not instance:
        origin = request.headers.get("origin") or request.headers.get("referer")
        if origin:
            parsed_origin = urlsplit(origin)
            if parsed_origin.scheme and parsed_origin.netloc:
                instance = urlunsplit(
                    (parsed_origin.scheme.lower(), parsed_origin.netloc.lower(), "", "", "")
                )
    instance = instance or os.getenv("FPR_SESSION_INSTANCE", "default")
    suffix = hashlib.sha256(instance.encode("utf-8")).hexdigest()[:16]
    return f"{SESSION_COOKIE}_{suffix}"


def _session_secret() -> bytes:
    secret = os.getenv("FPR_SESSION_SECRET", "")
    if len(secret.encode("utf-8")) < 32:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="FPR_SESSION_SECRET doit contenir au moins 32 caractères.",
        )
    return secret.encode("utf-8")


def _database_url() -> str:
    database_url = os.getenv("DATABASE_URL")
    if not database_url:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="La variable DATABASE_URL n'est pas configurée.",
        )
    return psycopg_connection_url(database_url)


def _hash_password(password: str, salt: bytes | None = None) -> str:
    salt = salt or secrets.token_bytes(16)
    password_hash = hashlib.pbkdf2_hmac(
        "sha256", password.encode("utf-8"), salt, 310_000
    )
    return "pbkdf2_sha256${}${}".format(
        base64.urlsafe_b64encode(salt).decode("ascii"),
        base64.urlsafe_b64encode(password_hash).decode("ascii"),
    )


def _verify_password(password: str, encoded_hash: str) -> bool:
    try:
        algorithm, encoded_salt, encoded_digest = encoded_hash.split("$", 2)
        if algorithm != "pbkdf2_sha256":
            return False
        salt = base64.urlsafe_b64decode(encoded_salt)
        expected = base64.urlsafe_b64decode(encoded_digest)
    except (binascii.Error, ValueError, TypeError):
        return False
    actual = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, 310_000)
    return hmac.compare_digest(actual, expected)


def _create_session_token(
    user_id: int,
    session_version: int = 0,
    now: int | None = None,
) -> str:
    expires_at = (int(time.time()) if now is None else now) + SESSION_DURATION_SECONDS
    payload = f"{user_id}.{expires_at}.{session_version}".encode("ascii")
    encoded_payload = base64.urlsafe_b64encode(payload).decode("ascii").rstrip("=")
    signature = hmac.new(_session_secret(), encoded_payload.encode("ascii"), hashlib.sha256)
    encoded_signature = base64.urlsafe_b64encode(signature.digest()).decode("ascii").rstrip("=")
    return f"{encoded_payload}.{encoded_signature}"


def _decode_session_token(
    token: str,
    now: int | None = None,
) -> tuple[int, int] | None:
    if len(token) > 512:
        return None
    try:
        encoded_payload, encoded_signature = token.split(".", 1)
        expected = hmac.new(
            _session_secret(), encoded_payload.encode("ascii"), hashlib.sha256
        ).digest()
        padding = "=" * (-len(encoded_signature) % 4)
        actual = base64.urlsafe_b64decode(encoded_signature + padding)
        if not hmac.compare_digest(actual, expected):
            return None
        payload_padding = "=" * (-len(encoded_payload) % 4)
        payload = base64.urlsafe_b64decode(encoded_payload + payload_padding)
        user_id, expires_at, session_version = payload.decode("ascii").split(".", 2)
        if int(expires_at) <= (int(time.time()) if now is None else now):
            return None
        parsed_user_id = int(user_id)
        if parsed_user_id < 1:
            return None
        return parsed_user_id, int(session_version)
    except (binascii.Error, ValueError, TypeError, UnicodeDecodeError, HTTPException):
        return None


def _set_session_cookie(
    response: Response,
    request: Request,
    user_id: int,
    session_version: int,
) -> None:
    response.set_cookie(
        _session_cookie_name(request),
        _create_session_token(user_id, session_version),
        max_age=SESSION_DURATION_SECONDS,
        httponly=True,
        secure=os.getenv("FPR_COOKIE_SECURE", "true").lower() in {"1", "true", "yes"},
        samesite="lax",
        path="/",
    )


def _normalize_role(role: object) -> str:
    normalized = unicodedata.normalize("NFKD", str(role))
    normalized = "".join(
        character
        for character in normalized
        if not unicodedata.combining(character)
    ).strip().casefold()
    return {
        "administrateur": "admin",
        "ressources humaines": "rh",
        "direction generale": "dg",
        "direction operationnelle": "dirop",
        "collaborator": "collaborateur",
        "informatique": "it",
    }.get(normalized, normalized)


def _migrate_legacy_users(connection: psycopg.Connection) -> None:
    legacy_table = connection.execute(
        "SELECT to_regclass('fpr_users') AS legacy_table"
    ).fetchone()["legacy_table"]
    if legacy_table is None:
        return

    legacy_users = connection.execute(
        """
        SELECT id, username, display_name, role, password_hash, is_active
        FROM fpr_users
        ORDER BY id
        """
    ).fetchall()
    for legacy_user in legacy_users:
        username = str(legacy_user["username"])
        display_name = str(legacy_user["display_name"])
        if connection.execute(
            "SELECT 1 FROM utilisateurs WHERE nom_prenom = %s",
            (display_name,),
        ).fetchone():
            display_name = f"{display_name[:150]} [{username}]"
        if connection.execute(
            "SELECT 1 FROM utilisateurs WHERE nom_prenom = %s",
            (display_name,),
        ).fetchone():
            display_name = f"{display_name[:150]} [{legacy_user['id']}]"

        connection.execute(
            """
            INSERT INTO utilisateurs (
                nom_utilisateur, email, nom_prenom, role, mot_de_passe_hash, is_active
            )
            VALUES (%s, %s, %s, %s, %s, %s)
            ON CONFLICT DO NOTHING
            """,
            (
                username,
                f"legacy-{legacy_user['id']}@fpr.local.invalid",
                display_name,
                _normalize_role(legacy_user["role"]),
                legacy_user["password_hash"],
                legacy_user["is_active"],
            ),
        )


def ensure_auth_schema(database_url: str) -> None:
    _session_secret()
    with connect_application(
        psycopg_connection_url(database_url),
        row_factory=dict_row,
    ) as connection:
        connection.execute(
            """
            CREATE TABLE IF NOT EXISTS utilisateurs (
                id BIGSERIAL PRIMARY KEY,
                nom_utilisateur VARCHAR(255) NOT NULL UNIQUE,
                email VARCHAR(255) NOT NULL UNIQUE,
                nom_prenom VARCHAR(255) NOT NULL UNIQUE,
                role VARCHAR(255) NOT NULL,
                mot_de_passe_hash TEXT NOT NULL,
                signature TEXT,
                photo_utilisateur TEXT,
                pole TEXT,
                is_active BOOLEAN NOT NULL DEFAULT TRUE,
                session_version INTEGER NOT NULL DEFAULT 0
            )
            """
        )
        connection.execute(
            "ALTER TABLE utilisateurs ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE"
        )
        connection.execute(
            "ALTER TABLE utilisateurs ADD COLUMN IF NOT EXISTS session_version INTEGER NOT NULL DEFAULT 0"
        )
        connection.execute(
            "ALTER TABLE utilisateurs ADD COLUMN IF NOT EXISTS photo_utilisateur TEXT"
        )
        connection.execute(
            "ALTER TABLE utilisateurs ADD COLUMN IF NOT EXISTS pole TEXT"
        )
        connection.execute("ALTER TABLE utilisateurs ADD COLUMN IF NOT EXISTS registration_status TEXT NOT NULL DEFAULT 'approved'")
        connection.execute("ALTER TABLE utilisateurs ADD COLUMN IF NOT EXISTS registration_matricule TEXT")
        connection.execute("ALTER TABLE utilisateurs ADD COLUMN IF NOT EXISTS matricule TEXT")
        connection.execute("CREATE UNIQUE INDEX IF NOT EXISTS utilisateurs_matricule_unique ON utilisateurs (UPPER(BTRIM(matricule))) WHERE matricule IS NOT NULL")
        _migrate_legacy_users(connection)

        user_count = connection.execute(
            "SELECT COUNT(*) AS count FROM utilisateurs"
        ).fetchone()["count"]
        admin_username = os.getenv("FPR_ADMIN_USERNAME", "").strip()
        admin_password = os.getenv("FPR_ADMIN_PASSWORD", "")
        if bool(admin_username) != bool(admin_password):
            raise RuntimeError(
                "FPR_ADMIN_USERNAME et FPR_ADMIN_PASSWORD doivent être définis ensemble."
            )
        if admin_username:
            admin_matricule = os.getenv("FPR_ADMIN_MATRICULE", "").strip().upper()
            if not admin_matricule:
                raise RuntimeError("Définissez FPR_ADMIN_MATRICULE dans la configuration du backend.")
            if len(admin_password) < 12:
                raise RuntimeError("FPR_ADMIN_PASSWORD doit contenir au moins 12 caractères.")
            if not re.fullmatch(r"[A-Za-z0-9._-]{3,80}", admin_username):
                raise RuntimeError(
                    "FPR_ADMIN_USERNAME doit contenir de 3 à 80 caractères "
                    "parmi les lettres, chiffres, point, tiret et souligné."
                )
            admin_email = os.getenv(
                "FPR_ADMIN_EMAIL",
                f"{admin_username.lower()}@fpr.local.invalid",
            ).strip()
            connection.execute(
                """
                INSERT INTO utilisateurs (
                    nom_utilisateur, email, nom_prenom, role, mot_de_passe_hash, matricule
                )
                VALUES (%s, %s, %s, 'admin', %s, %s)
                ON CONFLICT (nom_utilisateur) DO NOTHING
                """,
                (
                    admin_username,
                    admin_email,
                    f"Administrateur FPR [{admin_username}]",
                    _hash_password(admin_password),
                    admin_matricule,
                ),
            )
            connection.execute("UPDATE utilisateurs SET matricule = %s WHERE nom_utilisateur = %s AND role = 'admin' AND matricule IS NULL", (admin_matricule, admin_username))
            bootstrap_admin = connection.execute(
                "SELECT role FROM utilisateurs WHERE nom_utilisateur = %s",
                (admin_username,),
            ).fetchone()
            if bootstrap_admin is None or _normalize_role(bootstrap_admin["role"]) != "admin":
                raise RuntimeError(
                    "FPR_ADMIN_USERNAME est déjà utilisé par un compte non administrateur."
                )
        elif not user_count:
            raise RuntimeError(
                "Définissez FPR_ADMIN_USERNAME et FPR_ADMIN_PASSWORD pour créer "
                "le premier compte administrateur FPR."
            )


class LoginRequest(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")
    matricule: str = Field(min_length=1, max_length=80)

    username: str = Field(min_length=1, max_length=255)
    password: str = Field(min_length=1, max_length=128)


class CreateUserRequest(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")

    username: str = Field(min_length=3, max_length=255)
    email: str = Field(min_length=3, max_length=255)
    display_name: str = Field(min_length=1, max_length=255)
    matricule: str | None = Field(default=None, max_length=80)
    role: FprRole
    password: str = Field(min_length=12, max_length=128)
    poles: list[str] = Field(default_factory=list, max_length=len(AUTHORIZED_POLES))

    @field_validator("username")
    @classmethod
    def validate_username(cls, value: str) -> str:
        if not re.fullmatch(r"[A-Za-z0-9._-]+", value):
            raise ValueError("Le nom d'utilisateur ne peut contenir que lettres, chiffres, point, tiret et souligné.")
        return value

    @field_validator("email")
    @classmethod
    def validate_email(cls, value: str) -> str:
        if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", value):
            raise ValueError("L'adresse e-mail n'est pas valide.")
        return value

    @field_validator("poles")
    @classmethod
    def validate_poles(cls, values: list[str]) -> list[str]:
        return _normalize_poles(values)

    @model_validator(mode="after")
    def require_poles_for_fpr_roles(self) -> "CreateUserRequest":
        if self.role in {"rh", "hro", "dg", "finance", "it"}:
            self.poles = list(AUTHORIZED_POLES)
        elif self.role in {"collaborateur", "manager", "hse"}:
            self.poles = []
        elif self.role == "dirop":
            self.poles = [p for p in self.poles if p in {"YAS", "MVOLA", "OPEN FIELD", "SUPPORT"}]
        if self.role in {"demandeur", "dirop", "formateur", "hrbp"} and not self.poles:
            raise ValueError("Attribuez au moins un pôle autorisé au compte.")
        return self


class UpdateUserRequest(BaseModel):
    role: FprRole | None = None
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")
    matricule: str | None = Field(default=None, max_length=80)

    username: str | None = Field(default=None, min_length=3, max_length=255)
    display_name: str | None = Field(default=None, min_length=1, max_length=255)
    email: str | None = Field(default=None, min_length=3, max_length=255, pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$")

    password: str | None = Field(default=None, min_length=12, max_length=128)
    is_active: bool | None = None
    registration_status: Literal["approved", "rejected"] | None = None
    poles: list[str] | None = Field(default=None, max_length=len(AUTHORIZED_POLES))

    @field_validator("poles")
    @classmethod
    def validate_poles(cls, values: list[str] | None) -> list[str] | None:
        return _normalize_poles(values) if values is not None else None


class UpdateProfileRequest(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")

    display_name: str = Field(min_length=1, max_length=255)
    email: str = Field(min_length=3, max_length=255)
    photo_utilisateur: str | None = Field(default=None, max_length=2_800_000)
    signature: str | None = Field(default=None, max_length=1_400_000)
    password: str | None = Field(default=None, min_length=12, max_length=128)

    @field_validator("email")
    @classmethod
    def validate_email(cls, value: str) -> str:
        if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", value):
            raise ValueError("L'adresse e-mail n'est pas valide.")
        return value

    @field_validator("photo_utilisateur")
    @classmethod
    def validate_photo(cls, value: str | None) -> str | None:
        if value is None:
            return value
        match = re.fullmatch(
            r"data:image/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})",
            value,
        )
        if match is None:
            raise ValueError("La photo doit être une image PNG, JPEG ou WebP valide.")
        try:
            image = base64.b64decode(match.group(2), validate=True)
        except (binascii.Error, ValueError) as error:
            raise ValueError("Le contenu de la photo est invalide.") from error
        if not image or len(image) > 2_000_000:
            raise ValueError("La photo doit faire au maximum 2 Mo.")
        signatures = {
            "png": image.startswith(b"\x89PNG\r\n\x1a\n"),
            "jpeg": image.startswith(b"\xff\xd8\xff"),
            "webp": image.startswith(b"RIFF") and image[8:12] == b"WEBP",
        }
        if not signatures[match.group(1)]:
            raise ValueError("Le contenu de la photo ne correspond pas à son format.")
        return value

    @field_validator("signature")
    @classmethod
    def validate_signature(cls, value: str | None) -> str | None:
        if value is None:
            return value
        try:
            image = base64.b64decode(value, validate=True)
        except (binascii.Error, ValueError) as error:
            raise ValueError("La signature doit être un PNG encodé en Base64.") from error
        if not image.startswith(b"\x89PNG\r\n\x1a\n"):
            raise ValueError("La signature doit être un PNG encodé en Base64.")
        return value


def _normalize_poles(values: list[str] | None) -> list[str]:
    normalized: list[str] = []
    seen: set[str] = set()
    for value in values or []:
        pole = value.strip()
        if not pole:
            continue
        canonical_pole = next(
            (allowed for allowed in AUTHORIZED_POLES if allowed.casefold() == pole.casefold()),
            None,
        )
        if canonical_pole is None:
            raise ValueError(
                "Les pôles autorisés sont : " + ", ".join(AUTHORIZED_POLES) + "."
            )
        key = canonical_pole.casefold()
        if key in seen:
            continue
        normalized.append(canonical_pole)
        seen.add(key)
    return normalized


def _canonical_pole(value: str) -> str | None:
    pole = value.strip()
    return next(
        (allowed for allowed in AUTHORIZED_POLES if allowed.casefold() == pole.casefold()),
        None,
    )


def _parse_user_poles(value: object) -> list[str]:
    if isinstance(value, list):
        raw_poles = value
    elif isinstance(value, str) and value.strip():
        try:
            decoded = json.loads(value)
        except json.JSONDecodeError:
            raw_poles = [value]
        else:
            if isinstance(decoded, list):
                raw_poles = decoded
            elif isinstance(decoded, str):
                raw_poles = [decoded]
            else:
                raw_poles = []
    else:
        raw_poles = []

    normalized: list[str] = []
    for item in raw_poles:
        if not isinstance(item, str):
            continue
        canonical_pole = _canonical_pole(item)
        if canonical_pole and canonical_pole not in normalized:
            normalized.append(canonical_pole)
    return normalized


def authorized_poles_for_user(user: dict[str, object]) -> list[str] | None:
    if user.get("role") == "formateur":
        return _parse_user_poles(user.get("poles", user.get("pole")))
    if user.get("role") in {"manager", "collaborateur", "hse"}:
        return []
    if user.get("role") in {"rh", "hro", "dg", "finance", "it"}:
        return list(AUTHORIZED_POLES)
    if user.get("role") == "dirop":
        return [p for p in _parse_user_poles(user.get("poles", user.get("pole"))) if p in {"YAS", "MVOLA", "OPEN FIELD", "SUPPORT"}]
    if user["role"] == "admin":
        return None
    poles = user.get("poles")
    return (
        [
            canonical
            for pole in poles
            if isinstance(pole, str)
            for canonical in [_canonical_pole(pole)]
            if canonical is not None
        ]
        if isinstance(poles, list)
        else []
    )


def user_has_authorized_pole(user: dict[str, object], pole: object) -> bool:
    allowed_poles = authorized_poles_for_user(user)
    if allowed_poles is None:
        return True
    canonical_pole = _canonical_pole(pole) if isinstance(pole, str) else None
    return canonical_pole in allowed_poles


def authorized_pole_filter(
    user: dict[str, object],
    column: str = "pole",
) -> tuple[str, list[object]] | None:
    normalized_poles = authorized_poles_for_user(user)
    if normalized_poles is None:
        return None
    if not normalized_poles:
        return "FALSE", []
    return f"LOWER(BTRIM({column})) = ANY(%s::text[])", [
        [pole.lower() for pole in normalized_poles]
    ]


def _public_user(user: dict[str, object]) -> dict[str, object]:
    return {
        "id": str(user["id"]),
        "username": user["username"],
        "display_name": user["display_name"],
        "email": user.get("email"),
        "role": _normalize_role(user["role"]),
        "is_active": user["is_active"],
        "registration_status": user.get("registration_status", "approved"),
        "registration_matricule": user.get("registration_matricule"),
        "matricule": user.get("matricule"),
        "photo_utilisateur": user.get("photo_utilisateur"),
        "signature": user.get("signature"),
        "poles": _parse_user_poles(user.get("poles", user.get("pole"))),
    }


def get_current_user(request: Request) -> dict[str, object]:
    # The HTTP audit middleware and the endpoint share this request scope.
    # Never reuse authentication across HTTP requests or sessions.
    cached = getattr(request.state, "_digirh_authenticated_user", None)
    if cached is not None:
        return cached
    token = request.cookies.get(_session_cookie_name(request))
    session = _decode_session_token(token) if token else None
    if session is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Veuillez vous connecter pour accéder à cette ressource.",
        )

    try:
        with connect_application(_database_url(), row_factory=dict_row) as connection:
            user = connection.execute(
                """
                SELECT id, nom_utilisateur AS username, nom_prenom AS display_name,
                    email, role, is_active, session_version, pole
                FROM utilisateurs
                WHERE id = %s
                """,
                (session[0],),
            ).fetchone()
    except psycopg.OperationalError as error:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="La base PostgreSQL est indisponible.",
        ) from error
    if (
        user is None
        or not user["is_active"]
        or user["session_version"] != session[1]
    ):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Ce compte est désactivé ou n'existe plus.",
        )
    user["role"] = _normalize_role(user["role"])
    user["poles"] = _parse_user_poles(user.get("pole"))
    request.state._digirh_authenticated_user = user
    return user


CurrentUser = Annotated[dict[str, object], Depends(get_current_user)]


def require_fpr_workspace_role(user: CurrentUser) -> None:
    if user["role"] in {"collaborateur", "it", "manager", "formateur", "hse", "hro"}:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Ce compte n'a pas accès à cet espace.",
        )


@router.post("/login")
def login(
    payload: LoginRequest,
    request: Request,
    response: Response,
) -> dict[str, object]:
    _session_secret()
    try:
        with connect_application(_database_url(), row_factory=dict_row) as connection:
            user = connection.execute(
                """
                SELECT id, nom_utilisateur AS username, nom_prenom AS display_name,
                    email, role, pole, mot_de_passe_hash AS password_hash,
                    is_active, session_version, photo_utilisateur, signature, registration_status, matricule
                FROM utilisateurs
                WHERE nom_utilisateur = %s AND UPPER(BTRIM(COALESCE(matricule, CASE WHEN registration_status = 'pending' THEN registration_matricule END))) = %s
                """,
                (payload.username, payload.matricule.upper()),
            ).fetchone()
    except psycopg.OperationalError as error:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="La base PostgreSQL est indisponible.",
        ) from error

    if user is None or not _verify_password(payload.password, user["password_hash"]):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Matricule, nom d’utilisateur ou mot de passe incorrect.",
        )
    if not user["is_active"]:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={"pending": "Votre demande est en attente de validation.", "rejected": "Votre demande a été refusée."}.get(user.get("registration_status"), "Ce compte est désactivé."),
        )

    user["role"] = _normalize_role(user["role"])
    _set_session_cookie(response, request, user["id"], user["session_version"])
    return _public_user(user)


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
def logout(request: Request, response: Response) -> None:
    cookie_name = _session_cookie_name(request)
    token = request.cookies.get(cookie_name)
    session = _decode_session_token(token) if token else None
    if session is not None:
        try:
            with connect_application(_database_url()) as connection:
                connection.execute(
                    """
                    UPDATE utilisateurs
                    SET session_version = session_version + 1
                    WHERE id = %s AND session_version = %s
                    """,
                    session,
                )
        except psycopg.OperationalError as error:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="La base PostgreSQL est indisponible.",
            ) from error
    response.delete_cookie(
        cookie_name,
        httponly=True,
        secure=os.getenv("FPR_COOKIE_SECURE", "true").lower() in {"1", "true", "yes"},
        samesite="lax",
        path="/",
    )


@router.get("/me")
def current_user(user: CurrentUser) -> dict[str, object]:
    try:
        with connect_application(_database_url(), row_factory=dict_row) as connection:
            profile = connection.execute(
                """
                SELECT id, nom_utilisateur AS username, nom_prenom AS display_name,
                    email, role, is_active, photo_utilisateur, signature, pole, matricule
                FROM utilisateurs
                WHERE id = %s AND is_active = TRUE
                """,
                (user["id"],),
            ).fetchone()
    except psycopg.OperationalError as error:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="La base PostgreSQL est indisponible.",
        ) from error
    if profile is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Ce compte est désactivé ou n'existe plus.",
        )
    return _public_user(profile)


@router.patch("/profile")
def update_profile(
    payload: UpdateProfileRequest,
    request: Request,
    response: Response,
    user: CurrentUser,
) -> dict[str, object]:
    updates = [
        "nom_prenom = %s",
        "email = %s",
        "photo_utilisateur = %s",
        "signature = %s",
    ]
    values: list[object] = [
        payload.display_name,
        payload.email,
        payload.photo_utilisateur,
        payload.signature,
    ]
    if payload.password is not None:
        updates.extend(
            [
                "mot_de_passe_hash = %s",
                "session_version = session_version + 1",
            ]
        )
        values.append(_hash_password(payload.password))
    values.append(user["id"])
    try:
        with connect_application(_database_url(), row_factory=dict_row) as connection:
            target = connection.execute("SELECT role, pole, matricule, registration_matricule FROM utilisateurs WHERE id = %s FOR UPDATE", (user_id,)).fetchone()
            if target and _normalize_role(target["role"]) == "admin" and (payload.role is not None or payload.is_active is False):
                raise HTTPException(status_code=400, detail="Le rôle et l’activation administrateur sont protégés.")
            if target and (payload.role is not None or payload.poles is not None or payload.registration_status == "approved"):
                effective_role = payload.role or _normalize_role(target["role"])
                effective_poles = payload.poles if payload.poles is not None else _parse_user_poles(target["pole"])
                if effective_role not in {"admin", "collaborateur", "it", "manager", "hse", "hro"} and not effective_poles:
                    raise HTTPException(status_code=422, detail="Attribuez au moins un pôle.")
            updated = connection.execute(
                f"""
                UPDATE utilisateurs
                SET {", ".join(updates)}
                WHERE id = %s AND is_active = TRUE
                RETURNING id, nom_utilisateur AS username, nom_prenom AS display_name,
                    email, role, is_active, session_version,
                    photo_utilisateur, signature, pole
                """,
                values,
            ).fetchone()
    except psycopg.errors.UniqueViolation as error:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Cette adresse e-mail ou ce nom complet est déjà utilisé.",
        ) from error
    except psycopg.OperationalError as error:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="La base PostgreSQL est indisponible.",
        ) from error
    if updated is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Le compte demandé n'existe plus ou est désactivé.",
        )
    if payload.password is not None:
        _set_session_cookie(response, request, updated["id"], updated["session_version"])
    return _public_user(updated)


@router.get("/users")
def list_users(user: CurrentUser) -> list[dict[str, object]]:
    if user["role"] != "admin":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Accès réservé à l'administration.")
    try:
        with connect_application(_database_url(), row_factory=dict_row) as connection:
            users = connection.execute(
                """
                SELECT id, nom_utilisateur AS username, nom_prenom AS display_name,
                    email, role, is_active, pole, registration_status, registration_matricule, matricule
                FROM utilisateurs
                ORDER BY role, nom_utilisateur
                """
            ).fetchall()
    except psycopg.OperationalError as error:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="La base PostgreSQL est indisponible.",
        ) from error
    return [_public_user(item) for item in users]


@router.post("/users", status_code=status.HTTP_201_CREATED)
def create_user(payload: CreateUserRequest, user: CurrentUser) -> dict[str, object]:
    if user["role"] != "admin":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Accès réservé à l'administration.")
    if payload.role == "demandeur" and not payload.poles:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Attribuez au moins un pôle à chaque compte Demandeur.",
        )
    try:
        with connect_application(_database_url(), row_factory=dict_row) as connection:
            created = connection.execute(
                """
                INSERT INTO utilisateurs (
                    nom_utilisateur, email, nom_prenom, role, mot_de_passe_hash, pole, matricule
                )
                VALUES (%s, %s, %s, %s, %s, %s, %s)
                RETURNING id, nom_utilisateur AS username, email,
                    nom_prenom AS display_name, role, is_active, pole, matricule
                """,
                (
                    payload.username,
                    payload.email,
                    payload.display_name,
                    payload.role,
                    _hash_password(payload.password),
                    json.dumps(payload.poles, ensure_ascii=False),
                    (payload.matricule or "").strip().upper() or None,
                ),
            ).fetchone()
    except psycopg.errors.UniqueViolation as error:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Le matricule, le nom d’utilisateur, l’adresse e-mail ou le nom complet existe déjà.",
        ) from error
    except psycopg.OperationalError as error:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="La base PostgreSQL est indisponible.",
        ) from error
    if created is None:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Le compte n'a pas été retourné après sa création.",
        )
    return _public_user(created)


@router.patch("/users/{user_id}")
def update_user(
    background_tasks: BackgroundTasks,
    user_id: int,
    payload: UpdateUserRequest,
    request: Request,
    response: Response,
    user: CurrentUser,
) -> dict[str, object]:
    if user["role"] != "admin":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Accès réservé à l'administration.")
    if user["id"] == user_id and payload.is_active is False:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="L'administrateur connecté ne peut pas désactiver son propre compte.",
        )
    updates = []
    values: list[object] = []
    for column, value in (("nom_utilisateur", payload.username), ("nom_prenom", payload.display_name), ("email", payload.email.lower() if payload.email else None)):
        if value is not None:
            updates.append(f"{column} = %s")
            values.append(value)
    if payload.role is not None:
        if user["id"] == user_id or payload.role == "admin":
            raise HTTPException(status_code=400, detail="Modification du rôle administrateur interdite.")
        updates.append("role = %s")
        values.append(payload.role)
    if "matricule" in payload.model_fields_set:
        updates.append("matricule = %s")
        values.append((payload.matricule or "").strip().upper() or None)
    if payload.password is not None:
        updates.append("mot_de_passe_hash = %s")
        values.append(_hash_password(payload.password))
    if payload.registration_status is not None:
        if payload.is_active is not None or user["id"] == user_id:
            raise HTTPException(status_code=400, detail="Décision invalide.")
        updates.extend(["registration_status = %s", "is_active = %s", "session_version = session_version + 1"])
        if payload.registration_status == "approved" and "matricule" not in payload.model_fields_set:
            updates.append("matricule = COALESCE(matricule, UPPER(BTRIM(registration_matricule)))")
        values.extend([payload.registration_status, payload.registration_status == "approved"])
    if payload.is_active is not None:
        updates.append("is_active = %s")
        values.append(payload.is_active)
    if payload.poles is not None:
        updates.append("pole = %s")
        values.append(json.dumps(payload.poles, ensure_ascii=False))
    if payload.registration_status is None and (payload.username is not None or payload.password is not None or payload.is_active is not None or payload.role is not None or payload.poles is not None or "matricule" in payload.model_fields_set):
        updates.append("session_version = session_version + 1")
    if not updates:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Indiquez un nouveau mot de passe ou un état actif.",
        )
    values.extend([user_id, payload.registration_status is not None or payload.is_active is None, payload.registration_status is not None])
    try:
        with connect_application(_database_url(), row_factory=dict_row) as connection:
            previous = connection.execute("SELECT nom_utilisateur FROM utilisateurs WHERE id = %s FOR UPDATE", (user_id,)).fetchone()
            updated = connection.execute(
                f"""
                UPDATE utilisateurs
                SET {", ".join(updates)}
                WHERE id = %s AND (registration_status = 'approved' OR %s) AND (NOT %s OR registration_status = 'pending')
                RETURNING id, nom_utilisateur AS username, email,
                    nom_prenom AS display_name, role, is_active, session_version, pole, registration_status, registration_matricule, matricule
                """,
                values,
            ).fetchone()
            if updated and previous and payload.username is not None and previous["nom_utilisateur"] != updated["username"]:
                connection.execute("UPDATE identification_collaborateur SET login = %s WHERE login = %s", (updated["username"], previous["nom_utilisateur"]))
    except psycopg.errors.UniqueViolation as error:
        raise HTTPException(status_code=409, detail="Ce matricule, nom, identifiant ou e-mail est déjà attribué.") from error
    except psycopg.OperationalError as error:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="La base PostgreSQL est indisponible.",
        ) from error
    if updated is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Le compte demandé n'existe pas.",
        )
    if updated["id"] == user["id"]:
        _set_session_cookie(response, request, updated["id"], updated["session_version"])
    if payload.registration_status == "approved" and updated.get("email"):
        from creation_fpr.notifications import send_application_notification
        from workflow_notifications import safely_notify
        background_tasks.add_task(safely_notify, send_application_notification, [updated["email"]], "Welcome+ — Votre compte est activé", "Bonjour " + updated["display_name"] + ",\nVotre demande de création de compte a été validée par l’administration. Vous pouvez désormais vous connecter à Welcome+ avec vos identifiants habituels.\nBienvenue !")
    return _public_user(updated)


@router.delete("/users/{user_id}")
def delete_user(user_id: int, user: CurrentUser) -> dict[str, object]:
    if user["role"] != "admin":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Accès réservé à l'administration.")
    if user["id"] == user_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="L'administrateur connecté ne peut pas supprimer son propre compte.",
        )

    try:
        with connect_application(_database_url(), row_factory=dict_row) as connection:
            account = connection.execute(
                """
                SELECT id, nom_utilisateur AS username, role, is_active
                FROM utilisateurs
                WHERE id = %s
                """,
                (user_id,),
            ).fetchone()
            if account is None:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Le compte demandé n'existe pas.",
                )

            if _normalize_role(account["role"]) == "admin" and account["is_active"]:
                active_admins = connection.execute(
                    """
                    SELECT id
                    FROM utilisateurs
                    WHERE role = 'admin' AND is_active = TRUE
                    ORDER BY id
                    FOR UPDATE
                    """
                ).fetchall()
                if len(active_admins) <= 1:
                    raise HTTPException(
                        status_code=status.HTTP_400_BAD_REQUEST,
                        detail="Le dernier administrateur actif ne peut pas être supprimé.",
                    )

            deleted = connection.execute(
                "DELETE FROM utilisateurs WHERE id = %s RETURNING id",
                (user_id,),
            ).fetchone()
    except psycopg.errors.ForeignKeyViolation as error:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Ce compte est associé à un ou plusieurs FPR et ne peut pas être supprimé. Désactivez-le à la place.",
        ) from error
    except psycopg.OperationalError as error:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="La base PostgreSQL est indisponible.",
        ) from error

    if deleted is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Le compte demandé n'existe plus.",
        )
    return {"id": account["id"], "username": account["username"]}


class RegistrationRequest(BaseModel):
    role: FprRole = "collaborateur"
    poles: list[str] = Field(default_factory=list, max_length=len(AUTHORIZED_POLES))
    model_config = ConfigDict(extra="forbid")
    username: str = Field(min_length=3, max_length=80, pattern=r"^[A-Za-z0-9._-]+$")
    email: str = Field(min_length=3, max_length=255, pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
    display_name: str = Field(min_length=1, max_length=255)
    matricule: str = Field(min_length=1, max_length=40, pattern=r"^[A-Za-z0-9_-]+$")
    password: str = Field(min_length=12, max_length=128)


@router.post("/register", status_code=201)
def register(payload: RegistrationRequest) -> dict[str, str]:
    if payload.role == "admin":
        raise HTTPException(status_code=422, detail="Ce rôle ne peut pas être demandé.")
    poles = _normalize_poles(payload.poles)
    if payload.role in {"rh", "hro", "dg", "finance", "it"}:
        poles = list(AUTHORIZED_POLES)
    elif payload.role in {"collaborateur", "manager", "hse"}:
        poles = []
    elif payload.role == "dirop":
        poles = [p for p in poles if p in {"YAS", "MVOLA", "OPEN FIELD", "SUPPORT"}]
    if payload.role in {"demandeur", "dirop", "formateur", "hrbp"} and not poles:
        raise HTTPException(status_code=422, detail="Choisissez au moins un pôle.")
    try:
        with connect_application(_database_url(), row_factory=dict_row) as connection:
            connection.execute(
                """
                INSERT INTO utilisateurs
                    (nom_utilisateur, email, nom_prenom, role, mot_de_passe_hash,
                     is_active, registration_status, registration_matricule, pole)
                VALUES (%s, %s, %s, %s, %s, FALSE, 'pending', %s, %s)
                """,
                (payload.username, payload.email.lower(), payload.display_name.strip(),
                 payload.role, _hash_password(payload.password), payload.matricule.upper(), json.dumps(poles, ensure_ascii=False)),
            )
    except psycopg.errors.UniqueViolation as error:
        raise HTTPException(status_code=409, detail="Une demande ou un compte existe déjà.") from error
    except psycopg.OperationalError as error:
        raise HTTPException(status_code=503, detail="La base PostgreSQL est indisponible.") from error
    return {"message": "Demande envoyée. Attendez la validation de votre administrateur."}
