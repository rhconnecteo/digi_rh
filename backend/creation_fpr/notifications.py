from html import escape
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
                f"La demande est prête pour votre signature à l'étape « {signer_role} ».",
                f"Référence de la demande : {fpr_reference}.",
                "",
                "Merci de consulter la FPR et de procéder à sa signature dans Welcome+.",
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
                "Une nouvelle FPR a été soumise et nécessite votre intervention.",
                "Veuillez compléter les informations RH manquantes (résultats attendus, risques, effectifs, éléments reçus et budget),",
                "choisir le valideur final (DG ou DIROP), puis valider la complétude du formulaire.",
                f"Référence de la demande : {fpr_reference}.",
                "",
                "Merci de finaliser cette étape dans Welcome+.",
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
                "",
                "Cordialement,",
                "L’équipe Welcome+ | CONNECTEO",
                "Message automatique — merci de ne pas répondre.",
            )
        )
    )

    paragraphs = "".join(
        f'<p style="margin:0 0 12px;line-height:1.65">{escape(line)}</p>'
        for line in instructions.splitlines() if line.strip()
    )
    reference_html = (
        f'<p style="font-size:12px;color:#52665e">{escape(reference)}</p>'
        if reference else ""
    )
    safe_url = escape(frontend_url, quote=True)
    message.add_alternative(f"""<!doctype html>
<html lang="fr"><body style="margin:0;background:#eef2f8;font-family:Arial,sans-serif;color:#203a32">
<table role="presentation" width="100%" cellspacing="0" cellpadding="16"><tr><td align="center">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background:#ffffff;border:1px solid #dce7e1;border-radius:16px">
<tr><td style="background:#0b5a47;color:#ffffff;padding:24px;border-radius:16px 16px 0 0">
<strong style="font-size:24px">Welcome+</strong><br><span style="font-size:12px;letter-spacing:2px">CONNECTEO</span>
</td></tr><tr><td style="padding:28px">
<h1 style="font-size:22px;line-height:1.3;margin:0 0 22px;color:#123c32">{escape(subject)}</h1>
<p>Bonjour,</p>{paragraphs}
<table role="presentation" cellspacing="0" cellpadding="0"><tr><td bgcolor="#0b7a5e" style="border-radius:8px"><a href="{safe_url}" style="display:inline-block;padding:14px 22px;color:#ffffff;text-decoration:none;font-weight:bold">Accéder à Welcome+</a></td></tr></table>
<p style="font-size:12px;color:#52665e;overflow-wrap:anywhere">Lien direct : <a href="{safe_url}" style="color:#0b5a47">{safe_url}</a></p>
{reference_html}<p style="margin-top:24px">Cordialement,<br><strong>L’équipe Welcome+ | CONNECTEO</strong></p>
</td></tr><tr><td style="padding:18px 28px;background:#f3f7f5;color:#52665e;font-size:12px;border-radius:0 0 16px 16px">Message automatique — merci de ne pas répondre.</td></tr>
</table></td></tr></table></body></html>""", subtype="html")

    try:
        with smtplib.SMTP(host, port, timeout=20) as server:
            server.ehlo()
            server.starttls(context=ssl.create_default_context())
            server.ehlo()
            server.login(username, password)
            server.send_message(message)
    except (OSError, smtplib.SMTPException) as error:
        raise EmailDeliveryError("L'envoi du courriel par SMTP a échoué.") from error
