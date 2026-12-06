import re
import unicodedata
from datetime import date, timedelta


def generate_fpr_reference(fonction: str, date_demande: date, pole: str) -> str:
    function_initials = "".join(
        normalized_word[0]
        for word in fonction.split()
        if (
            normalized_word := re.sub(
                r"[^A-Za-z0-9]",
                "",
                unicodedata.normalize("NFKD", word)
                .encode("ascii", "ignore")
                .decode("ascii"),
            ).upper()
        )
    )
    pole_code = re.sub(
        r"[^A-Za-z0-9]",
        "",
        unicodedata.normalize("NFKD", pole)
        .encode("ascii", "ignore")
        .decode("ascii"),
    ).upper()
    if not function_initials or not pole_code:
        raise ValueError(
            "La fonction et le pôle sont nécessaires pour créer la référence FPR."
        )
    return f"F{function_initials}{date_demande:%m%y}{pole_code}"


def calculate_hiring_date(date_demande: date, duree: int | None) -> date | None:
    if duree is None:
        return None
    if duree < 0:
        raise ValueError("La durée ne peut pas être négative.")
    if duree == 0:
        return date_demande

    date_embauche = date_demande

    try:
        date_embauche += timedelta(days=1)
        while date_embauche.weekday() >= 5:
            date_embauche += timedelta(days=1)

        semaines_completes, jours_restants = divmod(duree - 1, 5)
        date_embauche += timedelta(weeks=semaines_completes)
        while jours_restants:
            date_embauche += timedelta(days=1)
            if date_embauche.weekday() < 5:
                jours_restants -= 1
    except OverflowError as error:
        raise ValueError(
            "La durée demandée dépasse la plage de dates prise en charge."
        ) from error

    return date_embauche
