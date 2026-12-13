from datetime import date, datetime
import re
from uuid import UUID

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    ValidationInfo,
    field_validator,
    model_validator,
)


MALAGASY_ETHNIC_GROUPS = {
    "Antaifasy",
    "Antaimoro",
    "Antaisaka",
    "Antakarana",
    "Antambahoaka",
    "Antandroy",
    "Antanosy",
    "Bara",
    "Betsileo",
    "Betsimisaraka",
    "Bezanozano",
    "Merina",
    "Sakalava",
    "Sihanaka",
    "Tanala",
    "Tsimihety",
    "Vezo",
    "Mahafaly",
}


class IdentificationCollaborateurRequest(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    nom_fpr: str | None = None
    matricule_groupe: str | None = Field(default=None, pattern=r"^AXG\d{6}$")
    matricule_cnto: str = Field(pattern=r"^(CN|CI)\d{5}$")
    date_embauche: date | None = None
    statut: str = Field(pattern=r"^(CDI|CDD|STAGIAIRE|INT MDJ|CONSULTANT)$")
    sexe: str | None = Field(default=None, pattern=r"^[MF]$")
    nom: str = Field(min_length=1)
    prenom: str | None = None
    login_yas_besoin: bool | None = None
    mail_yas_besoin: bool | None = None
    login_session: str | None = None
    login: str | None = None
    mail_cnto: str | None = None
    mail_yas: str | None = None
    mail_perso: str | None = None
    numero_mvola: str = Field(pattern=r"^3\d{8}$")
    numero_ramassage: str = Field(pattern=r"^3\d{8}$")
    numero_perso: str = Field(pattern=r"^3\d{8}$")
    lieu_ramassage: str = Field(min_length=1)
    date_naissance: date | None = None
    lieu_naissance: str = Field(min_length=1)
    cin: str = Field(min_length=1, max_length=12, pattern=r"^[0-9]+$")
    date_cin: date
    lieu_delivrance_cin: str = Field(min_length=1)
    adresse_actuelle: str = Field(min_length=1)
    ethnie: str | None = None
    situation_matrimoniale: str | None = None
    nom_conjoint: str | None = None
    date_mariage: date | None = None
    cnaps: str | None = None
    personne_urgence: str | None = None
    contact_urgence: str = Field(pattern=r"^3\d{8}$")
    enfant_1: str | None = None
    date_naissance_enfant_1: date | None = None
    sexe_enfant_1: str | None = Field(default=None, pattern=r"^[MF]$")
    enfant_2: str | None = None
    date_naissance_enfant_2: date | None = None
    sexe_enfant_2: str | None = Field(default=None, pattern=r"^[MF]$")
    enfant_3: str | None = None
    date_naissance_enfant_3: date | None = None
    sexe_enfant_3: str | None = Field(default=None, pattern=r"^[MF]$")
    enfant_4: str | None = None
    date_naissance_enfant_4: date | None = None
    sexe_enfant_4: str | None = Field(default=None, pattern=r"^[MF]$")
    enfant_5: str | None = None
    date_naissance_enfant_5: date | None = None
    sexe_enfant_5: str | None = Field(default=None, pattern=r"^[MF]$")
    enfant_6: str | None = None
    date_naissance_enfant_6: date | None = None
    sexe_enfant_6: str | None = Field(default=None, pattern=r"^[MF]$")
    diplome_obtenu_1: str | None = None
    domaine_etude_1: str | None = None
    diplome_obtenu_2: str | None = None
    domaine_etude_2: str | None = None
    autre_domaines: str | None = None
    langue_1: str | None = None
    niveau_langue_1: str | None = None
    langue_2: str | None = None
    niveau_langue_2: str | None = None
    autre_langue: str | None = None
    niveau_autre_langue: str | None = None
    dialecte: str | None = None
    autre_dialecte: str | None = None
    niveau_dialecte: str | None = None

    @field_validator("ethnie", "dialecte")
    @classmethod
    def validate_malagasy_ethnic_group(
        cls,
        value: str | None,
        info: ValidationInfo,
    ) -> str | None:
        if cls is IdentificationCollaborateurRequest and value is not None:
            allowed = MALAGASY_ETHNIC_GROUPS | (
                {"Autre"} if info.field_name == "dialecte" else set()
            )
            if value not in allowed:
                raise ValueError("Sélectionnez une des 18 ethnies malgaches proposées.")
        return value

    @field_validator("diplome_obtenu_1", "diplome_obtenu_2")
    @classmethod
    def validate_diploma_type(cls, value: str | None) -> str | None:
        if cls is not IdentificationCollaborateurRequest:
            return value
        allowed = {"Bacc", "BAcc + 2", "Licence", "Master 1", "Master 2"}
        if value is not None and value not in allowed:
            raise ValueError("Sélectionnez un type de diplôme valide.")
        return value

    @model_validator(mode="after")
    def require_study_domain_for_post_baccalaureate_degree(
        self,
    ) -> "IdentificationCollaborateurRequest":
        if type(self) is not IdentificationCollaborateurRequest:
            return self
        if self.date_naissance:
            reference = self.date_embauche or date.today()
            age = reference.year - self.date_naissance.year - ((reference.month, reference.day) < (self.date_naissance.month, self.date_naissance.day))
            if age < 18:
                raise ValueError("Le collaborateur doit avoir au moins 18 ans.")
            if self.date_cin <= self.date_naissance:
                raise ValueError("La date CIN doit être postérieure à la naissance.")
        for number in (1, 2):
            diploma = getattr(self, f"diplome_obtenu_{number}")
            domain = getattr(self, f"domaine_etude_{number}")
            if diploma and diploma != "Bacc" and not domain:
                raise ValueError(
                    f"Le domaine d’étude {number} est obligatoire pour ce type de diplôme."
                )
        return self

    @field_validator("nom_fpr", mode="before")
    @classmethod
    def empty_fpr_is_unassigned(cls, value: object) -> object:
        return None if value == "" else value

    @field_validator(
        "date_embauche",
        "date_naissance",
        "date_cin",
        "date_mariage",
        "date_naissance_enfant_1",
        "date_naissance_enfant_2",
        "date_naissance_enfant_3",
        "date_naissance_enfant_4",
        "date_naissance_enfant_5",
        "date_naissance_enfant_6",
        mode="before",
    )
    @classmethod
    def empty_dates_are_null(cls, value: object) -> object:
        return None if value == "" else value

    @field_validator(
        "numero_mvola",
        "numero_ramassage",
        "numero_perso",
        "contact_urgence",
        mode="before",
    )
    @classmethod
    def empty_phone_numbers_are_null(cls, value: object) -> object:
        return None if value == "" else value

    @field_validator("mail_cnto", "mail_yas", "mail_perso", mode="before")
    @classmethod
    def empty_emails_are_null(cls, value: object) -> object:
        return None if value == "" else value

    @field_validator("mail_cnto", "mail_yas", "mail_perso")
    @classmethod
    def validate_email_format(cls, value: str | None) -> str | None:
        if value is None:
            return None
        if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", value):
            raise ValueError("Saisissez une adresse e-mail valide.")
        return value


class RattachementCollaborateurRequest(BaseModel):
    formation_necessaire: bool = False
    model_config = ConfigDict(str_strip_whitespace=True)

    nom_fpr: str = Field(min_length=1)
    matricule_groupe: str = Field(pattern=r"^AXG\d{6}$")
    date_embauche: date


class RattachementCollaborateurBatchItem(BaseModel):
    formation_necessaire: bool = False
    model_config = ConfigDict(str_strip_whitespace=True)

    matricule: str = Field(min_length=1)
    matricule_groupe: str | None = Field(default=None, pattern=r"^AXG\d{6}$")
    date_embauche: date

    @field_validator("date_embauche", mode="before")
    @classmethod
    def empty_hire_date_is_null(cls, value: object) -> object:
        return None if value == "" else value

    @field_validator("matricule")
    @classmethod
    def normalize_matricule(cls, value: str) -> str:
        value = value.upper()
        if not re.fullmatch(r"(CN|CI)[0-9]{5}", value):
            raise ValueError("Le matricule CONNECTEO doit contenir 7 caractères : CN ou CI et 5 chiffres.")
        return value

    @field_validator("matricule_groupe")
    @classmethod
    def normalize_group_matricule(cls, value: str | None) -> str | None:
        return value.upper() if value else value


class RattachementCollaborateurBatchRequest(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    nom_fpr: str | None = Field(default=None, min_length=1)
    collaborateurs: list[RattachementCollaborateurBatchItem] = Field(min_length=1)

    @model_validator(mode="after")
    def unique_matricules(self) -> "RattachementCollaborateurBatchRequest":
        matricules = [item.matricule for item in self.collaborateurs]
        if len(matricules) != len(set(matricules)):
            raise ValueError("Un matricule ne peut apparaître qu’une seule fois.")
        return self


class CompteCollaborateurRequest(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    login_yas_besoin: bool | None = None
    mail_yas_besoin: bool | None = None
    login_session: str | None = None
    login: str | None = None
    mail_yas: str | None = None
    mail_cnto: str | None = None

    @field_validator("login", "login_session", mode="before")
    @classmethod
    def empty_login_is_null(cls, value: object) -> object:
        return None if isinstance(value, str) and not value.strip() else value

    @field_validator("mail_yas", "mail_cnto", mode="before")
    @classmethod
    def empty_yas_email_is_null(cls, value: object) -> object:
        return None if value == "" else value

    @field_validator("mail_yas", "mail_cnto")
    @classmethod
    def validate_email_format(cls, value: str | None) -> str | None:
        if value is None:
            return None
        if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", value):
            raise ValueError("Saisissez une adresse e-mail valide.")
        return value


class CompteCollaborateurBatchItem(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    matricule: str = Field(min_length=1)
    login_yas_besoin: bool | None = None
    mail_yas_besoin: bool | None = None
    login_session: str | None = None
    login: str | None = None
    mail_yas: str | None = None
    mail_cnto: str | None = None

    @field_validator("login", "login_session", mode="before")
    @classmethod
    def empty_login_is_null(cls, value: object) -> object:
        return None if isinstance(value, str) and not value.strip() else value

    @field_validator("matricule")
    @classmethod
    def normalize_matricule(cls, value: str) -> str:
        return value.upper()

    @field_validator("mail_yas", "mail_cnto", mode="before")
    @classmethod
    def empty_yas_email_is_null(cls, value: object) -> object:
        return None if value == "" else value

    @field_validator("mail_yas", "mail_cnto")
    @classmethod
    def validate_email_format(cls, value: str | None) -> str | None:
        if value is None:
            return None
        if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", value):
            raise ValueError("Saisissez une adresse e-mail valide.")
        return value


class CompteCollaborateurBatchRequest(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    collaborateurs: list[CompteCollaborateurBatchItem] = Field(min_length=1)

    @model_validator(mode="after")
    def unique_matricules(self) -> "CompteCollaborateurBatchRequest":
        matricules = [item.matricule for item in self.collaborateurs]
        if len(matricules) != len(set(matricules)):
            raise ValueError("Un matricule ne peut apparaître qu’une seule fois.")
        return self


class IdentificationCollaborateurLieResponse(BaseModel):
    id: UUID
    nom_fpr: str | None = None
    matricule_groupe: str | None = None
    matricule_cnto: str | None = None
    date_embauche: date | None = None
    statut: str | None = None
    nom: str | None = None
    prenom: str | None = None
    fonction: str | None = None
    login_yas_besoin: bool | None = None
    mail_yas_besoin: bool | None = None
    login_session: str | None = None
    login: str | None = None
    mail_cnto: str | None = None


class IdentificationCollaborateurResponse(IdentificationCollaborateurRequest):
    id: UUID
    fonction: str | None = None
    cin: str | None = None
    date_cin: date | None = None
    lieu_delivrance_cin: str | None = None
    matricule_groupe: str | None = None
    matricule_cnto: str | None = None
    statut: str | None = None
    nom: str | None = None
    numero_mvola: str | None = None
    numero_ramassage: str | None = None
    numero_perso: str | None = None
    lieu_ramassage: str | None = None
    lieu_naissance: str | None = None
    adresse_actuelle: str | None = None
    contact_urgence: str | None = None
    created_at: datetime | None = None
    updated_at: datetime | None = None
