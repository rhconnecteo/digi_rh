from datetime import date
import unittest

from pydantic import ValidationError

from creation_fpr.router import _next_signature_roles, _signature_sequence_for_fpr
from creation_fpr.service import generate_fpr_reference
from creation_fpr.schemas import FonctionFprCreateRequest, SignaturePreviewRequest


class GenerateFprReferenceTests(unittest.TestCase):
    def test_builds_reference_from_function_date_and_pole(self) -> None:
        reference = generate_fpr_reference(
            "CSA Appel entrant MVOLA",
            date(2026, 11, 25),
            "MVOLA",
        )

        self.assertEqual(reference, "FCAEM1126MVOLA")

    def test_normalizes_accents_and_spaces_in_pole(self) -> None:
        reference = generate_fpr_reference(
            "Équipe Appui",
            date(2026, 2, 1),
            "Open Field",
        )

        self.assertEqual(reference, "FEA0226OPENFIELD")

    def test_signature_preview_rejects_adjustments_outside_pdf_block(self) -> None:
        with self.assertRaises(ValidationError):
            SignaturePreviewRequest(signature_scale=2.1)

        with self.assertRaises(ValidationError):
            SignaturePreviewRequest(signature_offset_x=0.51)

        with self.assertRaises(ValidationError):
            SignaturePreviewRequest(signature_scale=0.9, signature_offset_y=0.1)

    def test_next_signature_stage_skips_completed_roles(self) -> None:
        fpr = {
            "signature_demandeur_base64": "signature",
            "signature_finance_base64": None,
            "signature_rh_base64": None,
            "signature_dg_base64": None,
            "signature_dirop_base64": None,
        }

        self.assertEqual(_next_signature_roles(fpr), ("finance",))

        fpr.update(
            {
                "signature_finance_base64": "signature",
                "signature_rh_base64": "signature",
            }
        )
        self.assertEqual(_next_signature_roles(fpr), ("dg", "dirop"))

        fpr["signature_dirop_base64"] = "signature"
        self.assertEqual(_next_signature_roles(fpr), ())

    def test_selected_final_validator_is_the_only_final_signature_role(self) -> None:
        fpr = {
            "validateur_final": "dirop",
            "signature_demandeur_base64": "signature",
            "signature_finance_base64": "signature",
            "signature_rh_base64": "signature",
            "signature_dg_base64": None,
            "signature_dirop_base64": None,
        }

        self.assertEqual(_signature_sequence_for_fpr(fpr)[-1], ("dirop",))
        self.assertEqual(_next_signature_roles(fpr), ("dirop",))

    def test_function_catalog_request_normalizes_text_and_rejects_unknown_poles(self) -> None:
        payload = FonctionFprCreateRequest(
            fonction="  Responsable RH  ",
            niveau="  N3 ",
            direction=" Direction RH ",
            pole="MVOLA",
        )

        self.assertEqual(payload.fonction, "Responsable RH")
        self.assertEqual(payload.niveau, "N3")
        self.assertEqual(payload.direction, "Direction RH")

        with self.assertRaises(ValidationError):
            FonctionFprCreateRequest(
                fonction="Responsable RH",
                niveau="N3",
                direction="Direction RH",
                pole="UNKNOWN",
            )


if __name__ == "__main__":
    unittest.main()
