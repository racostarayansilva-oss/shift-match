"""Shared fixtures: fresh users with valid CPFs and (for freelancers) a verified CAC.

CAC approval needs a real certificate analysed by the AI, so tests mark the
freelancer as verified directly in Postgres (same DATABASE_URL as the backend).
"""
import os
import random
import uuid
from pathlib import Path

import psycopg
import pytest
import requests
from dotenv import load_dotenv
from psycopg.rows import dict_row

load_dotenv(Path(__file__).resolve().parent.parent / ".env")

BASE_URL = os.environ.get("TEST_BACKEND_URL", "http://127.0.0.1:8001").rstrip("/")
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


class Db:
    """Tiny SQL helper for tests: db.run(sql, *args) and db.one(sql, *args) with %s placeholders."""

    def __init__(self, url: str):
        self.conn = psycopg.connect(url, autocommit=True, row_factory=dict_row, prepare_threshold=None)

    def run(self, sql: str, *args) -> None:
        self.conn.execute(sql, args)

    def one(self, sql: str, *args):
        return self.conn.execute(sql, args).fetchone()

    def insert(self, table: str, doc: dict) -> None:
        cols = ", ".join(doc)
        self.run(f"insert into {table} ({cols}) values ({', '.join(['%s'] * len(doc))})", *doc.values())

    def insert_payment(self, company: dict, doc: dict) -> None:
        """Payments need an application, a company and an amount; tests only care about the rest."""
        self.insert("payments", {
            "application_id": str(uuid.uuid4()), "company_id": company["user"]["id"], "amount": 120.0, **doc,
        })


@pytest.fixture(scope="session")
def db():
    d = Db(os.environ["DATABASE_URL"])
    yield d
    d.conn.close()


@pytest.fixture(scope="session")
def make_user(db):
    """Factory: make_user("company" | "freelancer", cac_verified=True, email_verified=True) -> signup response.
    The e-mail code only travels by e-mail, so tests confirm the address straight in Postgres."""

    def _make(profile_type: str, cac_verified: bool = True, full_name: str = None, email_verified: bool = True):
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
            db.run("update users set cac_verified = true where id = %s", data["user"]["id"])
            data["user"]["cac_verified"] = True
        if email_verified:
            db.run("update users set email_verified = true where id = %s", data["user"]["id"])
            data["user"]["email_verified"] = True
        data["password"] = PASSWORD
        return data

    return _make
