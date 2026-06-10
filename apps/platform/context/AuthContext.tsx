"use client";
import { createContext, useContext, useMemo } from "react";
import { useSession, signIn, signOut } from "next-auth/react";
import { useRouter } from "next/navigation";

interface User {
  name: string;
  email: string;
  role: string;
  org: string;
  avatar: string;
}

interface AuthContextType {
  user: User | null;
  login: (email: string, password: string) => Promise<{ ok: boolean; error?: string }>;
  signup: (name: string, email: string, password: string, org: string) => Promise<{ ok: boolean; error?: string }>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextType | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const { data: session, status } = useSession();
  const router = useRouter();

  const user: User | null = useMemo(() => {
    if (status !== "authenticated" || !session?.user) return null;
    const u = session.user as { name?: string | null; email?: string | null; role?: string; org?: string };
    const name = u.name ?? u.email ?? "User";
    return {
      name,
      email:  u.email  ?? "",
      role:   u.role   ?? "viewer",
      org:    u.org    ?? "",
      avatar: name.slice(0, 2).toUpperCase(),
    };
  }, [session, status]);

  const login = async (email: string, password: string): Promise<{ ok: boolean; error?: string }> => {
    const res = await signIn("credentials", { email, password, redirect: false });
    if (res?.error) return { ok: false, error: "Invalid email or password." };
    return { ok: true };
  };

  const signup = async (name: string, email: string, password: string, org: string): Promise<{ ok: boolean; error?: string }> => {
    const res = await fetch("/api/auth/signup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, email, password, org }),
    });
    const data = await res.json();
    if (!data.ok) return { ok: false, error: data.error ?? "Signup failed." };
    const loginRes = await signIn("credentials", { email, password, redirect: false });
    if (loginRes?.error) return { ok: false, error: "Account created — please log in." };
    return { ok: true };
  };

  const logout = () => {
    signOut({ redirect: false }).then(() => router.push("/login"));
  };

  return (
    <AuthContext.Provider value={{ user, login, signup, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
