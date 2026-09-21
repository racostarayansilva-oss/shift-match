from fastapi import FastAPI, APIRouter, Depends, HTTPException, status, Request, UploadFile, File
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os
import logging
import uuid
import jwt
import bcrypt
import httpx
import json
import tempfile
from pathlib import Path
from pydantic import BaseModel, EmailStr, Field
from typing import List, Optional, Literal
from datetime import datetime, timedelta, timezone


ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

mongo_url = os.environ['MONGO_URL']
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ['DB_NAME']]

JWT_SECRET = os.environ.get("JWT_SECRET", "shift-match-dev-secret-change-in-prod-8f2a")
JWT_ALG = "HS256"
JWT_EXPIRE_DAYS = 30
SESSION_DAYS = 7
EMERGENT_SESSION_URL = "https://demobackend.emergentagent.com/auth/v1/env/oauth/session-data"

app = FastAPI()
api_router = APIRouter(prefix="/api")
security = HTTPBearer(auto_error=False)

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)


# ---------- Models ----------
ProfileType = Literal["company", "freelancer"]
GigStatus = Literal["open", "applicants", "confirmed", "completed", "history"]
AppStatus = Literal["applied", "approved", "rejected", "history"]


class SignupRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=6)
    full_name: str
    profile_type: ProfileType
    cpf: Optional[str] = None


class LoginRequest(BaseModel):
    email: EmailStr
    password: str


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: dict


class ProfileUpdate(BaseModel):
    full_name: Optional[str] = None
    category: Optional[str] = None
    experience_years: Optional[str] = None
    cpf: Optional[str] = None
    city: Optional[str] = None
    state: Optional[str] = None
    phone: Optional[str] = None
    bio: Optional[str] = None
    avatar_base64: Optional[str] = None
    company_name: Optional[str] = None


class GigCreate(BaseModel):
    title: str
    description: str
    location: str
    address: Optional[str] = ""
    gig_date: str  # ISO date string
    hours: str
    pay: float
    tags: List[str] = []
    cover_base64: Optional[str] = None
    cover_url: Optional[str] = None
    requirements: List[str] = []
    benefits: List[str] = []
    dress_code: Optional[str] = ""
    contact_name: Optional[str] = ""


class GigStatusUpdate(BaseModel):
    status: GigStatus


class ApplicationCreate(BaseModel):
    message: Optional[str] = ""


class ApplicationStatusUpdate(BaseModel):
    status: AppStatus


# ---------- Auth utils ----------
def hash_password(pw: str) -> str:
    return bcrypt.hashpw(pw.encode(), bcrypt.gensalt()).decode()


def verify_password(pw: str, hashed: str) -> bool:
    try:
        return bcrypt.checkpw(pw.encode(), hashed.encode())
    except Exception:
        return False


def create_token(user_id: str) -> str:
    exp = datetime.now(timezone.utc) + timedelta(days=JWT_EXPIRE_DAYS)
    return jwt.encode({"sub": user_id, "exp": exp}, JWT_SECRET, algorithm=JWT_ALG)


async def get_current_user(creds: HTTPAuthorizationCredentials = Depends(security)):
    if not creds:
        raise HTTPException(status_code=401, detail="Not authenticated")
    try:
        payload = jwt.decode(creds.credentials, JWT_SECRET, algorithms=[JWT_ALG])
        user_id = payload.get("sub")
    except jwt.InvalidTokenError:
        raise HTTPException(status_code=401, detail="Invalid token")
    user = await db.users.find_one({"id": user_id}, {"_id": 0, "password_hash": 0})
    if not user:
        raise HTTPException(status_code=401, detail="User not found")
    return user


def user_public(u: dict) -> dict:
    return {k: v for k, v in u.items() if k not in ("_id", "password_hash")}


# ---------- Auth Routes ----------
@api_router.post("/auth/signup", response_model=TokenResponse)
async def signup(body: SignupRequest):
    email = body.email.lower()
    existing = await db.users.find_one({"email": email})
    if existing:
        raise HTTPException(status_code=409, detail="Email already registered")
    user_id = str(uuid.uuid4())
    doc = {
        "id": user_id,
        "email": email,
        "password_hash": hash_password(body.password),
        "full_name": body.full_name,
        "profile_type": body.profile_type,
        "cpf": body.cpf or "",
        "category": "",
        "experience_years": "",
        "city": "",
        "state": "",
        "phone": "",
        "bio": "",
        "avatar_base64": None,
        "company_name": body.full_name if body.profile_type == "company" else "",
        "cac_verified": body.profile_type == "company",  # companies skip CAC
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    await db.users.insert_one(doc)
    token = create_token(user_id)
    return TokenResponse(access_token=token, user=user_public({k: v for k, v in doc.items() if k != "password_hash"}))


@api_router.post("/auth/login", response_model=TokenResponse)
async def login(body: LoginRequest):
    email = body.email.lower()
    user = await db.users.find_one({"email": email})
    if not user or not verify_password(body.password, user.get("password_hash", "")):
        raise HTTPException(status_code=401, detail="Incorrect email or password")
    token = create_token(user["id"])
    return TokenResponse(access_token=token, user=user_public(user))


@api_router.get("/auth/me")
async def me(user=Depends(get_current_user)):
    return user


# ---------- Profile Routes ----------
@api_router.put("/profile")
async def update_profile(body: ProfileUpdate, user=Depends(get_current_user)):
    updates = {k: v for k, v in body.dict().items() if v is not None}
    if updates:
        await db.users.update_one({"id": user["id"]}, {"$set": updates})
    updated = await db.users.find_one({"id": user["id"]}, {"_id": 0, "password_hash": 0})
    return updated


@api_router.get("/profile/{user_id}")
async def public_profile(user_id: str, user=Depends(get_current_user)):
    """Public profile visible to any authenticated user."""
    target = await db.users.find_one({"id": user_id}, {"_id": 0, "password_hash": 0})
    if not target:
        raise HTTPException(status_code=404, detail="User not found")
    # Remove sensitive/internal fields
    safe_fields = {
        "id", "full_name", "profile_type", "category", "experience_years",
        "city", "state", "bio", "avatar_base64", "company_name",
    }
    profile = {k: v for k, v in target.items() if k in safe_fields}
    # Attach review summary
    reviews = await db.reviews.find({"reviewee_id": user_id}, {"_id": 0}).to_list(500)
    if reviews:
        avg = sum(r["rating"] for r in reviews) / len(reviews)
        profile["rating_average"] = round(avg, 2)
        profile["rating_count"] = len(reviews)
    else:
        profile["rating_average"] = 0
        profile["rating_count"] = 0
    return profile


# ---------- CAC Verification ----------
EMERGENT_LLM_KEY = os.environ.get("EMERGENT_LLM_KEY", "")


@api_router.get("/cac/status")
async def cac_status(user=Depends(get_current_user)):
    """Check whether the current user's CAC has been verified."""
    return {"cac_verified": user.get("cac_verified", True)}


@api_router.post("/cac/upload")
async def cac_upload(file: UploadFile = File(...), user=Depends(get_current_user)):
    """Upload a PDF and validate it as a CAC using Gemini."""
    if user["profile_type"] != "freelancer":
        raise HTTPException(status_code=400, detail="Apenas freelancers precisam validar a CAC")

    # Validate file type
    if not file.filename or not file.filename.lower().endswith(".pdf"):
        raise HTTPException(status_code=400, detail="Envie um arquivo PDF válido")
    if file.content_type and file.content_type != "application/pdf":
        raise HTTPException(status_code=400, detail="Envie um arquivo PDF válido")

    # Read file
    content = await file.read()
    if len(content) < 500:
        raise HTTPException(status_code=400, detail="Arquivo PDF muito pequeno ou vazio")
    if len(content) > 10 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="Arquivo PDF muito grande (máximo 10 MB)")

    # Save to temp file
    tmp = tempfile.NamedTemporaryFile(suffix=".pdf", delete=False)
    try:
        tmp.write(content)
        tmp.flush()
        tmp_path = tmp.name
        tmp.close()

        # Analyze with Gemini
        from emergentintegrations.llm.chat import LlmChat, UserMessage, FileContentWithMimeType

        user_name = user.get("full_name", "")
        user_cpf = user.get("cpf", "")

        system_msg = (
            "Você é um validador de documentos oficiais brasileiros. "
            "Analise o PDF enviado e retorne EXCLUSIVAMENTE um JSON válido (sem markdown, sem ```), "
            "com os seguintes campos:\n"
            '- "is_cac": true/false (se o documento é uma Certidão de Antecedentes Criminais)\n'
            '- "is_legible": true/false (se está legível)\n'
            '- "document_name": string (nome encontrado no documento, ou "" se não encontrado)\n'
            '- "document_cpf": string (CPF encontrado no documento, ou "" se não encontrado)\n'
            '- "name_matches": true/false (se o nome do documento confere com o nome cadastrado)\n'
            '- "cpf_matches": true/false (se o CPF do documento confere com o CPF cadastrado)\n'
            '- "approved": true/false (aprovado se is_cac=true, is_legible=true, e name_matches=true e cpf_matches=true)\n'
            '- "reason": string (motivo da aprovação ou recusa em português)\n'
        )

        chat = LlmChat(
            api_key=EMERGENT_LLM_KEY,
            session_id=f"cac-{user['id']}-{uuid.uuid4().hex[:8]}",
            system_message=system_msg,
        ).with_model("gemini", "gemini-2.5-flash")

        pdf_file = FileContentWithMimeType(
            file_path=tmp_path,
            mime_type="application/pdf",
        )

        prompt = (
            f"Analise este PDF e verifique se é uma Certidão de Antecedentes Criminais válida.\n"
            f"Dados cadastrados do usuário:\n"
            f"- Nome: {user_name}\n"
            f"- CPF: {user_cpf}\n\n"
            f"Compare o nome e CPF encontrados no documento com os dados acima. "
            f"Retorne APENAS o JSON, sem nenhum texto adicional."
        )

        response = await chat.send_message(UserMessage(
            text=prompt,
            file_contents=[pdf_file],
        ))

        # Parse the response
        resp_text = response.content if hasattr(response, 'content') else str(response)
        # Clean potential markdown code fences
        resp_text = resp_text.strip()
        if resp_text.startswith("```"):
            resp_text = resp_text.split("\n", 1)[-1]
            if resp_text.endswith("```"):
                resp_text = resp_text[:-3]
            resp_text = resp_text.strip()

        logger.info(f"CAC Gemini response for user {user['id']}: {resp_text[:500]}")

        try:
            result = json.loads(resp_text)
        except json.JSONDecodeError:
            logger.error(f"Failed to parse Gemini response: {resp_text}")
            raise HTTPException(status_code=502, detail="Erro ao processar resposta da IA")

        approved = result.get("approved", False)
        if approved:
            await db.users.update_one({"id": user["id"]}, {"$set": {"cac_verified": True}})

        return {
            "approved": approved,
            "is_cac": result.get("is_cac", False),
            "is_legible": result.get("is_legible", False),
            "document_name": result.get("document_name", ""),
            "document_cpf": result.get("document_cpf", ""),
            "name_matches": result.get("name_matches", False),
            "cpf_matches": result.get("cpf_matches", False),
            "reason": result.get("reason", ""),
        }

    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"CAC validation error: {e}")
        raise HTTPException(status_code=500, detail="Erro ao validar o documento")
    finally:
        try:
            os.unlink(tmp_path)
        except Exception:
            pass


# ---------- Gig Routes ----------
@api_router.get("/gigs")
async def list_gigs(user=Depends(get_current_user)):
    """Freelancer: see all open gigs. Company: see own gigs."""
    if user["profile_type"] == "company":
        cursor = db.gigs.find({"company_id": user["id"]}, {"_id": 0}).sort("created_at", -1)
    else:
        cursor = db.gigs.find({"status": "open"}, {"_id": 0}).sort("created_at", -1)
    gigs = await cursor.to_list(500)
    return gigs


@api_router.get("/gigs/{gig_id}")
async def get_gig(gig_id: str, user=Depends(get_current_user)):
    gig = await db.gigs.find_one({"id": gig_id}, {"_id": 0})
    if not gig:
        raise HTTPException(status_code=404, detail="Gig not found")
    # Attach whether current user has applied
    if user["profile_type"] == "freelancer":
        app_doc = await db.applications.find_one(
            {"gig_id": gig_id, "freelancer_id": user["id"]}, {"_id": 0}
        )
        gig["my_application"] = app_doc
    return gig


@api_router.post("/gigs")
async def create_gig(body: GigCreate, user=Depends(get_current_user)):
    if user["profile_type"] != "company":
        raise HTTPException(status_code=403, detail="Only companies can create gigs")
    gig_id = str(uuid.uuid4())
    doc = {
        "id": gig_id,
        "company_id": user["id"],
        "company_name": user.get("company_name") or user.get("full_name"),
        "company_logo": user.get("avatar_base64"),
        "title": body.title,
        "description": body.description,
        "location": body.location,
        "address": body.address,
        "gig_date": body.gig_date,
        "hours": body.hours,
        "pay": body.pay,
        "tags": body.tags,
        "cover_base64": body.cover_base64,
        "cover_url": body.cover_url,
        "requirements": body.requirements,
        "benefits": body.benefits,
        "dress_code": body.dress_code,
        "contact_name": body.contact_name or user.get("full_name"),
        "status": "open",
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    await db.gigs.insert_one(doc)
    doc.pop("_id", None)
    return doc


@api_router.patch("/gigs/{gig_id}/status")
async def update_gig_status(gig_id: str, body: GigStatusUpdate, user=Depends(get_current_user)):
    gig = await db.gigs.find_one({"id": gig_id})
    if not gig:
        raise HTTPException(status_code=404, detail="Gig not found")
    if gig["company_id"] != user["id"]:
        raise HTTPException(status_code=403, detail="Not your gig")
    await db.gigs.update_one({"id": gig_id}, {"$set": {"status": body.status}})
    return {"ok": True, "status": body.status}


# ---------- Application Routes ----------
@api_router.post("/gigs/{gig_id}/apply")
async def apply_to_gig(gig_id: str, body: ApplicationCreate, user=Depends(get_current_user)):
    if user["profile_type"] != "freelancer":
        raise HTTPException(status_code=403, detail="Only freelancers can apply")
    gig = await db.gigs.find_one({"id": gig_id})
    if not gig:
        raise HTTPException(status_code=404, detail="Gig not found")
    existing = await db.applications.find_one({"gig_id": gig_id, "freelancer_id": user["id"]})
    if existing:
        raise HTTPException(status_code=409, detail="Already applied")
    app_id = str(uuid.uuid4())
    doc = {
        "id": app_id,
        "gig_id": gig_id,
        "gig_title": gig["title"],
        "gig_date": gig["gig_date"],
        "gig_pay": gig["pay"],
        "company_name": gig["company_name"],
        "freelancer_id": user["id"],
        "freelancer_name": user["full_name"],
        "freelancer_avatar": user.get("avatar_base64"),
        "message": body.message,
        "status": "applied",
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    await db.applications.insert_one(doc)
    doc.pop("_id", None)
    return doc


@api_router.get("/applications/mine")
async def my_applications(user=Depends(get_current_user)):
    """Freelancer's own applications."""
    if user["profile_type"] != "freelancer":
        raise HTTPException(status_code=403, detail="Freelancers only")
    apps = await db.applications.find({"freelancer_id": user["id"]}, {"_id": 0}).sort("created_at", -1).to_list(500)
    return apps


@api_router.get("/gigs/{gig_id}/applications")
async def gig_applications(gig_id: str, user=Depends(get_current_user)):
    gig = await db.gigs.find_one({"id": gig_id})
    if not gig or gig["company_id"] != user["id"]:
        raise HTTPException(status_code=403, detail="Not your gig")
    apps = await db.applications.find({"gig_id": gig_id}, {"_id": 0}).sort("created_at", -1).to_list(500)
    for a in apps:
        fu = await db.users.find_one({"id": a["freelancer_id"]}, {"_id": 0, "avatar_base64": 1})
        if fu:
            a["freelancer_avatar"] = fu.get("avatar_base64")
    return apps


@api_router.get("/applications/company")
async def company_applications(user=Depends(get_current_user)):
    """All applications across the company's gigs."""
    if user["profile_type"] != "company":
        raise HTTPException(status_code=403, detail="Companies only")
    gigs = await db.gigs.find({"company_id": user["id"]}, {"_id": 0}).to_list(500)
    gig_ids = [g["id"] for g in gigs]
    apps = await db.applications.find({"gig_id": {"$in": gig_ids}}, {"_id": 0}).sort("created_at", -1).to_list(500)
    return {"gigs": gigs, "applications": apps}


@api_router.patch("/applications/{app_id}/status")
async def update_app_status(app_id: str, body: ApplicationStatusUpdate, user=Depends(get_current_user)):
    app_doc = await db.applications.find_one({"id": app_id})
    if not app_doc:
        raise HTTPException(status_code=404, detail="Application not found")
    gig = await db.gigs.find_one({"id": app_doc["gig_id"]})
    # Company can change status on any of their gig's applications;
    # Freelancer can only move own to history.
    if user["profile_type"] == "company":
        if not gig or gig["company_id"] != user["id"]:
            raise HTTPException(status_code=403, detail="Not authorized")
    else:
        if app_doc["freelancer_id"] != user["id"] or body.status != "history":
            raise HTTPException(status_code=403, detail="Not authorized")
    await db.applications.update_one({"id": app_id}, {"$set": {"status": body.status}})
    return {"ok": True, "status": body.status}


# ---------- Chat Models ----------
class MessageCreate(BaseModel):
    content: str = Field(min_length=1, max_length=2000)


# ---------- Chat Routes ----------
async def _get_conversation_app(app_id: str, user: dict) -> dict:
    """Return the application if user has access AND chat is unlocked (approved/history)."""
    app_doc = await db.applications.find_one({"id": app_id})
    if not app_doc:
        raise HTTPException(status_code=404, detail="Conversation not found")
    if app_doc["status"] not in ("approved", "history"):
        raise HTTPException(status_code=403, detail="Chat unlocked only after approval")
    gig = await db.gigs.find_one({"id": app_doc["gig_id"]})
    if not gig:
        raise HTTPException(status_code=404, detail="Gig missing")
    if user["profile_type"] == "company":
        if gig["company_id"] != user["id"]:
            raise HTTPException(status_code=403, detail="Not authorized")
    else:
        if app_doc["freelancer_id"] != user["id"]:
            raise HTTPException(status_code=403, detail="Not authorized")
    return {"app": app_doc, "gig": gig}


@api_router.get("/conversations")
async def list_conversations(user=Depends(get_current_user)):
    """Return conversations (one per approved/history application) for current user."""
    if user["profile_type"] == "company":
        gigs = await db.gigs.find({"company_id": user["id"]}, {"_id": 0}).to_list(500)
        gig_ids = [g["id"] for g in gigs]
        apps = await db.applications.find(
            {"gig_id": {"$in": gig_ids}, "status": {"$in": ["approved", "history"]}}, {"_id": 0}
        ).sort("created_at", -1).to_list(500)
    else:
        apps = await db.applications.find(
            {"freelancer_id": user["id"], "status": {"$in": ["approved", "history"]}}, {"_id": 0}
        ).sort("created_at", -1).to_list(500)

    convs = []
    for a in apps:
        last = await db.messages.find_one(
            {"application_id": a["id"]}, {"_id": 0}, sort=[("created_at", -1)]
        )
        unread = await db.messages.count_documents(
            {"application_id": a["id"], "receiver_id": user["id"], "read_at": None}
        )
        # counterpart display info (fetch freshest avatar)
        if user["profile_type"] == "company":
            counterpart_id = a.get("freelancer_id")
            counterpart_name = a.get("freelancer_name")
        else:
            g = await db.gigs.find_one({"id": a["gig_id"]}, {"_id": 0, "company_id": 1})
            counterpart_id = g["company_id"] if g else None
            counterpart_name = a.get("company_name")
        cu = await db.users.find_one({"id": counterpart_id}, {"_id": 0, "avatar_base64": 1}) if counterpart_id else None
        counterpart_avatar = cu.get("avatar_base64") if cu else None
        convs.append({
            "application_id": a["id"],
            "gig_id": a["gig_id"],
            "gig_title": a.get("gig_title"),
            "gig_date": a.get("gig_date"),
            "gig_pay": a.get("gig_pay"),
            "status": a.get("status"),
            "counterpart_name": counterpart_name,
            "counterpart_avatar": counterpart_avatar,
            "last_message": last,
            "unread_count": unread,
        })
    return convs


@api_router.get("/conversations/{app_id}/messages")
async def get_messages(app_id: str, user=Depends(get_current_user)):
    ctx = await _get_conversation_app(app_id, user)
    # mark incoming as read BEFORE fetching so read_at is included in the response
    await db.messages.update_many(
        {"application_id": app_id, "receiver_id": user["id"], "read_at": None},
        {"$set": {"read_at": datetime.now(timezone.utc).isoformat()}},
    )
    msgs = await db.messages.find(
        {"application_id": app_id}, {"_id": 0}
    ).sort("created_at", 1).to_list(1000)
    return {
        "messages": msgs,
        "gig": {
            "id": ctx["gig"]["id"],
            "title": ctx["gig"]["title"],
            "gig_date": ctx["gig"]["gig_date"],
            "pay": ctx["gig"]["pay"],
        },
        "counterpart_name": (
            ctx["app"].get("freelancer_name") if user["profile_type"] == "company"
            else ctx["app"].get("company_name")
        ),
    }


@api_router.post("/conversations/{app_id}/messages")
async def send_message(app_id: str, body: MessageCreate, user=Depends(get_current_user)):
    ctx = await _get_conversation_app(app_id, user)
    app_doc = ctx["app"]
    gig = ctx["gig"]
    if user["profile_type"] == "company":
        receiver_id = app_doc["freelancer_id"]
    else:
        receiver_id = gig["company_id"]
    doc = {
        "id": str(uuid.uuid4()),
        "application_id": app_id,
        "gig_id": app_doc["gig_id"],
        "sender_id": user["id"],
        "sender_name": user.get("full_name"),
        "sender_type": user["profile_type"],
        "receiver_id": receiver_id,
        "content": body.content.strip(),
        "created_at": datetime.now(timezone.utc).isoformat(),
        "read_at": None,
    }
    await db.messages.insert_one(doc)
    doc.pop("_id", None)
    return doc


# ---------- Review Models ----------
class ReviewCreate(BaseModel):
    rating: int = Field(ge=1, le=5)
    comment: Optional[str] = ""


# ---------- Review Routes ----------
@api_router.post("/applications/{app_id}/review")
async def submit_review(app_id: str, body: ReviewCreate, user=Depends(get_current_user)):
    app_doc = await db.applications.find_one({"id": app_id})
    if not app_doc:
        raise HTTPException(status_code=404, detail="Application not found")
    if app_doc["status"] != "history":
        raise HTTPException(status_code=403, detail="Review available only after completion")
    gig = await db.gigs.find_one({"id": app_doc["gig_id"]})
    if not gig:
        raise HTTPException(status_code=404, detail="Gig missing")

    if user["profile_type"] == "company":
        if gig["company_id"] != user["id"]:
            raise HTTPException(status_code=403, detail="Not authorized")
        reviewee_id = app_doc["freelancer_id"]
    else:
        if app_doc["freelancer_id"] != user["id"]:
            raise HTTPException(status_code=403, detail="Not authorized")
        reviewee_id = gig["company_id"]

    existing = await db.reviews.find_one({"application_id": app_id, "reviewer_id": user["id"]})
    if existing:
        raise HTTPException(status_code=409, detail="Already reviewed")

    doc = {
        "id": str(uuid.uuid4()),
        "application_id": app_id,
        "gig_id": app_doc["gig_id"],
        "reviewer_id": user["id"],
        "reviewer_name": user.get("full_name"),
        "reviewer_type": user["profile_type"],
        "reviewee_id": reviewee_id,
        "rating": body.rating,
        "comment": (body.comment or "").strip(),
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    await db.reviews.insert_one(doc)
    doc.pop("_id", None)
    return doc


@api_router.get("/reviews/pending")
async def pending_reviews(user=Depends(get_current_user)):
    """Applications in history that the current user hasn't reviewed yet."""
    if user["profile_type"] == "company":
        gigs = await db.gigs.find({"company_id": user["id"]}, {"_id": 0}).to_list(500)
        gig_ids = [g["id"] for g in gigs]
        apps = await db.applications.find(
            {"gig_id": {"$in": gig_ids}, "status": "history"}, {"_id": 0}
        ).to_list(500)
    else:
        apps = await db.applications.find(
            {"freelancer_id": user["id"], "status": "history"}, {"_id": 0}
        ).to_list(500)
    pending = []
    for a in apps:
        already = await db.reviews.find_one({"application_id": a["id"], "reviewer_id": user["id"]})
        if not already:
            pending.append(a)
    return pending


@api_router.get("/reviews/user/{user_id}")
async def reviews_for_user(user_id: str, user=Depends(get_current_user)):
    reviews = await db.reviews.find(
        {"reviewee_id": user_id}, {"_id": 0}
    ).sort("created_at", -1).to_list(500)
    if not reviews:
        return {"average": 0, "count": 0, "reviews": []}
    avg = sum(r["rating"] for r in reviews) / len(reviews)
    return {"average": round(avg, 2), "count": len(reviews), "reviews": reviews}


@api_router.get("/reviews/me/summary")
async def my_review_summary(user=Depends(get_current_user)):
    """Aggregate ratings for current user."""
    reviews = await db.reviews.find({"reviewee_id": user["id"]}, {"_id": 0}).to_list(500)
    if not reviews:
        return {"average": 0, "count": 0}
    avg = sum(r["rating"] for r in reviews) / len(reviews)
    return {"average": round(avg, 2), "count": len(reviews)}


# ---------- PayPal Integration ----------
PAYPAL_CLIENT_ID = os.environ.get("PAYPAL_CLIENT_ID", "")
PAYPAL_SECRET = os.environ.get("PAYPAL_SECRET", "")
PAYPAL_MODE = os.environ.get("PAYPAL_MODE", "live").lower()
PAYPAL_BASE = "https://api-m.paypal.com" if PAYPAL_MODE == "live" else "https://api-m.sandbox.paypal.com"
PAYPAL_CURRENCY = os.environ.get("PAYPAL_CURRENCY", "BRL")
# Sentinel URLs intercepted by the in-app WebView (do not need to be reachable).
PAYPAL_RETURN_URL = "https://shiftmatch.app/paypal/return"
PAYPAL_CANCEL_URL = "https://shiftmatch.app/paypal/cancel"


class CreateOrderRequest(BaseModel):
    application_id: str


class CaptureOrderRequest(BaseModel):
    order_id: str


async def _paypal_token() -> str:
    if not PAYPAL_CLIENT_ID or not PAYPAL_SECRET:
        raise HTTPException(status_code=503, detail="PayPal não configurado")
    async with httpx.AsyncClient(timeout=30) as cx:
        r = await cx.post(
            f"{PAYPAL_BASE}/v1/oauth2/token",
            auth=(PAYPAL_CLIENT_ID, PAYPAL_SECRET),
            data={"grant_type": "client_credentials"},
            headers={"Accept": "application/json"},
        )
    if r.status_code != 200:
        logger.error(f"PayPal token error {r.status_code}: {r.text}")
        raise HTTPException(status_code=502, detail="Falha ao autenticar com PayPal")
    return r.json()["access_token"]


async def _load_payment_context(application_id: str, user: dict) -> dict:
    """Only the company that owns the gig may pay for its application."""
    app_doc = await db.applications.find_one({"id": application_id})
    if not app_doc:
        raise HTTPException(status_code=404, detail="Candidatura não encontrada")
    gig = await db.gigs.find_one({"id": app_doc["gig_id"]})
    if not gig:
        raise HTTPException(status_code=404, detail="Vaga não encontrada")
    if user["profile_type"] != "company" or gig["company_id"] != user["id"]:
        raise HTTPException(status_code=403, detail="Apenas a empresa da vaga pode pagar")
    return {"app": app_doc, "gig": gig}


@api_router.post("/payments/paypal/create-order")
async def paypal_create_order(body: CreateOrderRequest, user=Depends(get_current_user)):
    ctx = await _load_payment_context(body.application_id, user)
    app_doc, gig = ctx["app"], ctx["gig"]
    if app_doc["status"] not in ("approved", "history"):
        raise HTTPException(status_code=400, detail="Aprove o freelancer antes de pagar")

    amount = float(gig.get("pay") or app_doc.get("gig_pay") or 0)
    if amount <= 0:
        raise HTTPException(status_code=400, detail="Valor do turno inválido")

    token = await _paypal_token()
    payment_id = str(uuid.uuid4())
    order_body = {
        "intent": "CAPTURE",
        "purchase_units": [{
            "reference_id": payment_id,
            "description": f"Turno: {gig.get('title', '')[:120]}",
            "amount": {"currency_code": PAYPAL_CURRENCY, "value": f"{amount:.2f}"},
        }],
        "application_context": {
            "brand_name": "Shift Match",
            "user_action": "PAY_NOW",
            "return_url": PAYPAL_RETURN_URL,
            "cancel_url": PAYPAL_CANCEL_URL,
        },
    }
    async with httpx.AsyncClient(timeout=30) as cx:
        r = await cx.post(
            f"{PAYPAL_BASE}/v2/checkout/orders",
            json=order_body,
            headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"},
        )
    if r.status_code not in (200, 201):
        logger.error(f"PayPal create order error {r.status_code}: {r.text}")
        raise HTTPException(status_code=502, detail="Não foi possível criar o pedido PayPal")

    data = r.json()
    order_id = data["id"]
    approve_url = next((l["href"] for l in data.get("links", []) if l.get("rel") in ("payer-action", "approve")), None)

    doc = {
        "id": payment_id,
        "provider": "paypal",
        "application_id": app_doc["id"],
        "gig_id": gig["id"],
        "gig_title": gig.get("title"),
        "company_id": user["id"],
        "freelancer_id": app_doc["freelancer_id"],
        "freelancer_name": app_doc.get("freelancer_name"),
        "amount": amount,
        "currency": PAYPAL_CURRENCY,
        "paypal_order_id": order_id,
        "capture_id": None,
        "status": "created",
        "created_at": datetime.now(timezone.utc).isoformat(),
        "updated_at": datetime.now(timezone.utc).isoformat(),
    }
    await db.payments.insert_one(doc)
    doc.pop("_id", None)
    return {
        "payment_id": payment_id,
        "order_id": order_id,
        "approve_url": approve_url,
        "return_url": PAYPAL_RETURN_URL,
        "cancel_url": PAYPAL_CANCEL_URL,
        "amount": amount,
        "currency": PAYPAL_CURRENCY,
    }


@api_router.post("/payments/paypal/capture")
async def paypal_capture_order(body: CaptureOrderRequest, user=Depends(get_current_user)):
    payment = await db.payments.find_one({"paypal_order_id": body.order_id})
    if not payment:
        raise HTTPException(status_code=404, detail="Pagamento não encontrado")
    if payment["company_id"] != user["id"]:
        raise HTTPException(status_code=403, detail="Não autorizado")

    token = await _paypal_token()
    async with httpx.AsyncClient(timeout=30) as cx:
        r = await cx.post(
            f"{PAYPAL_BASE}/v2/checkout/orders/{body.order_id}/capture",
            headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"},
        )
    if r.status_code not in (200, 201):
        logger.error(f"PayPal capture error {r.status_code}: {r.text}")
        await db.payments.update_one({"id": payment["id"]}, {"$set": {"status": "failed", "updated_at": datetime.now(timezone.utc).isoformat()}})
        raise HTTPException(status_code=502, detail="Falha ao capturar o pagamento")

    data = r.json()
    status_str = data.get("status", "")
    capture_id = None
    try:
        capture_id = data["purchase_units"][0]["payments"]["captures"][0]["id"]
    except Exception:
        pass

    new_status = "paid" if status_str == "COMPLETED" else status_str.lower() or "pending"
    await db.payments.update_one(
        {"id": payment["id"]},
        {"$set": {"status": new_status, "capture_id": capture_id, "updated_at": datetime.now(timezone.utc).isoformat()}},
    )
    if new_status == "paid":
        await db.applications.update_one({"id": payment["application_id"]}, {"$set": {"payment_status": "paid"}})

    return {"status": new_status, "capture_id": capture_id, "amount": payment["amount"], "currency": payment["currency"]}


@api_router.get("/payments/application/{application_id}")
async def paypal_payment_for_application(application_id: str, user=Depends(get_current_user)):
    app_doc = await db.applications.find_one({"id": application_id})
    if not app_doc:
        raise HTTPException(status_code=404, detail="Candidatura não encontrada")
    gig = await db.gigs.find_one({"id": app_doc["gig_id"]})
    is_company = user["profile_type"] == "company" and gig and gig["company_id"] == user["id"]
    is_freelancer = app_doc["freelancer_id"] == user["id"]
    if not (is_company or is_freelancer):
        raise HTTPException(status_code=403, detail="Não autorizado")
    payment = await db.payments.find_one(
        {"application_id": application_id}, {"_id": 0}, sort=[("created_at", -1)]
    )
    return {"payment": payment}


@api_router.get("/")
async def root():
    return {"message": "Shift Match API", "ok": True}


# ---------- Seed Data ----------
async def seed_data():
    """Seed demo users, gigs, applications if collections are empty."""
    if await db.users.count_documents({}) > 0:
        return
    logger.info("Seeding demo data...")

    demo_company_id = str(uuid.uuid4())
    demo_freelancer_id = str(uuid.uuid4())

    demo_users = [
        {
            "id": demo_company_id,
            "email": "cafe@demo.com",
            "password_hash": hash_password("demo1234"),
            "full_name": "Café Bela Vista",
            "profile_type": "company",
            "category": "Cafeteria",
            "cpf": "",
            "city": "São Paulo",
            "state": "SP",
            "phone": "+55 11 99999-1111",
            "bio": "Cafeteria acolhedora no coração de SP. Buscamos profissionais atenciosos.",
            "avatar_base64": None,
            "company_name": "Café Bela Vista",
            "cac_verified": True,
            "created_at": datetime.now(timezone.utc).isoformat(),
        },
        {
            "id": demo_freelancer_id,
            "email": "ana@demo.com",
            "password_hash": hash_password("demo1234"),
            "full_name": "Ana Silva",
            "profile_type": "freelancer",
            "category": "Garçonete",
            "cpf": "123.456.789-00",
            "experience_years": "1 a 3 anos",
            "city": "São Paulo",
            "state": "SP",
            "phone": "+55 11 98888-2222",
            "bio": "3 anos de experiência em restaurantes e cafeterias. Simpática e proativa.",
            "avatar_base64": None,
            "company_name": "",
            "cac_verified": True,
            "created_at": datetime.now(timezone.utc).isoformat(),
        },
    ]
    await db.users.insert_many(demo_users)

    demo_gigs = [
        {
            "id": str(uuid.uuid4()),
            "company_id": demo_company_id,
            "company_name": "Café Bela Vista",
            "company_logo": None,
            "title": "Garçom(nete) para brunch de sábado",
            "description": "Precisamos de garçom(nete) para o brunch de sábado. Ambiente descontraído, clientes fixos, gorjetas garantidas.",
            "location": "Vila Madalena, São Paulo",
            "address": "R. Fradique Coutinho, 1500 - Vila Madalena",
            "gig_date": "2026-06-07",
            "hours": "09:00 - 15:00",
            "pay": 220.0,
            "tags": ["Garçom", "Brunch", "Fim de semana"],
            "cover_base64": None,
            "cover_url": "https://images.unsplash.com/photo-1566670735914-b2038696981d?crop=entropy&cs=srgb&fm=jpg&w=800&q=80",
            "requirements": ["Experiência mínima 6 meses", "Boa apresentação", "Simpatia"],
            "benefits": ["Refeição inclusa", "Gorjeta compartilhada", "Pagamento no dia"],
            "dress_code": "Calça preta e camisa branca",
            "contact_name": "Marcos - Gerente",
            "status": "open",
            "created_at": datetime.now(timezone.utc).isoformat(),
        },
        {
            "id": str(uuid.uuid4()),
            "company_id": demo_company_id,
            "company_name": "Café Bela Vista",
            "company_logo": None,
            "title": "Recepcionista para evento corporativo",
            "description": "Evento de lançamento com 120 convidados. Precisamos de recepcionista com fluência em inglês para credenciamento.",
            "location": "Itaim Bibi, São Paulo",
            "address": "Av. Brigadeiro Faria Lima, 2000",
            "gig_date": "2026-06-12",
            "hours": "18:00 - 23:00",
            "pay": 350.0,
            "tags": ["Recepcionista", "Evento", "Inglês"],
            "cover_base64": None,
            "cover_url": "https://images.unsplash.com/photo-1627931539006-d5c4677e05ea?crop=entropy&cs=srgb&fm=jpg&w=800&q=80",
            "requirements": ["Inglês intermediário", "Boa comunicação", "Traje social"],
            "benefits": ["Coffee break", "Pagamento em 24h", "Transporte reembolsado"],
            "dress_code": "Social preto",
            "contact_name": "Juliana - RH",
            "status": "open",
            "created_at": datetime.now(timezone.utc).isoformat(),
        },
        {
            "id": str(uuid.uuid4()),
            "company_id": demo_company_id,
            "company_name": "Café Bela Vista",
            "company_logo": None,
            "title": "Motoboy para delivery em domingo",
            "description": "Rota fixa de entregas em bairros próximos. Precisa ter moto própria.",
            "location": "Pinheiros, São Paulo",
            "address": "R. dos Pinheiros, 850",
            "gig_date": "2026-06-08",
            "hours": "11:00 - 17:00",
            "pay": 180.0,
            "tags": ["Motoboy", "Delivery", "Domingo"],
            "cover_base64": None,
            "cover_url": "https://images.unsplash.com/photo-1587476351660-e9fa4bb8b26c",
            "requirements": ["Moto própria", "CNH válida", "Conhece a região"],
            "benefits": ["Combustível reembolsado", "Almoço"],
            "dress_code": "Camiseta da marca (fornecemos)",
            "contact_name": "Marcos - Gerente",
            "status": "open",
            "created_at": datetime.now(timezone.utc).isoformat(),
        },
    ]
    await db.gigs.insert_many(demo_gigs)
    logger.info(f"Seeded {len(demo_users)} users and {len(demo_gigs)} gigs.")


@app.on_event("startup")
async def on_startup():
    try:
        await seed_data()
    except Exception as e:
        logger.error(f"Seed failed: {e}")


app.include_router(api_router)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("shutdown")
async def shutdown_db_client():
    client.close()
