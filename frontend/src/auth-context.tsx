import React, { createContext, useContext, useEffect, useState, useCallback } from "react";
import { api, getToken, saveToken } from "./api";

type User = {
  id: string;
  email: string;
  full_name: string;
  profile_type: "company" | "freelancer";
  category?: string;
  experience_years?: string;
  cpf?: string;
  cpf_cnpj?: string | null;
  city?: string;
  state?: string;
  phone?: string;
  bio?: string;
  avatar_base64?: string | null;
  company_name?: string;
  cac_verified?: boolean;
  cac_status?: "pending_review" | "approved" | "rejected" | null;
  cac_review_note?: string | null;
  is_admin?: boolean;
};

type AuthCtx = {
  user: User | null;
  loading: boolean;
  signup: (email: string, password: string, full_name: string, type: "company" | "freelancer", cpf?: string) => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
};

const AuthContext = createContext<AuthCtx | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  const bootstrap = useCallback(async () => {
    try {
      const t = await getToken();
      if (t) {
        const u = await api.me();
        setUser(u);
      }
    } catch {
      await saveToken(null);
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { bootstrap(); }, [bootstrap]);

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

  const logout = async () => {
    await saveToken(null);
    setUser(null);
  };

  const refreshUser = async () => {
    try {
      const u = await api.me();
      setUser(u);
    } catch {}
  };

  return (
    <AuthContext.Provider value={{ user, loading, signup, login, logout, refreshUser }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be inside AuthProvider");
  return ctx;
}
