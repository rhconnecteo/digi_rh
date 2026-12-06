from datetime import date, timedelta


def calculate_deadline(date_demande: date, duree_reel: int | None) -> date | None:
    if duree_reel is None:
        return None

    try:
        return date_demande + timedelta(days=duree_reel)
    except OverflowError as error:
        raise ValueError(
            "La durée réelle dépasse la plage de dates prise en charge."
        ) from error


def recruitment_status(annuler: bool, phasing: str | None) -> str:
    if annuler:
        return "Annulé"
    if is_recruitment_closed(annuler, phasing):
        return "Clôturé"
    return "En cours"


def is_recruitment_closed(annuler: bool, phasing: str | None) -> bool:
    return not annuler and (phasing or "").casefold() == "embauche"


def deadline_status(deadline: date | None, today: date | None = None) -> str:
    if deadline is None:
        return "Deadline non définie"

    current_date = today or date.today()
    days_remaining = (deadline - current_date).days

    if days_remaining < 0:
        overdue_days = abs(days_remaining)
        return f"Dépassée de {overdue_days} jour{'s' if overdue_days > 1 else ''}"
    if days_remaining <= 5:
        return f"Deadline dans {days_remaining} jour{'s' if days_remaining > 1 else ''}"
    return "Dans les délais"


def serialize_recruitment(row: dict) -> dict:
    result = dict(row)
    channel_flags = {
        "nombre_f": "facebook",
        "nombre_l": "linkedin",
        "nombre_sc": "success_corner",
        "nombre_i": "interne",
        "nombre_sr": "speed_recruting",
        "nombre_cf": "centre_formation",
    }
    result["total_cv"] = sum(
        result.get(count_field) or 0
        for count_field, channel_field in channel_flags.items()
        if result.get(channel_field)
    )
    result["statut_recrutement"] = recruitment_status(
        result["annuler"], result.get("phasing")
    )
    result["etat_deadline"] = deadline_status(result.get("date_deadline"))
    return result
