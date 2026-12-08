import unittest
from uuid import UUID

from fastapi import HTTPException
from pydantic import ValidationError

from auth import CreateUserRequest
from identification_collaborateur.router import (
    _ensure_collaborator_access,
    _pole_requires_hro_login,
    _require_rh,
    _resolve_fpr_name,
)
from identification_collaborateur.schemas import (
    CompteCollaborateurBatchItem,
    CompteCollaborateurRequest,
    IdentificationCollaborateurRequest,
    IdentificationCollaborateurResponse,
    RattachementCollaborateurBatchItem,
)


class IdentificationCollaborateurTests(unittest.TestCase):
    def test_hro_login_is_required_only_for_configured_poles(self) -> None:
        for pole in ("YAS", "OPEN FIELD", "MVOLA", " yas "):
            with self.subTest(pole=pole):
                self.assertTrue(_pole_requires_hro_login(pole))

        for pole in ("Finance", "IT", "", None):
            with self.subTest(pole=pole):
                self.assertFalse(_pole_requires_hro_login(pole))

    def test_read_response_accepts_incomplete_fields_and_missing_emails(self) -> None:
        collaborator = IdentificationCollaborateurResponse(
            id=UUID(int=1),
            mail_cnto=None,
            mail_yas=None,
            mail_perso=None,
        )

        self.assertIsNone(collaborator.cin)
        self.assertIsNone(collaborator.date_cin)
        self.assertIsNone(collaborator.lieu_delivrance_cin)
        self.assertIsNone(collaborator.mail_cnto)
        self.assertIsNone(collaborator.mail_yas)
        self.assertIsNone(collaborator.mail_perso)

    def test_fpr_access_is_still_checked_when_fpr_is_provided(self) -> None:
        class MissingFprConnection:
            def execute(self, *_args, **_kwargs):
                class Result:
                    @staticmethod
                    def fetchall():
                        return []

                return Result()

        with self.assertRaises(HTTPException) as raised:
            _resolve_fpr_name(
                MissingFprConnection(),
                {"role": "demandeur", "poles": ["YAS"]},
                "FPR-1",
            )

        self.assertEqual(raised.exception.status_code, 404)

    def test_fpr_name_lookup_trims_whitespace_and_ignores_case(self) -> None:
        class MatchingFprConnection:
            def execute(self, query, parameters):
                self.query = query
                self.parameters = parameters

                class Result:
                    @staticmethod
                    def fetchall():
                        return [{"nom_fpr": "FPR-REFERENCE"}]

                return Result()

        connection = MatchingFprConnection()
        resolved_name = _resolve_fpr_name(
            connection,
            {"role": "finance", "poles": ["YAS"]},
            "  fpr-reference  ",
        )

        self.assertEqual(resolved_name, "FPR-REFERENCE")
        self.assertIn("LOWER(BTRIM(nom_fpr)) = LOWER(%s)", connection.query)
        self.assertEqual(connection.parameters, ["fpr-reference", ["yas"]])

    def test_hrbp_and_hro_workflows_are_restricted_to_rh(self) -> None:
        _require_rh({"role": "rh"})
        for role in ("admin", "finance", "demandeur", "dirop", "dg", "collaborateur", "it"):
            with self.subTest(role=role), self.assertRaises(HTTPException) as raised:
                _require_rh({"role": role})
            self.assertEqual(raised.exception.status_code, 403)

    def test_rh_can_access_unassigned_collaborator_for_fpr_assignment(self) -> None:
        class NoQueryConnection:
            def execute(self, *_args, **_kwargs):
                self.fail("An unassigned collaborator must not trigger an FPR lookup.")

        _ensure_collaborator_access(
            NoQueryConnection(),
            {"role": "rh", "poles": ["YAS"]},
            {"nom_fpr": None},
        )

    def test_admin_can_access_unassigned_collaborator_for_fpr_assignment(self) -> None:
        class NoQueryConnection:
            def execute(self, *_args, **_kwargs):
                self.fail("An unassigned collaborator must not trigger an FPR lookup.")

        _ensure_collaborator_access(
            NoQueryConnection(),
            {"role": "admin", "poles": []},
            {"nom_fpr": None},
        )

    def test_non_rh_cannot_access_an_unassigned_collaborator(self) -> None:
        with self.assertRaises(HTTPException) as raised:
            _ensure_collaborator_access(
                object(),
                {"role": "finance", "poles": ["YAS"]},
                {"nom_fpr": None},
            )

        self.assertEqual(raised.exception.status_code, 404)

    def test_collaborator_and_it_accounts_do_not_require_poles(self) -> None:
        for role in ("collaborateur", "it"):
            with self.subTest(role=role):
                user = CreateUserRequest(
                    username=f"{role}.user",
                    email=f"{role}@example.com",
                    display_name=role,
                    role=role,
                    password="SecurePassword123",
                )
                self.assertEqual(user.poles, [])

    def test_existing_fpr_roles_still_require_a_pole(self) -> None:
        with self.assertRaises(ValidationError):
            CreateUserRequest(
                username="rh.user",
                email="rh@example.com",
                display_name="RH",
                role="rh",
                password="SecurePassword123",
            )

    def test_custom_language_and_dialect_and_yas_email_are_accepted(self) -> None:
        collaborator = IdentificationCollaborateurRequest(
            matricule_cnto="CN00007",
            statut="CDI",
            nom="Rabe",
            numero_mvola="312345678",
            numero_ramassage="312345679",
            numero_perso="312345680",
            lieu_ramassage="Antananarivo",
            lieu_naissance="Antananarivo",
            cin="123456789012",
            date_cin="2020-01-01",
            lieu_delivrance_cin="Antananarivo",
            adresse_actuelle="Antananarivo",
            contact_urgence="312345681",
            langue_1="Autre",
            autre_langue="Swahili",
            dialecte="Autre",
            autre_dialecte="Sakalava du Nord",
            mail_yas="rabe@example.com",
        )

        self.assertEqual(collaborator.autre_langue, "Swahili")
        self.assertEqual(collaborator.autre_dialecte, "Sakalava du Nord")
        self.assertEqual(collaborator.mail_yas, "rabe@example.com")

    def test_invalid_yas_email_is_rejected(self) -> None:
        with self.assertRaises(ValidationError):
            IdentificationCollaborateurRequest(
                matricule_cnto="CN00007",
                statut="CDI",
                nom="Rabe",
                numero_mvola="312345678",
                numero_ramassage="312345679",
                numero_perso="312345680",
                lieu_ramassage="Antananarivo",
                lieu_naissance="Antananarivo",
                cin="123456789012",
                date_cin="2020-01-01",
                lieu_delivrance_cin="Antananarivo",
                adresse_actuelle="Antananarivo",
                contact_urgence="312345681",
                mail_yas="not-an-email",
            )

    def test_hro_account_schemas_accept_and_validate_yas_email(self) -> None:
        individual = CompteCollaborateurRequest(
            login="rabe",
            mail_yas="rabe.yas@example.com",
            mail_cnto="rabe.cnto@example.com",
        )
        batch = CompteCollaborateurBatchItem(
            matricule="CN00007",
            login="rabe",
            mail_yas="rabe.yas@example.com",
            mail_cnto="rabe.cnto@example.com",
        )

        self.assertEqual(individual.mail_yas, "rabe.yas@example.com")
        self.assertEqual(batch.mail_yas, "rabe.yas@example.com")
        self.assertIsNone(
            CompteCollaborateurRequest(
                login="rabe2",
                mail_cnto="rabe2.cnto@example.com",
            ).mail_yas
        )
        self.assertIsNone(
            CompteCollaborateurBatchItem(
                matricule="CN00008",
                login="rabe2",
                mail_yas="",
                mail_cnto="rabe2.cnto@example.com",
            ).mail_yas
        )

        with self.assertRaises(ValidationError):
            CompteCollaborateurBatchItem(
                matricule="CN00007",
                login="rabe",
                mail_yas="not-an-email",
                mail_cnto="rabe.cnto@example.com",
            )

        self.assertIsNone(
            CompteCollaborateurRequest(mail_cnto="rabe.cnto@example.com").login
        )
        self.assertIsNone(
            CompteCollaborateurBatchItem(
                matricule="CN00009",
                login="",
                mail_cnto="rabe.cnto@example.com",
            ).login
        )

    def test_hrbp_batch_requires_hire_date(self) -> None:
        with self.assertRaises(ValidationError):
            RattachementCollaborateurBatchItem(
                matricule="CN00007",
                matricule_groupe="AXG000001",
            )

        assignment = RattachementCollaborateurBatchItem(
            matricule="CN00007",
            matricule_groupe="AXG000001",
            date_embauche="2026-01-15",
        )
        self.assertEqual(assignment.date_embauche.isoformat(), "2026-01-15")


if __name__ == "__main__":
    unittest.main()
