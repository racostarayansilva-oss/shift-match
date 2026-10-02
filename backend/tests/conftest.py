"""Shared fixtures: fresh users with valid CPFs and (for freelancers) a verified CAC.

CAC approval needs a real certificate analysed by the LLM, so tests mark the
freelancer as verified directly in MongoDB (same MONGO_URL/DB_NAME as the backend).
"""
import os
import random
import uuid
from pathlib import Path

import pytest
import requests
from dotenv import load_dotenv
from pymongo import MongoClient

load_dotenv(Path(__file__).resolve().parent.parent / ".env")

BASE_URL = os.environ.get(
    "EXPO_PUBLIC_BACKEND_URL", "https://work-connect-202.preview.emergentagent.com"
).rstrip("/")
API = f"{BASE_URL}/api"
PASSWORD = "secret123"


def gen_cpf() -> str:
    """Random CPF with valid check digits."""
    while True:
        d = [random.randint(0, 9) for _ in range(9)]
        if len(set(d)) > 1:
            break
    for n in (9, 10):
        total = sum(d[i] * (n + 1 - i) for i in range(n))
        d.append(total * 10 % 11 % 10)
    return "".join(map(str, d))


@pytest.fixture(scope="session")
def db():
    client = MongoClient(os.environ["MONGO_URL"])
    yield client[os.environ["DB_NAME"]]
    client.close()


@pytest.fixture(scope="session")
def make_user(db):
    """Factory: make_user("company" | "freelancer", cac_verified=True) -> signup response."""

    def _make(profile_type: str, cac_verified: bool = True, full_name: str = None):
        payload = {
            "email": f"test_{profile_type}_{uuid.uuid4().hex[:8]}@demo.com",
            "password": PASSWORD,
            "full_name": full_name or f"TEST {profile_type} {uuid.uuid4().hex[:4]}",
            "profile_type": profile_type,
        }
        if profile_type == "freelancer":
            payload["cpf"] = gen_cpf()
        r = requests.post(f"{API}/auth/signup", json=payload, timeout=15)
        assert r.status_code == 200, r.text
        data = r.json()
        if profile_type == "freelancer" and cac_verified:
            db.users.update_one({"id": data["user"]["id"]}, {"$set": {"cac_verified": True}})
            data["user"]["cac_verified"] = True
        data["password"] = PASSWORD
        return data

    return _make
