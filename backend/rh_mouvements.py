from auth import user_has_authorized_pole, authorized_poles_for_user, authorized_pole_filter
import os
import calendar
from datetime import date, timedelta
from typing import Annotated, Literal
from uuid import UUID
import psycopg
from psycopg.rows import dict_row
from parcours_guard import ensure_parcours_open
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from auth import get_current_user
from database import connect_application, psycopg_connection_url

router = APIRouter(prefix="/api/rh-mouvements")

def rh_only(user=Depends(get_current_user)):
    if user.get("role") not in ("rh", "admin"):
        raise HTTPException(403, "Accès réservé aux RH et aux administrateurs.")
    return user

def connect():
    return connect_application(psycopg_connection_url(os.environ["DATABASE_URL"]), row_factory=dict_row)

def ensure_schema():
    with connect() as db:
        # Preserve old bigint records separately; never truncate or delete them.
        for table in ("mouvements_internes", "affiliations_sante", "visites_embauche"):
            column = db.execute("SELECT data_type FROM information_schema.columns WHERE table_schema='mouvement_plus' AND table_name=%s AND column_name='collaborateur_id'", (table,)).fetchone()
            if column and column["data_type"] == "bigint":
                db.execute(f"ALTER TABLE mouvement_plus.{table} DROP CONSTRAINT IF EXISTS {table}_collaborateur_id_fkey")
                db.execute(f"ALTER TABLE mouvement_plus.{table} RENAME TO {table}_legacy_bigint")
        db.execute("CREATE TABLE IF NOT EXISTS mouvement_plus.affiliations_sante (collaborateur_id uuid REFERENCES public.base(id), organisme text NOT NULL CHECK (organisme IN ('OSTIE','FUNHECE','ASCOMA')), beneficiaire text NOT NULL, numero text, etat text, date_affiliation date, auteur text NOT NULL, PRIMARY KEY(collaborateur_id,organisme,beneficiaire))")
        db.execute("""CREATE TABLE IF NOT EXISTS mouvement_plus.affiliations_ascoma (
            identification_id uuid NOT NULL REFERENCES identification_collaborateur(id),
            beneficiaire text NOT NULL, numero text, etat text, date_affiliation date,
            auteur text NOT NULL, PRIMARY KEY(identification_id,beneficiaire))""")
        visit_column = db.execute("SELECT data_type FROM information_schema.columns WHERE table_schema='mouvement_plus' AND table_name='visites_nouvelles_embauches' AND column_name='identification_id'").fetchone()
        if visit_column and visit_column["data_type"] == "bigint":
            db.execute("ALTER TABLE mouvement_plus.visites_nouvelles_embauches RENAME TO visites_nouvelles_embauches_legacy_bigint")
        db.execute("CREATE TABLE IF NOT EXISTS mouvement_plus.visites_nouvelles_embauches (identification_id uuid PRIMARY KEY REFERENCES identification_collaborateur(id), date_visite date NOT NULL, resultat text CHECK (resultat IN ('Apte','Inapte')), auteur text NOT NULL)")
        db.execute("ALTER TABLE mouvement_plus.visites_nouvelles_embauches ADD COLUMN IF NOT EXISTS commentaire text")
        db.execute("CREATE TABLE IF NOT EXISTS mouvement_plus.visites_embauche (collaborateur_id uuid PRIMARY KEY REFERENCES public.base(id), date_visite date NOT NULL, resultat text CHECK (resultat IN ('Apte','Inapte')), auteur text NOT NULL)")
        db.execute("ALTER TABLE identification_collaborateur ADD COLUMN IF NOT EXISTS formation_necessaire boolean NOT NULL DEFAULT false")
        db.execute("""CREATE TABLE IF NOT EXISTS mouvement_plus.mouvements_internes (id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, collaborateur_id uuid NOT NULL REFERENCES public.base(id), fpr text NOT NULL, motif text NOT NULL, ancien_matricule text NOT NULL, nouveau_matricule text NOT NULL, nom_prenoms text, ancienne_fonction text, nouvelle_fonction text, ancien_statut text, nouveau_statut text, date_effet date NOT NULL, date_fin_contrat date, auteur text, cree_le timestamptz DEFAULT now(), UNIQUE(collaborateur_id,fpr))""")
        db.execute("""
        CREATE TABLE IF NOT EXISTS mouvement_plus.suivi_pe_pp (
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
        db.execute("ALTER TABLE mouvement_plus.suivi_pe_pp DROP CONSTRAINT IF EXISTS suivi_pe_pp_type_periode_check")
        db.execute("ALTER TABLE mouvement_plus.suivi_pe_pp ADD CONSTRAINT suivi_pe_pp_type_periode_check CHECK (type_periode IN ('PE','PP','CDD'))")
        db.execute("ALTER TABLE mouvement_plus.suivi_pe_pp ADD COLUMN IF NOT EXISTS echeance_initiale date")
        db.execute("ALTER TABLE mouvement_plus.suivi_pe_pp ADD COLUMN IF NOT EXISTS duree_initiale text")
        db.execute("ALTER TABLE mouvement_plus.suivi_pe_pp ADD COLUMN IF NOT EXISTS duree_renouvellement text")
        db.execute("ALTER TABLE mouvement_plus.suivi_pe_pp ADD COLUMN IF NOT EXISTS renouvelable boolean")
        db.execute("""
        CREATE TABLE IF NOT EXISTS mouvement_plus.historique_pe_pp (
            id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
            suivi_id bigint NOT NULL REFERENCES mouvement_plus.suivi_pe_pp(id),
            ancienne_fin date NOT NULL,
            nouvelle_fin date NOT NULL,
            decision text NOT NULL,
            commentaire text,
            auteur text NOT NULL,
            cree_le timestamptz NOT NULL DEFAULT now()
        )
        """)

        db.execute("""INSERT INTO mouvement_plus.suivi_pe_pp (matricule,fpr,motif,type_periode,date_debut,date_fin,echeance_initiale,renouvelable)
        SELECT nouveau_matricule,fpr,motif,'CDD',date_effet,date_fin_contrat,date_fin_contrat,true FROM mouvement_plus.mouvements_internes WHERE motif='CDD-sation' AND date_fin_contrat IS NOT NULL ON CONFLICT (matricule,fpr) DO NOTHING""")
        db.execute("""UPDATE mouvement_plus.suivi_pe_pp p SET echeance_initiale=COALESCE(
            (SELECT h.ancienne_fin FROM mouvement_plus.historique_pe_pp h WHERE h.suivi_id=p.id ORDER BY h.id LIMIT 1),p.date_fin)
            WHERE p.echeance_initiale IS NULL""")
        db.execute("""
        CREATE TABLE IF NOT EXISTS mouvement_plus.suivi_formation (
          id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
          matricule text NOT NULL, fpr text NOT NULL, formateur text NOT NULL,
          date_debut date NOT NULL, date_fin date NOT NULL,
          decision text NOT NULL DEFAULT 'En cours', commentaire text,
          UNIQUE(matricule,fpr), CHECK(date_fin >= date_debut)
        )
        """)

        db.execute("ALTER TABLE mouvement_plus.suivi_formation ALTER COLUMN date_debut DROP NOT NULL, ALTER COLUMN date_fin DROP NOT NULL")
        db.execute("ALTER TABLE mouvement_plus.suivi_formation ADD COLUMN IF NOT EXISTS formateur_id bigint")
        db.execute("ALTER TABLE mouvement_plus.suivi_formation ADD COLUMN IF NOT EXISTS resultat_formateur text")
        db.execute("ALTER TABLE mouvement_plus.suivi_formation ADD COLUMN IF NOT EXISTS commentaire_formateur text")
        db.execute("ALTER TABLE mouvement_plus.suivi_formation ADD COLUMN IF NOT EXISTS decision_rh text")
        db.execute("ALTER TABLE mouvement_plus.suivi_formation ADD COLUMN IF NOT EXISTS commentaire_rh text")
        db.execute("ALTER TABLE mouvement_plus.suivi_formation ADD COLUMN IF NOT EXISTS date_affectation timestamptz, ADD COLUMN IF NOT EXISTS date_resultat timestamptz, ADD COLUMN IF NOT EXISTS date_validation timestamptz")
        db.execute("ALTER TABLE mouvement_plus.suivi_formation ALTER COLUMN date_affectation SET DEFAULT now()")
        db.execute("""UPDATE mouvement_plus.suivi_formation SET decision=resultat_formateur WHERE decision=\'En cours\' AND resultat_formateur IN (\'Fin de formation\',\'Formation terminée\',\'Validée\',\'Non validée\',\'Abandon de formation\',\'Abandon de poste\',\'Formation non nécessaire\')""")
        # Index the join used by the health and formation dashboards (Digi_RH only).
        db.execute("CREATE INDEX IF NOT EXISTS digi_rh_identification_mat_fpr_idx ON mouvement_plus.identification_collaborateur (matricule_cnto, nom_fpr)")
        db.execute("CREATE INDEX IF NOT EXISTS digi_rh_formation_formateur_date_idx ON mouvement_plus.suivi_formation (formateur_id, date_fin, id)")

@router.get("/collaborateurs")
def collaborateurs(q: str = "", user=Depends(rh_only)):
    with connect() as db:
        return db.execute("""
            SELECT id, matricule, matricule_groupe, nom_prenoms, statut,
                   fonction, rattachement, poles, date_embauche, NULL::date AS date_debut_fonction
            FROM public.base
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
        return db.execute(f"""
            SELECT p.id, ic.matricule_cnto AS matricule, ic.nom_fpr AS fpr,
              concat_ws(' ',ic.nom,ic.prenom) AS nom_prenoms, cf.fonction,
              ic.statut, cf.type_de_recrutement AS motif,
              CASE WHEN cf.type_de_recrutement='Nomination au poste' THEN 'PP' ELSE 'PE' END AS type_periode,
              COALESCE(p.date_debut,ic.date_embauche) AS date_debut,
              EXISTS (SELECT 1 FROM mouvement_plus.historique_pe_pp h WHERE h.suivi_id=p.id AND h.decision='Renouvellement') OR COALESCE(p.date_fin>p.echeance_initiale,false) AS deja_renouvele,
              p.date_fin, p.echeance_initiale, p.duree_initiale, p.duree_renouvellement, p.renouvelable,
              CASE WHEN p.date_fin > p.echeance_initiale THEN p.date_fin END AS nouvelle_echeance,
              COALESCE(p.decision,'À renseigner') AS decision, p.commentaire
            FROM identification_collaborateur ic
            JOIN creation_fpr cf ON cf.nom_fpr=ic.nom_fpr
            LEFT JOIN mouvement_plus.suivi_pe_pp p ON p.matricule=ic.matricule_cnto AND p.fpr=ic.nom_fpr
            WHERE upper(trim(ic.statut))='CDI' AND NULLIF(trim(ic.matricule_cnto),'') IS NOT NULL
              AND ({ELIGIBLE_FPR})
            UNION ALL
            SELECT p.id,m.nouveau_matricule,m.fpr,m.nom_prenoms,m.nouvelle_fonction,m.nouveau_statut,m.motif,CASE WHEN m.motif='CDD-sation' THEN 'CDD' WHEN m.motif='Nomination au poste' THEN 'PP' ELSE 'PE' END,COALESCE(p.date_debut,m.date_effet),
              EXISTS (SELECT 1 FROM mouvement_plus.historique_pe_pp h WHERE h.suivi_id=p.id AND h.decision='Renouvellement') OR COALESCE(p.date_fin>p.echeance_initiale,false),
              p.date_fin,p.echeance_initiale,p.duree_initiale,p.duree_renouvellement,p.renouvelable,
              CASE WHEN p.date_fin>p.echeance_initiale THEN p.date_fin END,COALESCE(p.decision,'À renseigner'),p.commentaire
            FROM mouvement_plus.mouvements_internes m LEFT JOIN mouvement_plus.suivi_pe_pp p ON m.nouveau_matricule=p.matricule AND m.fpr=p.fpr
            WHERE (upper(trim(m.nouveau_statut))='CDI' OR m.motif='CDD-sation') AND NOT EXISTS (SELECT 1 FROM identification_collaborateur ic WHERE ic.matricule_cnto=m.nouveau_matricule AND ic.nom_fpr=m.fpr AND upper(trim(ic.statut))='CDI')
            ORDER BY date_fin NULLS FIRST, nom_prenoms
        """).fetchall()

class Decision(BaseModel):
    decision: Literal["Renouvellement","En cours","Fin PE","Fin PP","Fin CDD","Validée","Abandon de poste"]
    duree: Literal["45j","2m","3m","6m","1a"] | None = None
    commentaire: str = ""
    renouvelable: bool | None = None

@router.put("/periodes/{identifiant}")
def decision(identifiant: int, payload: Decision, user=Depends(rh_only)):
    with connect() as db:
        row = db.execute("SELECT * FROM mouvement_plus.suivi_pe_pp WHERE id=%s FOR UPDATE",(identifiant,)).fetchone()
        if not row:
            raise HTTPException(404,"Période introuvable.")
        ensure_parcours_open(db,matricule=row['matricule'])
        if row["decision"] != "En cours":
            raise HTTPException(409,"Période déjà clôturée.")
        fin = row["date_fin"]
        if payload.decision == "Renouvellement":
            if row["type_periode"] != "CDD" and ((row["echeance_initiale"] and row["date_fin"] > row["echeance_initiale"]) or db.execute("SELECT 1 FROM mouvement_plus.historique_pe_pp WHERE suivi_id=%s AND decision=%s",(identifiant,"Renouvellement")).fetchone()):
                raise HTTPException(409,"Un seul renouvellement est autorisé.")
            if payload.renouvelable is not True:
                raise HTTPException(422,"Indiquer que la période est renouvelable.")
            if not payload.duree:
                raise HTTPException(422,"Durée obligatoire.")
            fin = fin_periode(fin + timedelta(days=1), payload.duree)
        if payload.decision in ("Fin PE","Fin PP","Fin CDD") and payload.decision != "Fin "+row["type_periode"]:
            raise HTTPException(422,"Type de période incorrect.")
        db.execute("""INSERT INTO mouvement_plus.historique_pe_pp
            (suivi_id,ancienne_fin,nouvelle_fin,decision,commentaire,auteur)
            VALUES (%s,%s,%s,%s,%s,%s)""",
            (identifiant,row["date_fin"],fin,payload.decision,payload.commentaire,str(user.get("id",""))))
        if row["type_periode"]=="CDD" and payload.decision=="Renouvellement":
            db.execute("UPDATE mouvement_plus.mouvements_internes SET date_fin_contrat=%s WHERE fpr=%s AND nouveau_matricule=%s",(fin,row["fpr"],row["matricule"]))
        return db.execute("""UPDATE mouvement_plus.suivi_pe_pp SET date_fin=%s,decision=%s,commentaire=%s,
            renouvelable=COALESCE(%s,renouvelable),
            duree_renouvellement=COALESCE(%s,duree_renouvellement)
            WHERE id=%s RETURNING *""",(fin,"En cours" if payload.decision=="Renouvellement" else payload.decision,payload.commentaire,payload.renouvelable,payload.duree if payload.decision=="Renouvellement" else None,identifiant)).fetchone()


from pydantic import Field
from recrutement.router import ELIGIBLE_FPR

class PeriodeCreate(BaseModel):
    matricule: str = Field(min_length=1)
    fpr: str = Field(min_length=1)
    motif: Literal["Nouveau poste","Rajout","Remplacement","Basculement CDD","Basculement CDI","Nomination au poste","CDI-sation","CDD-sation"]
    date_debut: date
    duree: Literal["45j","2m","3m","6m","1a"]
    renouvelable: bool | None = None

@router.post("/periodes", status_code=201)
def create_periode(payload: PeriodeCreate, user=Depends(rh_only)):
    with connect() as db:
        ensure_parcours_open(db,matricule=payload.matricule)
        fpr = db.execute(f"SELECT cf.nom_fpr, cf.type_de_recrutement FROM creation_fpr cf WHERE cf.nom_fpr=%s AND ({ELIGIBLE_FPR})", (payload.fpr,)).fetchone()
        interne=db.execute("SELECT 1 FROM mouvement_plus.mouvements_internes WHERE fpr=%s AND nouveau_matricule=%s AND motif=%s AND upper(trim(nouveau_statut))='CDI'",(payload.fpr,payload.matricule,payload.motif)).fetchone()
        if not interne:
            if not fpr or fpr["type_de_recrutement"] != payload.motif:
                raise HTTPException(422,"FPR validée et motif correspondant requis.")
            if not db.execute("SELECT 1 FROM identification_collaborateur WHERE matricule_cnto=%s AND nom_fpr=%s AND upper(trim(statut))='CDI'",(payload.matricule,payload.fpr)).fetchone():
                raise HTTPException(422,"Collaborateur actif requis.")
        row = db.execute("""INSERT INTO mouvement_plus.suivi_pe_pp (matricule,fpr,motif,type_periode,date_debut,date_fin,echeance_initiale,duree_initiale,renouvelable)
        VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s) ON CONFLICT (matricule,fpr) DO NOTHING RETURNING *""",
        (payload.matricule,payload.fpr,payload.motif,"PP" if payload.motif=="Nomination au poste" else "PE",payload.date_debut,fin_periode(payload.date_debut,payload.duree),fin_periode(payload.date_debut,payload.duree),payload.duree,payload.renouvelable)).fetchone()
        if not row:
            raise HTTPException(409,"Période déjà enregistrée.")
        return row

@router.get("/periodes/{identifiant}/historique")
def historique(identifiant:int,user=Depends(rh_only)):
    with connect() as db:
        return db.execute("SELECT * FROM mouvement_plus.historique_pe_pp WHERE suivi_id=%s ORDER BY cree_le DESC",(identifiant,)).fetchall()

class FormationCreate(BaseModel):
    matricule: str = Field(min_length=1)
    fpr: str = Field(min_length=1)
    formateur_id: int

class FormationDecision(BaseModel):
    decision: Literal["En cours","Formation non nécessaire","Fin de formation","Formation terminée","Validée","Non validée","Abandon de formation","Abandon de poste"]
    commentaire: str = Field(min_length=1)
    date_debut: date | None = None
    date_fin: date | None = None

def formation_access(user=Depends(get_current_user)):
    if user.get("role") not in ("rh","hrbp","admin","formateur"):
        raise HTTPException(403,"Accès interdit.")
    return user

@router.get("/formations/options")
def formation_options(user=Depends(formation_access)):
    if user["role"] == "formateur":
        raise HTTPException(403,"Affectation réservée aux RH et HRBP.")
    with connect() as db:
        return {
            "formateurs":[{"id":t["id"],"nom_prenom":t["nom_prenom"],"poles":authorized_poles_for_user(t)} for t in db.execute("SELECT id,nom_prenom,role,pole FROM utilisateurs WHERE role='formateur' AND is_active AND registration_status='approved' ORDER BY nom_prenom").fetchall()],
            "collaborateurs":[c for c in db.execute(f"""SELECT DISTINCT ic.matricule_cnto AS matricule,ic.nom_fpr AS fpr,cf.pole,ic.formation_necessaire,concat_ws(' ',ic.nom,ic.prenom) AS nom_prenoms
            FROM identification_collaborateur ic JOIN creation_fpr cf ON cf.nom_fpr=ic.nom_fpr
            WHERE NULLIF(trim(ic.matricule_cnto),'') IS NOT NULL AND ({ELIGIBLE_FPR})
            AND NOT EXISTS (SELECT 1 FROM mouvement_plus.suivi_formation sf WHERE sf.matricule=ic.matricule_cnto AND sf.fpr=ic.nom_fpr)
            ORDER BY nom_prenoms""").fetchall() if user_has_authorized_pole(user,c["pole"])]
        }

@router.get("/formations")
def formations(user=Depends(formation_access)):
    with connect() as db:
        query="""SELECT sf.*, concat_ws(' ',ic.nom,ic.prenom) AS nom_prenoms
        FROM mouvement_plus.suivi_formation sf LEFT JOIN identification_collaborateur ic
        ON ic.matricule_cnto=sf.matricule AND ic.nom_fpr=sf.fpr"""
        if user["role"]=="formateur":
            return db.execute(query+" WHERE sf.formateur_id=%s AND sf.resultat_formateur IS DISTINCT FROM 'Formation non nécessaire' ORDER BY sf.date_fin,sf.id",(user["id"],)).fetchall()
        if user["role"] == "hrbp":
            return db.execute(query+" WHERE EXISTS (SELECT 1 FROM creation_fpr cf WHERE cf.nom_fpr=sf.fpr AND LOWER(BTRIM(cf.pole))=ANY(%s::text[])) ORDER BY sf.date_fin,sf.id",([p.lower() for p in authorized_poles_for_user(user) or []],)).fetchall()
        return db.execute(query+" ORDER BY sf.date_fin,sf.id").fetchall()

@router.get("/formations/dashboard")
def formation_dashboard(
    user=Depends(formation_access),
    page_size: Annotated[int, Query(ge=1, le=100)] = 10,
    offset: Annotated[int, Query(ge=0)] = 0,
    q: Annotated[str, Query(max_length=200)] = "",
):
    """One paginated response, with indicators calculated on all authorized rows.

    Assignment choices are still available through /formations/options, but
    are fetched only when opening the assignment form.
    """
    assigned = """SELECT sf.id::text AS id, sf.matricule, sf.fpr,
        concat_ws(' ',ic.nom,ic.prenom) AS nom_prenoms, sf.formateur,
        sf.date_debut, sf.date_fin, sf.resultat_formateur, sf.commentaire_formateur,
        sf.decision, false AS pending, sf.id AS sort_id
        FROM mouvement_plus.suivi_formation sf LEFT JOIN identification_collaborateur ic
          ON ic.matricule_cnto=sf.matricule AND ic.nom_fpr=sf.fpr"""
    params = []
    if user["role"] == "formateur":
        assigned += " WHERE sf.formateur_id=%s AND sf.resultat_formateur IS DISTINCT FROM 'Formation non nécessaire'"
        params.append(user["id"])
    elif user["role"] == "hrbp":
        assigned += """ WHERE EXISTS (SELECT 1 FROM creation_fpr cf WHERE cf.nom_fpr=sf.fpr
           AND LOWER(BTRIM(cf.pole))=ANY(%s::text[]))"""
        params.append([p.lower() for p in authorized_poles_for_user(user) or []])

    combined = assigned
    if user["role"] != "formateur":
        pole_filter = authorized_pole_filter(user, "cf.pole")
        pending = f"""SELECT 'pending-' || c.matricule || '-' || c.fpr AS id,
            c.matricule, c.fpr, c.nom_prenoms, NULL::text AS formateur,
            NULL::date AS date_debut, NULL::date AS date_fin, 'À affecter' AS resultat_formateur,
            NULL::text AS commentaire_formateur, 'À affecter' AS decision,
            true AS pending, NULL::bigint AS sort_id
          FROM (SELECT DISTINCT ic.matricule_cnto AS matricule, ic.nom_fpr AS fpr,
                cf.pole, concat_ws(' ',ic.nom,ic.prenom) AS nom_prenoms
            FROM identification_collaborateur ic JOIN creation_fpr cf ON cf.nom_fpr=ic.nom_fpr
            WHERE NULLIF(trim(ic.matricule_cnto),'') IS NOT NULL
              AND ic.formation_necessaire IS TRUE AND ({ELIGIBLE_FPR})
              AND NOT EXISTS (SELECT 1 FROM mouvement_plus.suivi_formation sf
                  WHERE sf.matricule=ic.matricule_cnto AND sf.fpr=ic.nom_fpr)"""
        if pole_filter:
            pending += " AND (" + pole_filter[0] + ")"
            params.extend(pole_filter[1])
        combined += " UNION ALL " + pending + ") c"

    ordering = "pending DESC, CASE WHEN pending THEN nom_prenoms END, date_fin NULLS LAST, sort_id, matricule, fpr"
    with connect() as db:
        return db.execute(f"""WITH data AS MATERIALIZED ({combined}),
            filtered AS (SELECT * FROM data WHERE strpos(lower(concat_ws(' ',matricule,nom_prenoms,fpr,formateur,decision)),lower(%s))>0 OR %s=''),
            page_rows AS (SELECT * FROM filtered ORDER BY {ordering} LIMIT %s OFFSET %s)
            SELECT
              (SELECT COALESCE(jsonb_agg(to_jsonb(p)-'sort_id' ORDER BY {ordering}), '[]'::jsonb) FROM page_rows p) AS items,
              (SELECT count(*) FROM filtered) AS total,
              jsonb_build_object(
                'pending',count(*) FILTER (WHERE pending),
                'assigned',count(*) FILTER (WHERE NOT pending),
                'unplanned',count(*) FILTER (WHERE NOT pending AND decision='En cours' AND date_debut IS NULL),
                'ongoing',count(*) FILTER (WHERE NOT pending AND decision='En cours' AND date_debut IS NOT NULL AND COALESCE(resultat_formateur,'') IN ('','En cours')),
                'closed',count(*) FILTER (WHERE NOT pending AND decision IS DISTINCT FROM 'En cours')
              ) AS kpis
            FROM data""", (*params,q,q,page_size,offset)).fetchone()


class FormationBatchCandidate(BaseModel):
    matricule: str = Field(min_length=1)
    fpr: str = Field(min_length=1)

class FormationBatchCreate(BaseModel):
    formateur_id: int
    collaborateurs: list[FormationBatchCandidate] = Field(min_length=1, max_length=500)

def _assign_formation(db,payload,user):
    ensure_parcours_open(db,matricule=payload.matricule)
    trainer=db.execute("SELECT id,nom_prenom,role,pole FROM utilisateurs WHERE id=%s AND role='formateur' AND is_active AND registration_status='approved'",(payload.formateur_id,)).fetchone()
    if not trainer:
        raise HTTPException(422,"Formateur actif requis.")
    candidate=db.execute(f"""SELECT cf.pole FROM identification_collaborateur ic JOIN creation_fpr cf ON cf.nom_fpr=ic.nom_fpr
    WHERE ic.matricule_cnto=%s AND ic.nom_fpr=%s AND ({ELIGIBLE_FPR})""",(payload.matricule,payload.fpr)).fetchone()
    if not candidate:
        raise HTTPException(422,"Collaborateur identifié et FPR validée requis.")
    if not user_has_authorized_pole(user,candidate["pole"]):
        raise HTTPException(403,"Pôle non autorisé.")
    if not user_has_authorized_pole(trainer,candidate["pole"]):
        raise HTTPException(422,"Ce formateur n’est pas habilité pour le pôle du collaborateur.")
    db.execute("UPDATE identification_collaborateur SET formation_necessaire=true WHERE matricule_cnto=%s AND nom_fpr=%s",(payload.matricule,payload.fpr))
    row=db.execute("""INSERT INTO mouvement_plus.suivi_formation (matricule,fpr,formateur,formateur_id,date_debut,date_fin)
    VALUES (%s,%s,%s,%s,%s,%s) ON CONFLICT (matricule,fpr) DO NOTHING RETURNING *""",
    (payload.matricule,payload.fpr,trainer["nom_prenom"],trainer["id"],None,None)).fetchone()
    if not row:
        raise HTTPException(409,"Formation déjà enregistrée.")
    return row

@router.post("/formations",status_code=201)
def create_formation(payload:FormationCreate,user=Depends(formation_access)):
    if user["role"] == "formateur":
        raise HTTPException(403,"Affectation réservée aux RH et HRBP.")
    with connect() as db:
        return _assign_formation(db,payload,user)

@router.post("/formations/batch",status_code=201)
def create_formations_batch(payload:FormationBatchCreate,user=Depends(formation_access)):
    if user["role"] == "formateur":
        raise HTTPException(403,"Affectation réservée aux RH et HRBP.")
    with connect() as db:
        with db.transaction():
            return [_assign_formation(db,FormationCreate(matricule=m,fpr=f,formateur_id=payload.formateur_id),user)
                    for m,f in sorted({(c.matricule,c.fpr) for c in payload.collaborateurs})]

@router.put("/formations/{identifiant}")
def update_formation(identifiant:int,payload:FormationDecision,user=Depends(formation_access)):
    with connect() as db:
        row=db.execute("SELECT * FROM mouvement_plus.suivi_formation WHERE id=%s FOR UPDATE",(identifiant,)).fetchone()
        if not row or (user["role"]=="formateur" and row["formateur_id"]!=user["id"]):
            raise HTTPException(404,"Formation introuvable.")
        ensure_parcours_open(db,matricule=row['matricule'])
        if user["role"] != "formateur":
            raise HTTPException(403,"Seul le formateur peut renseigner le résultat.")
        if row["decision"]!="En cours":
            raise HTTPException(409,"Formation déjà clôturée.")
        debut=payload.date_debut or row["date_debut"]
        fin=payload.date_fin or row["date_fin"]
        if payload.decision!="Formation non nécessaire" and (not debut or not fin):
            raise HTTPException(422,"Dates de formation requises.")
        if debut and fin and fin<debut:
            raise HTTPException(422,"Dates incohérentes.")
        return db.execute("""UPDATE mouvement_plus.suivi_formation SET
            date_resultat=CASE WHEN %s='En cours' THEN NULL ELSE now() END,
            resultat_formateur=%s,commentaire_formateur=%s,date_debut=%s,date_fin=%s,decision=%s
            WHERE id=%s RETURNING *""",(payload.decision,payload.decision,payload.commentaire,debut,fin,payload.decision,identifiant)).fetchone()


class MouvementCreate(BaseModel):
    collaborateur_id: UUID
    motif: Literal['Nomination au poste','CDD-sation','CDI-sation']
    nouvelle_fonction: str | None = None
    nouveau_matricule: str | None = None
    date_effet: date
    duree: Literal["45j","2m","3m","6m","1a"] | None = None
    date_fin_contrat: date | None = None

@router.get("/internes")
def mouvements_internes(user=Depends(rh_only)):
    with connect() as db:
        return db.execute("SELECT * FROM mouvement_plus.mouvements_internes ORDER BY id DESC").fetchall()

def reference_mouvement(db, motif, effet):
    prefix = {"Nomination au poste":"FNP","CDD-sation":"FCDD","CDI-sation":"FCDI"}[motif]
    rows = db.execute("SELECT fpr FROM mouvement_plus.mouvements_internes WHERE motif=%s",(motif,)).fetchall()
    numbers = [int(r["fpr"][len(prefix):-6]) for r in rows if r["fpr"].startswith(prefix) and r["fpr"][len(prefix):-6].isdigit() and r["fpr"][-6:].isdigit()]
    return f"{prefix}{max(numbers,default=0)+1}{effet:%m%Y}"

@router.get("/internes/reference")
def reference_interne(motif: Literal["Nomination au poste","CDD-sation","CDI-sation"], date_effet: date, user=Depends(rh_only)):
    with connect() as db:
        return {"reference": reference_mouvement(db,motif,date_effet)}

@router.post("/internes",status_code=201)
def appliquer_mouvement(payload:MouvementCreate,user=Depends(rh_only)):
    if payload.date_effet > date.today():
        raise HTTPException(422,"Appliquer le mouvement à sa date d'effet.")
    with connect() as db:
        db.execute("LOCK TABLE public.base IN SHARE ROW EXCLUSIVE MODE")
        c=db.execute("SELECT * FROM public.base WHERE id=%s AND date_depart IS NULL FOR UPDATE",(payload.collaborateur_id,)).fetchone()
        if not c:
            raise HTTPException(422,"Collaborateur actif requis.")
        ensure_parcours_open(db,base_id=payload.collaborateur_id)
        motif=payload.motif
        db.execute("LOCK TABLE mouvement_plus.mouvements_internes IN SHARE ROW EXCLUSIVE MODE")
        ref=reference_mouvement(db,motif,payload.date_effet)
        fonction=(payload.nouvelle_fonction or "").strip() if motif=="Nomination au poste" else c["fonction"]
        if not fonction:
            raise HTTPException(422,"Nouvelle fonction obligatoire.")
        mat=c["matricule"]
        statut=c["statut"]
        if motif!="Nomination au poste":
            mat=(payload.nouveau_matricule or "").strip().upper()
            if not (c["matricule"] or "").upper().startswith("CI") or not mat.startswith("CN") or len(mat)<=2:
                raise HTTPException(422,"Ancien matricule CI et nouveau matricule CN requis.")
            statut="CDI" if motif=="CDI-sation" else "CDD"
        if db.execute("SELECT 1 FROM public.base WHERE upper(trim(matricule))=upper(trim(%s)) AND id<>%s",(mat,c["id"])).fetchone():
            raise HTTPException(409,"Matricule déjà attribué.")
        if db.execute("SELECT 1 FROM mouvement_plus.mouvements_internes WHERE collaborateur_id=%s AND fpr=%s",(c["id"],ref)).fetchone():
            raise HTTPException(409,"Mouvement déjà appliqué.")
        if motif=="CDD-sation" and (not payload.date_fin_contrat or payload.date_fin_contrat<payload.date_effet):
            raise HTTPException(422,"Échéance CDD obligatoire.")
        row=db.execute("""INSERT INTO mouvement_plus.mouvements_internes (collaborateur_id,fpr,motif,ancien_matricule,nouveau_matricule,nom_prenoms,ancienne_fonction,nouvelle_fonction,ancien_statut,nouveau_statut,date_effet,date_fin_contrat,auteur)
        VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s) RETURNING *""",(c["id"],ref,motif,c["matricule"],mat,c["nom_prenoms"],c["fonction"],fonction,c["statut"],statut,payload.date_effet,payload.date_fin_contrat,str(user["id"]))).fetchone()
        db.execute("""UPDATE public.base SET matricule=%s,statut=%s,fonction=%s,fpr=%s WHERE id=%s""",(mat,statut,fonction,ref,c["id"]))
        if (statut or "").upper()=="CDI" and payload.duree:
            fin=fin_periode(payload.date_effet,payload.duree)
            db.execute("""INSERT INTO mouvement_plus.suivi_pe_pp (matricule,fpr,motif,type_periode,date_debut,date_fin,echeance_initiale,duree_initiale) VALUES (%s,%s,%s,%s,%s,%s,%s,%s)""",(mat,ref,motif,"PP" if motif=="Nomination au poste" else "PE",payload.date_effet,fin,fin,payload.duree))
        if motif=="CDD-sation":
            db.execute("""INSERT INTO mouvement_plus.suivi_pe_pp (matricule,fpr,motif,type_periode,date_debut,date_fin,echeance_initiale,renouvelable)
            VALUES (%s,%s,%s,'CDD',%s,%s,%s,true)""",(mat,ref,motif,payload.date_effet,payload.date_fin_contrat,payload.date_fin_contrat))
        return row

def hse_only(user=Depends(get_current_user)):
    if user.get("role") not in ("hse","admin"):
        raise HTTPException(403,"Accès HSE réservé.")
    return user

NOUVELLE_EMBAUCHE = """NULLIF(trim(ic.matricule_cnto),'') IS NOT NULL AND ic.date_embauche IS NOT NULL AND NULLIF(trim(ic.nom_fpr),'') IS NOT NULL"""

@router.get("/sante/visites")
def visites_embauche(
    organisme: Literal["OSTIE","FUNHECE"]="OSTIE", user=Depends(hse_only),
    page_size: Annotated[int | None, Query(ge=1, le=100)] = None,
    offset: Annotated[int, Query(ge=0)] = 0,
    q: Annotated[str, Query(max_length=200)] = "",
):
    statuts = ["CDI","CDD"] if organisme=="OSTIE" else ["INTERIMAIRE"]
    base = f"""SELECT ic.id,ic.matricule_cnto AS matricule,concat_ws(' ',ic.nom,ic.prenom) AS nom_prenoms,ic.date_embauche,ic.statut,v.date_visite,v.resultat,v.commentaire
        FROM identification_collaborateur ic
        LEFT JOIN mouvement_plus.visites_nouvelles_embauches v ON v.identification_id=ic.id
        WHERE {NOUVELLE_EMBAUCHE} AND upper(translate(trim(ic.statut),'ÉÈéè','EEEE')) = ANY(%s)"""
    with connect() as db:
        if page_size is None:
            return db.execute(base+" ORDER BY ic.date_embauche DESC,ic.nom,ic.prenom",(statuts,)).fetchall()
        return db.execute(f"""WITH data AS MATERIALIZED ({base}),
            filtered AS (SELECT * FROM data WHERE strpos(lower(COALESCE(matricule,'')),lower(%s))>0
                OR strpos(lower(COALESCE(nom_prenoms,'')),lower(%s))>0 OR %s=''),
            page_rows AS (SELECT * FROM filtered ORDER BY date_embauche DESC,nom_prenoms,id LIMIT %s OFFSET %s)
            SELECT (SELECT COALESCE(jsonb_agg(to_jsonb(p) ORDER BY date_embauche DESC,nom_prenoms,id),'[]'::jsonb) FROM page_rows p) AS items,
                (SELECT count(*) FROM filtered) AS total,
                jsonb_build_object('total',count(*),'done',count(*) FILTER (WHERE date_visite IS NOT NULL),
                    'pending',count(*) FILTER (WHERE date_visite IS NULL),'apte',count(*) FILTER (WHERE resultat='Apte'),
                    'inapte',count(*) FILTER (WHERE resultat='Inapte')) AS kpis FROM data""",
            (statuts,q,q,q,page_size,offset)).fetchone()

class VisiteEmbauche(BaseModel):
    effectuee: bool
    resultat: Literal["Apte","Inapte"] | None = None
    commentaire: str | None = Field(default=None,max_length=1000)

@router.put("/sante/visites/{identifiant}")
def enregistrer_visite(identifiant:UUID,payload:VisiteEmbauche,user=Depends(hse_only)):
    with connect() as db:
        if not db.execute(f"SELECT 1 FROM identification_collaborateur ic WHERE ic.id=%s AND {NOUVELLE_EMBAUCHE}",(identifiant,)).fetchone():
            raise HTTPException(404,"Nouvelle embauche introuvable.")
        db.execute("SELECT id FROM identification_collaborateur WHERE id=%s FOR UPDATE",(identifiant,))
        if not payload.effectuee:
            db.execute("DELETE FROM mouvement_plus.visites_nouvelles_embauches WHERE identification_id=%s",(identifiant,))
            return {"date_visite":None,"resultat":None,"commentaire":None}
        commentaire = (payload.commentaire or "").strip() if payload.resultat == "Inapte" else None
        if payload.resultat == "Inapte" and not commentaire:
            raise HTTPException(422,"Un commentaire administratif est obligatoire pour le résultat Inapte.")
        return db.execute("""INSERT INTO mouvement_plus.visites_nouvelles_embauches (identification_id,date_visite,resultat,auteur,commentaire)
        VALUES (%s,(now() AT TIME ZONE 'Indian/Antananarivo')::date,%s,%s,%s)
        ON CONFLICT (identification_id) DO UPDATE SET resultat=EXCLUDED.resultat,auteur=EXCLUDED.auteur,commentaire=EXCLUDED.commentaire
        RETURNING date_visite,resultat,commentaire""",(identifiant,payload.resultat,str(user["id"]),commentaire)).fetchone()

def beneficiaires_sante(db, organisme, identifiant=None):
    person_filter = " AND ic.id=%s" if identifiant is not None else ""
    person_params = (identifiant,) if identifiant is not None else ()
    if organisme == "ASCOMA":
        # Do not serialize every column (including documents/photos) to build family details.
        family_fields = ("situation_matrimoniale", "nom_conjoint", *(
            field for i in range(1,7) for field in (f"enfant_{i}",f"date_naissance_enfant_{i}")
        ))
        family_json = ", ".join(f"'{field}',ic.{field}" for field in family_fields)
        personnes = db.execute(f"""SELECT ic.id, ic.matricule_cnto AS matricule,
            concat_ws(' ',ic.nom,ic.prenom) AS nom_prenoms, ic.date_embauche, ic.statut,
            jsonb_build_object({family_json}) AS famille
            FROM identification_collaborateur ic
            WHERE {NOUVELLE_EMBAUCHE}
            AND upper(trim(ic.statut)) IN ('CDI','CDD'){person_filter}
            ORDER BY ic.date_embauche DESC,ic.nom,ic.prenom""",person_params).fetchall()
        suivis = db.execute("SELECT identification_id AS collaborateur_id, beneficiaire, numero, etat, date_affiliation FROM mouvement_plus.affiliations_ascoma" + (" WHERE identification_id=%s" if identifiant is not None else ""), person_params).fetchall()
        # Preserve previously recorded affiliations when the matricule matches uniquely.
        anciens = db.execute("""SELECT ic.id AS collaborateur_id, s.beneficiaire, s.numero, s.etat, s.date_affiliation
            FROM mouvement_plus.affiliations_sante s JOIN public.base b ON b.id=s.collaborateur_id
            JOIN identification_collaborateur ic ON ic.matricule_cnto=b.matricule
            WHERE s.organisme='ASCOMA'
            AND (SELECT count(*) FROM public.base b2 WHERE b2.matricule=b.matricule)=1
            AND (SELECT count(*) FROM identification_collaborateur i2 WHERE i2.matricule_cnto=ic.matricule_cnto)=1""" + person_filter,person_params).fetchall()
        suivis = anciens + suivis
    else:
        personnes=db.execute("""SELECT c.id,c.matricule,c.nom_prenoms,c.date_embauche,c.statut
        FROM public.base c
        WHERE c.date_depart IS NULL""" + (" AND c.id=%s" if identifiant is not None else "") +
        " ORDER BY c.date_embauche DESC NULLS LAST,c.nom_prenoms",person_params).fetchall()
        suivis=db.execute("SELECT * FROM mouvement_plus.affiliations_sante WHERE organisme=%s" +
            (" AND collaborateur_id=%s" if identifiant is not None else ""), (organisme,*person_params)).fetchall()
    index={(s["collaborateur_id"],s["beneficiaire"]):s for s in suivis}
    resultat=[]
    for p in personnes:
        statut=(p["statut"] or "").strip().upper().replace("É","E")
        if statut not in (("INTERIMAIRE",) if organisme=="FUNHECE" else ("CDI","CDD")): continue
        famille=p.pop("famille",None) or {}
        membres=[("principal",p["nom_prenoms"],"Collaborateur",None)]
        if organisme=="ASCOMA":
            situation=(famille.get("situation_matrimoniale") or "").casefold().replace("é","e")
            if situation.startswith("marie") and famille.get("nom_conjoint"):
                membres.append(("conjoint",famille["nom_conjoint"],"Conjoint",None))
            for i in range(1,7):
                nom=famille.get(f"enfant_{i}")
                naissance=famille.get(f"date_naissance_enfant_{i}")
                if not nom or not naissance: continue
                try: d=date.fromisoformat(str(naissance)[:10])
                except ValueError: continue
                today=date.today()
                age=today.year-d.year-((today.month,today.day)<(d.month,d.day))
                if 0<=age<21: membres.append((f"enfant_{i}",nom,"Enfant",age))
        for cle,nom,lien,age in membres:
            s=index.get((p["id"],cle),{})
            resultat.append({**p,"beneficiaire":cle,"nom_beneficiaire":nom,"lien":lien,"age":age,"enregistre":bool(s),"numero":s.get("numero"),"etat":s.get("etat") or "En attente de remplissage du dossier","date_affiliation":s.get("date_affiliation")})
    return resultat

@router.get("/sante/affiliations/{organisme}")
def affiliations_sante(organisme:Literal["OSTIE","FUNHECE","ASCOMA"],user=Depends(hse_only)):
    with connect() as db: return beneficiaires_sante(db,organisme)

class AffiliationSante(BaseModel):
    affilie: bool=False
    numero: str | None=None
    etat: Literal["En attente de remplissage du dossier","Carte déjà reçue"] | None=None

@router.put("/sante/affiliations/{organisme}/{identifiant}/{beneficiaire}")
def save_affiliation(organisme:Literal["OSTIE","FUNHECE","ASCOMA"],identifiant:UUID,beneficiaire:str,payload:AffiliationSante,user=Depends(hse_only)):
    with connect() as db:
        # ASCOMA is a social protection record, independent of onboarding aptitude.
        if organisme != "ASCOMA":
            ensure_parcours_open(db,base_id=identifiant)
        if not any(r["id"]==identifiant and r["beneficiaire"]==beneficiaire for r in beneficiaires_sante(db,organisme,identifiant)):
            raise HTTPException(422,"Bénéficiaire non éligible.")
        numero=(payload.numero or "").strip() or None
        if organisme=="ASCOMA" and payload.etat=="Carte déjà reçue" and not numero:
            raise HTTPException(422,"Numéro ASCOMA obligatoire.")
        if organisme == "ASCOMA":
            return db.execute("""INSERT INTO mouvement_plus.affiliations_ascoma
                (identification_id,beneficiaire,numero,etat,date_affiliation,auteur)
                VALUES (%s,%s,%s,%s,CASE WHEN %s THEN CURRENT_DATE END,%s)
                ON CONFLICT (identification_id,beneficiaire) DO UPDATE SET
                numero=EXCLUDED.numero,etat=EXCLUDED.etat,
                date_affiliation=CASE WHEN EXCLUDED.date_affiliation IS NULL THEN NULL
                    ELSE COALESCE(affiliations_ascoma.date_affiliation,EXCLUDED.date_affiliation) END,
                auteur=EXCLUDED.auteur RETURNING *""",
                (identifiant,beneficiaire,numero,payload.etat,payload.etat=="Carte déjà reçue",str(user["id"]))).fetchone()
        return db.execute("""INSERT INTO mouvement_plus.affiliations_sante (collaborateur_id,organisme,beneficiaire,numero,etat,date_affiliation,auteur)
        VALUES (%s,%s,%s,%s,%s,CASE WHEN %s THEN CURRENT_DATE END,%s)
        ON CONFLICT (collaborateur_id,organisme,beneficiaire) DO UPDATE SET numero=EXCLUDED.numero,etat=EXCLUDED.etat,date_affiliation=CASE WHEN EXCLUDED.date_affiliation IS NULL THEN NULL ELSE COALESCE(affiliations_sante.date_affiliation,EXCLUDED.date_affiliation) END,auteur=EXCLUDED.auteur RETURNING *""",(identifiant,organisme,beneficiaire,numero,payload.etat,payload.affilie,str(user["id"]))).fetchone()


@router.get("/vision360")
def vision360(user=Depends(get_current_user)):
    # Personal and family details are restricted to HSE.
    with connect() as db:
        own = user.get("role") == "collaborateur"
        account = db.execute("SELECT matricule FROM utilisateurs WHERE id=%s",(user["id"],)).fetchone()
        mat = (account or {}).get("matricule") or ""
        rows = db.execute("""
            SELECT ic.id, ic.matricule_cnto AS matricule, ic.nom, ic.prenom,
                   ic.matricule_groupe, ic.date_embauche, ic.statut, ic.nom_fpr,
                   ic.formation_necessaire, ic.login, ic.mail_cnto AS mail_connecteo,
                   cf.fonction, cf.direction AS rattachement, cf.pole, cf.niveau,
                   v.date_visite, v.resultat AS aptitude,
                   d.ne_pas_creer_outils AS aucun_outil_requis,
                   b.id AS base_id
            FROM identification_collaborateur ic
            LEFT JOIN LATERAL (SELECT fonction,direction,pole,niveau FROM creation_fpr WHERE nom_fpr=ic.nom_fpr ORDER BY created_at DESC LIMIT 1) cf ON true
            LEFT JOIN mouvement_plus.visites_nouvelles_embauches v ON v.identification_id=ic.id
            LEFT JOIN dossiers_it d ON d.collaborateur_id=ic.id
            LEFT JOIN LATERAL (SELECT id FROM public.base WHERE matricule=ic.matricule_cnto ORDER BY id LIMIT 1) b ON true
            WHERE NULLIF(trim(ic.matricule_cnto),'') IS NOT NULL AND (NOT %s OR ic.matricule_cnto=%s)
            ORDER BY ic.nom,ic.prenom
        """,(own,mat)).fetchall()
        for row in rows:
            if user.get("role") == "hse":
                fields = ["sexe","date_naissance","lieu_naissance","cin","date_cin","lieu_delivrance_cin","adresse_actuelle","numero_perso","mail_perso","situation_matrimoniale","nom_conjoint","date_mariage","cnaps","personne_urgence","contact_urgence"]
                fields += [f"{prefix}_{i}" for i in range(1,7) for prefix in ("enfant","date_naissance_enfant","sexe_enfant")]
                row["identification_hse"] = db.execute("SELECT "+",".join(fields)+" FROM identification_collaborateur WHERE id=%s",(row["id"],)).fetchone()
            m=row["matricule"]
            row["formations"]=db.execute("SELECT fpr,formateur,date_debut,date_fin,decision,resultat_formateur,decision_rh,date_affectation,date_resultat,date_validation FROM mouvement_plus.suivi_formation WHERE matricule=%s ORDER BY id DESC",(m,)).fetchall()
            row["periodes"]=db.execute("""SELECT p.fpr,p.type_periode,p.date_debut,p.date_fin,p.echeance_initiale,p.decision,
                (SELECT h.cree_le FROM mouvement_plus.historique_pe_pp h WHERE h.suivi_id=p.id AND h.decision=p.decision AND p.decision<>'En cours' ORDER BY h.id DESC LIMIT 1) AS date_validation
                FROM mouvement_plus.suivi_pe_pp p WHERE p.matricule=%s ORDER BY p.id DESC""",(m,)).fetchall()
            row["affiliations"]=db.execute("""SELECT organisme, COALESCE(etat, CASE WHEN date_affiliation IS NOT NULL THEN 'Affilié' ELSE 'En attente' END) AS etat,date_affiliation
                FROM mouvement_plus.affiliations_sante WHERE collaborateur_id=%s AND organisme<>'ASCOMA'
                UNION ALL
                SELECT 'ASCOMA',etat,date_affiliation FROM mouvement_plus.affiliations_ascoma
                WHERE identification_id=%s AND beneficiaire='principal'
                UNION ALL
                SELECT 'ASCOMA',s.etat,s.date_affiliation FROM mouvement_plus.affiliations_sante s
                WHERE s.collaborateur_id=%s AND s.organisme='ASCOMA' AND s.beneficiaire='principal'
                AND NOT EXISTS (SELECT 1 FROM mouvement_plus.affiliations_ascoma a WHERE a.identification_id=%s AND a.beneficiaire='principal')
                ORDER BY organisme""",(row["base_id"],row["id"],row["base_id"],row["id"])).fetchall()
            if (row["statut"] or "").strip().upper() in ("CDI","CDD") and not any(a["organisme"]=="ASCOMA" for a in row["affiliations"]):
                row["affiliations"].append({"organisme":"ASCOMA","etat":"En attente de remplissage du dossier","date_affiliation":None})
            row["outils"]=db.execute("""SELECT cat.nom,dio.ticket,dio.statut AS statut_creation,dio.date_debut,dio.date_fin,
                CASE WHEN roi.statut IS NOT NULL THEN jsonb_build_object('statut',roi.statut,'updated_at',roi.updated_at) END AS retour
                FROM dossiers_it d JOIN dossier_it_outils dio ON dio.dossier_id=d.id AND dio.actif
                JOIN catalogue_outils_it cat ON cat.id=dio.outil_id LEFT JOIN retours_outils_it roi ON roi.dossier_outil_id=dio.id WHERE d.collaborateur_id=%s""",(row["id"],)).fetchall()
            row["retour_mail_connecteo"]=db.execute("SELECT statut,updated_at FROM retours_mail_connecteo WHERE collaborateur_id=%s",(row["id"],)).fetchone()
        return rows
