"""CAC enforcement, identity lock, and InfinitePay double-payment guards.

Payment tests only exercise paths that are decided before InfinitePay is called,
so they run without network access to InfinitePay (INFINITEPAY_API_KEY unset).
"""
import uuid
from datetime import datetime, timedelta, timezone

import pytest
import requests

from conftest import API, gen_cpf


def h(tok):
    return {"Authorization": f"Bearer {tok}"}


def _create_gig(token, pay=150.0):
    r = requests.post(f"{API}/gigs", json={
        "title": "TEST Pay Gig", "description": "d", "location": "SP",
        "gig_date": "2030-08-01", "hours": "10-16", "pay": pay,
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
        assert r.status_code == 200 and r.json()["cac_verified"] is False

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
        db.run("update users set cac_verified = false where id = %s", fl["user"]["id"])
        r = requests.get(f"{API}/conversations/{app_id}/messages", headers=h(fl["access_token"]))
        assert r.status_code == 403

    def test_upload_rejects_non_pdf_named_pdf(self, setup):
        fake = b"<html>" + b"x" * 1000
        r = requests.post(f"{API}/cac/upload", headers=h(setup["ut"]),
                          files={"file": ("cac.pdf", fake, "application/pdf")})
        assert r.status_code == 400
        assert "PDF" in r.json()["detail"]

    def test_upload_requires_valid_cpf(self, setup, db):
        db.run("update users set cpf = '' where id = %s", setup["uid"])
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

    def _payment(self, db, ctx, status, **extra):
        doc = {
            "id": str(uuid.uuid4()), "provider": "infinitepay", "application_id": ctx["app_id"],
            "gig_id": ctx["gig_id"], "company_id": ctx["cid"], "freelancer_id": ctx["fid"],
            "amount": 150.0, "currency": "BRL",
            "invoice_url": "https://checkout.infinitepay.io/loja-teste/abc123", "status": status,
            "valid_until": datetime.now(timezone.utc) + timedelta(days=3),
            "created_at": datetime.now(timezone.utc),
            "updated_at": datetime.now(timezone.utc),
            **extra,
        }
        cols = ", ".join(doc)
        db.run(f"insert into payments ({cols}) values ({', '.join(['%s'] * len(doc))})", *doc.values())
        return doc

    def test_freelancer_cannot_create_charge(self, approved):
        r = requests.post(f"{API}/payments/infinitepay/create-charge", json={"application_id": approved["app_id"]},
                          headers=h(approved["ft"]))
        assert r.status_code == 403

    def test_create_charge_without_key_is_unavailable(self, approved):
        r = requests.post(f"{API}/payments/infinitepay/create-charge", json={"application_id": approved["app_id"]},
                          headers=h(approved["ct"]))
        assert r.status_code == 503

    def test_open_link_is_reused(self, approved, db):
        pending = self._payment(db, approved, "pending")
        r = requests.post(f"{API}/payments/infinitepay/create-charge", json={"application_id": approved["app_id"]},
                          headers=h(approved["ct"]))
        assert r.status_code == 200, r.text
        assert r.json()["payment_id"] == pending["id"]
        db.run("update payments set status = 'cancelled' where id = %s", pending["id"])

    def test_expired_link_is_reported(self, approved, db):
        old = self._payment(db, approved, "pending", valid_until=datetime.now(timezone.utc) - timedelta(minutes=1))
        r = requests.get(f"{API}/payments/infinitepay/{old['id']}/status", headers=h(approved["ct"]))
        assert r.status_code == 200
        assert r.json()["status"] == "expired"

    def test_status_of_other_company_payment_forbidden(self, approved, db, make_user):
        pending = self._payment(db, approved, "pending")
        other = make_user("company")
        r = requests.get(f"{API}/payments/infinitepay/{pending['id']}/status", headers=h(other["access_token"]))
        assert r.status_code == 403
        db.run("update payments set status = 'cancelled' where id = %s", pending["id"])

    def test_forged_webhook_does_not_mark_paid(self, approved, db):
        pending = self._payment(db, approved, "pending")
        event = {"order_nsu": pending["id"], "transaction_nsu": "forjado", "invoice_slug": "abc123",
                 "amount": 15000, "paid_amount": 15000, "capture_method": "pix"}
        r = requests.post(f"{API}/payments/infinitepay/webhook", json=event)
        # Without InfinitePay's confirmation (payment_check) it is never marked paid; 400 asks for a resend.
        assert r.status_code in (200, 400)
        assert db.one("select status from payments where id = %s", pending["id"])["status"] == "pending"
        r = requests.get(f"{API}/payments/infinitepay/return/{pending['id']}",
                         params={"transaction_nsu": "forjado", "slug": "abc123"})
        assert r.status_code == 200 and "text/html" in r.headers["content-type"]
        assert db.one("select status from payments where id = %s", pending["id"])["status"] == "pending"
        db.run("update payments set status = 'cancelled' where id = %s", pending["id"])

    def test_webhook_for_unknown_order_is_ignored(self):
        r = requests.post(f"{API}/payments/infinitepay/webhook",
                          json={"order_nsu": str(uuid.uuid4()), "transaction_nsu": "x"})
        assert r.status_code == 200 and r.json()["status"] == "ignored"

    def test_status_of_paid_payment_needs_no_infinitepay_call(self, approved, db):
        paid = self._payment(db, approved, "paid")
        db.run("update applications set payment_status = 'paid' where id = %s", approved["app_id"])
        r = requests.get(f"{API}/payments/infinitepay/{paid['id']}/status", headers=h(approved["ct"]))
        assert r.status_code == 200
        assert r.json()["status"] == "paid"

    def test_create_charge_rejected_when_paid(self, approved):
        # relies on the paid payment from the previous test
        r = requests.post(f"{API}/payments/infinitepay/create-charge", json={"application_id": approved["app_id"]},
                          headers=h(approved["ct"]))
        assert r.status_code == 409


# ---------- CAC manual review ----------
class TestCacReview:
    """Doubtful CACs wait for an admin. The AI step is skipped by inserting the pending attempt directly."""

    @pytest.fixture(scope="class")
    def admin_token(self, db):
        import os
        import jwt as pyjwt
        from datetime import timedelta
        admins = [e.strip().lower() for e in os.environ.get("ADMIN_EMAILS", "").split(",") if e.strip()]
        if not admins:
            pytest.skip("ADMIN_EMAILS não configurado")
        admin = db.one("select id from users where email = %s", admins[0])
        if not admin:
            pytest.skip("Conta admin não existe no banco")
        secret = os.environ["JWT_SECRET"]
        return pyjwt.encode({"sub": admin["id"], "exp": datetime.now(timezone.utc) + timedelta(minutes=10)},
                            secret, algorithm="HS256")

    def _pending(self, db, fl):
        # Without SUPABASE_URL the backend keeps CAC files in CAC_LOCAL_DIR; the test writes there directly.
        import os
        from pathlib import Path
        attempt_id = str(uuid.uuid4())
        file_path = f"{fl['user']['id']}/{attempt_id}.pdf"
        local = Path(os.environ["CAC_LOCAL_DIR"]) / file_path
        local.parent.mkdir(parents=True, exist_ok=True)
        local.write_bytes(b"%PDF-1.4 test")
        attempt = {"id": attempt_id, "user_id": fl["user"]["id"], "file_path": file_path, "local": local}
        db.run(
            """insert into cac_attempts (id, user_id, user_name, approved, status, reason, file_path)
               values (%s, %s, %s, false, 'pending_review', 'teste', %s)""",
            attempt_id, fl["user"]["id"], fl["user"]["full_name"], file_path,
        )
        db.run("update users set cac_status = 'pending_review' where id = %s", fl["user"]["id"])
        return attempt

    def test_non_admin_cannot_list(self, make_user):
        fl = make_user("freelancer")
        r = requests.get(f"{API}/admin/cac/pending", headers=h(fl["access_token"]))
        assert r.status_code == 403

    def test_admin_approves(self, make_user, db, admin_token):
        fl = make_user("freelancer", cac_verified=False)
        attempt = self._pending(db, fl)
        r = requests.get(f"{API}/admin/cac/pending", headers=h(admin_token))
        assert r.status_code == 200
        assert attempt["id"] in [a["id"] for a in r.json()["attempts"]]

        link = requests.get(f"{API}/admin/cac/{attempt['id']}/file-link", headers=h(admin_token)).json()["path"]
        pdf = requests.get(API.rsplit("/api", 1)[0] + link)
        assert pdf.status_code == 200 and pdf.content.startswith(b"%PDF")
        assert requests.get(f"{API}/cac-files/{attempt['id']}?token=bad").status_code == 401

        r = requests.post(f"{API}/admin/cac/{attempt['id']}/decision", json={"approve": True}, headers=h(admin_token))
        assert r.status_code == 200
        st = requests.get(f"{API}/cac/status", headers=h(fl["access_token"])).json()
        assert st["cac_verified"] is True and st["cac_status"] == "approved"
        assert not attempt["local"].exists()
        assert db.one("select file_path from cac_attempts where id = %s", attempt["id"])["file_path"] is None

    def test_reject_requires_note_and_keeps_user_blocked(self, make_user, db, admin_token):
        fl = make_user("freelancer", cac_verified=False)
        attempt = self._pending(db, fl)
        url = f"{API}/admin/cac/{attempt['id']}/decision"
        assert requests.post(url, json={"approve": False}, headers=h(admin_token)).status_code == 400
        r = requests.post(url, json={"approve": False, "note": "Certidão vencida"}, headers=h(admin_token))
        assert r.status_code == 200
        st = requests.get(f"{API}/cac/status", headers=h(fl["access_token"])).json()
        assert st["cac_verified"] is False and st["cac_status"] == "rejected"
        assert st["cac_review_note"] == "Certidão vencida"
        # already decided
        assert requests.post(url, json={"approve": True}, headers=h(admin_token)).status_code == 404
