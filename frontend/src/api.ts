import * as SecureStore from "expo-secure-store";
import { File as FSFile } from "expo-file-system";
import { Platform } from "react-native";

const BASE = process.env.EXPO_PUBLIC_BACKEND_URL;
const TOKEN_KEY = "shiftmatch_token";

async function saveToken(token: string | null) {
  if (Platform.OS === "web") {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
    return;
  }
  if (token) await SecureStore.setItemAsync(TOKEN_KEY, token);
  else await SecureStore.deleteItemAsync(TOKEN_KEY);
}

async function getToken(): Promise<string | null> {
  if (Platform.OS === "web") return localStorage.getItem(TOKEN_KEY);
  return SecureStore.getItemAsync(TOKEN_KEY);
}

export { saveToken, getToken };

/** Called when the server no longer accepts the saved session (password changed on another
 *  phone, account deleted). The auth context logs out; without it screens would just look empty. */
let onSessionRejected: (() => void) | null = null;
export function setSessionRejectedHandler(fn: (() => void) | null) { onSessionRejected = fn; }

// These answer 401 for a wrong password, not for a bad session.
const PASSWORD_PATHS = new Set(["/auth/login", "/auth/reset-password", "/account/delete"]);

function checkSession(status: number, hadToken: boolean, path: string) {
  if (status === 401 && hadToken && !PASSWORD_PATHS.has(path)) onSessionRejected?.();
}

async function request<T = any>(path: string, opts: RequestInit = {}): Promise<T> {
  const token = await getToken();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(opts.headers as any),
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${BASE}/api${path}`, { ...opts, headers });
  const text = await res.text();
  let data: any = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (!res.ok) {
    checkSession(res.status, !!token, path);
    const err: any = new Error(errorMessage(data, res.status));
    err.status = res.status;
    throw err;
  }
  return data as T;
}

/** Pydantic writes field errors in English; the common ones in Portuguese. */
function translateFieldError(msg: string): string {
  let m = msg.match(/at least (\d+) characters?/);
  if (m) return `Muito curto: use pelo menos ${m[1]} caracteres.`;
  m = msg.match(/at most (\d+) characters?/);
  if (m) return `Muito longo: use no máximo ${m[1]} caracteres.`;
  if (/valid email/i.test(msg)) return "Confira seu e-mail: ele não parece estar escrito certo.";
  if (/field required|missing/i.test(msg)) return "Preencha todos os campos.";
  return msg;
}

/** FastAPI sends a string, or a list of field errors (422); show the first one as plain text. */
function errorMessage(data: any, status: number): string {
  const detail = data?.detail;
  if (typeof detail === "string" && detail) return detail;
  if (Array.isArray(detail) && detail[0]?.msg) return translateFieldError(String(detail[0].msg).replace(/^Value error, /, ""));
  return `Request failed (${status})`;
}

export const api = {
  signup: (email: string, password: string, full_name: string, profile_type: "company" | "freelancer", cpf?: string) =>
    request("/auth/signup", { method: "POST", body: JSON.stringify({ email, password, full_name, profile_type, cpf }) }),
  login: (email: string, password: string) =>
    request("/auth/login", { method: "POST", body: JSON.stringify({ email, password }) }),
  me: () => request("/auth/me"),
  forgotPassword: (email: string) =>
    request("/auth/forgot-password", { method: "POST", body: JSON.stringify({ email }) }),
  resetPassword: (email: string, code: string, new_password: string) =>
    request("/auth/reset-password", { method: "POST", body: JSON.stringify({ email, code, new_password }) }),
  verifyEmail: (code: string) =>
    request("/auth/verify-email", { method: "POST", body: JSON.stringify({ code }) }),
  sendVerificationEmail: () => request("/auth/verify-email/send", { method: "POST" }),
  changeEmail: (email: string) =>
    request("/auth/change-email", { method: "POST", body: JSON.stringify({ email }) }),
  deleteAccount: (password: string) =>
    request("/account/delete", { method: "POST", body: JSON.stringify({ password }) }),
  savePushToken: (token: string, platform: string) =>
    request("/push/token", { method: "POST", body: JSON.stringify({ token, platform }) }),
  deletePushToken: (token: string) =>
    request("/push/token/delete", { method: "POST", body: JSON.stringify({ token }) }),
  updateProfile: (body: any) => request("/profile", { method: "PUT", body: JSON.stringify(body) }),
  listGigs: () => request("/gigs"),
  getGig: (id: string) => request(`/gigs/${id}`),
  createGig: (body: any) => request("/gigs", { method: "POST", body: JSON.stringify(body) }),
  updateGig: (id: string, body: any) => request(`/gigs/${id}`, { method: "PUT", body: JSON.stringify(body) }),
  deleteGig: (id: string) => request(`/gigs/${id}`, { method: "DELETE" }),
  updateGigStatus: (id: string, status: string) =>
    request(`/gigs/${id}/status`, { method: "PATCH", body: JSON.stringify({ status }) }),
  applyToGig: (id: string, message: string) =>
    request(`/gigs/${id}/apply`, { method: "POST", body: JSON.stringify({ message }) }),
  myApplications: () => request("/applications/mine"),
  companyApplications: () => request("/applications/company"),
  gigApplications: (gigId: string) => request(`/gigs/${gigId}/applications`),
  updateAppStatus: (id: string, status: string) =>
    request(`/applications/${id}/status`, { method: "PATCH", body: JSON.stringify({ status }) }),

  // Chat
  listConversations: () => request("/conversations"),
  getMessages: (appId: string) => request(`/conversations/${appId}/messages`),
  sendMessage: (appId: string, content: string) =>
    request(`/conversations/${appId}/messages`, { method: "POST", body: JSON.stringify({ content }) }),

  // Reviews
  submitReview: (appId: string, rating: number, comment: string) =>
    request(`/applications/${appId}/review`, { method: "POST", body: JSON.stringify({ rating, comment }) }),
  pendingReviews: () => request("/reviews/pending"),
  reviewsForUser: (userId: string) => request(`/reviews/user/${userId}`),
  myReviewSummary: () => request("/reviews/me/summary"),

  // Public profile
  getPublicProfile: (userId: string) => request(`/profile/${userId}`),

  // CAC verification
  cacStatus: () => request("/cac/status"),
  uploadCac: async (fileUri: string, fileName: string): Promise<any> => {
    const token = await getToken();
    const formData = new FormData();

    // Ensure filename ends with .pdf
    const safeName = (fileName || "document.pdf").toLowerCase().endsWith(".pdf")
      ? fileName || "document.pdf"
      : (fileName || "document") + ".pdf";

    if (Platform.OS === "web") {
      // On web, fetch the file URI as a blob and append as a File object
      const blobResp = await fetch(fileUri);
      const blob = await blobResp.blob();
      const fileObj = new File([blob], safeName, { type: "application/pdf" });
      formData.append("file", fileObj);
    } else {
      // On native, Expo's fetch (SDK 52+) rejects React Native's { uri, name, type } parts
      // ("Unsupported FormDataPart implementation"); expo-file-system's File is a Blob it can send.
      formData.append("file", new FSFile(fileUri) as any);
    }

    const res = await fetch(`${BASE}/api/cac/upload`, {
      method: "POST",
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: formData,
    });
    const text = await res.text();
    let data: any = null;
    try { data = text ? JSON.parse(text) : null; } catch { data = text; }
    if (!res.ok) {
      checkSession(res.status, !!token, "/cac/upload");
      throw new Error(errorMessage(data, res.status));
    }
    return data;
  },

  // Admin: CAC review
  adminCacPending: () => request("/admin/cac/pending"),
  adminCacFileUrl: async (attemptId: string) => {
    const res: any = await request(`/admin/cac/${attemptId}/file-link`);
    return `${BASE}${res.path}`;
  },
  adminCacDecision: (attemptId: string, approve: boolean, note?: string) =>
    request(`/admin/cac/${attemptId}/decision`, { method: "POST", body: JSON.stringify({ approve, note }) }),

  // Payments (InfinitePay)
  createCharge: (application_id: string) =>
    request("/payments/infinitepay/create-charge", { method: "POST", body: JSON.stringify({ application_id }) }),
  chargeStatus: (payment_id: string) => request(`/payments/infinitepay/${payment_id}/status`),
  paymentForApplication: (application_id: string) =>
    request(`/payments/application/${application_id}`),
};
