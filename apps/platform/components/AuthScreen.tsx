"use client";
import { useState } from "react";
import { Eye, EyeOff, Loader, ArrowRight, CheckCircle } from "lucide-react";
import { useAuth } from "@/context/AuthContext";

type Mode = "login" | "signup" | "onboard";

export default function AuthScreen() {
  const { login, signup } = useAuth();
  const [mode, setMode] = useState<Mode>("login");
  const [loading, setLoading] = useState(false);
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState("");

  // login fields
  const [email, setEmail] = useState("admin@expleo.cloud");
  const [password, setPassword] = useState("demo1234");

  // signup fields
  const [name, setName] = useState("");
  const [signupEmail, setSignupEmail] = useState("");
  const [signupPw, setSignupPw] = useState("");
  const [org, setOrg] = useState("");

  // onboard step
  const [onboardStep, setOnboardStep] = useState(0);
  const [pendingUser, setPendingUser] = useState({ name: "", email: "", password: "", org: "" });

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    const res = await login(email, password);
    setLoading(false);
    if (!res.ok) setError(res.error ?? "Login failed.");
  };

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (!name || !signupEmail || !signupPw || !org) {
      setError("All fields are required.");
      return;
    }
    setPendingUser({ name, email: signupEmail, password: signupPw, org });
    setMode("onboard");
    setOnboardStep(0);
  };

  const handleOnboardFinish = async () => {
    setLoading(true);
    await signup(pendingUser.name, pendingUser.email, pendingUser.password, pendingUser.org);
    setLoading(false);
  };

  const onboardSteps = [
    { title: "Choose your region", desc: "Select the primary region for your infrastructure.", field: (
      <div className="grid grid-cols-2 gap-3 mt-4">
        {["ap-south-1 (Mumbai)", "us-east-1 (Virginia)", "eu-west-1 (Ireland)", "ap-east-1 (Singapore)"].map(r => (
          <button key={r} onClick={() => setOnboardStep(1)}
            className="p-3 border border-white/8 rounded-lg text-xs text-slate-400 hover:border-gold-500/40 hover:text-gold-400 transition-all text-left bg-navy-900">
            {r}
          </button>
        ))}
      </div>
    )},
    { title: "Select your plan", desc: "You can upgrade at any time.", field: (
      <div className="flex flex-col gap-3 mt-4">
        {[
          { plan: "Starter", price: "Free", desc: "2 vCPU · 4 GB · 20 GB storage" },
          { plan: "Professional", price: "$49/mo", desc: "8 vCPU · 32 GB · 250 GB storage" },
          { plan: "Enterprise", price: "Custom", desc: "Unlimited · Dedicated support · SLA" },
        ].map(p => (
          <button key={p.plan} onClick={() => setOnboardStep(2)}
            className="p-4 border border-white/8 rounded-lg text-left hover:border-gold-500/40 transition-all bg-navy-900 flex items-center justify-between">
            <div>
              <p className="text-sm font-bold text-white">{p.plan}</p>
              <p className="text-xs text-slate-600 mt-0.5">{p.desc}</p>
            </div>
            <span className="text-gold-400 font-bold text-sm">{p.price}</span>
          </button>
        ))}
      </div>
    )},
    { title: "Deploy your first workload", desc: "Pick a template to get started instantly.", field: (
      <div className="grid grid-cols-2 gap-3 mt-4">
        {["FastAPI Service", "Next.js App", "PostgreSQL DB", "Redis Cache"].map(t => (
          <button key={t} onClick={() => setOnboardStep(3)}
            className="p-3 border border-white/8 rounded-lg text-xs text-slate-400 hover:border-gold-500/40 hover:text-gold-400 transition-all text-left bg-navy-900">
            {t}
          </button>
        ))}
      </div>
    )},
    { title: "You're all set!", desc: "Your platform is ready. Let's go.", field: (
      <div className="flex flex-col items-center gap-4 mt-6">
        <div className="w-14 h-14 rounded-full bg-green-500/10 border border-green-500/30 flex items-center justify-center">
          <CheckCircle size={28} className="text-green-400" />
        </div>
        <button onClick={handleOnboardFinish} disabled={loading}
          className="btn-primary w-full justify-center py-3 text-sm">
          {loading ? <Loader size={14} className="animate-spin" /> : <>Launch Dashboard <ArrowRight size={14} /></>}
        </button>
      </div>
    )},
  ];

  return (
    <div className="min-h-screen bg-navy-950 flex items-center justify-center p-4"
      style={{ backgroundImage: "radial-gradient(ellipse 80% 60% at 50% 0%, rgba(28,58,110,0.3) 0%, transparent 70%)" }}>
      
      {/* Grid pattern */}
      <div className="fixed inset-0 opacity-10 pointer-events-none"
        style={{ backgroundImage: "linear-gradient(rgba(200,150,46,0.05) 1px, transparent 1px), linear-gradient(90deg, rgba(200,150,46,0.05) 1px, transparent 1px)", backgroundSize: "60px 60px" }} />

      <div className="w-full max-w-md relative z-10">
        {/* Logo */}
        <div className="flex items-center justify-center gap-3 mb-8">
          <div className="w-9 h-9">
            <svg viewBox="0 0 32 32" fill="none">
              <polygon points="16,2 29,9 29,23 16,30 3,23 3,9" fill="none" stroke="#C8962E" strokeWidth="1.5" />
              <polygon points="16,8 23,12 23,20 16,24 9,20 9,12" fill="#C8962E" opacity="0.15" />
              <circle cx="16" cy="16" r="2" fill="#C8962E" />
            </svg>
          </div>
          <span className="text-white font-black text-xl tracking-tight">
            Expleo<span className="text-gold-500">.</span>Cloud
          </span>
        </div>

        {/* Card */}
        <div className="bg-navy-900 border border-white/6 rounded-xl p-8">

          {/* Onboarding */}
          {mode === "onboard" && (
            <div>
              {/* Progress */}
              <div className="flex items-center gap-1.5 mb-6">
                {onboardSteps.map((_, i) => (
                  <div key={i} className={`h-1 flex-1 rounded-full transition-all ${i <= onboardStep ? "bg-gold-500" : "bg-navy-700"}`} />
                ))}
              </div>
              <p className="text-xs text-slate-600 mb-1">Step {onboardStep + 1} of {onboardSteps.length}</p>
              <h2 className="text-xl font-black text-white mb-1">{onboardSteps[onboardStep].title}</h2>
              <p className="text-xs text-slate-500">{onboardSteps[onboardStep].desc}</p>
              {onboardSteps[onboardStep].field}
            </div>
          )}

          {/* Login */}
          {mode === "login" && (
            <div>
              <h2 className="text-xl font-black text-white mb-1">Welcome back</h2>
              <p className="text-xs text-slate-500 mb-6">Sign in to your Expleo Cloud platform</p>
              <form onSubmit={handleLogin} className="flex flex-col gap-4">
                <div>
                  <label className="section-label block mb-1.5">Email</label>
                  <input value={email} onChange={e => setEmail(e.target.value)} type="email" required
                    className="w-full bg-navy-950 border border-white/8 focus:border-gold-500/40 text-white text-sm rounded-lg px-3 py-2.5 outline-none transition-colors placeholder-slate-700" />
                </div>
                <div>
                  <label className="section-label block mb-1.5">Password</label>
                  <div className="relative">
                    <input value={password} onChange={e => setPassword(e.target.value)} type={showPw ? "text" : "password"} required
                      className="w-full bg-navy-950 border border-white/8 focus:border-gold-500/40 text-white text-sm rounded-lg px-3 py-2.5 outline-none transition-colors pr-10" />
                    <button type="button" onClick={() => setShowPw(!showPw)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-600 hover:text-slate-400">
                      {showPw ? <EyeOff size={14} /> : <Eye size={14} />}
                    </button>
                  </div>
                </div>
                {error && <p className="text-xs text-red-400 bg-red-400/5 border border-red-400/20 rounded px-3 py-2">{error}</p>}
                <button type="submit" disabled={loading}
                  className="btn-primary w-full justify-center py-3 text-sm mt-1">
                  {loading ? <Loader size={14} className="animate-spin" /> : <>Sign In <ArrowRight size={14} /></>}
                </button>
              </form>
              <p className="text-center text-xs text-slate-600 mt-5">
                No account?{" "}
                <button onClick={() => { setMode("signup"); setError(""); }} className="text-gold-400 hover:text-gold-300 transition-colors">
                  Create one
                </button>
              </p>
              <p className="text-center text-xs text-slate-700 mt-3">
                Demo: use any email + any password (6+ chars)
              </p>
            </div>
          )}

          {/* Signup */}
          {mode === "signup" && (
            <div>
              <h2 className="text-xl font-black text-white mb-1">Create your account</h2>
              <p className="text-xs text-slate-500 mb-6">Start your cloud journey with Expleo</p>
              <form onSubmit={handleSignup} className="flex flex-col gap-4">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="section-label block mb-1.5">Full Name</label>
                    <input value={name} onChange={e => setName(e.target.value)} required
                      className="w-full bg-navy-950 border border-white/8 focus:border-gold-500/40 text-white text-sm rounded-lg px-3 py-2.5 outline-none transition-colors" />
                  </div>
                  <div>
                    <label className="section-label block mb-1.5">Organisation</label>
                    <input value={org} onChange={e => setOrg(e.target.value)} required
                      className="w-full bg-navy-950 border border-white/8 focus:border-gold-500/40 text-white text-sm rounded-lg px-3 py-2.5 outline-none transition-colors" />
                  </div>
                </div>
                <div>
                  <label className="section-label block mb-1.5">Work Email</label>
                  <input value={signupEmail} onChange={e => setSignupEmail(e.target.value)} type="email" required
                    className="w-full bg-navy-950 border border-white/8 focus:border-gold-500/40 text-white text-sm rounded-lg px-3 py-2.5 outline-none transition-colors" />
                </div>
                <div>
                  <label className="section-label block mb-1.5">Password</label>
                  <div className="relative">
                    <input value={signupPw} onChange={e => setSignupPw(e.target.value)} type={showPw ? "text" : "password"} required
                      className="w-full bg-navy-950 border border-white/8 focus:border-gold-500/40 text-white text-sm rounded-lg px-3 py-2.5 outline-none transition-colors pr-10" />
                    <button type="button" onClick={() => setShowPw(!showPw)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-600 hover:text-slate-400">
                      {showPw ? <EyeOff size={14} /> : <Eye size={14} />}
                    </button>
                  </div>
                </div>
                {error && <p className="text-xs text-red-400 bg-red-400/5 border border-red-400/20 rounded px-3 py-2">{error}</p>}
                <button type="submit"
                  className="btn-primary w-full justify-center py-3 text-sm mt-1">
                  Continue <ArrowRight size={14} />
                </button>
              </form>
              <p className="text-center text-xs text-slate-600 mt-5">
                Already have an account?{" "}
                <button onClick={() => { setMode("login"); setError(""); }} className="text-gold-400 hover:text-gold-300 transition-colors">
                  Sign in
                </button>
              </p>
            </div>
          )}
        </div>

        <p className="text-center text-xs text-slate-700 mt-6">
          © 2026 Expleo Cloud Technologies · SOC 2 · ISO 27001
        </p>
      </div>
    </div>
  );
}
