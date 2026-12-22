"""E-mail confirmation: signup sends a 6-digit code; applying and publishing wait for it."""
import hashlib
import hmac
import os
import uuid
from datetime import datetime, timedelta, timezone

import requests

from conftest import API, PASSWORD

GIG = {"title": "TEST Verify Gig", "description": "d", "location": "SP", "gig_date": "2030-07-01",
       "hours": "09-15", "pay": 100.0}


def _h(token):
    return {"Authorization": f"Bearer {token}"}


def _plant_code(db, user_id: str, code: str = "654321"):
    """The code only travels by e-mail: tests write a known one straight into the table."""
    digest = hmac.new(os.environ["JWT_SECRET"].encode(), f"verify:{user_id}:{code}".encode(), hashlib.sha256).hexdigest()
    db.run("update email_verifications set used_at = now() where user_id = %s and used_at is null", user_id)
    db.insert("email_verifications", {
        "id": str(uuid.uuid4()), "user_id": user_id, "code_hash": digest, "attempts": 0,
        "expires_at": datetime.now(timezone.utc) + timedelta(minutes=60),
        # Older than a minute, so the resend throttle does not get in the way of the tests.
        "created_at": datetime.now(timezone.utc) - timedelta(minutes=2),
    })
    return code


def test_signup_starts_unverified_and_creates_code(make_user, db):
    u = make_user("company", email_verified=False)
    assert u["user"]["email_verified"] is False
    row = db.one("select * from email_verifications where user_id = %s and used_at is null", u["user"]["id"])
    assert row and len(row["code_hash"]) == 64
    me = requests.get(f"{API}/auth/me", headers=_h(u["access_token"])).json()
    assert me["email_verified"] is False


def test_unverified_company_cannot_publish_until_confirmed(make_user, db):
    u = make_user("company", email_verified=False)
    r = requests.post(f"{API}/gigs", json=GIG, headers=_h(u["access_token"]))
    assert r.status_code == 403 and "e-mail" in r.json()["detail"]
    code = _plant_code(db, u["user"]["id"])
    v = requests.post(f"{API}/auth/verify-email", json={"code": code}, headers=_h(u["access_token"]))
    assert v.status_code == 200, v.text
    assert v.json()["email_verified"] is True and "token_version" not in v.json()
    assert requests.post(f"{API}/gigs", json=GIG, headers=_h(u["access_token"])).status_code == 200


def test_unverified_freelancer_cannot_apply(make_user):
    company = make_user("company")
    gig = requests.post(f"{API}/gigs", json=GIG, headers=_h(company["access_token"])).json()
    f = make_user("freelancer", email_verified=False)
    r = requests.post(f"{API}/gigs/{gig['id']}/apply", json={}, headers=_h(f["access_token"]))
    assert r.status_code == 403 and "e-mail" in r.json()["detail"]


def test_wrong_code_counts_and_locks(make_user, db):
    u = make_user("company", email_verified=False)
    _plant_code(db, u["user"]["id"])
    for _ in range(5):
        r = requests.post(f"{API}/auth/verify-email", json={"code": "000000"}, headers=_h(u["access_token"]))
        assert r.status_code == 400
    r = requests.post(f"{API}/auth/verify-email", json={"code": "654321"}, headers=_h(u["access_token"]))
    assert r.status_code == 429
    assert db.one("select email_verified from users where id = %s", u["user"]["id"])["email_verified"] is False


def test_password_reset_code_does_not_confirm_email_endpoint(make_user, db):
    """Codes are bound to their purpose: a reset code typed here is just wrong."""
    u = make_user("company", email_verified=False)
    _plant_code(db, u["user"]["id"])
    reset_digest = hmac.new(os.environ["JWT_SECRET"].encode(), f"{u['user']['id']}:111111".encode(),
                            hashlib.sha256).hexdigest()
    db.run("update email_verifications set code_hash = %s where user_id = %s and used_at is null",
           reset_digest, u["user"]["id"])
    r = requests.post(f"{API}/auth/verify-email", json={"code": "111111"}, headers=_h(u["access_token"]))
    assert r.status_code == 400


def test_resend_is_throttled_and_replaces_old_code(make_user, db):
    u = make_user("company", email_verified=False)
    # The signup code was just sent: a second one within a minute is refused.
    r = requests.post(f"{API}/auth/verify-email/send", headers=_h(u["access_token"]))
    assert r.status_code == 429
    db.run("update email_verifications set created_at = now() - interval '2 minutes' where user_id = %s",
           u["user"]["id"])
    r = requests.post(f"{API}/auth/verify-email/send", headers=_h(u["access_token"]))
    assert r.status_code == 200 and r.json()["email_verified"] is False
    open_codes = db.one("select count(*) as n from email_verifications where user_id = %s and used_at is null",
                        u["user"]["id"])["n"]
    assert open_codes == 1


def test_verified_user_send_and_verify_are_noops(make_user):
    u = make_user("company")
    r = requests.post(f"{API}/auth/verify-email/send", headers=_h(u["access_token"]))
    assert r.status_code == 200 and r.json()["email_verified"] is True
    r = requests.post(f"{API}/auth/verify-email", json={"code": "123456"}, headers=_h(u["access_token"]))
    assert r.status_code == 200 and r.json()["email_verified"] is True


def test_password_reset_also_confirms_email(make_user, db):
    u = make_user("freelancer", email_verified=False)
    digest = hmac.new(os.environ["JWT_SECRET"].encode(), f"{u['user']['id']}:123456".encode(),
                      hashlib.sha256).hexdigest()
    db.insert("password_resets", {
        "id": str(uuid.uuid4()), "user_id": u["user"]["id"], "code_hash": digest, "attempts": 0,
        "expires_at": datetime.now(timezone.utc) + timedelta(minutes=15),
    })
    r = requests.post(f"{API}/auth/reset-password",
                      json={"email": u["user"]["email"], "code": "123456", "new_password": PASSWORD + "x"})
    assert r.status_code == 200, r.text
    assert r.json()["user"]["email_verified"] is True


def test_verify_requires_login():
    assert requests.post(f"{API}/auth/verify-email", json={"code": "123456"}).status_code == 401
    assert requests.post(f"{API}/auth/verify-email/send").status_code == 401


def test_unverified_user_can_fix_a_mistyped_email(make_user, db):
    u = make_user("freelancer", email_verified=False)
    old_code = db.one("select id from email_verifications where user_id = %s and used_at is null", u["user"]["id"])
    new_email = f"test_fixed_{uuid.uuid4().hex[:8]}@demo.com"
    r = requests.post(f"{API}/auth/change-email", json={"email": new_email.upper()}, headers=_h(u["access_token"]))
    assert r.status_code == 200, r.text
    assert r.json()["email"] == new_email and r.json()["email_verified"] is False
    # The code sent to the wrong address no longer works; a new one went to the new address.
    assert db.one("select used_at from email_verifications where id = %s", old_code["id"])["used_at"] is not None
    assert db.one("select 1 as ok from email_verifications where user_id = %s and used_at is null", u["user"]["id"])
    # Login uses the new address
    assert requests.post(f"{API}/auth/login", json={"email": new_email, "password": PASSWORD}).status_code == 200


def test_change_email_refuses_taken_or_confirmed(make_user):
    other = make_user("company")
    u = make_user("freelancer", email_verified=False)
    r = requests.post(f"{API}/auth/change-email", json={"email": other["user"]["email"]}, headers=_h(u["access_token"]))
    assert r.status_code == 409
    confirmed = make_user("freelancer")
    r = requests.post(f"{API}/auth/change-email", json={"email": f"x_{uuid.uuid4().hex[:6]}@demo.com"},
                      headers=_h(confirmed["access_token"]))
    assert r.status_code == 400


def test_email_domain_check():
    """Needs internet (DNS). gmail.comk does not exist; gmail.com does."""
    import asyncio
    import server
    server.CHECK_EMAIL_DOMAIN = True
    assert "gmail.comk" in asyncio.run(server._email_problem("fulano@gmail.comk"))
    assert asyncio.run(server._email_problem("fulano@gmail.com")) is None
