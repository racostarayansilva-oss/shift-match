"""CAC enforcement, identity lock, and PayPal double-payment guards.

Payment tests only exercise paths that are decided before PayPal is called,
so they run without network access to PayPal.
"""
import uuid
from datetime import datetime, timezone

import pytest
import requests

from conftest import API, gen_cpf


def h(tok):
    return {"Authorization": f"Bearer {tok}"}


def _create_gig(token, pay=150.0):
    r = requests.post(f"{API}/gigs", json={
        "title": "TEST Pay Gig", "description": "d", "location": "SP",
        "gig_date": "2026-08-01", "hours": "10-16", "pay": pay,
    }, headers=h(token))
    assert r.status_code == 200, r.text
    return r.json()["id"]


def _apply(token, gig_id):
    r = requests.post(f"{API}/gigs/{gig_id}/apply", json={"message": "x"}, headers=h(token))
    assert r.status_code == 200, r.text
    return r.json()["id"]


# ---------- CAC name matching ----------
@pytest.mark.parametrize("registered,document,expected", [
    ("Rayan Batista", "RAYAN BATISTA SILVA", True),   # certificate has the full legal name
    ("Rayan da Silva", "RAYAN BATISTA SILVA", True),  # particles ignored
    ("José", "JOSE SANTOS", True),                    # accents ignored
    ("Batista Silva", "RAYAN BATISTA SILVA", False),  # first name must match
    ("Rayan Souza", "RAYAN BATISTA SILVA", False),    # every registered part must appear
    ("Rayan Batista", "", False),
])
def test_cac_name_matches(registered, document, expected):
    from server import cac_name_matches
    assert cac_name_matches(registered, document) is expected


# ---------- Signup CPF ----------
class TestSignupCpf:
    def _payload(self, **kw):
        return {"email": f"test_{uuid.uuid4().hex[:8]}@demo.com", "password": "secret123",
                "full_name": "TEST Cpf", "profile_type": "freelancer", **kw}

    def test_freelancer_without_cpf_rejected(self):
        r = requests.post(f"{API}/auth/signup", json=self._payload())
        assert r.status_code == 400

    def test_freelancer_invalid_cpf_rejected(self):
        r = requests.post(f"{API}/auth/signup", json=self._payload(cpf="111.111.111-11"))
        assert r.status_code == 400

    def test_formatted_cpf_stored_as_digits(self):
        cpf = gen_cpf()
        formatted = f"{cpf[:3]}.{cpf[3:6]}.{cpf[6:9]}-{cpf[9:]}"
        r = requests.post(f"{API}/auth/signup", json=self._payload(cpf=formatted))
        assert r.status_code == 200, r.text
        assert r.json()["user"]["cpf"] == cpf
        assert r.json()["user"]["cac_verified"] is False

    def test_company_needs_no_cpf(self):
        r = requests.post(f"{API}/auth/signup", json=self._payload(profile_type="company"))
        assert r.status_code == 200, r.text
        assert r.json()["user"]["cac_verified"] is True


# ---------- CAC enforcement ----------
class TestCacEnforcement:
    @pytest.fixture(scope="class")
    def setup(self, make_user):
        company = make_user("company")
        unverified = make_user("freelancer", cac_verified=False)
        return {"ct": company["access_token"], "ut": unverified["access_token"],
                "uid": unverified["user"]["id"], "gig_id": _create_gig(company["access_token"])}

    def test_status_false_for_unverified(self, setup):
        r = requests.get(f"{API}/cac/status", headers=h(setup["ut"]))
        assert r.status_code == 200 and r.json() == {"cac_verified": False}

    def test_status_false_when_field_missing(self, setup, db):
        db.users.update_one({"id": setup["uid"]}, {"$unset": {"cac_verified": ""}})
        r = requests.get(f"{API}/cac/status", headers=h(setup["ut"]))
        db.users.update_one({"id": setup["uid"]}, {"$set": {"cac_verified": False}})
        assert r.json() == {"cac_verified": False}

    def test_apply_blocked_without_cac(self, setup):
        r = requests.post(f"{API}/gigs/{setup['gig_id']}/apply", json={"message": "x"}, headers=h(setup["ut"]))
        assert r.status_code == 403

    def test_chat_blocked_when_cac_revoked(self, make_user, db, setup):
        fl = make_user("freelancer")
        app_id = _apply(fl["access_token"], setup["gig_id"])
        up = requests.patch(f"{API}/applications/{app_id}/status", json={"status": "approved"}, headers=h(setup["ct"]))
        assert up.status_code == 200
        ok = requests.get(f"{API}/conversations/{app_id}/messages", headers=h(fl["access_token"]))
        assert ok.status_code == 200
        db.users.update_one({"id": fl["user"]["id"]}, {"$set": {"cac_verified": False}})
        r = requests.get(f"{API}/conversations/{app_id}/messages", headers=h(fl["access_token"]))
        assert r.status_code == 403

    def test_upload_rejects_non_pdf_named_pdf(self, setup):
        fake = b"<html>" + b"x" * 1000
        r = requests.post(f"{API}/cac/upload", headers=h(setup["ut"]),
                          files={"file": ("cac.pdf", fake, "application/pdf")})
        assert r.status_code == 400
        assert "PDF" in r.json()["detail"]

    def test_upload_requires_valid_cpf(self, setup, db):
        db.users.update_one({"id": setup["uid"]}, {"$set": {"cpf": ""}})
        r = requests.post(f"{API}/cac/upload", headers=h(setup["ut"]),
                          files={"file": ("cac.pdf", b"%PDF-1.4" + b"x" * 1000, "application/pdf")})
        assert r.status_code == 400
        assert "CPF" in r.json()["detail"]

    def test_unverified_can_set_cpf(self, setup):
        cpf = gen_cpf()
        r = requests.put(f"{API}/profile", json={"cpf": cpf}, headers=h(setup["ut"]))
        assert r.status_code == 200 and r.json()["cpf"] == cpf
        bad = requests.put(f"{API}/profile", json={"cpf": "123"}, headers=h(setup["ut"]))
        assert bad.status_code == 400


# ---------- Identity lock after verification ----------
class TestIdentityLock:
    @pytest.fixture(scope="class")
    def fl(self, make_user):
        return make_user("freelancer", full_name="TEST João da Silva")

    def test_name_change_blocked(self, fl):
        r = requests.put(f"{API}/profile", json={"full_name": "Outra Pessoa"}, headers=h(fl["access_token"]))
        assert r.status_code == 400

    def test_cpf_change_blocked(self, fl):
        r = requests.put(f"{API}/profile", json={"cpf": gen_cpf()}, headers=h(fl["access_token"]))
        assert r.status_code == 400

    def test_same_name_different_case_allowed(self, fl):
        r = requests.put(f"{API}/profile", json={"full_name": "test joao  da silva", "city": "Belém"},
                         headers=h(fl["access_token"]))
        assert r.status_code == 200, r.text
        assert r.json()["city"] == "Belém"


# ---------- Payments ----------
class TestPaymentGuards:
    @pytest.fixture(scope="class")
    def approved(self, make_user):
        company = make_user("company")
        fl = make_user("freelancer")
        gig_id = _create_gig(company["access_token"])
        app_id = _apply(fl["access_token"], gig_id)
        r = requests.patch(f"{API}/applications/{app_id}/status", json={"status": "approved"},
                           headers=h(company["access_token"]))
        assert r.status_code == 200
        return {"ct": company["access_token"], "cid": company["user"]["id"], "ft": fl["access_token"],
                "fid": fl["user"]["id"], "gig_id": gig_id, "app_id": app_id}

    def _payment(self, db, ctx, status):
        doc = {
            "id": str(uuid.uuid4()), "provider": "paypal", "application_id": ctx["app_id"],
            "gig_id": ctx["gig_id"], "company_id": ctx["cid"], "freelancer_id": ctx["fid"],
            "amount": 150.0, "currency": "BRL", "paypal_order_id": f"TEST-{uuid.uuid4().hex[:10]}",
            "capture_id": "CAP-1" if status == "paid" else None, "status": status,
            "created_at": datetime.now(timezone.utc).isoformat(),
            "updated_at": datetime.now(timezone.utc).isoformat(),
        }
        db.payments.insert_one(doc)
        return doc

    def test_freelancer_cannot_create_order(self, approved):
        r = requests.post(f"{API}/payments/paypal/create-order", json={"application_id": approved["app_id"]},
                          headers=h(approved["ft"]))
        assert r.status_code == 403

    def test_capture_while_locked_conflicts(self, approved, db):
        pending = self._payment(db, approved, "created")
        db.applications.update_one({"id": approved["app_id"]}, {"$set": {"payment_status": "capturing"}})
        try:
            r = requests.post(f"{API}/payments/paypal/capture", json={"order_id": pending["paypal_order_id"]},
                              headers=h(approved["ct"]))
            assert r.status_code == 409
        finally:
            db.applications.update_one({"id": approved["app_id"]}, {"$unset": {"payment_status": ""}})

    def test_capture_of_paid_payment_is_idempotent(self, approved, db):
        paid = self._payment(db, approved, "paid")
        db.applications.update_one({"id": approved["app_id"]}, {"$set": {"payment_status": "paid"}})
        r = requests.post(f"{API}/payments/paypal/capture", json={"order_id": paid["paypal_order_id"]},
                          headers=h(approved["ct"]))
        assert r.status_code == 200
        assert r.json()["status"] == "paid" and r.json()["capture_id"] == "CAP-1"
        assert db.payments.find_one({"id": paid["id"]})["status"] == "paid"

    def test_create_order_rejected_when_paid(self, approved):
        # relies on the paid payment from the previous test
        r = requests.post(f"{API}/payments/paypal/create-order", json={"application_id": approved["app_id"]},
                          headers=h(approved["ct"]))
        assert r.status_code == 409

    def test_capture_other_on_paid_application_conflicts(self, approved, db):
        other = self._payment(db, approved, "created")
        r = requests.post(f"{API}/payments/paypal/capture", json={"order_id": other["paypal_order_id"]},
                          headers=h(approved["ct"]))
        assert r.status_code == 409
        assert db.payments.find_one({"id": other["id"]})["status"] == "created"

    def test_unsigned_webhook_rejected(self, approved, db):
        pending = self._payment(db, approved, "created")
        event = {"event_type": "CHECKOUT.ORDER.APPROVED", "resource": {"id": pending["paypal_order_id"]}}
        r = requests.post(f"{API}/payments/paypal/webhook", json=event)
        # 503 while PAYPAL_WEBHOOK_ID is unset, 400 once it is set; never processed either way
        assert r.status_code in (400, 503)
        assert db.payments.find_one({"id": pending["id"]})["status"] == "created"
