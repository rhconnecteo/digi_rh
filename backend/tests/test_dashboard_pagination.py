"""Regression checks for the paginated dashboards and request-scoped authentication."""
import unittest
from unittest.mock import patch

from starlette.requests import Request

import auth
import rh_mouvements


class DashboardPaginationTests(unittest.TestCase):
    def test_health_page_uses_limit_offset_and_global_kpis(self):
        response = {"items": [{"id": "one"}], "total": 21, "kpis": {"total": 25}}
        with patch.object(rh_mouvements, "connect") as connect:
            db = connect.return_value.__enter__.return_value
            db.execute.return_value.fetchone.return_value = response
            result = rh_mouvements.visites_embauche(
                user={"role": "admin"}, page_size=10, offset=20, q="CN"
            )
            self.assertEqual(result, response)
            query, params = db.execute.call_args.args
            self.assertIn("LIMIT %s OFFSET %s", query)
            self.assertIn("FROM data", query)
            self.assertEqual(params, (["CDI", "CDD"], "CN", "CN", "CN", 10, 20))

    def test_health_legacy_list_preserved(self):
        with patch.object(rh_mouvements, "connect") as connect:
            db = connect.return_value.__enter__.return_value
            db.execute.return_value.fetchall.return_value = [{"id": "one"}]
            self.assertEqual(rh_mouvements.visites_embauche(user={"role": "admin"}), [{"id": "one"}])

    def test_formation_trainer_does_not_load_unassigned_candidates(self):
        with patch.object(rh_mouvements, "connect") as connect:
            db = connect.return_value.__enter__.return_value
            rh_mouvements.formation_dashboard(user={"role": "formateur", "id": 7}, page_size=10)
            query, params = db.execute.call_args.args
            self.assertIn("sf.formateur_id=%s", query)
            self.assertNotIn("UNION ALL", query)
            self.assertEqual(params, (7, "", "", 10, 0))

    def test_formation_hrbp_applies_poles_to_assigned_and_pending(self):
        with patch.object(rh_mouvements, "connect") as connect:
            db = connect.return_value.__enter__.return_value
            rh_mouvements.formation_dashboard(user={"role": "hrbp", "poles": ["YAS"]})
            query, params = db.execute.call_args.args
            self.assertEqual(query.count("LOWER(BTRIM(cf.pole))"), 2)
            self.assertEqual(params[:2], (["yas"], ["yas"]))

    def test_authentication_cache_is_per_request_only(self):
        def request():
            return Request({"type": "http", "headers": [(b"cookie", b"session=test")], "state": {}})

        def user():
            return {"id": 1, "role": "admin", "is_active": True, "session_version": 0, "pole": None}

        with (
            patch.object(auth, "_session_cookie_name", return_value="session"),
            patch.object(auth, "_decode_session_token", return_value=(1, 0)),
            patch.object(auth, "_database_url", return_value="postgresql://localhost/test"),
            patch.object(auth, "connect_application") as connect,
        ):
            db = connect.return_value.__enter__.return_value
            db.execute.return_value.fetchone.side_effect = [user(), user()]
            first_request = request()
            auth.get_current_user(first_request)
            auth.get_current_user(first_request)
            self.assertEqual(connect.call_count, 1)
            auth.get_current_user(request())
            self.assertEqual(connect.call_count, 2)


if __name__ == "__main__":
    unittest.main()
