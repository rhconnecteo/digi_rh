import base64
import binascii
from datetime import date, datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator


VALIDATION_STATUSES = {"Accordé", "Non accordé"}


class CreationFprRequest(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")

    date_demande: date
    nom_fpr: str | None = None
    direction: str
    pole: str
    fonction: str
    niveau: str
    superieur_hierarchique: str | None = None
    lieu_travail: str | None = None
    nb_subordonnes: int | None = Field(default=0, ge=0)
    motif_demande: str | None = None
    type_de_recrutement: str | None = None
    nombre_a_recruter: int | None = Field(default=1, ge=0)
    effectif_actuel_poste: int | None = Field(default=0, ge=0)
    type_contrat: str | None = None
    statut: str | None = None
    duree: int | None = Field(default=None, ge=0)
    duree_contrat: str | None = None
    date_embauche: date | None = None
    raison_recrutement: str | None = None

    @field_validator("type_de_recrutement")
    @classmethod
    def validate_type_de_recrutement(cls, value: str | None) -> str | None:
        allowed_types = {"Nouveau poste", "Rajout", "Remplacement", "Nomination au poste", "CDD-sation", "CDI-sation"}
        if value is not None and value not in allowed_types:
            raise ValueError(
                "Motif de FPR non reconnu."
            )
        return value

    @model_validator(mode="after")
    def validate_contract_duration(self) -> "CreationFprRequest":
        if self.date_embauche and self.date_embauche < self.date_demande:
            raise ValueError("La date d’intégration souhaitée ne peut pas précéder la demande FPR.")
        if (self.statut or "").casefold() in {"cdd", "stage", "stagiaire"} and not (
            self.duree_contrat or ""
        ).strip():
            raise ValueError(
                "La durée du contrat est obligatoire pour un CDD ou un stage."
            )

        return self


class FonctionFprOption(BaseModel):
    fonction: str
    direction: str
    pole: str
    niveau: str


class FonctionFprCreateRequest(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")

    fonction: str = Field(min_length=1, max_length=255)
    niveau: str = Field(min_length=1, max_length=100)
    statut: str | None = Field(default=None, max_length=100)
    direction: str = Field(min_length=1, max_length=255)
    pole: Literal[
        "SUPPORT",
        "MVOLA",
        "YAS",
        "TERSEA",
        "COMETE",
        "COMEX",
        "OPEN FIELD",
    ]


class CreationFprResponse(BaseModel):
    id: UUID
    demandeur: str | None = None
    compte_demandeur_id: int | None = None
    date_demande: date
    nom_fpr: str | None = None
    direction: str | None = None
    pole: str | None = None
    fonction: str | None = None
    niveau: str | None = None
    superieur_hierarchique: str | None = None
    lieu_travail: str | None = None
    nb_subordonnes: int | None = None
    motif_demande: str | None = None
    type_de_recrutement: str | None = None
    nombre_a_recruter: int | None = None
    effectif_actuel_poste: int | None = None
    type_contrat: str | None = None
    statut: str | None = None
    duree: int | None = None
    duree_contrat: str | None = None
    date_embauche: date | None = None
    raison_recrutement: str | None = None
    res_apurement_backlog: bool = False
    res_sur_demande_do: bool = False
    res_augmentation_ca: bool = False
    res_reorganisation_pole: bool = False
    res_developpement_activite: bool = False
    risque_baisse_revenu: bool = False
    risque_non_atteinte_objectifs: bool = False
    effectif_dir_cdi: int | None = None
    effectif_dir_cdd: int | None = None
    effectif_dir_interimaire: int | None = None
    effectif_dir_stages: int | None = None
    effectif_budget_cdi: int | None = None
    effectif_budget_cdd: int | None = None
    effectif_budget_interimaire: int | None = None
    effectif_budget_stages: int | None = None
    recu_fiche_poste: bool = False
    recu_planning_integration: bool = False
    prevu_budget: bool | None = None
    periode_budget: str | None = None
    statut_validation_responsable: str | None = None
    nom_responsable: str | None = None
    signature_responsable_base64: str | None = None
    date_signature_responsable: date | None = None
    statut_validation_demandeur: str | None = None
    nom_demandeur: str | None = None
    signature_demandeur_base64: str | None = None
    signature_demandeur_scale: float = 0.65
    signature_demandeur_offset_x: float = 0.0
    signature_demandeur_offset_y: float = 0.0
    date_signature_demandeur: date | None = None
    statut_validation_dirop: str | None = None
    nom_dirop: str | None = None
    signature_dirop_base64: str | None = None
    signature_dirop_scale: float = 0.65
    signature_dirop_offset_x: float = 0.0
    signature_dirop_offset_y: float = 0.0
    date_signature_dirop: date | None = None
    statut_validation_dg: str | None = None
    nom_dg: str | None = None
    signature_dg_base64: str | None = None
    signature_dg_scale: float = 0.65
    signature_dg_offset_x: float = 0.0
    signature_dg_offset_y: float = 0.0
    date_signature_dg: date | None = None
    statut_validation_rh: str | None = None
    nom_rh: str | None = None
    signature_rh_base64: str | None = None
    signature_rh_scale: float = 0.65
    signature_rh_offset_x: float = 0.0
    signature_rh_offset_y: float = 0.0
    date_signature_rh: date | None = None
    statut_validation_finance: str | None = None
    nom_finance: str | None = None
    signature_finance_base64: str | None = None
    signature_finance_scale: float = 0.65
    signature_finance_offset_x: float = 0.0
    signature_finance_offset_y: float = 0.0
    date_signature_finance: date | None = None
    statut_validation_direction: str | None = None
    nom_direction: str | None = None
    signature_direction_base64: str | None = None
    date_signature_direction: date | None = None
    date_reception_hrbp: date | None = None
    preparation_rh_complete: bool = False
    validateur_final: str | None = None
    statut_fpr: str | None = None
    created_at: datetime | None = None
    updated_at: datetime | None = None
    motif_refus: str | None = None
    signatures_complete: bool = False


class PreparationRhUpdateRequest(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")

    res_apurement_backlog: bool
    res_sur_demande_do: bool
    res_augmentation_ca: bool
    res_reorganisation_pole: bool
    res_developpement_activite: bool
    risque_baisse_revenu: bool
    risque_non_atteinte_objectifs: bool
    effectif_dir_cdi: int | None = Field(ge=0)
    effectif_dir_cdd: int | None = Field(ge=0)
    effectif_dir_interimaire: int | None = Field(ge=0)
    effectif_dir_stages: int | None = Field(ge=0)
    effectif_budget_cdi: int | None = Field(ge=0)
    effectif_budget_cdd: int | None = Field(ge=0)
    effectif_budget_interimaire: int | None = Field(ge=0)
    effectif_budget_stages: int | None = Field(ge=0)
    recu_fiche_poste: bool
    recu_planning_integration: bool
    prevu_budget: bool
    periode_budget: str | None = None
    validateur_final: Literal["dg", "dirop"]

    @model_validator(mode="after")
    def validate_budget_period(self) -> "PreparationRhUpdateRequest":
        if self.prevu_budget and not self.periode_budget:
            raise ValueError(
                "La période budgétaire est obligatoire si le recrutement est prévu au budget."
            )
        return self


class SignatureUpdateRequest(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    signature_base64: str = Field(min_length=1, max_length=1_400_000)
    signature_scale: float = Field(default=0.65, ge=0.25, le=1.0)
    signature_offset_x: float = Field(default=0.0, ge=-0.5, le=0.5)
    signature_offset_y: float = Field(default=0.0, ge=-0.5, le=0.5)
    statut_validation: str
    motif_refus: str | None = Field(default=None, max_length=4000)
    date_signature: date
    date_reception_hrbp: date | None = None

    @field_validator("signature_base64")
    @classmethod
    def validate_png_signature(cls, value: str) -> str:
        return _validate_png_signature(value)

    @field_validator("statut_validation")
    @classmethod
    def validate_status(cls, value: str) -> str:
        if value not in VALIDATION_STATUSES:
            raise ValueError("Le statut de validation doit être Accordé ou Non accordé.")
        return value

    @model_validator(mode="after")
    def validate_signature_position(self) -> "SignatureUpdateRequest":
        if self.statut_validation == "Non accordé" and not (self.motif_refus or "").strip():
            raise ValueError("Le motif de refus est obligatoire.")
        _validate_signature_position(
            self.signature_scale,
            self.signature_offset_x,
            self.signature_offset_y,
        )
        return self


class SignaturePreviewRequest(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    signature_base64: str | None = Field(default=None, max_length=1_400_000)
    signature_scale: float = Field(default=0.65, ge=0.25, le=1.0)
    signature_offset_x: float = Field(default=0.0, ge=-0.5, le=0.5)
    signature_offset_y: float = Field(default=0.0, ge=-0.5, le=0.5)
    statut_validation: str | None = None
    date_signature: date | None = None
    date_reception_hrbp: date | None = None

    @field_validator("signature_base64")
    @classmethod
    def validate_png_signature(cls, value: str | None) -> str | None:
        return _validate_png_signature(value) if value else value

    @field_validator("statut_validation")
    @classmethod
    def validate_status(cls, value: str | None) -> str | None:
        if value is not None and value not in VALIDATION_STATUSES:
            raise ValueError("Le statut de validation doit être Accordé ou Non accordé.")
        return value

    @model_validator(mode="after")
    def validate_signature_position(self) -> "SignaturePreviewRequest":
        _validate_signature_position(
            self.signature_scale,
            self.signature_offset_x,
            self.signature_offset_y,
        )
        return self


def _validate_signature_position(scale: float, offset_x: float, offset_y: float) -> None:
    max_offset = (1 - scale) / 2
    if abs(offset_x) > max_offset or abs(offset_y) > max_offset:
        raise ValueError(
            "La position doit rester dans la zone visible de signature du PDF."
        )


def _validate_png_signature(value: str) -> str:
    try:
        image = base64.b64decode(value, validate=True)
    except (binascii.Error, ValueError) as error:
        raise ValueError(
            "La signature doit être une image PNG encodée en Base64."
        ) from error

    if not image.startswith(b"\x89PNG\r\n\x1a\n"):
        raise ValueError(
            "La signature doit être une image PNG encodée en Base64."
        )

    return value
