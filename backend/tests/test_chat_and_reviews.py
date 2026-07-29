"""Shift Match — Chat & Reviews iteration 2 tests.

Uses fresh signups (company + freelancer) to guarantee clean state for:
- Chat 403 when status='applied'
- Chat 200 when status='approved'
- Review 403 when status != 'history'
- Review 200 when status='history'
- Review 409 duplicate
- RBAC checks
- Pending reviews list
- Ratings summary
"""
import os
import uuid
import pytest
import requests

BASE_URL = os.environ.get(
    "EXPO_PUBLIC_BACKEND_URL", "https://work-connect-202.preview.emergentagent.com"
).rstrip("/")
API = f"{BASE_URL}/api"


def _signup(profile_type: str):
    email = f"test_{profile_type}_{uuid.uuid4().hex[:8]}@demo.com"
    payload = {
        "email": email,
        "password": "secret123",
        "full_name": f"TEST {profile_type} {uuid.uuid4().hex[:4]}",
        "profile_type": profile_type,
    }
    r = requests.post(f"{API}/auth/signup", json=payload, timeout=15)
    assert r.status_code == 200, r.text
    return r.json()


def h(tok):
    return {"Authorization": f"Bearer {tok}"}


@pytest.fixture(scope="module")
def ctx():
    """Set up fresh company + freelancer + gig + application in 'applied' state."""
    company = _signup("company")
    freelancer = _signup("freelancer")
    # extra freelancer for RBAC tests
    other_freelancer = _signup("freelancer")
    ct = company["access_token"]
    ft = freelancer["access_token"]
    ot = other_freelancer["access_token"]

    # Company creates a gig
    r = requests.post(
        f"{API}/gigs",
        json={
            "title": "TEST Chat Gig",
            "description": "test",
            "location": "SP",
            "gig_date": "2026-09-01",
            "hours": "09-15",
            "pay": 120.0,
        },
        headers=h(ct),
    )
    assert r.status_code == 200, r.text
    gig_id = r.json()["id"]

    # Freelancer applies
    r = requests.post(
        f"{API}/gigs/{gig_id}/apply",
        json={"message": "TEST apply"},
        headers=h(ft),
    )
    assert r.status_code == 200, r.text
    app_id = r.json()["id"]

    return {
        "company": company,
        "freelancer": freelancer,
        "other_freelancer": other_freelancer,
        "ct": ct,
        "ft": ft,
        "ot": ot,
        "gig_id": gig_id,
        "app_id": app_id,
    }


# ---------- Chat ----------
class TestChat:
    def test_send_blocked_when_applied(self, ctx):
        r = requests.post(
            f"{API}/conversations/{ctx['app_id']}/messages",
            json={"content": "hi"},
            headers=h(ctx["ft"]),
        )
        assert r.status_code == 403, r.text

    def test_get_messages_blocked_when_applied(self, ctx):
        r = requests.get(
            f"{API}/conversations/{ctx['app_id']}/messages",
            headers=h(ctx["ft"]),
        )
        assert r.status_code == 403

    def test_list_conversations_excludes_applied(self, ctx):
        # freelancer: no conversations yet (still 'applied')
        r = requests.get(f"{API}/conversations", headers=h(ctx["ft"]))
        assert r.status_code == 200
        assert all(c["application_id"] != ctx["app_id"] for c in r.json())

    def test_approve_then_chat_flow(self, ctx):
        # company approves
        up = requests.patch(
            f"{API}/applications/{ctx['app_id']}/status",
            json={"status": "approved"},
            headers=h(ctx["ct"]),
        )
        assert up.status_code == 200

        # freelancer sends a message
        s = requests.post(
            f"{API}/conversations/{ctx['app_id']}/messages",
            json={"content": "olá empresa"},
            headers=h(ctx["ft"]),
        )
        assert s.status_code == 200, s.text
        msg = s.json()
        assert msg["content"] == "olá empresa"
        assert msg["sender_type"] == "freelancer"
        assert msg["receiver_id"] == ctx["company"]["user"]["id"]
        assert "_id" not in msg

        # company sends a reply
        s2 = requests.post(
            f"{API}/conversations/{ctx['app_id']}/messages",
            json={"content": "olá freela"},
            headers=h(ctx["ct"]),
        )
        assert s2.status_code == 200

        # company fetches messages -> should mark freelancer msg as read
        g = requests.get(
            f"{API}/conversations/{ctx['app_id']}/messages",
            headers=h(ctx["ct"]),
        )
        assert g.status_code == 200
        data = g.json()
        assert len(data["messages"]) == 2
        # ordered ascending by created_at
        assert data["messages"][0]["content"] == "olá empresa"
        assert data["messages"][1]["content"] == "olá freela"
        assert data["gig"]["title"] == "TEST Chat Gig"
        assert data["counterpart_name"]

        # Second fetch by company should now show freelancer's msg with read_at set
        g2 = requests.get(
            f"{API}/conversations/{ctx['app_id']}/messages",
            headers=h(ctx["ct"]),
        )
        assert g2.status_code == 200
        msgs2 = g2.json()["messages"]
        # first message (from freelancer, received by company) should be marked read
        fr_msg = next(m for m in msgs2 if m["sender_type"] == "freelancer")
        assert fr_msg["read_at"] is not None

    def test_list_conversations_after_approval(self, ctx):
        # freelancer perspective
        r = requests.get(f"{API}/conversations", headers=h(ctx["ft"]))
        assert r.status_code == 200
        convs = r.json()
        target = next((c for c in convs if c["application_id"] == ctx["app_id"]), None)
        assert target is not None
        assert target["counterpart_name"]
        assert target["last_message"] is not None
        assert target["last_message"]["content"] == "olá freela"
        # freelancer's unread should be 1 (company's msg not yet fetched by freelancer)
        assert target["unread_count"] == 1

        # company perspective
        r2 = requests.get(f"{API}/conversations", headers=h(ctx["ct"]))
        assert r2.status_code == 200
        target2 = next(
            (c for c in r2.json() if c["application_id"] == ctx["app_id"]), None
        )
        assert target2 is not None
        # company already fetched, unread should be 0
        assert target2["unread_count"] == 0

    def test_chat_rbac_other_freelancer_forbidden(self, ctx):
        r = requests.get(
            f"{API}/conversations/{ctx['app_id']}/messages",
            headers=h(ctx["ot"]),
        )
        assert r.status_code == 403


# ---------- Reviews ----------
class TestReviews:
    def test_review_forbidden_before_history(self, ctx):
        # status currently 'approved'
        r = requests.post(
            f"{API}/applications/{ctx['app_id']}/review",
            json={"rating": 5, "comment": "cedo demais"},
            headers=h(ctx["ft"]),
        )
        assert r.status_code == 403

    def test_pending_review_empty_before_history(self, ctx):
        r = requests.get(f"{API}/reviews/pending", headers=h(ctx["ft"]))
        assert r.status_code == 200
        assert all(a["id"] != ctx["app_id"] for a in r.json())

    def test_move_to_history(self, ctx):
        # freelancer can move own to history
        up = requests.patch(
            f"{API}/applications/{ctx['app_id']}/status",
            json={"status": "history"},
            headers=h(ctx["ft"]),
        )
        assert up.status_code == 200

    def test_pending_review_present_after_history(self, ctx):
        r = requests.get(f"{API}/reviews/pending", headers=h(ctx["ft"]))
        assert r.status_code == 200
        assert any(a["id"] == ctx["app_id"] for a in r.json())

        r2 = requests.get(f"{API}/reviews/pending", headers=h(ctx["ct"]))
        assert r2.status_code == 200
        assert any(a["id"] == ctx["app_id"] for a in r2.json())

    def test_freelancer_creates_review(self, ctx):
        r = requests.post(
            f"{API}/applications/{ctx['app_id']}/review",
            json={"rating": 4, "comment": "empresa boa"},
            headers=h(ctx["ft"]),
        )
        assert r.status_code == 200, r.text
        review = r.json()
        assert review["rating"] == 4
        assert review["reviewee_id"] == ctx["company"]["user"]["id"]
        assert review["reviewer_type"] == "freelancer"
        assert "_id" not in review

    def test_duplicate_review_409(self, ctx):
        r = requests.post(
            f"{API}/applications/{ctx['app_id']}/review",
            json={"rating": 3, "comment": "again"},
            headers=h(ctx["ft"]),
        )
        assert r.status_code == 409

    def test_pending_disappears_for_reviewer_only(self, ctx):
        r = requests.get(f"{API}/reviews/pending", headers=h(ctx["ft"]))
        assert all(a["id"] != ctx["app_id"] for a in r.json())
        # company still has pending
        r2 = requests.get(f"{API}/reviews/pending", headers=h(ctx["ct"]))
        assert any(a["id"] == ctx["app_id"] for a in r2.json())

    def test_company_creates_review(self, ctx):
        r = requests.post(
            f"{API}/applications/{ctx['app_id']}/review",
            json={"rating": 5, "comment": "freela top"},
            headers=h(ctx["ct"]),
        )
        assert r.status_code == 200
        assert r.json()["reviewee_id"] == ctx["freelancer"]["user"]["id"]

    def test_review_rbac_other_freelancer(self, ctx):
        r = requests.post(
            f"{API}/applications/{ctx['app_id']}/review",
            json={"rating": 1, "comment": "hack"},
            headers=h(ctx["ot"]),
        )
        assert r.status_code == 403

    def test_reviews_for_user_endpoint(self, ctx):
        # company received a review of 4 from freelancer
        r = requests.get(
            f"{API}/reviews/user/{ctx['company']['user']['id']}",
            headers=h(ctx["ft"]),
        )
        assert r.status_code == 200
        data = r.json()
        assert data["count"] >= 1
        assert data["average"] >= 1
        assert isinstance(data["reviews"], list)
        assert all("_id" not in rv for rv in data["reviews"])

    def test_me_summary_company(self, ctx):
        r = requests.get(f"{API}/reviews/me/summary", headers=h(ctx["ct"]))
        assert r.status_code == 200
        data = r.json()
        assert data["count"] >= 1
        assert data["average"] >= 1

    def test_me_summary_freelancer(self, ctx):
        r = requests.get(f"{API}/reviews/me/summary", headers=h(ctx["ft"]))
        assert r.status_code == 200
        data = r.json()
        assert data["count"] >= 1
        assert data["average"] == 5.0

    def test_me_summary_zero_for_new_user(self, ctx):
        r = requests.get(f"{API}/reviews/me/summary", headers=h(ctx["ot"]))
        assert r.status_code == 200
        assert r.json() == {"average": 0, "count": 0}
