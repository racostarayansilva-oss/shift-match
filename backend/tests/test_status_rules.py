"""Status changes follow the real flow; code and login guessing is capped."""
import concurrent.futures
import os
import uuid

import requests

from conftest import API, PASSWORD
from test_email_verification import _plant_code

GIG = {"title": "TEST Rules Gig", "description": "d", "location": "SP", "gig_date": "2030-07-01",
       "hours": "09-15", "pay": 100.0}


def _h(u):
    return {"Authorization": f"Bearer {u['access_token']}"}


def _gig_and_application(make_user):
    company, freelancer = make_user("company"), make_user("freelancer")
    gig = requests.post(f"{API}/gigs", json=GIG, headers=_h(company)).json()
    r = requests.post(f"{API}/gigs/{gig['id']}/apply", json={"message": "oi"}, headers=_h(freelancer))
    assert r.status_code == 200, r.text
    return company, freelancer, gig, r.json()["id"]


def _set(app_id, status, who):
    return requests.patch(f"{API}/applications/{app_id}/status", json={"status": status}, headers=_h(who))


def test_freelancer_cannot_finish_a_shift_they_were_not_approved_for(make_user):
    company, freelancer, _, app_id = _gig_and_application(make_user)
    assert _set(app_id, "history", freelancer).status_code == 409
    # So no review of a company they never worked for
    r = requests.post(f"{API}/applications/{app_id}/review", json={"rating": 1, "comment": "x"}, headers=_h(freelancer))
    assert r.status_code >= 400
    assert _set(app_id, "approved", company).status_code == 200
    assert _set(app_id, "history", freelancer).status_code == 200


def test_company_cannot_skip_to_history_or_undo_rejection(make_user):
    company, _, _, app_id = _gig_and_application(make_user)
    assert _set(app_id, "history", company).status_code == 409
    assert _set(app_id, "rejected", company).status_code == 200
    assert _set(app_id, "approved", company).status_code == 409
    assert _set(app_id, "rejected", company).status_code == 200  # same status again: double tap is fine


def test_gig_status_only_moves_forward(make_user):
    company = make_user("company")
    gig = requests.post(f"{API}/gigs", json=GIG, headers=_h(company)).json()
    url = f"{API}/gigs/{gig['id']}/status"
    assert requests.patch(url, json={"status": "completed"}, headers=_h(company)).status_code == 200
    assert requests.patch(url, json={"status": "open"}, headers=_h(company)).status_code == 409
    assert requests.patch(url, json={"status": "completed"}, headers=_h(company)).status_code == 200


def test_parallel_wrong_codes_get_only_five_tries(make_user, db):
    u = make_user("company", email_verified=False)
    _plant_code(db, u["user"]["id"], "111111")
    with concurrent.futures.ThreadPoolExecutor(20) as pool:
        codes = [f"{n:06d}" for n in range(200000, 200020)]
        statuses = list(pool.map(
            lambda c: requests.post(f"{API}/auth/verify-email", json={"code": c}, headers=_h(u)).status_code, codes))
    assert statuses.count(400) == 5 and statuses.count(429) == 15
    row = db.one("select attempts from email_verifications where user_id = %s and used_at is null", u["user"]["id"])
    assert row["attempts"] == 5


def test_login_locks_after_many_wrong_passwords(make_user):
    u = make_user("company")
    email = u["user"]["email"]
    for _ in range(10):
        assert requests.post(f"{API}/auth/login", json={"email": email, "password": "wrong-pass"}).status_code == 401
    r = requests.post(f"{API}/auth/login", json={"email": email, "password": PASSWORD})
    assert r.status_code == 429 and "Esqueci minha senha" in r.json()["detail"]


def test_profile_name_cannot_be_blank(make_user):
    u = make_user("company")
    assert requests.put(f"{API}/profile", json={"full_name": "   "}, headers=_h(u)).status_code == 400


def test_one_freelancer_account_per_cpf(make_user):
    first = make_user("freelancer")
    cpf = first["user"]["cpf"]
    signup = {"email": f"test_dup_{uuid.uuid4().hex[:8]}@demo.com", "password": PASSWORD,
              "full_name": "TEST Dup", "profile_type": "freelancer"}
    r = requests.post(f"{API}/auth/signup", json={**signup, "cpf": cpf})
    assert r.status_code == 409 and "CPF" in r.json()["detail"]
    # Formatted the Brazilian way, it is still the same CPF
    pretty = f"{cpf[:3]}.{cpf[3:6]}.{cpf[6:9]}-{cpf[9:]}"
    assert requests.post(f"{API}/auth/signup", json={**signup, "cpf": pretty}).status_code == 409
    # Nor can a second account switch to it later
    other = make_user("freelancer", cac_verified=False)
    r = requests.put(f"{API}/profile", json={"cpf": cpf}, headers=_h(other))
    assert r.status_code == 409
    # Saving your own CPF again is fine
    assert requests.put(f"{API}/profile", json={"cpf": cpf}, headers=_h(first)).status_code == 200
    # A company is not tied to a CPF
    company = {**signup, "email": f"test_dupco_{uuid.uuid4().hex[:8]}@demo.com", "profile_type": "company", "cpf": cpf}
    assert requests.post(f"{API}/auth/signup", json=company).status_code == 200


def test_parallel_signups_with_same_cpf_make_one_account(make_user):
    from conftest import gen_cpf
    cpf = gen_cpf()

    def signup(_):
        return requests.post(f"{API}/auth/signup", json={
            "email": f"test_race_{uuid.uuid4().hex[:8]}@demo.com", "password": PASSWORD,
            "full_name": "TEST Race", "profile_type": "freelancer", "cpf": cpf}).status_code

    with concurrent.futures.ThreadPoolExecutor(8) as pool:
        statuses = list(pool.map(signup, range(8)))
    assert statuses.count(200) == 1 and statuses.count(409) == 7


def test_profile_photo_can_be_removed(make_user):
    u = make_user("freelancer")
    url = f"{API}/profile"
    assert requests.put(url, json={"avatar_base64": "aGVsbG8="}, headers=_h(u)).json()["avatar_base64"] == "aGVsbG8="
    # Saving other fields leaves the photo alone
    assert requests.put(url, json={"bio": "oi"}, headers=_h(u)).json()["avatar_base64"] == "aGVsbG8="
    assert requests.put(url, json={"avatar_base64": None}, headers=_h(u)).json()["avatar_base64"] is None
