"""Tests for the new profile fields (category, experience_years, avatar_base64),
application avatar enrichment, conversations counterpart_avatar, and signup schema."""
import os
import uuid
import base64
import pytest
import requests

BASE_URL = os.environ.get("EXPO_PUBLIC_BACKEND_URL", "https://work-connect-202.preview.emergentagent.com").rstrip("/")
API = f"{BASE_URL}/api"

# 1x1 red PNG in base64 (raw, no data: prefix)
RED_1x1_PNG_B64 = (
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFBQIAX8jx"
    "0gAAAABJRU5ErkJggg=="
)


@pytest.fixture(scope="module")
def s():
    session = requests.Session()
    session.headers.update({"Content-Type": "application/json"})
    return session


def _auth(session, token):
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture(scope="module")
def ana_token(s):
    r = s.post(f"{API}/auth/login", json={"email": "ana@demo.com", "password": "demo1234"})
    assert r.status_code == 200, r.text
    return r.json()["access_token"]


@pytest.fixture(scope="module")
def cafe_token(s):
    r = s.post(f"{API}/auth/login", json={"email": "cafe@demo.com", "password": "demo1234"})
    assert r.status_code == 200, r.text
    return r.json()["access_token"]


# --- Signup includes experience_years field ---
class TestSignupSchema:
    def test_signup_creates_experience_years(self, s):
        email = f"TEST_signup_{uuid.uuid4().hex[:6]}@demo.com"
        r = s.post(f"{API}/auth/signup", json={
            "email": email, "password": "demo1234",
            "full_name": "TEST Signup User", "profile_type": "freelancer",
        })
        assert r.status_code == 200, r.text
        user = r.json()["user"]
        assert "experience_years" in user, "signup response must expose experience_years"
        assert user["experience_years"] == ""
        assert "category" in user
        # verify persisted via /auth/me
        me = s.get(f"{API}/auth/me", headers=_auth(s, r.json()["access_token"]))
        assert me.status_code == 200
        assert "experience_years" in me.json()


# --- PUT /api/profile persists new fields ---
class TestProfileUpdate:
    def test_freelancer_updates_category_and_experience(self, s, ana_token):
        payload = {
            "category": "Garçom/Garçonete",
            "experience_years": "3 a 5 anos",
        }
        r = s.put(f"{API}/profile", headers=_auth(s, ana_token), json=payload)
        assert r.status_code == 200, r.text
        body = r.json()
        assert body["category"] == "Garçom/Garçonete"
        assert body["experience_years"] == "3 a 5 anos"

        # verify persisted with a fresh GET
        me = s.get(f"{API}/auth/me", headers=_auth(s, ana_token))
        assert me.status_code == 200
        assert me.json()["category"] == "Garçom/Garçonete"
        assert me.json()["experience_years"] == "3 a 5 anos"

    def test_freelancer_updates_avatar_base64(self, s, ana_token):
        r = s.put(f"{API}/profile", headers=_auth(s, ana_token),
                  json={"avatar_base64": RED_1x1_PNG_B64})
        assert r.status_code == 200, r.text
        assert r.json()["avatar_base64"] == RED_1x1_PNG_B64

        me = s.get(f"{API}/auth/me", headers=_auth(s, ana_token))
        assert me.json()["avatar_base64"] == RED_1x1_PNG_B64

    def test_company_can_still_update_free_text_segmento(self, s, cafe_token):
        r = s.put(f"{API}/profile", headers=_auth(s, cafe_token),
                  json={"category": "Cafeteria e Eventos"})
        assert r.status_code == 200, r.text
        assert r.json()["category"] == "Cafeteria e Eventos"


# --- Applications enrich freelancer_avatar from users collection ---
class TestApplicationsAvatarEnrichment:
    @pytest.fixture(scope="class")
    def approved_app(self, s, ana_token, cafe_token):
        """Create a fresh gig, apply as Ana, approve as Cafe. Returns (gig_id, app_id)."""
        # Ensure Ana has an avatar for enrichment check
        s.put(f"{API}/profile", headers=_auth(s, ana_token),
              json={"avatar_base64": RED_1x1_PNG_B64,
                    "category": "Garçom/Garçonete",
                    "experience_years": "3 a 5 anos"})
        # Create gig
        gig_payload = {
            "title": f"TEST Avatar Gig {uuid.uuid4().hex[:5]}",
            "description": "avatar enrichment test",
            "location": "SP", "address": "",
            "gig_date": "2026-08-01", "hours": "10-12", "pay": 100.0,
            "tags": ["Garçom"], "requirements": [], "benefits": [],
        }
        cr = s.post(f"{API}/gigs", headers=_auth(s, cafe_token), json=gig_payload)
        assert cr.status_code == 200, cr.text
        gig_id = cr.json()["id"]

        # Ana applies
        ap = s.post(f"{API}/gigs/{gig_id}/apply", headers=_auth(s, ana_token),
                    json={"message": "avatar test"})
        assert ap.status_code == 200, ap.text
        app_id = ap.json()["id"]

        # Cafe approves
        upd = s.patch(f"{API}/applications/{app_id}/status",
                      headers=_auth(s, cafe_token), json={"status": "approved"})
        assert upd.status_code == 200, upd.text
        return gig_id, app_id

    def test_gig_applications_returns_fresh_avatar(self, s, cafe_token, ana_token, approved_app):
        gig_id, app_id = approved_app
        # Change Ana's avatar to a new value AFTER the application was created
        new_avatar = base64.b64encode(b"NEW_AVATAR_PAYLOAD").decode()
        r = s.put(f"{API}/profile", headers=_auth(s, ana_token),
                  json={"avatar_base64": new_avatar})
        assert r.status_code == 200

        # Company fetches applications for the gig -> must show the FRESH avatar
        apps = s.get(f"{API}/gigs/{gig_id}/applications",
                     headers=_auth(s, cafe_token))
        assert apps.status_code == 200, apps.text
        our = [a for a in apps.json() if a["id"] == app_id]
        assert len(our) == 1
        assert our[0].get("freelancer_avatar") == new_avatar, \
            "gig applications must serve freshest avatar from users, not stored copy"

    def test_conversations_returns_counterpart_avatar_for_company(self, s, cafe_token, ana_token, approved_app):
        _, app_id = approved_app
        # Set Ana's avatar again to a known value
        avatar_now = base64.b64encode(b"CONV_AVATAR_COMPANY_VIEW").decode()
        s.put(f"{API}/profile", headers=_auth(s, ana_token),
              json={"avatar_base64": avatar_now})

        convs = s.get(f"{API}/conversations", headers=_auth(s, cafe_token))
        assert convs.status_code == 200, convs.text
        match = [c for c in convs.json() if c["application_id"] == app_id]
        assert len(match) == 1
        assert "counterpart_avatar" in match[0]
        assert match[0]["counterpart_avatar"] == avatar_now

    def test_conversations_returns_counterpart_avatar_for_freelancer(self, s, cafe_token, ana_token, approved_app):
        _, app_id = approved_app
        # Set Cafe's avatar
        cafe_avatar = base64.b64encode(b"CAFE_LOGO_B64").decode()
        s.put(f"{API}/profile", headers=_auth(s, cafe_token),
              json={"avatar_base64": cafe_avatar})

        convs = s.get(f"{API}/conversations", headers=_auth(s, ana_token))
        assert convs.status_code == 200, convs.text
        match = [c for c in convs.json() if c["application_id"] == app_id]
        assert len(match) == 1
        assert match[0].get("counterpart_avatar") == cafe_avatar
