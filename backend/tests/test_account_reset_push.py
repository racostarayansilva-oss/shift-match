"""Password reset by e-mail code, account deletion and push token storage."""
import hashlib
import hmac
import os
import uuid
from datetime import datetime, timedelta, timezone

import requests

from conftest import API, PASSWORD


def _h(token):
    return {"Authorization": f"Bearer {token}"}


def _plant_code(db, user_id: str, code: str = "123456"):
    """The code only travels by e-mail: tests write a known one straight into the table."""
    digest = hmac.new(os.environ["JWT_SECRET"].encode(), f"{user_id}:{code}".encode(), hashlib.sha256).hexdigest()
    db.run("update password_resets set used_at = now() where user_id = %s and used_at is null", user_id)
    db.insert("password_resets", {
        "id": str(uuid.uuid4()), "user_id": user_id, "code_hash": digest, "attempts": 0,
        "expires_at": datetime.now(timezone.utc) + timedelta(minutes=15),
    })
    return code


def test_forgot_password_same_answer_for_unknown_email():
    r = requests.post(f"{API}/auth/forgot-password", json={"email": f"nobody_{uuid.uuid4().hex[:6]}@demo.com"})
    assert r.status_code == 200 and r.json() == {"ok": True}


def test_forgot_password_creates_code(make_user, db):
    u = make_user("company")
    r = requests.post(f"{API}/auth/forgot-password", json={"email": u["user"]["email"]})
    assert r.status_code == 200
    row = db.one("select * from password_resets where user_id = %s and used_at is null", u["user"]["id"])
    assert row and row["code_hash"] and len(row["code_hash"]) == 64


def test_reset_password_changes_password_and_signs_out_old_token(make_user, db):
    u = make_user("freelancer")
    code = _plant_code(db, u["user"]["id"])
    r = requests.post(f"{API}/auth/reset-password",
                      json={"email": u["user"]["email"], "code": code, "new_password": "novaSenha9"})
    assert r.status_code == 200, r.text
    new_token = r.json()["access_token"]
    assert "token_version" not in r.json()["user"]
    # Old session is gone, new one works, and only the new password logs in.
    assert requests.get(f"{API}/auth/me", headers=_h(u["access_token"])).status_code == 401
    assert requests.get(f"{API}/auth/me", headers=_h(new_token)).status_code == 200
    assert requests.post(f"{API}/auth/login", json={"email": u["user"]["email"], "password": PASSWORD}).status_code == 401
    assert requests.post(f"{API}/auth/login", json={"email": u["user"]["email"], "password": "novaSenha9"}).status_code == 200
    # A code works once.
    again = requests.post(f"{API}/auth/reset-password",
                          json={"email": u["user"]["email"], "code": code, "new_password": "outra123"})
    assert again.status_code == 400


def test_reset_password_locks_after_wrong_attempts(make_user, db):
    u = make_user("company")
    code = _plant_code(db, u["user"]["id"])
    for _ in range(5):
        r = requests.post(f"{API}/auth/reset-password",
                          json={"email": u["user"]["email"], "code": "000000" if code != "000000" else "111111",
                                "new_password": "novaSenha9"})
        assert r.status_code == 400
    r = requests.post(f"{API}/auth/reset-password",
                      json={"email": u["user"]["email"], "code": code, "new_password": "novaSenha9"})
    assert r.status_code == 429


def test_delete_account_needs_password(make_user):
    u = make_user("company")
    r = requests.post(f"{API}/account/delete", json={"password": "errada"}, headers=_h(u["access_token"]))
    assert r.status_code == 401
    assert requests.get(f"{API}/auth/me", headers=_h(u["access_token"])).status_code == 200


def test_delete_company_removes_gigs_and_applications(make_user, db):
    company, freelancer = make_user("company"), make_user("freelancer")
    gig = requests.post(f"{API}/gigs", headers=_h(company["access_token"]), json={
        "title": "TEST excluir", "description": "x", "location": "São Luís", "gig_date": "2030-01-10",
        "hours": "08:00 - 12:00", "pay": 100,
    })
    assert gig.status_code == 200, gig.text
    gig_id = gig.json()["id"]
    app = requests.post(f"{API}/gigs/{gig_id}/apply", headers=_h(freelancer["access_token"]), json={"message": "oi"})
    assert app.status_code == 200, app.text

    r = requests.post(f"{API}/account/delete", json={"password": PASSWORD}, headers=_h(company["access_token"]))
    assert r.status_code == 200, r.text
    assert db.one("select 1 as x from users where id = %s", company["user"]["id"]) is None
    assert db.one("select 1 as x from gigs where id = %s", gig_id) is None
    assert db.one("select 1 as x from applications where gig_id = %s", gig_id) is None
    assert requests.get(f"{API}/auth/me", headers=_h(company["access_token"])).status_code == 401
    # The freelancer is untouched.
    assert requests.get(f"{API}/auth/me", headers=_h(freelancer["access_token"])).status_code == 200


def test_push_token_saved_moved_and_deleted(make_user, db):
    a, b = make_user("company"), make_user("freelancer")
    token = f"ExponentPushToken[{uuid.uuid4().hex[:22]}]"
    assert requests.post(f"{API}/push/token", json={"token": "lixo"}, headers=_h(a["access_token"])).status_code == 400
    assert requests.post(f"{API}/push/token", json={"token": token, "platform": "android"},
                         headers=_h(a["access_token"])).status_code == 200
    assert db.one("select user_id from push_tokens where token = %s", token)["user_id"] == a["user"]["id"]
    # Same phone, another login: the device now belongs to b.
    assert requests.post(f"{API}/push/token", json={"token": token}, headers=_h(b["access_token"])).status_code == 200
    assert db.one("select user_id from push_tokens where token = %s", token)["user_id"] == b["user"]["id"]
    assert requests.post(f"{API}/push/token/delete", json={"token": token},
                         headers=_h(b["access_token"])).status_code == 200
    assert db.one("select 1 as x from push_tokens where token = %s", token) is None


def test_past_gig_hidden_and_closed(make_user, db):
    company, freelancer = make_user("company"), make_user("freelancer")
    gig = requests.post(f"{API}/gigs", headers=_h(company["access_token"]), json={
        "title": "TEST passada", "description": "x", "location": "SP", "gig_date": "2030-05-05",
        "hours": "08-12", "pay": 80,
    }).json()
    db.run("update gigs set gig_date = '2020-01-01' where id = %s", gig["id"])
    listed = requests.get(f"{API}/gigs", headers=_h(freelancer["access_token"])).json()
    assert gig["id"] not in [g["id"] for g in listed]
    r = requests.post(f"{API}/gigs/{gig['id']}/apply", headers=_h(freelancer["access_token"]), json={"message": ""})
    assert r.status_code == 409


def test_completing_gig_finishes_approved_and_closes_waiting(make_user):
    company, approved, waiting = make_user("company"), make_user("freelancer"), make_user("freelancer")
    gig = requests.post(f"{API}/gigs", headers=_h(company["access_token"]), json={
        "title": "TEST concluir", "description": "x", "location": "SP", "gig_date": "2030-06-06",
        "hours": "08-12", "pay": 90,
    }).json()
    a1 = requests.post(f"{API}/gigs/{gig['id']}/apply", headers=_h(approved["access_token"]), json={}).json()
    a2 = requests.post(f"{API}/gigs/{gig['id']}/apply", headers=_h(waiting["access_token"]), json={}).json()
    requests.patch(f"{API}/applications/{a1['id']}/status", json={"status": "approved"}, headers=_h(company["access_token"]))
    r = requests.patch(f"{API}/gigs/{gig['id']}/status", json={"status": "completed"}, headers=_h(company["access_token"]))
    assert r.status_code == 200
    apps = {a["id"]: a["status"] for a in
            requests.get(f"{API}/gigs/{gig['id']}/applications", headers=_h(company["access_token"])).json()}
    assert apps == {a1["id"]: "history", a2["id"]: "rejected"}
    # Both sides can now review.
    pending = [p["id"] for p in requests.get(f"{API}/reviews/pending", headers=_h(company["access_token"])).json()]
    assert a1["id"] in pending


def test_delete_freelancer_with_upcoming_shift_cancels_open_payment(make_user, db):
    company, freelancer = make_user("company"), make_user("freelancer")
    gig = requests.post(f"{API}/gigs", headers=_h(company["access_token"]), json={
        "title": "TEST sai do turno", "description": "x", "location": "São Luís", "gig_date": "2030-01-10",
        "hours": "09:00 - 15:00", "pay": 150,
    }).json()
    app_id = requests.post(f"{API}/gigs/{gig['id']}/apply", headers=_h(freelancer["access_token"]),
                           json={"message": "oi"}).json()["id"]
    assert requests.patch(f"{API}/applications/{app_id}/status", json={"status": "approved"},
                          headers=_h(company["access_token"])).status_code == 200
    pay_id = str(uuid.uuid4())
    db.insert_payment(company, {"id": pay_id, "application_id": app_id, "freelancer_id": freelancer["user"]["id"],
                                "provider": "infinitepay", "status": "pending"})
    r = requests.post(f"{API}/account/delete", json={"password": PASSWORD}, headers=_h(freelancer["access_token"]))
    assert r.status_code == 200, r.text
    assert db.one("select status from payments where id = %s", pay_id)["status"] == "cancelled"
    assert db.one("select 1 as x from applications where id = %s", app_id) is None
    # The company and its gig stay.
    assert requests.get(f"{API}/gigs/{gig['id']}", headers=_h(company["access_token"])).status_code == 200
