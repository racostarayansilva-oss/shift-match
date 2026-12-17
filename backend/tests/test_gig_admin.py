"""Gig management panel: edit and delete, with ownership and payment guards."""
import uuid
from datetime import datetime, timezone

import pytest
import requests

from conftest import API


def h(tok):
    return {"Authorization": f"Bearer {tok}"}


def _gig(token, pay=120.0, title="TEST Painel"):
    r = requests.post(f"{API}/gigs", json={
        "title": title, "description": "d", "location": "São Luís - MA",
        "gig_date": "2026-12-10", "hours": "08:00 - 12:00", "pay": pay,
    }, headers=h(token))
    assert r.status_code == 200, r.text
    return r.json()


@pytest.fixture
def company(make_user):
    return make_user("company")


class TestEditGig:
    def test_owner_edits_and_applications_follow(self, company, make_user, db):
        gig = _gig(company["access_token"])
        fl = make_user("freelancer")
        app = requests.post(f"{API}/gigs/{gig['id']}/apply", json={"message": "x"}, headers=h(fl["access_token"])).json()

        r = requests.put(f"{API}/gigs/{gig['id']}", json={"title": "TEST Editada", "pay": 150, "gig_date": "2026-12-20"},
                         headers=h(company["access_token"]))
        assert r.status_code == 200, r.text
        body = r.json()
        assert body["title"] == "TEST Editada" and body["pay"] == 150 and body["description"] == "d"
        a = db.one("select * from applications where id = %s", app["id"])
        assert (a["gig_title"], a["gig_pay"], a["gig_date"]) == ("TEST Editada", 150, "2026-12-20")

    def test_other_company_cannot_edit(self, company, make_user):
        gig = _gig(company["access_token"])
        other = make_user("company")
        r = requests.put(f"{API}/gigs/{gig['id']}", json={"title": "hack"}, headers=h(other["access_token"]))
        assert r.status_code == 403

    def test_freelancer_cannot_edit(self, company, make_user):
        gig = _gig(company["access_token"])
        fl = make_user("freelancer")
        r = requests.put(f"{API}/gigs/{gig['id']}", json={"title": "hack"}, headers=h(fl["access_token"]))
        assert r.status_code == 403

    def test_required_field_cannot_be_blanked(self, company):
        gig = _gig(company["access_token"])
        for body in ({"title": ""}, {"title": None}, {"pay": 0}, {"pay": -5}):
            r = requests.put(f"{API}/gigs/{gig['id']}", json=body, headers=h(company["access_token"]))
            assert r.status_code in (400, 422), (body, r.status_code)

    def test_pay_locked_after_payment(self, company, db):
        gig = _gig(company["access_token"])
        db.insert_payment(company, {"id": str(uuid.uuid4()), "provider": "infinitepay", "gig_id": gig["id"], "status": "paid",
                                "created_at": datetime.now(timezone.utc).isoformat()})
        r = requests.put(f"{API}/gigs/{gig['id']}", json={"pay": 999}, headers=h(company["access_token"]))
        assert r.status_code == 409
        # other fields can still change
        r = requests.put(f"{API}/gigs/{gig['id']}", json={"title": "TEST Só título"}, headers=h(company["access_token"]))
        assert r.status_code == 200

    def test_missing_gig(self, company):
        r = requests.put(f"{API}/gigs/{uuid.uuid4()}", json={"title": "x"}, headers=h(company["access_token"]))
        assert r.status_code == 404


class TestDeleteGig:
    def test_owner_deletes_with_applications_and_chat(self, company, make_user, db):
        gig = _gig(company["access_token"])
        fl = make_user("freelancer")
        app = requests.post(f"{API}/gigs/{gig['id']}/apply", json={"message": "x"}, headers=h(fl["access_token"])).json()
        requests.patch(f"{API}/applications/{app['id']}/status", json={"status": "approved"}, headers=h(company["access_token"]))
        requests.post(f"{API}/conversations/{app['id']}/messages", json={"content": "oi"}, headers=h(fl["access_token"]))

        r = requests.delete(f"{API}/gigs/{gig['id']}", headers=h(company["access_token"]))
        assert r.status_code == 200 and r.json()["deleted_applications"] == 1
        assert db.one("select * from gigs where id = %s", gig["id"]) is None
        assert db.one("select * from applications where id = %s", app["id"]) is None
        assert db.one("select 1 from messages where application_id = %s", app["id"]) is None
        assert requests.get(f"{API}/gigs/{gig['id']}", headers=h(company["access_token"])).status_code == 404
        assert all(a["id"] != app["id"] for a in requests.get(f"{API}/applications/mine", headers=h(fl["access_token"])).json())

    def test_other_company_cannot_delete(self, company, make_user, db):
        gig = _gig(company["access_token"])
        other = make_user("company")
        r = requests.delete(f"{API}/gigs/{gig['id']}", headers=h(other["access_token"]))
        assert r.status_code == 403
        assert db.one("select * from gigs where id = %s", gig["id"]) is not None

    def test_blocked_when_paid(self, company, db):
        gig = _gig(company["access_token"])
        db.insert_payment(company, {"id": str(uuid.uuid4()), "provider": "infinitepay", "gig_id": gig["id"], "status": "paid",
                                "created_at": datetime.now(timezone.utc).isoformat()})
        r = requests.delete(f"{API}/gigs/{gig['id']}", headers=h(company["access_token"]))
        assert r.status_code == 409
        assert db.one("select * from gigs where id = %s", gig["id"]) is not None

    def test_allowed_after_cancelled_payment(self, company, db):
        gig = _gig(company["access_token"])
        db.insert_payment(company, {"id": str(uuid.uuid4()), "provider": "infinitepay", "gig_id": gig["id"], "status": "cancelled",
                                "created_at": datetime.now(timezone.utc).isoformat()})
        assert requests.delete(f"{API}/gigs/{gig['id']}", headers=h(company["access_token"])).status_code == 200


class TestFixedAccounts:
    def test_demo_account_logs_in(self):
        import os
        email, pw = os.environ.get("DEMO_ACCOUNT_EMAIL"), os.environ.get("DEMO_ACCOUNT_PASSWORD")
        if not (email and pw):
            pytest.skip("DEMO_ACCOUNT_* não configurado")
        r = requests.post(f"{API}/auth/login", json={"email": email, "password": pw})
        assert r.status_code == 200
        u = r.json()["user"]
        assert u["profile_type"] == "freelancer" and u["cac_verified"] is True


class TestOpenLinkOnDelete:
    def test_open_link_is_cancelled_on_delete(self, company, db):
        # InfinitePay links cannot be cancelled through the API; locally the payment stops being offered.
        gig = _gig(company["access_token"])
        pid = str(uuid.uuid4())
        db.insert_payment(company, {"id": pid, "provider": "infinitepay", "gig_id": gig["id"], "status": "pending",
                                    "invoice_url": "https://checkout.infinitepay.io/loja-teste/old", "amount": 120.0,
                                    "created_at": datetime.now(timezone.utc).isoformat()})
        r = requests.delete(f"{API}/gigs/{gig['id']}", headers=h(company["access_token"]))
        assert r.status_code == 200, r.text
        assert db.one("select * from payments where id = %s", pid)["status"] == "cancelled"
