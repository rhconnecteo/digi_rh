import os
import unittest
from unittest.mock import patch

from creation_fpr.notifications import (
    EmailConfigurationError,
    send_preparation_notification,
    send_signature_notification,
)


class SendSignatureNotificationTests(unittest.TestCase):
    @patch.dict(
        os.environ,
        {
            "SMTP_USERNAME": "sender@example.com",
            "SMTP_PASSWORD": "app-password",
            "SMTP_FROM_EMAIL": "sender@example.com",
            "FRONTEND_URL": "https://fpr.example.com",
        },
        clear=True,
    )
    @patch("creation_fpr.notifications.smtplib.SMTP")
    def test_sends_notification_over_starttls(self, smtp_class) -> None:
        smtp = smtp_class.return_value.__enter__.return_value

        send_signature_notification(
            ["finance@example.com", "finance2@example.com"],
            "FPR-123",
            "fpr-id",
            "Finance",
        )

        smtp.starttls.assert_called_once()
        smtp.login.assert_called_once_with("sender@example.com", "app-password")
        message = smtp.send_message.call_args.args[0]
        self.assertEqual(message["To"], "finance@example.com")
        self.assertEqual(message["Bcc"], "finance2@example.com")
        self.assertIn("https://fpr.example.com", message.get_body(preferencelist=('plain',)).get_content())
        self.assertIn("Finance", message.get_body(preferencelist=('plain',)).get_content())
        html = message.get_body(preferencelist=("html",)).get_content()
        self.assertIn("Accéder à Welcome+", html)
        self.assertIn("https://fpr.example.com", html)
        self.assertIn("CONNECTEO", html)

    @patch.dict(os.environ, {}, clear=True)
    def test_requires_smtp_credentials_and_frontend_url(self) -> None:
        with self.assertRaisesRegex(
            EmailConfigurationError,
            "SMTP_USERNAME, SMTP_PASSWORD, SMTP_FROM_EMAIL, FRONTEND_URL",
        ):
            send_signature_notification(["signer@example.com"], "FPR-123", "id", "RH")

    @patch.dict(
        os.environ,
        {
            "SMTP_USERNAME": "sender@example.com",
            "SMTP_PASSWORD": "app-password",
            "SMTP_FROM_EMAIL": "sender@example.com",
            "FRONTEND_URL": "https://fpr.example.com",
        },
        clear=True,
    )
    @patch("creation_fpr.notifications.smtplib.SMTP")
    def test_preparation_email_requests_missing_fields_and_final_validator(self, smtp_class) -> None:
        smtp = smtp_class.return_value.__enter__.return_value

        send_preparation_notification(["rh@example.com"], "FPR-123", "fpr-id")

        message = smtp.send_message.call_args.args[0]
        self.assertIn("préparation RH requise", message["Subject"])
        self.assertIn("compléter les informations RH manquantes", message.get_body(preferencelist=('plain',)).get_content())
        self.assertIn("DG ou DIROP", message.get_body(preferencelist=('plain',)).get_content())

    @patch.dict(
        os.environ,
        {
            "SMTP_USERNAME": "sender@example.com",
            "SMTP_PASSWORD": "app-password",
            "FRONTEND_URL": "file:///tmp/app",
        },
        clear=True,
    )
    def test_rejects_non_http_frontend_url(self) -> None:
        with self.assertRaisesRegex(EmailConfigurationError, "HTTP ou HTTPS"):
            send_signature_notification(["signer@example.com"], "FPR-123", "id", "RH")


if __name__ == "__main__":
    unittest.main()
