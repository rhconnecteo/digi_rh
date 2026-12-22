from fastapi import HTTPException

def ensure_parcours_open(db, *, identification_id=None, matricule=None, base_id=None):
    # Serialize against medical updates on the identification record.
    rows = db.execute("""
        SELECT ic.id FROM identification_collaborateur ic
        WHERE ic.id=%s OR ic.matricule_cnto=%s OR EXISTS (
            SELECT 1 FROM public.base b WHERE b.id=%s AND b.matricule=ic.matricule_cnto
        ) ORDER BY ic.id FOR UPDATE
    """,(identification_id,matricule,base_id)).fetchall()
    for row in rows:
        if db.execute("SELECT 1 FROM mouvement_plus.visites_nouvelles_embauches WHERE identification_id=%s AND resultat='Inapte'",(row["id"],)).fetchone():
            raise HTTPException(409,"Parcours clôturé : inaptitude médicale. Aucun traitement supplémentaire autorisé. Contactez le HSE.")
    if base_id and db.execute("SELECT 1 FROM mouvement_plus.visites_embauche WHERE collaborateur_id=%s AND resultat='Inapte'",(base_id,)).fetchone():
        raise HTTPException(409,"Parcours clôturé : inaptitude médicale. Aucun traitement supplémentaire autorisé.")
