import os
import smtplib
import ssl
from email.message import EmailMessage
from urllib.parse import urlsplit


class EmailConfigurationError(ValueError):
    pass


class EmailDeliveryError(RuntimeError):
    pass


def send_signature_notification(
    recipients: list[str],
    fpr_reference: str,
    fpr_id: str,
    signer_role: str,
) -> None:
    _send_fpr_notification(
        recipients,
        fpr_reference,
        fpr_id,
        f"FPR {fpr_reference} — signature requise",
        "\n".join(
            (
                f"Votre signature est attendue à l'étape « {signer_role} ».",
                f"Référence de la demande : {fpr_reference}.",
                "",
                "Connectez-vous à l'application pour consulter la FPR et la signer :",
            )
        ),
    )


def send_preparation_notification(
    recipients: list[str],
    fpr_reference: str,
    fpr_id: str,
) -> None:
    _send_fpr_notification(
        recipients,
        fpr_reference,
        fpr_id,
        f"FPR {fpr_reference} — préparation RH requise",
        "\n".join(
            (
                "Le demandeur vient de soumettre une FPR.",
                "Veuillez compléter les informations RH manquantes (résultats attendus, risques, effectifs, éléments reçus et budget),",
                "choisir le valideur final (DG ou DIROP), puis valider la complétude du formulaire.",
                f"Référence de la demande : {fpr_reference}.",
                "",
                "Connectez-vous à l'application pour compléter la FPR :",
            )
        ),
    )


def _send_fpr_notification(
    recipients: list[str],
    fpr_reference: str,
    fpr_id: str,
    subject: str,
    instructions: str,
) -> None:
    send_application_notification(recipients, subject, instructions, f"Identifiant de la FPR : {fpr_id}")


def send_application_notification(
    recipients: list[str], subject: str, instructions: str, reference: str = ""
) -> None:
    username = os.getenv("SMTP_USERNAME", "").strip()
    password = os.getenv("SMTP_PASSWORD", "")
    sender = os.getenv("SMTP_FROM_EMAIL", username).strip()
    frontend_url = os.getenv("FRONTEND_URL", "").strip().rstrip("/")
    host = os.getenv("SMTP_HOST", "smtp.gmail.com").strip()

    try:
        port = int(os.getenv("SMTP_PORT", "587"))
    except ValueError as error:
        raise EmailConfigurationError("SMTP_PORT doit être un nombre.") from error

    missing = [
        name
        for name, value in (
            ("SMTP_USERNAME", username),
            ("SMTP_PASSWORD", password),
            ("SMTP_FROM_EMAIL", sender),
            ("FRONTEND_URL", frontend_url),
        )
        if not value
    ]
    if missing:
        raise EmailConfigurationError(
            "Variables d'envoi manquantes : " + ", ".join(missing)
        )
    if not host or not 1 <= port <= 65535:
        raise EmailConfigurationError("La configuration SMTP est invalide.")
    parsed_frontend_url = urlsplit(frontend_url)
    if parsed_frontend_url.scheme not in {"http", "https"} or not parsed_frontend_url.netloc:
        raise EmailConfigurationError(
            "FRONTEND_URL doit être une URL HTTP ou HTTPS complète."
        )
    if not recipients:
        raise EmailConfigurationError("Aucun destinataire n'a été fourni.")

    message = EmailMessage()
    message["Subject"] = subject
    message["From"] = sender
    message["To"] = recipients[0]
    if len(recipients) > 1:
        message["Bcc"] = ", ".join(recipients[1:])
    message.set_content(
        "\n".join(
            (
                "Bonjour,",
                "",
                instructions,
                frontend_url,
                "",
                reference,
            )
        )
    )

    try:
        with smtplib.SMTP(host, port, timeout=20) as server:
            server.ehlo()
            server.starttls(context=ssl.create_default_context())
            server.ehlo()
            server.login(username, password)
            server.send_message(message)
    except (OSError, smtplib.SMTPException) as error:
        raise EmailDeliveryError("L'envoi du courriel par SMTP a échoué.") from error
