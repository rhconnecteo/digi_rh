import asyncio
import logging
from datetime import date, datetime
from zoneinfo import ZoneInfo
import psycopg
from psycopg.rows import dict_row
from database import psycopg_connection_url
from auth import authorized_poles_for_user
from creation_fpr.notifications import send_application_notification

logger = logging.getLogger(__name__)

def check_periods(database_url):
    today = datetime.now(ZoneInfo("Indian/Antananarivo")).date()
    with psycopg.connect(psycopg_connection_url(database_url), row_factory=dict_row) as db:
        db.execute("CREATE SCHEMA IF NOT EXISTS mouvement_plus")
        db.execute("""CREATE TABLE IF NOT EXISTS mouvement_plus.rappels_pe_pp (
            suivi_id bigint NOT NULL, echeance date NOT NULL, utilisateur_id text NOT NULL,
            envoye_le timestamptz NOT NULL DEFAULT now(),
            PRIMARY KEY(suivi_id,echeance,utilisateur_id))""")
        db.commit()
        if not db.execute("SELECT pg_try_advisory_lock(72841055) AS locked").fetchone()["locked"]:
            return
        periods = db.execute("""SELECT p.*, COALESCE(f.pole::text,b.poles::text) AS pole
            FROM mouvement_plus.suivi_pe_pp p
            LEFT JOIN LATERAL (SELECT pole FROM creation_fpr WHERE nom_fpr=p.fpr LIMIT 1) f ON true
            LEFT JOIN LATERAL (SELECT poles FROM public.base WHERE matricule=p.matricule LIMIT 1) b ON true
            WHERE p.type_periode IN ('PE','PP','CDD') AND p.decision='En cours'
            AND p.date_fin BETWEEN %s AND %s + 5
            AND NOT EXISTS (SELECT 1 FROM identification_collaborateur ic
                JOIN mouvement_plus.visites_nouvelles_embauches v ON v.identification_id=ic.id
                WHERE ic.matricule_cnto=p.matricule AND v.resultat='Inapte')""",(today,today)).fetchall()
        users = db.execute("""SELECT id,email,role,pole FROM utilisateurs
            WHERE is_active=true AND registration_status='approved' AND role IN ('rh','hrbp')""").fetchall()
        for p in periods:
            for u in users:
                allowed = authorized_poles_for_user(u)
                if not u["email"] or (u["role"]=="hrbp" and str(p["pole"] or "").strip().upper() not in (allowed or [])):
                    continue
                key=(p["id"],p["date_fin"],str(u["id"]))
                if db.execute("SELECT 1 FROM mouvement_plus.rappels_pe_pp WHERE suivi_id=%s AND echeance=%s AND utilisateur_id=%s",key).fetchone():
                    continue
                days=(p["date_fin"]-today).days
                try:
                    send_application_notification([u["email"]],f"Échéance {p['type_periode']} — J-{days}",
                        f"L’échéance {p['type_periode']} du collaborateur {p['matricule']} arrive à échéance le {p['date_fin']:%d/%m/%Y}. Merci de consulter le dossier et de préparer la décision.",p["fpr"])
                    db.execute("INSERT INTO mouvement_plus.rappels_pe_pp(suivi_id,echeance,utilisateur_id) VALUES (%s,%s,%s) ON CONFLICT DO NOTHING",key)
                    db.commit()
                except Exception:
                    db.rollback()
                    logger.exception("Échec du rappel PE/PP")

async def reminder_loop(database_url):
    while True:
        try:
            await asyncio.to_thread(check_periods,database_url)
        except Exception:
            logger.exception("Contrôle des échéances PE/PP impossible")
        await asyncio.sleep(3600)
