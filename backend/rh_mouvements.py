import os
import calendar
from datetime import date, timedelta
from typing import Literal
import psycopg
from psycopg.rows import dict_row
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from auth import get_current_user
from database import psycopg_connection_url

router = APIRouter(prefix="/api/rh-mouvements")

def rh_only(user=Depends(get_current_user)):
    if user.get("role") not in ("rh", "admin"):
        raise HTTPException(403, "Accès réservé aux RH et aux administrateurs.")
    return user

def connect():
    return psycopg.connect(psycopg_connection_url(os.environ["DATABASE_URL"]), row_factory=dict_row)

def ensure_schema():
    with connect() as db:
        db.execute("""
        CREATE TABLE IF NOT EXISTS public.suivi_pe_pp (
            id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
            matricule text NOT NULL,
            fpr text NOT NULL,
            motif text NOT NULL,
            type_periode text NOT NULL CHECK (type_periode IN ('PE','PP')),
            date_debut date NOT NULL,
            date_fin date NOT NULL,
            decision text NOT NULL DEFAULT 'En cours',
            commentaire text,
            UNIQUE (matricule, fpr)
        )
        """)
        db.execute("""
        CREATE TABLE IF NOT EXISTS public.historique_pe_pp (
            id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
            suivi_id bigint NOT NULL REFERENCES public.suivi_pe_pp(id),
            ancienne_fin date NOT NULL,
            nouvelle_fin date NOT NULL,
            decision text NOT NULL,
            commentaire text,
            auteur text NOT NULL,
            cree_le timestamptz NOT NULL DEFAULT now()
        )
        """)

@router.get("/collaborateurs")
def collaborateurs(q: str = "", user=Depends(rh_only)):
    with connect() as db:
        return db.execute("""
            SELECT id, matricule, matricule_groupe, nom_prenoms, statut,
                   fonction, rattachement, poles, date_embauche, date_debut_fonction
            FROM public.collaborateur
            WHERE date_depart IS NULL
              AND (matricule ILIKE %s OR nom_prenoms ILIKE %s)
            ORDER BY nom_prenoms LIMIT 50
        """, (f"%{q}%", f"%{q}%")).fetchall()

def fin_periode(debut: date, duree: str):
    if duree == "45j":
        return debut + timedelta(days=44)
    mois = {"2m":2,"3m":3,"6m":6,"1a":12}[duree]
    index = debut.year * 12 + debut.month - 1 + mois
    annee, mois0 = divmod(index, 12)
    jour = min(debut.day, calendar.monthrange(annee, mois0+1)[1])
    return date(annee, mois0+1, jour) - timedelta(days=1)

@router.get("/periodes")
def periodes(user=Depends(rh_only)):
    with connect() as db:
        return db.execute("SELECT * FROM public.suivi_pe_pp ORDER BY date_fin, id").fetchall()

class Decision(BaseModel):
    decision: Literal["Renouvellement","Validée","Fin PE","Fin PP","Abandon de poste","Abandon de formation"]
    duree: Literal["45j","2m","3m","6m","1a"] | None = None
    commentaire: str = ""

@router.put("/periodes/{identifiant}")
def decision(identifiant: int, payload: Decision, user=Depends(rh_only)):
    with connect() as db:
        row = db.execute("SELECT * FROM public.suivi_pe_pp WHERE id=%s FOR UPDATE",(identifiant,)).fetchone()
        if not row:
            raise HTTPException(404,"Période introuvable.")
        if row["decision"] != "En cours":
            raise HTTPException(409,"Période déjà clôturée.")
        fin = row["date_fin"]
        if payload.decision == "Renouvellement":
            if not payload.duree:
                raise HTTPException(422,"Durée obligatoire.")
            fin = fin_periode(fin + timedelta(days=1), payload.duree)
        if payload.decision in ("Fin PE","Fin PP") and payload.decision != "Fin "+row["type_periode"]:
            raise HTTPException(422,"Type de période incorrect.")
        db.execute("""INSERT INTO public.historique_pe_pp
            (suivi_id,ancienne_fin,nouvelle_fin,decision,commentaire,auteur)
            VALUES (%s,%s,%s,%s,%s,%s)""",
            (identifiant,row["date_fin"],fin,payload.decision,payload.commentaire,str(user.get("id",""))))
        return db.execute("""UPDATE public.suivi_pe_pp SET date_fin=%s,decision=%s,commentaire=%s
            WHERE id=%s RETURNING *""",(fin,"En cours" if payload.decision=="Renouvellement" else payload.decision,payload.commentaire,identifiant)).fetchone()
