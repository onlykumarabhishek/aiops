"use client";
import { FormEvent, Suspense, useState } from "react";
import { signIn } from "next-auth/react";
import { useRouter, useSearchParams } from "next/navigation";
import { Loader, Eye, EyeOff, Cloud, Shield, Zap, BarChart3 } from "lucide-react";

export const dynamic = "force-dynamic";

// ── SSO provider button data ───────────────────────────────────────────────
const SSO_PROVIDERS = [
  {
    id: "google",
    label: "Continue with Google",
    icon: (
      <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none">
        <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/>
        <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
        <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z" fill="#FBBC05"/>
        <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
      </svg>
    ),
  },
  {
    id: "azure-ad",
    label: "Continue with Microsoft",
    icon: (
      <svg viewBox="0 0 24 24" className="w-4 h-4">
        <path d="M11.4 24H0V12.6L11.4 24z" fill="#F25022"/>
        <path d="M24 24H12.6V12.6L24 24z" fill="#7FBA00"/>
        <path d="M11.4 11.4H0V0L11.4 11.4z" fill="#00A4EF"/>
        <path d="M24 11.4H12.6V0L24 11.4z" fill="#FFB900"/>
      </svg>
    ),
  },
  {
    id: "github",
    label: "Continue with GitHub",
    icon: (
      <svg viewBox="0 0 24 24" className="w-4 h-4" fill="#fff">
        <path d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.531 1.032 1.531 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z"/>
      </svg>
    ),
  },
  {
    id: "okta",
    label: "Continue with Okta",
    icon: (
      <svg viewBox="0 0 24 24" className="w-4 h-4">
        <circle cx="12" cy="12" r="10" fill="#007DC1"/>
        <circle cx="12" cy="12" r="4.5" fill="#fff"/>
      </svg>
    ),
  },
];

function LoginPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const callbackUrl = searchParams.get("callbackUrl") ?? "/";

  const [tab, setTab] = useState<"login" | "signup">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [org, setOrg] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [loading, setLoading] = useState(false);
  const [ssoLoading, setSsoLoading] = useState("");
  const [error, setError] = useState("");

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const res = await signIn("credentials", {
        email, password, redirect: false,
      });
      if (res?.error) {
        setError("Invalid email or password.");
      } else {
        router.push(callbackUrl);
        router.refresh();
      }
    } finally {
      setLoading(false);
    }
  };

  const handleSignup = async (e: FormEvent) => {
    e.preventDefault();
    setError(""); setLoading(true);
    try {
      const res = await fetch("/api/auth/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email, password, org }),
      });
      const data = await res.json();
      if (!data.ok) { setError(data.error ?? "Signup failed."); return; }
      const loginRes = await signIn("credentials", { email, password, redirect: false });
      if (loginRes?.error) { setError("Account created — please log in."); setTab("login"); }
      else { router.push(callbackUrl); router.refresh(); }
    } finally { setLoading(false); }
  };

  const handleSSO = async (providerId: string) => {
    setSsoLoading(providerId);
    await signIn(providerId, { callbackUrl });
  };

  const inputCls = "w-full bg-navy-950 border border-white/8 text-white text-sm rounded-lg px-3 py-2.5 outline-none focus:border-expleo-red/50 transition-colors placeholder:text-slate-700";

  return (
    <div className="min-h-screen bg-navy-950 flex">

      {/* ── Left panel: Expleo brand ──────────────────────────── */}
      <div className="hidden lg:flex lg:w-1/2 xl:w-3/5 flex-col justify-between p-12 relative overflow-hidden"
        style={{ background: "linear-gradient(135deg, #0B1F3A 0%, #050E1C 60%, #130a1e 100%)" }}>

        {/* Accent bar top */}
        <div className="absolute top-0 left-0 right-0 h-1" style={{ background: "#7C3AED" }} />

        {/* Logo */}
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg flex items-center justify-center" style={{ background: "#7C3AED" }}>
            <Cloud size={18} className="text-white" />
          </div>
          <div>
            <span className="font-black text-white text-lg tracking-tight" style={{ fontFamily: "Montserrat, sans-serif" }}>expleo</span>
            <span className="text-xs text-slate-500 ml-2 font-semibold uppercase tracking-widest">cloud.ai</span>
          </div>
        </div>

        {/* Hero text */}
        <div className="max-w-lg">
          <h2 className="text-4xl xl:text-5xl font-black text-white leading-tight mb-6" style={{ fontFamily: "Montserrat, sans-serif" }}>
            Unified<br />
            <span style={{ color: "#7C3AED" }}>Multi-Cloud</span><br />
            Intelligence
          </h2>
          <p className="text-slate-400 text-base leading-relaxed mb-8">
            Manage AWS, Azure, and GCP from a single platform — with AI-powered
            automation, real-time security audits, and cost optimisation.
          </p>
          <div className="grid grid-cols-3 gap-4">
            {[
              { icon: Shield,   label: "Security Posture",  value: "Real-time" },
              { icon: Zap,      label: "Automated Actions", value: "AI-Driven"  },
              { icon: BarChart3,label: "Cost Savings",       value: "Up to 40%"  },
            ].map(({ icon: Icon, label, value }) => (
              <div key={label} className="rounded-xl p-4 border border-white/6" style={{ background: "rgba(255,255,255,0.03)" }}>
                <Icon size={20} style={{ color: "#7C3AED" }} className="mb-2" />
                <p className="text-xs text-slate-500 font-medium">{label}</p>
                <p className="text-sm font-bold text-white mt-0.5">{value}</p>
              </div>
            ))}
          </div>
        </div>

        {/* Footer */}
        <p className="text-xs text-slate-700">© {new Date().getFullYear()} Expleo Group · All credentials encrypted at rest</p>
      </div>

      {/* ── Right panel: login form ───────────────────────────── */}
      <div className="flex-1 flex flex-col items-center justify-center p-6 relative">

        {/* Mobile logo */}
        <div className="lg:hidden flex items-center gap-2 mb-8">
          <div className="w-8 h-8 rounded-lg flex items-center justify-center" style={{ background: "#7C3AED" }}>
            <Cloud size={16} className="text-white" />
          </div>
          <span className="font-black text-white text-base tracking-tight" style={{ fontFamily: "Montserrat, sans-serif" }}>expleo cloud.ai</span>
        </div>

        <div className="w-full max-w-sm">
          <h1 className="text-2xl font-black text-white mb-1" style={{ fontFamily: "Montserrat, sans-serif" }}>
            {tab === "login" ? "Welcome back" : "Create account"}
          </h1>
          <p className="text-xs text-slate-500 mb-6">
            {tab === "login" ? "Sign in to your Expleo Cloud Platform" : "Start managing your cloud infrastructure"}
          </p>

          {/* SSO Buttons */}
          <div className="grid grid-cols-2 gap-2 mb-5">
            {SSO_PROVIDERS.map(p => (
              <button key={p.id} onClick={() => handleSSO(p.id)} disabled={!!ssoLoading}
                className="flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg border border-white/8 bg-navy-900 hover:bg-navy-800 hover:border-white/15 transition-all text-xs font-medium text-slate-300 disabled:opacity-50">
                {ssoLoading === p.id ? <Loader size={13} className="animate-spin" /> : p.icon}
                <span className="truncate">{p.label.replace("Continue with ", "")}</span>
              </button>
            ))}
          </div>

          {/* Divider */}
          <div className="flex items-center gap-3 mb-5">
            <div className="flex-1 h-px bg-white/6" />
            <span className="text-xs text-slate-700 font-medium">or continue with email</span>
            <div className="flex-1 h-px bg-white/6" />
          </div>

          {/* Tab switcher */}
          <div className="flex gap-1 mb-5 bg-navy-950 rounded-lg p-1">
            {(["login", "signup"] as const).map(t => (
              <button key={t} onClick={() => { setTab(t); setError(""); }}
                className={`flex-1 py-2 text-xs font-semibold rounded-md transition-all ${
                  tab === t
                    ? "text-white border border-expleo-red/30"
                    : "text-slate-600 hover:text-slate-400"
                }`}
                style={tab === t ? { background: "rgba(124,58,237,0.12)" } : {}}>
                {t === "login" ? "Sign In" : "Register"}
              </button>
            ))}
          </div>

          {/* Sign-in form */}
          {tab === "login" ? (
            <form onSubmit={handleLogin} className="flex flex-col gap-3">
              <div>
                <label className="block text-xs text-slate-500 mb-1.5 font-semibold uppercase tracking-wider">Email</label>
                <input type="email" value={email} onChange={e => setEmail(e.target.value)} required
                  placeholder="admin@expleo.com" autoComplete="email" className={inputCls} />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1.5 font-semibold uppercase tracking-wider">Password</label>
                <div className="relative">
                  <input type={showPw ? "text" : "password"} value={password} onChange={e => setPassword(e.target.value)} required
                    placeholder="••••••••" autoComplete="current-password"
                    className={inputCls + " pr-10"} />
                  <button type="button" onClick={() => setShowPw(s => !s)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-600 hover:text-slate-400">
                    {showPw ? <EyeOff size={13} /> : <Eye size={13} />}
                  </button>
                </div>
              </div>
              {error && <p className="text-xs text-red-400 bg-red-400/5 border border-red-400/20 rounded-lg px-3 py-2">{error}</p>}
              <button type="submit" disabled={loading}
                className="w-full py-2.5 rounded-lg font-bold text-sm text-white transition-colors flex items-center justify-center gap-2 mt-1"
                style={{ background: loading ? "rgba(124,58,237,0.5)" : "#7C3AED" }}
                onMouseEnter={e => { if (!loading) (e.target as HTMLElement).style.background = "#6D28D9"; }}
                onMouseLeave={e => { if (!loading) (e.target as HTMLElement).style.background = "#7C3AED"; }}>
                {loading && <Loader size={14} className="animate-spin" />}
                {loading ? "Signing in…" : "Sign In"}
              </button>
            </form>
          ) : (
            <form onSubmit={handleSignup} className="flex flex-col gap-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-slate-500 mb-1.5 font-semibold uppercase tracking-wider">Full Name</label>
                  <input type="text" value={name} onChange={e => setName(e.target.value)} required
                    placeholder="Jane Smith" autoComplete="name" className={inputCls} />
                </div>
                <div>
                  <label className="block text-xs text-slate-500 mb-1.5 font-semibold uppercase tracking-wider">Organisation</label>
                  <input type="text" value={org} onChange={e => setOrg(e.target.value)}
                    placeholder="Expleo" autoComplete="organization" className={inputCls} />
                </div>
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1.5 font-semibold uppercase tracking-wider">Email</label>
                <input type="email" value={email} onChange={e => setEmail(e.target.value)} required
                  placeholder="you@company.com" autoComplete="email" className={inputCls} />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1.5 font-semibold uppercase tracking-wider">Password</label>
                <div className="relative">
                  <input type={showPw ? "text" : "password"} value={password} onChange={e => setPassword(e.target.value)} required
                    placeholder="At least 8 characters" autoComplete="new-password"
                    className={inputCls + " pr-10"} />
                  <button type="button" onClick={() => setShowPw(s => !s)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-600 hover:text-slate-400">
                    {showPw ? <EyeOff size={13} /> : <Eye size={13} />}
                  </button>
                </div>
              </div>
              {error && <p className="text-xs text-red-400 bg-red-400/5 border border-red-400/20 rounded-lg px-3 py-2">{error}</p>}
              <button type="submit" disabled={loading}
                className="w-full py-2.5 rounded-lg font-bold text-sm text-white transition-colors flex items-center justify-center gap-2 mt-1"
                style={{ background: loading ? "rgba(124,58,237,0.5)" : "#7C3AED" }}
                onMouseEnter={e => { if (!loading) (e.target as HTMLElement).style.background = "#6D28D9"; }}
                onMouseLeave={e => { if (!loading) (e.target as HTMLElement).style.background = "#7C3AED"; }}>
                {loading && <Loader size={14} className="animate-spin" />}
                {loading ? "Creating account…" : "Create Account"}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-navy-950" />}>
      <LoginPageContent />
    </Suspense>
  );
}
