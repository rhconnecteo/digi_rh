import unittest
from datetime import date
from uuid import UUID

from fastapi import HTTPException
from pydantic import ValidationError

from outils_it.feedback_router import _ensure_feedback_access
from outils_it.router import _require_it
from outils_it.schemas import (
    DossierOutilsSaveRequest,
    OutilCatalogUpdate,
    RetourCommentaireRequest,
)


class OutilsITTests(unittest.TestCase):
    def test_only_it_and_admin_can_access_it_tools(self) -> None:
        _require_it({"role": "it"})
        _require_it({"role": "admin"})

        with self.assertRaises(HTTPException) as raised:
            _require_it({"role": "rh"})

        self.assertEqual(raised.exception.status_code, 403)

    def test_dossier_rejects_duplicate_tools(self) -> None:
        with self.assertRaises(ValidationError):
            DossierOutilsSaveRequest(
                date_creation=date(2025, 1, 1),
                outils=[
                    {"outil_id": 1},
                    {"outil_id": 1},
                ],
            )

    def test_catalog_tool_can_be_renamed_or_deactivated(self) -> None:
        renamed = OutilCatalogUpdate(nom="  Nouvel outil  ")
        deactivated = OutilCatalogUpdate(actif=False)

        self.assertEqual(renamed.nom, "Nouvel outil")
        self.assertIsNone(renamed.actif)
        self.assertFalse(deactivated.actif)

    def test_catalog_tool_update_requires_a_non_null_change(self) -> None:
        for payload in ({}, {"nom": None}, {"actif": None}, {"nom": "   "}):
            with self.subTest(payload=payload):
                with self.assertRaises(ValidationError):
                    OutilCatalogUpdate(**payload)

    def test_tool_finish_date_cannot_precede_start_date(self) -> None:
        with self.assertRaises(ValidationError):
            DossierOutilsSaveRequest(
                date_creation=date(2025, 1, 1),
                outils=[
                    {
                        "outil_id": 1,
                        "date_debut": date(2025, 2, 1),
                        "date_fin": date(2025, 1, 31),
                    }
                ],
            )

    def test_feedback_has_status_and_normalizes_blank_comment(self) -> None:
        feedback = RetourCommentaireRequest(
            statut="Ne fonctionne pas",
            commentaire="   ",
        )

        self.assertEqual(feedback.statut, "Ne fonctionne pas")
        self.assertIsNone(feedback.commentaire)

    def test_feedback_rejects_unknown_status(self) -> None:
        with self.assertRaises(ValidationError):
            RetourCommentaireRequest(statut="En attente")

    def test_manager_access_fails_closed_when_account_is_not_matched(self) -> None:
        class NoMatchingManager:
            def execute(self, query, parameters):
                self.query = query
                self.parameters = parameters

                class Result:
                    @staticmethod
                    def fetchone():
                        return None

                return Result()

        connection = NoMatchingManager()
        collaborator_id = UUID(int=1)
        with self.assertRaises(HTTPException) as raised:
            _ensure_feedback_access(
                connection,
                {"role": "demandeur", "id": 7},
                collaborator_id,
            )

        self.assertEqual(raised.exception.status_code, 404)
        self.assertEqual(connection.parameters, (collaborator_id, 7))
        self.assertIn("superieur_hierarchique", connection.query)
        self.assertIn("nom_prenom", connection.query)


if __name__ == "__main__":
    unittest.main()
