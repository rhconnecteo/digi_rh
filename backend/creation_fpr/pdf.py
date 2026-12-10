import base64
from datetime import date, datetime
from io import BytesIO

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.utils import ImageReader, simpleSplit
from reportlab.pdfgen import canvas as pdfcanvas


PAGE_WIDTH, PAGE_HEIGHT = A4  # 595.27 x 841.89 pt
# Logos intégrés en base64 (PNG) : aucun fichier externe n'est nécessaire.
LOGO_AXIAN_B64 = (
    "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"
    "+QRT2NCzAAAAAElFTkSuQmCC"
)
LOGO_CONNECTEO_B64 = (
    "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"
    "AAAAAElFTkSuQmCC"
)

BLACK = colors.HexColor("#1e1e1e")
BAR = colors.HexColor("#d4d4d4")
INK_FILLED = colors.HexColor("#1f3fbf")  # bleu "stylo" pour les valeurs saisies

# Le modèle scanné (page 1) fait 1240 x 1754 px à 150 dpi : on convertit en points.
S1 = 72 / 150
# Page 2 : 924 x 1307 px.
S2 = PAGE_WIDTH / 924

LEFT1, RIGHT1 = 44 * S1, 1190 * S1


def _text(fpr: dict[str, object], key: str) -> str:
    value = fpr.get(key)
    if value in (None, ""):
        return ""
    if isinstance(value, (date, datetime)):
        return value.strftime("%d/%m/%Y")
    return str(value)


def _norm(value: str) -> str:
    return (
        value.casefold()
        .replace("é", "e")
        .replace("è", "e")
        .replace("ô", "o")
        .replace("'", "")
        .replace("’", "")
        .strip()
    )


def _same(a: str, b: str) -> bool:
    return bool(a) and _norm(a) == _norm(b)


def _is_true(value: object) -> bool:
    if isinstance(value, str):
        return _norm(value) in {"1", "true", "oui", "x", "yes", "vrai"}
    return bool(value)


def _contains(value: object, label: str) -> bool:
    """Vrai si `label` fait partie d'une liste ou d'une chaîne séparée par , ; |."""
    if not value:
        return False
    if isinstance(value, (list, tuple, set)):
        items = [str(v) for v in value]
    else:
        items = [p for p in str(value).replace(";", ",").replace("|", ",").split(",")]
    return any(_same(item, label) for item in items)


def build_creation_fpr_pdf(fpr: dict[str, object]) -> bytes:
    fpr = {
        **fpr,
        "nombre_subordonnes": fpr.get("nb_subordonnes"),
        "resultats_attendus": [
            label
            for key, label in (
                ("res_apurement_backlog", "Apurement de backlog"),
                ("res_sur_demande_do", "Sur demande du DO"),
                ("res_augmentation_ca", "Augmentation de CA"),
                ("res_reorganisation_pole", "Réorganisation du pôle"),
                ("res_developpement_activite", "Développement d'activité"),
            )
            if fpr.get(key)
        ],
        "risques_non_recrutement": [
            label
            for key, label in (
                ("risque_baisse_revenu", "Baisse de revenu"),
                ("risque_non_atteinte_objectifs", "Non atteinte des objectifs"),
            )
            if fpr.get(key)
        ],
        "rh_effectif_cdi": fpr.get("effectif_dir_cdi"),
        "rh_effectif_cdd": fpr.get("effectif_dir_cdd"),
        "rh_effectif_interimaire": fpr.get("effectif_dir_interimaire"),
        "rh_effectif_stages": fpr.get("effectif_dir_stages"),
        "rh_budget_cdi": fpr.get("effectif_budget_cdi"),
        "rh_budget_cdd": fpr.get("effectif_budget_cdd"),
        "rh_budget_interimaire": fpr.get("effectif_budget_interimaire"),
        "rh_budget_stages": fpr.get("effectif_budget_stages"),
        "fiche_poste_recue": fpr.get("recu_fiche_poste"),
        "planning_integration_recu": fpr.get("recu_planning_integration"),
        "budget_prevu": fpr.get("prevu_budget"),
        "budget_periode": fpr.get("periode_budget"),
        "decision_demandeur": fpr.get("statut_validation_demandeur"),
        "date_demandeur": fpr.get("date_signature_demandeur"),
        "decision_finance": fpr.get("statut_validation_finance"),
        "date_finance": fpr.get("date_signature_finance"),
        "decision_rh": fpr.get("statut_validation_rh"),
        "date_rh": fpr.get("date_signature_rh"),
        "decision_dirop": fpr.get("statut_validation_dirop"),
        "date_dirop": fpr.get("date_signature_dirop"),
        "decision_dg": fpr.get("statut_validation_dg"),
        "date_dg": fpr.get("date_signature_dg"),
    }
    buffer = BytesIO()
    c = pdfcanvas.Canvas(buffer, pagesize=A4)
    c.setTitle(f"Fiche préalable au recrutement - {fpr.get('nom_fpr', '')}")

    # ------------------------------------------------------------------ helpers
    def x1(px: float) -> float:
        return px * S1

    def y1(py: float) -> float:
        return PAGE_HEIGHT - py * S1

    def x2(px: float) -> float:
        return px * S2

    def y2(py: float) -> float:
        return PAGE_HEIGHT - py * S2

    def label(text: str, x: float, y: float, size: float = 9.5, bold: bool = True) -> None:
        c.setFillColor(BLACK)
        c.setFont("Helvetica-Bold" if bold else "Helvetica", size)
        c.drawString(x, y, text)

    def value(text: str, x: float, y: float, size: float = 10.5, width: float | None = None) -> None:
        if not text:
            return
        c.setFillColor(INK_FILLED)
        font = "Helvetica"
        available = width if width is not None else PAGE_WIDTH - x - 40
        measured = c.stringWidth(text, font, size)
        if measured > available and measured > 0:
            size = size * available / measured
        c.setFont(font, size)
        c.drawString(x, y, text)

    def checkbox(x: float, y: float, checked: bool, size: float = 11.5) -> None:
        """(x, y) = coin haut-gauche de la case."""
        c.setStrokeColor(BLACK)
        c.setLineWidth(0.8)
        c.roundRect(x, y - size, size, size, 2.2, stroke=1, fill=0)
        if checked:
            c.setStrokeColor(INK_FILLED)
            c.setLineWidth(1.4)
            c.line(x + 1.5, y - 1.5, x + size - 1.5, y - size + 1.5)
            c.line(x + 1.5, y - size + 1.5, x + size - 1.5, y - 1.5)

    def option(x: float, y_text: float, text: str, checked: bool, size: float = 9.5) -> None:
        checkbox(x, y_text + 8.2, checked)
        label(text, x + 17, y_text, size, bold=False)

    def section_bar(x_left: float, x_right: float, y_top: float, h: float, title: str) -> None:
        c.setFillColor(BAR)
        c.setStrokeColor(colors.HexColor("#7a7a7a"))
        c.setLineWidth(0.8)
        c.rect(x_left, y_top - h, x_right - x_left, h, stroke=1, fill=1)
        c.setFillColor(BLACK)
        c.setFont("Helvetica-Bold", 10.2)
        c.drawCentredString((x_left + x_right) / 2, y_top - h / 2 - 3.5, title)

    def header(left: float, right: float, top: float, bottom: float) -> None:
        """Bandeau : logo AXIAN | logo connecteo | titre + identifiant FPR."""
        c.setStrokeColor(BLACK)
        c.setLineWidth(0.9)
        c.rect(left, bottom, right - left, top - bottom, stroke=1, fill=0)
        w = right - left
        split1 = left + w * 0.206
        split2 = left + w * 0.485
        c.line(split1, bottom, split1, top)
        c.line(split2, bottom, split2, top)
        mid = bottom + (top - bottom) * 0.5
        c.line(split2, mid + 3, right, mid + 3)

        def put(encoded: str, x_a: float, x_b: float, pad: float) -> None:
            img = ImageReader(BytesIO(base64.b64decode(encoded)))
            iw, ih = img.getSize()
            max_w, max_h = (x_b - x_a) - 2 * pad, (top - bottom) - 2 * pad
            ratio = min(max_w / iw, max_h / ih)
            dw, dh = iw * ratio, ih * ratio
            c.drawImage(
                img,
                x_a + ((x_b - x_a) - dw) / 2,
                bottom + ((top - bottom) - dh) / 2,
                dw,
                dh,
                mask="auto",
            )

        put(LOGO_AXIAN_B64, left, split1, 8)
        put(LOGO_CONNECTEO_B64, split1, split2, 8)

        c.setFillColor(BLACK)
        c.setFont("Helvetica-Bold", 11)
        c.drawCentredString((split2 + right) / 2, top - (top - bottom) * 0.30, "FICHE PREALABLE AU RECRUTEMENT")
        c.setFont("Helvetica", 9.5)
        c.drawString(split2 + 6, mid - 8, _text(fpr, "nom_fpr"))

    def draw_signature(
        encoded: object,
        x: float,
        y: float,
        w: float,
        h: float,
        scale: float = 1.0,
        offset_x: float = 0.0,
        offset_y: float = 0.0,
    ) -> None:
        """Dessine une signature base64 dans la zone avec échelle et décalage."""
        if not encoded:
            return
        raw = base64.b64decode(str(encoded), validate=True)
        img = ImageReader(BytesIO(raw))
        iw, ih = img.getSize()
        scale = min(max(scale, 0.25), 1.0)
        max_offset = (1 - scale) / 2
        offset_x = min(max(offset_x, -max_offset), max_offset)
        offset_y = min(max(offset_y, -max_offset), max_offset)
        ratio = min(w / iw, h / ih) * scale
        dw, dh = iw * ratio, ih * ratio
        c.drawImage(
            img,
            x + (w - dw) / 2 + offset_x * w,
            y + (h - dh) / 2 + offset_y * h,
            dw,
            dh,
            mask="auto",
        )

    # ================================================================== PAGE 1
    header(LEFT1, RIGHT1, y1(70), y1(186))
    section_bar(x1(74), RIGHT1, y1(198), 44 * S1, "RESERVE A LA DIRECTION REQUERANTE")

    # --- Direction / Pôle
    label("Direction :", x1(87), y1(316))
    value(_text(fpr, "direction"), x1(210), y1(316), 10, x1(515-210)-4)
    label("Pôle :", x1(526), y1(314))
    value(_text(fpr, "pole"), x1(608), y1(314), 10, x1(1190-608)-4)

    # --- Titre / Supérieur
    label("Titre du poste* :", x1(87), y1(355))
    value(_text(fpr, "fonction"), x1(270), y1(355), 10, x1(515-270)-4)
    label("Supérieure hiérarchique :", x1(522), y1(352))
    value(_text(fpr, "superieur_hierarchique"), x1(800), y1(352), 10, x1(1190-800)-4)

    # --- Lieu / subordonnés
    label("Lieu de travail :", x1(87), y1(405))
    value(_text(fpr, "lieu_travail"), x1(270), y1(405), 10, x1(515-270)-4)
    label("Nombre de subordonnées :", x1(527), y1(402))
    value(_text(fpr, "nombre_subordonnes"), x1(818), y1(402), 10, x1(1190-818)-4)

    # --- Date
    label("Date de la demande :", x1(87), y1(455))
    value(_text(fpr, "date_demande"), x1(345), y1(452), 11)
    # --- Motif
    label("Motif de la demande de recrutement :", x1(88), y1(480))
    motif = _text(fpr, "motif_demande")
    option(x1(62), y1(533), "Rajout", _same(motif, "Rajout"))
    option(x1(470), y1(531), "Nouveau poste", _same(motif, "Nouveau poste"))
    option(x1(863), y1(529), "Remplacement", _same(motif, "Remplacement"))

    # --- Effectifs
    label("Effectif demandé :", x1(76), y1(609))
    value(_text(fpr, "nombre_a_recruter"), x1(280), y1(606), 11)
    label("Effectif existant sur le même poste :", x1(76), y1(659))
    value(_text(fpr, "effectif_actuel_poste"), x1(460), y1(656), 11)

    # --- Type de contrat (Local / Expat)
    label("Type de contrat :", x1(76), y1(711))
    type_rec = _text(fpr, "type_contrat")
    option(x1(480), y1(709), "Local", _same(type_rec, "Local"))
    option(x1(863), y1(707), "Expat", _same(type_rec, "Expat"))

    # --- Statut du contrat
    label("Statut du contrat :", x1(76), y1(764))
    contrat = _text(fpr, "statut")
    option(x1(305), y1(762), "CDI", _same(contrat, "CDI"))
    option(x1(480), y1(762), "CDD", _same(contrat, "CDD"))
    option(x1(652), y1(762), "Intérimaire", _same(contrat, "Intérimaire") or _same(contrat, "Interimaire"))
    option(x1(863), y1(761), "Stagiaire", _same(contrat, "Stage") or _same(contrat, "Stagiaire"))

    # --- Durée
    label("Durée si CDD/Stage :", x1(76), y1(815))
    value(_text(fpr, "duree_contrat"), x1(300), y1(812))
    # --- Justification
    label("Justification du recrutement :", x1(76), y1(865))
    justification = _text(fpr, "raison_recrutement")
    if justification:
        c.setFillColor(INK_FILLED)
        c.setFont("Helvetica", 9)
        lines = simpleSplit(justification, "Helvetica", 9, x1(1190) - x1(398))
        for i, line in enumerate(lines[:2]):
            c.drawString(x1(398), y1(860) - i * 10, line)

    # --- Tableau résultats / risques
    t_left, t_c1, t_c2, t_right = x1(77), x1(370), x1(827), RIGHT1
    t_top, t_h, t_mid, t_bottom = y1(890), y1(919), y1(1066), y1(1197)
    c.setStrokeColor(BLACK)
    c.setLineWidth(0.8)
    c.rect(t_left, t_bottom, t_right - t_left, t_top - t_bottom, stroke=1, fill=0)
    c.line(t_left, t_h, t_right, t_h)
    c.line(t_left, t_mid, t_right, t_mid)
    c.line(t_c1, t_top, t_c1, t_bottom)
    c.line(t_c2, t_top, t_c2, t_bottom)
    label("Budgétaire/ Financière", (t_c1 + t_c2) / 2 - 62, t_top - 11.5, 10)
    label("Organisationnelle/ Qualitative", (t_c2 + t_right) / 2 - 76, t_top - 11.5, 10)

    def centered(text: str, cx: float, y: float, italic: bool = False) -> None:
        c.setFillColor(BLACK)
        c.setFont("Helvetica-Oblique" if italic else "Helvetica", 9.5)
        c.drawCentredString(cx, y, text)

    cx = (t_left + t_c1) / 2
    centered("Résultats attendus du", cx, t_h - 18)
    centered("nouveau collaborateur", cx, t_h - 30)
    centered("Risques si recrutement non", cx, t_mid - 16)
    centered("fait", cx, t_mid - 28)
    centered("(Impacts Revenus/ Coûts -", cx, t_mid - 40, True)
    centered("Relations Clients/ Institutions...)", cx, t_mid - 52, True)

    resultats = fpr.get("resultats_attendus")
    risques = fpr.get("risques_non_recrutement")
    budget_res = ["Apurement de backlog", "Sur demande du DO", "Augmentation de CA"]
    org_res = ["Réorganisation du pôle", "Développement d'activité"]
    for i, text in enumerate(budget_res):
        option(t_c1 + 4, t_h - 15 - i * 12.3, text, _contains(resultats, text), 9.5)
    for i, text in enumerate(org_res):
        option(t_c2 + 3, t_h - 14 - i * 12.3, text, _contains(resultats, text), 9.5)
    option(t_c1 + 4, t_mid - 13, "Baisse de revenu", _contains(risques, "Baisse de revenu"), 9.5)
    option(
        t_c2 + 3,
        t_mid - 12,
        "Non atteinte des objectifs fixés avec",
        _contains(risques, "Non atteinte des objectifs"),
        9.5,
    )
    label("la direction", t_c2 + 20, t_mid - 24, 9.5, bold=False)

    # --- Note
    c.rect(t_left, y1(1268), t_right - t_left, y1(1197) - y1(1268), stroke=1, fill=0)
    c.setFillColor(BLACK)
    c.setFont("Helvetica-BoldOblique", 9)
    c.drawString(
        t_left + 6,
        y1(1223),
        "*Joindre obligatoirement la fiche de poste + Fiche d'Intégration nouveau collaborateur",
    )

    # --- Section RH
    section_bar(x1(77), RIGHT1, y1(1285), 40 * S1, "RESERVE A LA DIRECTION DES RESSOURCES HUMAINES")
    label("Effectif de la direction requérante actuelle :", x1(90), y1(1431), 10, bold=False)
    label("Effectif dans le budget pour la période :", x1(90), y1(1457), 10, bold=False)
    label("CDI :", x1(518), y1(1430), 10, bold=False)
    value(_text(fpr, "rh_effectif_cdi"), x1(560), y1(1428), 11)
    label("CDD :", x1(602), y1(1430), 10, bold=False)
    value(_text(fpr, "rh_effectif_cdd"), x1(645), y1(1428), 11)
    label("CDI :", x1(518), y1(1456), 10, bold=False)
    value(_text(fpr, "rh_budget_cdi"), x1(560), y1(1454), 11)
    label("CDD :", x1(602), y1(1456), 10, bold=False)
    value(_text(fpr, "rh_budget_cdd"), x1(645), y1(1454), 11)
    label("Intérimaire :", x1(845), y1(1430), 10, bold=False)
    value(_text(fpr, "rh_effectif_interimaire"), x1(935), y1(1428), 11)
    label("Stages :", x1(1000), y1(1430), 10, bold=False)
    value(_text(fpr, "rh_effectif_stages"), x1(1055), y1(1428), 11)
    label("Intérimaire :", x1(845), y1(1456), 10, bold=False)
    value(_text(fpr, "rh_budget_interimaire"), x1(935), y1(1454), 11)
    label("Stages :", x1(1000), y1(1456), 10, bold=False)
    value(_text(fpr, "rh_budget_stages"), x1(1055), y1(1454), 11)

    label("Réception des éléments :", x1(90), y1(1520), 10, bold=False)
    fiche_poste = _is_true(fpr.get("fiche_poste_recue"))
    planning = _is_true(fpr.get("planning_integration_recu"))
    option(x1(515), y1(1518), "Fiche de poste", fiche_poste, 10)
    option(x1(833), y1(1516), "Planning d'intégration", planning, 10)

    # numéro de page / référence discrète
    c.setFont("Helvetica", 6.5)
    c.setFillColor(colors.HexColor("#7a7a7a"))
    ref = _text(fpr, "nom_fpr")
    if ref:
        c.drawString(
            LEFT1,
            18,
            f"Référence : {ref}  |  Statut : {_text(fpr, 'statut_fpr') or 'En cours'}",
        )
    c.drawRightString(RIGHT1, 18, "Page 1/2")
    c.showPage()

    # ================================================================== PAGE 2
    L2, R2 = x2(52), x2(895)
    header(L2, R2, y2(50), y2(137))

    section_bar(L2, R2, y2(147), 29 * S2, "RESERVE A LA DIRECTION FINANCIERE")
    label("Recrutement prévu dans le budget :", x2(62), y2(192), 9.5, bold=False)
    budget = fpr.get("budget_prevu")
    budget_text = _norm(str(budget)) if budget not in (None, "") else ""
    oui = budget_text in {"oui", "true", "1", "yes", "vrai"}
    non = budget_text in {"non", "false", "0", "no", "faux"}
    option(x2(372), y2(192), "Oui", oui, 9.5)
    option(x2(474), y2(192), "Non", non, 9.5)
    label("Si oui, prévu pour la période de :", x2(623), y2(190), 9, bold=False)
    value(_text(fpr, "budget_periode"), x2(623), y2(206), 10)

    section_bar(x2(62), x2(846), y2(346), 22 * S2, "RESERVE AUX DIRECTIONS VALIDATRICES")

    def decision(value_: object, x_left: float, x_right: float, y_top_row: float, y_bottom_row: float) -> None:
        text = _norm(str(value_)) if value_ not in (None, "") else ""
        yt = (y_top_row + y_bottom_row) / 2 - 3
        accorde = text in {"accorde", "accord", "oui", "true", "1"}
        non_accorde = text in {"non accorde", "refuse", "non", "false", "0"}
        option(x_left + 6, yt, "Accordé", accorde, 9.5)
        option(x_right - 90, yt, "Non accordé", non_accorde, 9.5)

    half_width = (R2 - L2) / 2
    center = L2 + half_width
    final_role = fpr.get("validateur_final")
    if final_role not in ("dg", "dirop"):
        final_role = "dg" if fpr.get("signature_dg_base64") else "dirop"
    final_title = "DG" if final_role == "dg" else "DIROP"
    signature_cells = (
        (
            "Demandeur", "decision_demandeur", "date_demandeur", "nom_demandeur",
            "signature_demandeur_base64", L2, center, 378, 543,
        ),
        (
            "Finance", "decision_finance", "date_finance", "nom_finance",
            "signature_finance_base64", center, R2, 378, 543,
        ),
        (
            "RH", "decision_rh", "date_rh", "nom_rh", "signature_rh_base64",
            L2, center, 543, 708,
        ),
        (
            final_title,
            f"decision_{final_role}",
            f"date_{final_role}",
            f"nom_{final_role}",
            f"signature_{final_role}_base64",
            center, R2, 543, 708,
        ),
    )
    c.setStrokeColor(BLACK)
    c.setLineWidth(0.8)
    c.rect(L2, y2(708), R2 - L2, y2(378) - y2(708), stroke=1, fill=0)
    c.line(L2, y2(543), R2, y2(543))
    c.line(center, y2(378), center, y2(708))
    for title, decision_key, date_key, name_key, signature_key, left, right, top, bottom in signature_cells:
        signature_layout_prefix = signature_key.removesuffix("_base64")
        c.setFillColor(BLACK)
        c.setFont("Helvetica-Bold", 8.5)
        c.drawCentredString((left + right) / 2, y2(top + 16), title)
        decision(fpr.get(decision_key), left, right, y2(top + 23), y2(top + 48))
        draw_signature(
            fpr.get(signature_key),
            left + 8,
            y2(bottom - 38),
            right - left - 16,
            y2(top + 50) - y2(bottom - 38),
            float(fpr.get(f"{signature_layout_prefix}_scale") or 0.65),
            float(fpr.get(f"{signature_layout_prefix}_offset_x") or 0.0),
            float(fpr.get(f"{signature_layout_prefix}_offset_y") or 0.0),
        )
        c.setFillColor(BLACK)
        value(f"Date : {_text(fpr, date_key) or '—'}", left + 7, y2(bottom - 10), 8, right-left-14)
        value(f"Nom : {_text(fpr, name_key) or '—'}", left + 7, y2(bottom - 24), 8, right-left-14)

    date_label = "Date de réception HRBP/TM :"
    date_label_x = x2(53)
    date_label_y = y2(760)
    label(date_label, date_label_x, date_label_y, 9.5, bold=False)
    date_value_x = date_label_x + c.stringWidth(date_label, "Helvetica", 9.5) + 8
    value(_text(fpr, "date_reception_hrbp"), date_value_x, date_label_y, 10)
    draw_signature(fpr.get("signature_hrbp_base64"), x2(440), y2(800), x2(140), y2(735) - y2(800))

    c.setFont("Helvetica", 6.5)
    c.setFillColor(colors.HexColor("#7a7a7a"))
    if ref:
        c.drawString(L2, 18, f"Référence : {ref}")
    c.drawRightString(R2, 18, "Page 2/2")
    c.showPage()

    c.save()
    return buffer.getvalue()