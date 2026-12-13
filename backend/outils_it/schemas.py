from datetime import date, datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator


class OutilCatalogResponse(BaseModel):
    id: int
    nom: str
    actif: bool


class OutilCatalogCreate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    nom: str = Field(min_length=1, max_length=200)


class OutilCatalogUpdate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    nom: str | None = Field(default=None, min_length=1, max_length=200)
    actif: bool | None = None

    @model_validator(mode="after")
    def require_update_fields(self) -> "OutilCatalogUpdate":
        if not self.model_fields_set:
            raise ValueError("Au moins une propriété doit être modifiée.")
        if any(getattr(self, field) is None for field in self.model_fields_set):
            raise ValueError("Les propriétés modifiées ne peuvent pas être nulles.")
        return self


class DossierOutilInput(BaseModel):
    outil_id: int
    ticket: str | None = Field(default=None, max_length=200)
    statut: Literal["En cours", "Terminé"] = "En cours"
    date_debut: date | None = None
    date_fin: date | None = None

    @model_validator(mode="after")
    def finish_after_start(self) -> "DossierOutilInput":
        if self.date_debut and self.date_fin and self.date_fin < self.date_debut:
            raise ValueError("La date de fin ne peut pas précéder la date de début.")
        return self


class DossierOutilResponse(DossierOutilInput):
    id: UUID
    nom: str


class DossierOutilsSaveRequest(BaseModel):
    date_creation: date
    date_deadline: date | None = None
    ne_pas_creer_outils: bool = False
    outils: list[DossierOutilInput] = Field(default_factory=list)

    @model_validator(mode="after")
    def unique_tools(self) -> "DossierOutilsSaveRequest":
        outil_ids = [outil.outil_id for outil in self.outils]
        if len(outil_ids) != len(set(outil_ids)):
            raise ValueError("Un outil ne peut apparaître qu’une seule fois dans le dossier.")
        return self


class DossierOutilsResponse(BaseModel):
    id: UUID
    date_creation: date
    date_deadline: date | None = None
    ne_pas_creer_outils: bool
    date_fin: date | None = None
    etat: Literal["En cours", "Terminé"]
    statut_suivi: Literal["En cours", "Respecté", "Non respecté"]
    outils: list[DossierOutilResponse]
    updated_at: datetime


class CollaborateurOutilsITResponse(BaseModel):
    inapte: bool = False
    id: UUID
    matricule: str | None = None
    nom: str | None = None
    prenom: str | None = None
    fonction: str | None = None
    pole: str | None = None
    date_embauche: date | None = None
    login: str | None = None
    mail_cnto: str | None = None
    dossier: DossierOutilsResponse | None = None


FeedbackStatus = Literal["À tester", "Fonctionne", "Ne fonctionne pas"]


class RetourCommentaireRequest(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    statut: FeedbackStatus = "À tester"
    commentaire: str | None = Field(default=None, max_length=3000)

    @field_validator("commentaire", mode="before")
    @classmethod
    def empty_comment_is_null(cls, value: object) -> object:
        return None if isinstance(value, str) and not value.strip() else value


class RetourCommentaireResponse(BaseModel):
    statut: FeedbackStatus
    commentaire: str | None = None
    updated_at: datetime


class OutilRetourResponse(BaseModel):
    id: UUID
    nom: str
    ticket: str | None = None
    date_debut: date | None = None
    date_fin: date | None = None
    statut_creation: Literal["En cours", "Terminé"]
    retour: RetourCommentaireResponse | None = None


class CollaborateurRetourOutilsResponse(BaseModel):
    date_embauche: date | None = None
    nom_fpr: str | None = None
    date_deadline: date | None = None
    aucun_outil_requis: bool = False
    id: UUID
    matricule: str | None = None
    nom: str | None = None
    prenom: str | None = None
    fonction: str | None = None
    rattachement: str | None = None
    pole: str | None = None
    login: str | None = None
    mail_connecteo: str | None = None
    outils: list[OutilRetourResponse]
    retour_mail_connecteo: RetourCommentaireResponse | None = None

