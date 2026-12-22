import React, { createContext, useContext, useEffect, useState, useCallback, useRef } from "react";
import { AppState } from "react-native";
import { api, getToken, saveToken, setSessionRejectedHandler } from "./api";
import { registerForPush, unregisterPush } from "./push";

type User = {
  id: string;
  email: string;
  full_name: string;
  profile_type: "company" | "freelancer";
  category?: string;
  experience_years?: string;
  cpf?: string;
  city?: string;
  state?: string;
  phone?: string;
  bio?: string;
  avatar_base64?: string | null;
  company_name?: string;
  cac_verified?: boolean;
  cac_status?: "pending_review" | "approved" | "rejected" | null;
  cac_review_note?: string | null;
  /** false only for accounts created after e-mail confirmation existed and not yet confirmed. */
  email_verified?: boolean;
  is_admin?: boolean;
};

/** Older servers do not send the field: only an explicit false blocks. */
export function needsEmailConfirmation(u: { email_verified?: boolean } | null | undefined): boolean {
  return u?.email_verified === false;
}

type AuthCtx = {
  user: User | null;
  loading: boolean;
  signup: (email: string, password: string, full_name: string, type: "company" | "freelancer", cpf?: string) => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  /** Start a session from a token the server already issued (password reset). */
  loginWithToken: (token: string, user: User) => Promise<void>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
  /** Raised when the server rejected the saved session; the root layout takes the user to the start. */
  sessionEnded: number;
};

const AuthContext = createContext<AuthCtx | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [sessionEnded, setSessionEnded] = useState(0);
  const userRef = useRef<User | null>(null);
  userRef.current = user;

  useEffect(() => {
    setSessionRejectedHandler(() => {
      saveToken(null);
      if (userRef.current) setSessionEnded(n => n + 1);
      setUser(null);
    });
    return () => setSessionRejectedHandler(null);
  }, []);

  const bootstrap = useCallback(async () => {
    try {
      const t = await getToken();
      if (!t) return;
      // Only a rejected token logs the user out; no signal or a server restart is retried,
      // and the token is kept for the next launch if it still fails.
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          setUser(await api.me());
          return;
        } catch (e: any) {
          if (e?.status === 401) { await saveToken(null); setUser(null); return; }
          await new Promise(r => setTimeout(r, 1500 * (attempt + 1)));
        }
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { bootstrap(); }, [bootstrap]);

  // Every logged-in account gets this phone's push token (once per login).
  const userId = user?.id;
  useEffect(() => { if (userId) registerForPush(); }, [userId]);

  const signup: AuthCtx["signup"] = async (email, password, full_name, type, cpf) => {
    const res: any = await api.signup(email, password, full_name, type, cpf);
    await saveToken(res.access_token);
    setUser(res.user);
  };

  const login: AuthCtx["login"] = async (email, password) => {
    const res: any = await api.login(email, password);
    await saveToken(res.access_token);
    setUser(res.user);
  };

  const loginWithToken: AuthCtx["loginWithToken"] = async (token, u) => {
    await saveToken(token);
    setUser(u);
  };

  const logout = async () => {
    await unregisterPush();
    await saveToken(null);
    setUser(null);
  };

  const refreshUser = useCallback(async () => {
    try {
      const u = await api.me();
      setUser(u);
    } catch {}
  }, []);

  // Back in the app after a while: pick up what changed meanwhile (CAC reviewed, e-mail confirmed).
  useEffect(() => {
    if (!userId) return;
    const sub = AppState.addEventListener("change", state => { if (state === "active") refreshUser(); });
    return () => sub.remove();
  }, [userId, refreshUser]);

  return (
    <AuthContext.Provider value={{ user, loading, signup, login, loginWithToken, logout, refreshUser, sessionEnded }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be inside AuthProvider");
  return ctx;
}
