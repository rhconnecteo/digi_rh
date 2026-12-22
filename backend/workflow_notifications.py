import logging
import psycopg
from database import connect_application
from psycopg.rows import dict_row
from creation_fpr.notifications import send_application_notification

logger = logging.getLogger(__name__)

def notify_workflow(database_url, event, reference, nom_fpr=None):
    try:
        with connect_application(database_url, row_factory=dict_row) as connection:
            roles = ['rh'] if event == 'recruitment' else ['it'] if event == 'mail' else []
            rows = connection.execute("""
                SELECT DISTINCT u.email FROM utilisateurs u
                WHERE u.is_active = TRUE AND u.registration_status = 'approved'
                  AND (u.role = ANY(%s) OR (
                    u.role = 'manager' AND %s <> 'recruitment'
                    AND EXISTS (SELECT 1 FROM creation_fpr f
                        WHERE f.nom_fpr = %s AND LOWER(BTRIM(f.superieur_hierarchique)) = LOWER(BTRIM(u.matricule)))
                  ))
            """, (roles, event, nom_fpr)).fetchall()
        subjects = {
            'recruitment': ('FPR validée — recrutement autorisé', 'Toutes les signatures requises sont accordées. Vous pouvez démarrer le recrutement dans Welcome+.'),
            'mail': ('Mail CONNECTEO disponible', 'Le mail professionnel du collaborateur est disponible. Merci de procéder à sa vérification.'),
            'tools': ('Outils IT disponibles pour vérification', 'Tous les outils attribués au collaborateur sont finalisés. Merci de vérifier leur fonctionnement et de renseigner vos retours dans Welcome+.'),
        }
        subject, body = subjects[event]
        emails = [r['email'] for r in rows if r['email']]
        if emails:
            send_application_notification(emails, subject, body, str(reference))
        else:
            logger.warning("No recipient for workflow event %s", event)
    except Exception:
        logger.exception("Workflow notification failed: %s", event)

def safely_notify(callback, *args):
    try:
        callback(*args)
    except Exception:
        logger.exception("Workflow notification failed")
