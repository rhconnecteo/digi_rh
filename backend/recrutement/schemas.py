from datetime import date, datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, model_validator


class ProcessusRecrutementRequest(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    nom_fpr: str = Field(min_length=1)
    duree_reel: int | None = Field(default=None, ge=0)
    facebook: bool = False
    nombre_f: int | None = Field(default=None, ge=0)
    entretien_prevu_f: int | None = Field(default=None, ge=0)
    entretien_realise_f: int | None = Field(default=None, ge=0)
    linkedin: bool = False
    nombre_l: int | None = Field(default=None, ge=0)
    entretien_prevu_l: int | None = Field(default=None, ge=0)
    entretien_realise_l: int | None = Field(default=None, ge=0)
    success_corner: bool = False
    nombre_sc: int | None = Field(default=None, ge=0)
    entretien_prevu_sc: int | None = Field(default=None, ge=0)
    entretien_realise_sc: int | None = Field(default=None, ge=0)
    interne: bool = False
    nombre_i: int | None = Field(default=None, ge=0)
    entretien_prevu_i: int | None = Field(default=None, ge=0)
    entretien_realise_i: int | None = Field(default=None, ge=0)
    speed_recruting: bool = False
    nombre_sr: int | None = Field(default=None, ge=0)
    entretien_prevu_sr: int | None = Field(default=None, ge=0)
    entretien_realise_sr: int | None = Field(default=None, ge=0)
    centre_formation: bool = False
    nombre_cf: int | None = Field(default=None, ge=0)
    entretien_prevu_cf: int | None = Field(default=None, ge=0)
    entretien_realise_cf: int | None = Field(default=None, ge=0)
    annuler: bool = False
    commentaire_annulation: str | None = None
    phasing: str | None = None
    date_cloture: date | None = None
    commentaires: str | None = None

    @model_validator(mode="after")
    def validate_recruitment_state(self) -> "ProcessusRecrutementRequest":
        if self.annuler and not self.commentaire_annulation:
            raise ValueError("Un commentaire est obligatoire pour annuler le recrutement.")
        if (
            not self.annuler
            and (self.phasing or "").casefold() == "embauche"
            and self.date_cloture is None
        ):
            raise ValueError("La date de clôture est obligatoire pour le phasing Embauche.")
        return self


class ProcessusRecrutementResponse(BaseModel):
    id: UUID
    nom_fpr: str
    duree_reel: int | None
    date_deadline: date | None
    facebook: bool
    nombre_f: int | None
    entretien_prevu_f: int | None
    entretien_realise_f: int | None
    linkedin: bool
    nombre_l: int | None
    entretien_prevu_l: int | None
    entretien_realise_l: int | None
    success_corner: bool
    nombre_sc: int | None
    entretien_prevu_sc: int | None
    entretien_realise_sc: int | None
    interne: bool
    nombre_i: int | None
    entretien_prevu_i: int | None
    entretien_realise_i: int | None
    speed_recruting: bool
    nombre_sr: int | None
    entretien_prevu_sr: int | None
    entretien_realise_sr: int | None
    centre_formation: bool
    nombre_cf: int | None
    entretien_prevu_cf: int | None
    entretien_realise_cf: int | None
    annuler: bool
    date_annulation: date | None
    commentaire_annulation: str | None
    phasing: str | None
    date_cloture: date | None
    commentaires: str | None
    created_at: datetime | None
    updated_at: datetime | None
    demandeur: str | None = None
    date_demande: date | None = None
    date_embauche: date | None = None
    pole: str | None = None
    fonction: str | None = None
    statut_fpr: str | None = None
    niveau: str | None = None
    nombre_a_recruter: int | None = None
    type_de_recrutement: str | None = None
    raison_recrutement: str | None = None
    total_cv: int = 0
    statut_recrutement: str
    etat_deadline: str
