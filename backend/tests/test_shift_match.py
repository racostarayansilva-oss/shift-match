"""Shift Match — full backend regression suite.

Covers: auth (signup/login/me), gigs (list/detail/create/status), applications
(apply/mine/company/status). Uses fresh users from the conftest factory.
"""
import os
import uuid
import pytest
import requests

from conftest import gen_cpf

BASE_URL = os.environ.get("TEST_BACKEND_URL", "http://127.0.0.1:8001").rstrip("/")
API = f"{BASE_URL}/api"

def _login(user):
    r = requests.post(f"{API}/auth/login",
                      json={"email": user["user"]["email"], "password": user["password"]}, timeout=15)
    assert r.status_code == 200, f"login failed: {r.status_code} {r.text}"
    return r.json()


@pytest.fixture(scope="module")
def company_auth(make_user):
    auth = _login(make_user("company"))
    # Seed gigs so the listing tests have data to look at
    for i in range(3):
        r = requests.post(f"{API}/gigs", json={
            "title": f"TEST Seed Gig {i}", "description": "seed", "location": "SP",
            "gig_date": "2026-07-01", "hours": "09-15", "pay": 100.0,
        }, headers=h(auth["access_token"]))
        assert r.status_code == 200, r.text
    return auth


@pytest.fixture(scope="module")
def freelancer_auth(make_user):
    return _login(make_user("freelancer"))


def h(tok):
    return {"Authorization": f"Bearer {tok}"}


# ---------- Auth ----------
class TestAuth:
    def test_root(self):
        r = requests.get(f"{API}/", timeout=10)
        assert r.status_code == 200 and r.json().get("ok") is True

    def test_login_company(self, company_auth):
        assert company_auth["user"]["profile_type"] == "company"
        assert "access_token" in company_auth

    def test_login_freelancer(self, freelancer_auth):
        assert freelancer_auth["user"]["profile_type"] == "freelancer"

    def test_login_bad_password(self, company_auth):
        r = requests.post(f"{API}/auth/login", json={"email": company_auth["user"]["email"], "password": "wrong"})
        assert r.status_code == 401

    def test_me(self, company_auth):
        r = requests.get(f"{API}/auth/me", headers=h(company_auth["access_token"]))
        assert r.status_code == 200
        assert r.json()["email"] == company_auth["user"]["email"]
        assert "password_hash" not in r.json()
        assert "_id" not in r.json()

    def test_me_no_token(self):
        r = requests.get(f"{API}/auth/me")
        assert r.status_code == 401

    def test_signup_and_duplicate(self):
        email = f"test_{uuid.uuid4().hex[:8]}@demo.com"
        payload = {"email": email, "password": "secret123", "full_name": "TEST User", "profile_type": "freelancer",
                   "cpf": gen_cpf()}
        r = requests.post(f"{API}/auth/signup", json=payload)
        assert r.status_code == 200, r.text
        data = r.json()
        assert data["user"]["email"] == email
        assert data["user"]["profile_type"] == "freelancer"
        # duplicate
        r2 = requests.post(f"{API}/auth/signup", json=payload)
        assert r2.status_code == 409


# ---------- Gigs ----------
class TestGigs:
    def test_freelancer_lists_open_gigs(self, freelancer_auth):
        r = requests.get(f"{API}/gigs", headers=h(freelancer_auth["access_token"]))
        assert r.status_code == 200
        gigs = r.json()
        assert isinstance(gigs, list) and len(gigs) >= 1
        assert all(g["status"] in ("open", "applicants") for g in gigs)
        assert all("_id" not in g for g in gigs)

    def test_company_lists_own_gigs(self, company_auth):
        r = requests.get(f"{API}/gigs", headers=h(company_auth["access_token"]))
        assert r.status_code == 200
        gigs = r.json()
        assert len(gigs) >= 3
        cid = company_auth["user"]["id"]
        assert all(g["company_id"] == cid for g in gigs)

    def test_gig_detail_freelancer_my_application(self, freelancer_auth):
        r = requests.get(f"{API}/gigs", headers=h(freelancer_auth["access_token"]))
        gig_id = r.json()[0]["id"]
        d = requests.get(f"{API}/gigs/{gig_id}", headers=h(freelancer_auth["access_token"]))
        assert d.status_code == 200
        assert "my_application" in d.json()

    def test_gig_404(self, freelancer_auth):
        r = requests.get(f"{API}/gigs/nonexistent", headers=h(freelancer_auth["access_token"]))
        assert r.status_code == 404

    def test_create_gig_forbidden_freelancer(self, freelancer_auth):
        payload = {"title": "TEST", "description": "x", "location": "SP", "gig_date": "2026-07-01",
                   "hours": "09-15", "pay": 100.0}
        r = requests.post(f"{API}/gigs", json=payload, headers=h(freelancer_auth["access_token"]))
        assert r.status_code == 403

    def test_company_create_and_status_flow(self, company_auth):
        payload = {"title": "TEST Gig", "description": "desc", "location": "SP",
                   "gig_date": "2026-07-01", "hours": "09-15", "pay": 200.0, "tags": ["Test"]}
        r = requests.post(f"{API}/gigs", json=payload, headers=h(company_auth["access_token"]))
        assert r.status_code == 200, r.text
        gid = r.json()["id"]
        assert r.json()["status"] == "open"
        # verify persistence via GET
        g = requests.get(f"{API}/gigs/{gid}", headers=h(company_auth["access_token"]))
        assert g.status_code == 200 and g.json()["title"] == "TEST Gig"
        # status flow
        for s in ["applicants", "confirmed", "completed", "history"]:
            up = requests.patch(f"{API}/gigs/{gid}/status", json={"status": s},
                                headers=h(company_auth["access_token"]))
            assert up.status_code == 200 and up.json()["status"] == s
            check = requests.get(f"{API}/gigs/{gid}", headers=h(company_auth["access_token"]))
            assert check.json()["status"] == s


# ---------- Applications ----------
class TestApplications:
    @pytest.fixture(scope="class")
    def fresh_gig_id(self, company_auth):
        payload = {"title": "TEST Apply Gig", "description": "d", "location": "SP",
                   "gig_date": "2026-08-01", "hours": "10-16", "pay": 150.0}
        r = requests.post(f"{API}/gigs", json=payload, headers=h(company_auth["access_token"]))
        return r.json()["id"]

    def test_freelancer_apply(self, freelancer_auth, fresh_gig_id):
        r = requests.post(f"{API}/gigs/{fresh_gig_id}/apply",
                          json={"message": "TEST me pls"},
                          headers=h(freelancer_auth["access_token"]))
        assert r.status_code == 200, r.text
        assert r.json()["status"] == "applied"
        # duplicate → 409
        r2 = requests.post(f"{API}/gigs/{fresh_gig_id}/apply", json={"message": "again"},
                           headers=h(freelancer_auth["access_token"]))
        assert r2.status_code == 409

    def test_company_cannot_apply(self, company_auth, fresh_gig_id):
        r = requests.post(f"{API}/gigs/{fresh_gig_id}/apply", json={"message": "x"},
                          headers=h(company_auth["access_token"]))
        assert r.status_code == 403

    def test_my_applications(self, freelancer_auth, fresh_gig_id):
        r = requests.get(f"{API}/applications/mine", headers=h(freelancer_auth["access_token"]))
        assert r.status_code == 200
        apps = r.json()
        assert any(a["gig_id"] == fresh_gig_id for a in apps)

    def test_company_apps_aggregate(self, company_auth, fresh_gig_id):
        r = requests.get(f"{API}/applications/company", headers=h(company_auth["access_token"]))
        assert r.status_code == 200
        data = r.json()
        assert "gigs" in data and "applications" in data
        assert any(a["gig_id"] == fresh_gig_id for a in data["applications"])

    def test_company_approve_application(self, company_auth, freelancer_auth, fresh_gig_id):
        r = requests.get(f"{API}/applications/mine", headers=h(freelancer_auth["access_token"]))
        app_id = next(a["id"] for a in r.json() if a["gig_id"] == fresh_gig_id)
        up = requests.patch(f"{API}/applications/{app_id}/status", json={"status": "approved"},
                            headers=h(company_auth["access_token"]))
        assert up.status_code == 200 and up.json()["status"] == "approved"

    def test_freelancer_cannot_reject_others(self, freelancer_auth, fresh_gig_id):
        r = requests.get(f"{API}/applications/mine", headers=h(freelancer_auth["access_token"]))
        app_id = next(a["id"] for a in r.json() if a["gig_id"] == fresh_gig_id)
        # freelancer trying "rejected" → 403 (only history allowed)
        up = requests.patch(f"{API}/applications/{app_id}/status", json={"status": "rejected"},
                            headers=h(freelancer_auth["access_token"]))
        assert up.status_code == 403


# ---------- Profile ----------
class TestProfile:
    def test_update_profile(self, freelancer_auth):
        r = requests.put(f"{API}/profile",
                         json={"city": "Rio de Janeiro", "bio": "TEST bio updated"},
                         headers=h(freelancer_auth["access_token"]))
        assert r.status_code == 200
        assert r.json()["city"] == "Rio de Janeiro"
        # Verify persisted
        me = requests.get(f"{API}/auth/me", headers=h(freelancer_auth["access_token"]))
        assert me.json()["city"] == "Rio de Janeiro"
        # restore
        requests.put(f"{API}/profile", json={"city": "São Paulo"},
                     headers=h(freelancer_auth["access_token"]))


# ---------- Fixes of 18/12/2026 ----------
class TestGigRules:
    GIG = {"title": "TEST Rules", "description": "d", "location": "SP", "gig_date": "2026-09-01",
           "hours": "10-16", "pay": 120.0}

    def _gig(self, company_auth, **extra):
        r = requests.post(f"{API}/gigs", json={**self.GIG, **extra}, headers=h(company_auth["access_token"]))
        assert r.status_code == 200, r.text
        return r.json()["id"]

    def test_invalid_gig_rejected(self, company_auth):
        tok = h(company_auth["access_token"])
        for bad in ({"pay": 0}, {"pay": -5}, {"gig_date": "15/09/2026"}, {"gig_date": "2026-02-31"}, {"title": ""}):
            r = requests.post(f"{API}/gigs", json={**self.GIG, **bad}, headers=tok)
            assert r.status_code == 422, (bad, r.text)
        gid = self._gig(company_auth)
        r = requests.put(f"{API}/gigs/{gid}", json={"gig_date": "01/09/2026"}, headers=tok)
        assert r.status_code == 422

    def test_gig_with_applicants_still_listed_and_open(self, company_auth, make_user):
        gid = self._gig(company_auth)
        requests.patch(f"{API}/gigs/{gid}/status", json={"status": "applicants"}, headers=h(company_auth["access_token"]))
        fl = make_user("freelancer")
        listed = requests.get(f"{API}/gigs", headers=h(fl["access_token"])).json()
        assert any(g["id"] == gid for g in listed)
        r = requests.post(f"{API}/gigs/{gid}/apply", json={"message": "x"}, headers=h(fl["access_token"]))
        assert r.status_code == 200, r.text

    def test_cannot_apply_to_closed_gig(self, company_auth, make_user):
        gid = self._gig(company_auth)
        requests.patch(f"{API}/gigs/{gid}/status", json={"status": "confirmed"}, headers=h(company_auth["access_token"]))
        fl = make_user("freelancer")
        r = requests.post(f"{API}/gigs/{gid}/apply", json={"message": "x"}, headers=h(fl["access_token"]))
        assert r.status_code == 409

    def test_cpf_change_cancels_pending_cac(self, make_user, db):
        fl = make_user("freelancer", cac_verified=False)
        uid = fl["user"]["id"]
        db.run("update users set cac_status = 'pending_review' where id = %s", uid)
        db.insert("cac_attempts", {"id": str(uuid.uuid4()), "user_id": uid, "status": "pending_review"})
        r = requests.put(f"{API}/profile", json={"cpf": gen_cpf()}, headers=h(fl["access_token"]))
        assert r.status_code == 200, r.text
        assert r.json()["cac_status"] is None
        assert db.one("select count(*) as n from cac_attempts where user_id = %s and status = 'pending_review'", uid)["n"] == 0
