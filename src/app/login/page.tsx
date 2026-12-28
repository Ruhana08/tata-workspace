"use client";

import React, { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Mail,
  Lock,
  Eye,
  EyeOff,
  ArrowRight,
  AlertCircle,
  Layers,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import { useAuth } from "@/lib/store";
import { TataLogo } from "@/components/AppShell";

const OAUTH_ERRORS: Record<string, string> = {
  google_not_configured:
    "Login Google belum dikonfigurasi di server. Isi GOOGLE_CLIENT_ID & GOOGLE_CLIENT_SECRET di environment variables dulu ya.",
  google_denied: "Login dengan Google dibatalkan.",
  google_unverified: "Email Google kamu belum terverifikasi.",
  google_failed: "Gagal masuk lewat Google. Coba lagi ya.",
  auto_disabled: "Pembuatan akun otomatis sedang dinonaktifkan oleh Platform Owner.",
  account_disabled: "Akun kamu sedang dinonaktifkan. Hubungi Platform Owner.",
};

function LoginFormContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { login } = useAuth();

  const [mode, setMode] = useState<"user" | "owner">("user");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{ email?: string; password?: string }>({});

  // Subtle 3D tilt card state (pauses while typing or on touch devices)
  const [tilt, setTilt] = useState({ rx: 0, ry: 0, gx: 50, gy: 50, active: false });
  const [isTyping, setIsTyping] = useState(false);

  const resetTilt = () => setTilt({ rx: 0, ry: 0, gx: 50, gy: 50, active: false });

  const handleCardMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (isTyping || typeof window === "undefined") return;
    if (
      window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
      !window.matchMedia("(pointer: fine)").matches
    ) {
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width; // 0..1
    const y = (e.clientY - rect.top) / rect.height; // 0..1
    const maxDeg = 4.5;
    setTilt({
      rx: (0.5 - y) * maxDeg * 2,
      ry: (x - 0.5) * maxDeg * 2,
      gx: x * 100,
      gy: y * 100,
      active: true,
    });
  };

  useEffect(() => {
    const code = searchParams.get("error");
    if (code && OAUTH_ERRORS[code]) {
      setError(OAUTH_ERRORS[code]);
    }
  }, [searchParams]);

  const switchMode = (next: "user" | "owner") => {
    setMode(next);
    setError(null);
    setFieldErrors({});
    setEmail("");
    setPassword("");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs: { email?: string; password?: string } = {};
    if (!email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      errs.email = "Email belum valid — cek formatnya ya (contoh: nama@email.com).";
    }
    if (password.length < 6) {
      errs.password = "Kata sandi minimal 6 karakter.";
    }
    if (Object.keys(errs).length > 0) {
      setFieldErrors(errs);
      return;
    }
    setFieldErrors({});
    setError(null);
    setSubmitting(true);
    try {
      const loggedUser = await login(email, password, mode);
      router.push(mode === "owner" || loggedUser.isPlatformOwner ? "/owner" : "/dashboard");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Email atau kata sandi kurang tepat. Coba cek lagi ya.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="grid min-h-screen w-full grid-cols-1 lg:grid-cols-[3fr_2fr]">
      {/* Left 60%: Solid Full-Fill Brand Color (Zero distraction behind explanation) */}
      <section className="hidden flex-col justify-between gap-8 border-r border-mint-border bg-mint-soft px-10 py-12 lg:flex xl:px-20">
        <div className="flex items-center justify-start">
          <TataLogo />
        </div>

        <div className="my-auto max-w-xl space-y-6">
          <div className="space-y-3">
            <div className="inline-flex items-center gap-2 rounded-full border border-purple-border bg-purple-soft px-3 py-1 text-[11.5px] font-bold tracking-wide text-purple">
              <span className="h-2 w-2 rounded-full bg-mango" />
              Collaborative Data Workspace
            </div>

            <h1 className="text-[40px] font-extrabold leading-[1.1] tracking-tight text-purple xl:text-[44px]">
              Data beres, kerja bareng. <span className="text-mango">Satset.</span>
            </h1>

            <p className="text-[15px] leading-relaxed text-ink-body">
              Susun Project, pisahkan tiap batch dalam Subproject, atur Produk &amp; Bundle, impor spreadsheet, dan rekap anti-ruwet bareng timmu.
            </p>
          </div>

          <div className="space-y-3 pt-1">
            {[
              {
                icon: Layers,
                title: "Hierarki rapi & fleksibel",
                desc: "Project → Subproject → Produk/Bundle → Custom Table pesanan.",
              },
              {
                icon: RefreshCw,
                title: "Data persisten & terlacak",
                desc: "Tersimpan di database dengan kontrol konflik edit & Activity Log.",
              },
              {
                icon: ShieldCheck,
                title: "Hak akses Owner, Editor, Viewer",
                desc: "Setiap aksi dan akses URL divalidasi langsung di server.",
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.title}
                  className="cdw-card-interactive group flex items-start gap-3.5 rounded-2xl border border-mint-border bg-white p-4 shadow-xs"
                >
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-purple-soft text-purple transition-all duration-200 group-hover:scale-105 group-hover:bg-purple group-hover:text-white">
                    <Icon className="h-[18px] w-[18px]" />
                  </span>
                  <div>
                    <h2 className="text-sm font-bold text-ink transition-colors group-hover:text-purple">
                      {item.title}
                    </h2>
                    <p className="mt-0.5 text-[13px] text-ink-secondary">{item.desc}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <p className="text-xs text-ink-secondary">
          Akun pengguna biasa dibuat otomatis pada login pertama — tanpa formulir pendaftaran terpisah.
        </p>
      </section>

      {/* Right 40%: Photo Background (Darkened) + Frosted Glassmorphism Login Card */}
      <main className="relative flex min-h-screen w-full flex-col items-center justify-center overflow-hidden bg-[#0c1f24] px-5 py-8 sm:px-8 lg:px-10 lg:py-12">
        <img
          src="/images/login-bg.jpg"
          alt=""
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full scale-[1.03] object-cover object-center"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-tr from-[#0b132b]/82 via-[#0f172a]/58 to-[#0b2e2f]/58"
        />

        <div className="relative z-10 mb-6 inline-flex rounded-2xl border border-white/35 bg-white/95 px-3.5 py-2 shadow-lg backdrop-blur-md lg:hidden">
          <TataLogo compact />
        </div>

        <div className="animate-fade-up relative z-10 w-full max-w-[400px] [perspective:1100px]">
          <div
            onMouseMove={handleCardMove}
            onMouseLeave={resetTilt}
            onFocusCapture={() => {
              setIsTyping(true);
              resetTilt();
            }}
            onBlurCapture={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                setIsTyping(false);
              }
            }}
            style={{
              transform: `rotateX(${tilt.rx.toFixed(2)}deg) rotateY(${tilt.ry.toFixed(2)}deg)`,
              transition: tilt.active
                ? "transform 110ms ease-out"
                : "transform 420ms cubic-bezier(0.22, 1, 0.36, 1)",
              transformStyle: "preserve-3d",
            }}
            className="relative overflow-hidden rounded-[28px] border border-white/30 bg-white/14 p-7 text-white shadow-[0_24px_64px_-16px_rgba(0,0,0,0.55)] backdrop-blur-2xl will-change-transform sm:p-8"
          >
            {/* Soft cursor-following glass glare */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 transition-opacity duration-300"
              style={{
                opacity: tilt.active ? 1 : 0,
                background: `radial-gradient(360px circle at ${tilt.gx}% ${tilt.gy}%, rgba(255,255,255,0.22), transparent 55%)`,
              }}
            />
            <div className="relative z-10">
            {/* Subtle Glass Mode Switcher */}
            <div className="mb-6 flex gap-1 rounded-full border border-white/20 bg-black/20 p-1">
              <button
                type="button"
                onClick={() => switchMode("user")}
                className={`flex-1 rounded-full py-2 text-xs font-semibold transition-all duration-200 ${
                  mode === "user"
                    ? "bg-white text-purple shadow-sm"
                    : "text-white/80 hover:text-white"
                }`}
              >
                Login Pengguna
              </button>
              <button
                type="button"
                onClick={() => switchMode("owner")}
                className={`flex-1 rounded-full py-2 text-xs font-semibold transition-all duration-200 ${
                  mode === "owner"
                    ? "bg-white text-purple shadow-sm"
                    : "text-white/80 hover:text-white"
                }`}
              >
                Platform Owner
              </button>
            </div>

            <div className="mb-6 text-center">
              <h2 className="text-[27px] font-extrabold tracking-tight text-white">
                {mode === "owner" ? "Admin Portal" : "Selamat Datang"}
              </h2>
              <p className="mt-1 text-[13px] leading-relaxed text-white/75">
                {mode === "owner"
                  ? "Area khusus pengelola platform. Data Private tetap aman."
                  : "Masuk dulu yuk buat lanjutin rekap Open PO kamu."}
              </p>
            </div>

            {error && (
              <div
                className="animate-shake mb-4 flex items-start gap-2 rounded-2xl border border-red-300/50 bg-red-500/25 px-3.5 py-2.5 text-[12.5px] font-medium text-white backdrop-blur-md"
                role="alert"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-200" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4" noValidate>
              {/* Email Input (Glass Pill) */}
              <div>
                <label htmlFor="login-email" className="sr-only">
                  Email
                </label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute top-1/2 left-4 h-4 w-4 -translate-y-1/2 text-white/75" />
                  <input
                    id="login-email"
                    type="email"
                    autoComplete="email"
                    placeholder="Alamat Email"
                    value={email}
                    aria-invalid={Boolean(fieldErrors.email) || undefined}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      if (fieldErrors.email) setFieldErrors((prev) => ({ ...prev, email: undefined }));
                    }}
                    className={`cdw-glass-input h-[46px] w-full rounded-full border bg-white/12 pr-4 pl-11 text-[13.5px] text-white placeholder:text-white/60 backdrop-blur-md transition-all duration-150 focus:bg-white/18 focus:outline-none ${
                      fieldErrors.email
                        ? "border-red-300/90 focus:ring-3 focus:ring-red-400/35"
                        : "border-white/30 hover:border-white/50 focus:border-white focus:ring-3 focus:ring-white/20"
                    }`}
                  />
                </div>
                {fieldErrors.email && (
                  <p role="alert" className="animate-shake mt-1.5 flex items-center gap-1.5 pl-3 text-[11.5px] font-medium text-red-100">
                    <AlertCircle className="h-3.5 w-3.5 shrink-0 text-red-200" />
                    <span>{fieldErrors.email}</span>
                  </p>
                )}
              </div>

              {/* Password Input (Glass Pill + Eye toggle) */}
              <div>
                <label htmlFor="login-password" className="sr-only">
                  Kata Sandi
                </label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute top-1/2 left-4 h-4 w-4 -translate-y-1/2 text-white/75" />
                  <input
                    id="login-password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    placeholder="Kata Sandi"
                    value={password}
                    aria-invalid={Boolean(fieldErrors.password) || undefined}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (fieldErrors.password) setFieldErrors((prev) => ({ ...prev, password: undefined }));
                    }}
                    className={`cdw-glass-input h-[46px] w-full rounded-full border bg-white/12 pr-11 pl-11 text-[13.5px] text-white placeholder:text-white/60 backdrop-blur-md transition-all duration-150 focus:bg-white/18 focus:outline-none ${
                      fieldErrors.password
                        ? "border-red-300/90 focus:ring-3 focus:ring-red-400/35"
                        : "border-white/30 hover:border-white/50 focus:border-white focus:ring-3 focus:ring-white/20"
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? "Sembunyikan kata sandi" : "Lihat kata sandi"}
                    className="absolute top-1/2 right-3.5 -translate-y-1/2 rounded-full p-1 text-white/75 transition hover:bg-white/15 hover:text-white"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                {fieldErrors.password && (
                  <p role="alert" className="animate-shake mt-1.5 flex items-center gap-1.5 pl-3 text-[11.5px] font-medium text-red-100">
                    <AlertCircle className="h-3.5 w-3.5 shrink-0 text-red-200" />
                    <span>{fieldErrors.password}</span>
                  </p>
                )}
              </div>

              {/* High-contrast Primary CTA */}
              <button
                type="submit"
                disabled={submitting}
                className={`group mt-1 flex h-[48px] w-full items-center justify-center gap-2 rounded-full text-sm font-bold shadow-lg transition-all duration-150 hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.985] disabled:opacity-60 disabled:hover:translate-y-0 ${
                  mode === "owner"
                    ? "bg-purple text-white shadow-purple/40 hover:bg-purple-hover"
                    : "bg-white text-ink shadow-black/25 hover:bg-mango hover:text-ink"
                }`}
              >
                <span>
                  {submitting ? "Sebentar ya..." : mode === "owner" ? "Masuk sebagai Owner" : "Yuk Masuk"}
                </span>
                {!submitting && (
                  <ArrowRight className="h-4 w-4 transition-transform duration-150 group-hover:translate-x-1" />
                )}
              </button>
            </form>

            {/* Google OAuth button (only for regular users; admin stays isolated) */}
            {mode === "user" && (
              <div className="mt-4 space-y-4">
                <div className="flex items-center gap-3">
                  <span className="h-px flex-1 bg-white/20" />
                  <span className="text-[11px] font-medium uppercase tracking-wider text-white/65">
                    atau
                  </span>
                  <span className="h-px flex-1 bg-white/20" />
                </div>

                <a
                  href="/api/auth/google"
                  className="flex h-[46px] w-full items-center justify-center gap-2.5 rounded-full border border-white/30 bg-white/95 text-[13.5px] font-semibold text-ink shadow-md transition-all duration-150 hover:-translate-y-0.5 hover:bg-white active:translate-y-0 active:scale-[0.985]"
                >
                  <svg className="h-4.5 w-4.5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                    <path fill="#4285F4" d="M23.745 12.27c0-.79-.07-1.54-.19-2.27h-11.3v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82Z" />
                    <path fill="#34A853" d="M12.255 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96h-3.98v3.09C3.515 21.3 7.565 24 12.255 24Z" />
                    <path fill="#FBBC05" d="M5.525 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62h-3.98a11.86 11.86 0 0 0 0 10.76l3.98-3.09Z" />
                    <path fill="#EA4335" d="M12.255 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C18.205 1.19 15.495 0 12.255 0c-4.69 0-8.74 2.7-10.71 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96Z" />
                  </svg>
                  <span>Masuk dengan Google</span>
                </a>
              </div>
            )}

            <div className="mt-5 border-t border-white/20 pt-4 text-center">
              <p className="text-[11px] text-white/65">
                {mode === "owner"
                  ? "Akses khusus administrator platform."
                  : "Akun baru otomatis aktif saat login pertama."}
              </p>
            </div>
            </div>
          </div>
        </div>

        <p className="relative z-10 mt-5 text-center text-[11.5px] text-white/75 lg:hidden">
          Data beres, kerja bareng. <span className="font-bold text-mango">Satset.</span>
        </p>
      </main>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#0c1f24]" />}>
      <LoginFormContent />
    </Suspense>
  );
}
