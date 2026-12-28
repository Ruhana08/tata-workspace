"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutGrid,
  Folder,
  MessageSquare,
  History,
  Shield,
  Menu,
  X,
  ArrowLeft,
  Layers,
  LogOut,
  ChevronRight,
  PlusCircle,
} from "lucide-react";
import { useAuth } from "@/lib/store";
import { cn, getInitials } from "@/lib/format";

/** Brand mark inspired by the "tata." collaborative data workspace logo */
export function TataLogo({ compact = false }: { compact?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2 select-none">
      <svg
        width={compact ? 30 : 34}
        height={compact ? 30 : 34}
        viewBox="0 0 40 40"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="shrink-0"
        aria-hidden="true"
      >
        {/* Mint back layer */}
        <rect x="4" y="6" width="22" height="19" rx="5" fill="#CFE8DC" />
        {/* Mango offset chat bubble */}
        <path
          d="M15 14C15 11.2386 17.2386 9 20 9H32C34.7614 9 37 11.2386 37 14V25C37 27.7614 34.7614 30 32 30H24L18 35V30H20C17.2386 30 15 27.7614 15 25V14Z"
          fill="#FFA62B"
        />
        {/* Purple main grid chat bubble */}
        <path
          d="M7 13C7 10.2386 9.23858 8 12 8H28C30.7614 8 33 10.2386 33 13V24C33 26.7614 30.7614 29 28 29H15L9 34V29H12C9.23858 29 7 26.7614 7 24V13Z"
          fill="#4C2A89"
        />
        {/* Window dots */}
        <circle cx="11.5" cy="12" r="1.2" fill="#FFA62B" />
        <circle cx="15.2" cy="12" r="1.2" fill="#DEF5EB" />
        <circle cx="18.9" cy="12" r="1.2" fill="#C4B0EC" />
        {/* Data table grid inside */}
        <rect x="10.5" y="15.5" width="6" height="3.2" rx="0.9" fill="#FFFFFF" />
        <rect x="17.5" y="15.5" width="6" height="3.2" rx="0.9" fill="#E9DFFE" />
        <rect x="24.5" y="15.5" width="5" height="3.2" rx="0.9" fill="#E9DFFE" />
        <rect x="10.5" y="19.7" width="6" height="3.2" rx="0.9" fill="#E9DFFE" />
        <rect x="17.5" y="19.7" width="6" height="3.2" rx="0.9" fill="#FFFFFF" />
        <rect x="24.5" y="19.7" width="5" height="3.2" rx="0.9" fill="#E9DFFE" />
        <rect x="10.5" y="23.9" width="6" height="2.4" rx="0.8" fill="#E9DFFE" />
        <rect x="17.5" y="23.9" width="6" height="2.4" rx="0.8" fill="#E9DFFE" />
        <rect x="24.5" y="23.9" width="5" height="2.4" rx="0.8" fill="#FFA62B" />
      </svg>
      <span className="flex flex-col leading-none">
        <span className={cn("font-extrabold tracking-tight text-purple", compact ? "text-[19px]" : "text-[22px]")}>
          tata<span className="text-mango">.</span>
        </span>
        {!compact && (
          <span className="mt-0.5 text-[9.5px] font-semibold tracking-wide text-ink-secondary">
            data workspace
          </span>
        )}
      </span>
    </span>
  );
}

interface AppShellProps {
  title: string;
  subtitle?: string;
  badge?: React.ReactNode;
  meta?: React.ReactNode;
  backHref?: string;
  headerActions?: React.ReactNode;
  mode?: "main" | "project" | "owner";
  projectId?: string;
  hideBottomNav?: boolean;
  children: React.ReactNode;
}

export function AppShell({
  title,
  subtitle,
  badge,
  meta,
  backHref,
  headerActions,
  mode = "main",
  projectId,
  children,
}: AppShellProps) {
  const pathname = usePathname();
  const { user, logout } = useAuth();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const mainNav = [
    { href: "/dashboard", label: "Dashboard", icon: LayoutGrid, active: pathname === "/dashboard" },
    { href: "/projects/new", label: "Buat Project", icon: PlusCircle, active: pathname === "/projects/new" },
    { href: "/feedback", label: "Bantuan", icon: MessageSquare, active: pathname === "/feedback" },
  ];

  const projectNav = projectId
    ? [
        { href: "/dashboard", label: "Semua Project", icon: LayoutGrid, active: false },
        {
          href: `/projects/${projectId}`,
          label: "Overview",
          icon: Layers,
          active: pathname === `/projects/${projectId}`,
        },
        {
          href: `/projects/${projectId}/activity`,
          label: "Activity Log",
          icon: History,
          active: pathname === `/projects/${projectId}/activity`,
        },
        { href: "/feedback", label: "Bantuan", icon: MessageSquare, active: pathname === "/feedback" },
      ]
    : mainNav;

  const ownerNav = [
    { href: "/owner", label: "Platform Overview", icon: Shield, active: pathname === "/owner" },
    { href: "/dashboard", label: "Project Saya", icon: Folder, active: false },
  ];

  const navItems = mode === "project" ? projectNav : mode === "owner" ? ownerNav : mainNav;
  const firstName = user?.fullName?.split(" ")[0] || "Akun";

  const handleLogout = async () => {
    setLoggingOut(true);
    setDrawerOpen(false);
    await logout("/login");
  };

  return (
    <div className="cdw-dot-bg flex min-h-screen flex-col">
      {/* ================================================================
          DESKTOP & TABLET (md+): Floating 3-Island Glass Pill Navbar
          MOBILE (<md): Single Floating Glass Pill Header -> Sidebar Popup
          ================================================================ */}
      <header className="pointer-events-none sticky top-0 z-30 px-4 pt-3 md:px-7 md:pt-4">
        {/* Mobile floating glass pill bar */}
        <div className="pointer-events-auto flex h-[56px] w-full items-center justify-between gap-2 rounded-full border border-white/80 bg-white/78 px-2 shadow-[0_10px_28px_-12px_rgba(30,27,75,0.22)] ring-1 ring-mint-border/70 backdrop-blur-xl md:hidden">
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            aria-label="Buka menu navigasi"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-purple-soft/80 text-purple transition-all duration-150 hover:bg-purple-soft active:scale-95"
          >
            <Menu className="h-5 w-5" />
          </button>

          <Link
            href={mode === "owner" ? "/owner" : "/dashboard"}
            className="inline-flex items-center transition-transform duration-150 active:scale-[0.98]"
          >
            <TataLogo compact />
          </Link>

          <Link
            href="/profile"
            aria-label="Pengaturan Profil"
            className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-purple text-xs font-bold text-white ring-2 ring-white transition active:scale-95"
          >
            {user?.avatarUrl ? (
              <img src={user.avatarUrl} alt={user.fullName} className="h-full w-full object-cover" />
            ) : (
              getInitials(user?.fullName ?? "U")
            )}
          </Link>
        </div>

        {/* Desktop & Tablet floating 3-island glass pill navbar */}
        <div className="mx-auto hidden w-full max-w-[1280px] items-center justify-between gap-3 md:flex">
          {/* Island 1: Brand */}
          <div className="pointer-events-auto inline-flex items-center gap-2.5 rounded-full border border-white/80 bg-white/78 px-4 py-2 shadow-[0_10px_28px_-12px_rgba(30,27,75,0.2)] ring-1 ring-mint-border/70 backdrop-blur-xl transition-shadow duration-200 hover:shadow-[0_14px_32px_-12px_rgba(76,42,137,0.22)]">
            <Link
              href={mode === "owner" ? "/owner" : "/dashboard"}
              className="inline-flex items-center transition-transform duration-150 hover:scale-[1.02] active:scale-[0.98]"
            >
              <TataLogo compact />
            </Link>
            {mode === "owner" && (
              <span className="rounded-full bg-purple-soft px-2.5 py-0.5 text-[10.5px] font-bold text-purple">
                Admin
              </span>
            )}
          </div>

          {/* Island 2: Center Segmented Navigation */}
          <nav
            aria-label="Navigasi utama"
            className="pointer-events-auto inline-flex items-center gap-1 rounded-full border border-white/80 bg-white/78 p-1.5 shadow-[0_10px_28px_-12px_rgba(30,27,75,0.2)] ring-1 ring-mint-border/70 backdrop-blur-xl"
          >
            {navItems.map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.href + item.label}
                  href={item.href}
                  className={cn(
                    "group inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-[13px] whitespace-nowrap transition-all duration-150 active:scale-[0.96]",
                    item.active
                      ? "bg-purple font-bold text-white shadow-[0_6px_16px_-6px_rgba(76,42,137,0.55)]"
                      : "font-medium text-ink-body hover:bg-purple-soft/80 hover:text-purple"
                  )}
                >
                  <Icon
                    className={cn(
                      "h-4 w-4 shrink-0 transition-transform duration-150",
                      item.active ? "text-mango" : "text-ink-muted group-hover:scale-110 group-hover:text-purple"
                    )}
                  />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>

          {/* Island 3: Profile & Quick Actions */}
          <div className="pointer-events-auto inline-flex items-center gap-1.5 rounded-full border border-white/80 bg-white/78 p-1.5 shadow-[0_10px_28px_-12px_rgba(30,27,75,0.2)] ring-1 ring-mint-border/70 backdrop-blur-xl">
            {user?.isPlatformOwner && mode !== "owner" && (
              <Link
                href="/owner"
                title="Buka Dashboard Platform Owner"
                className="inline-flex h-9 items-center gap-1.5 rounded-full bg-purple-soft/90 px-3 text-xs font-bold text-purple transition hover:bg-purple hover:text-white active:scale-95"
              >
                <Shield className="h-3.5 w-3.5" />
                <span className="hidden lg:inline">Owner</span>
              </Link>
            )}

            <Link
              href="/profile"
              title="Pengaturan Profil"
              className={cn(
                "inline-flex items-center gap-2 rounded-full p-0.5 pr-3 transition-all duration-150 hover:bg-purple-soft/80 active:scale-95",
                pathname === "/profile" && "bg-purple-soft"
              )}
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full bg-purple text-[11px] font-bold text-white ring-2 ring-white">
                {user?.avatarUrl ? (
                  <img
                    src={user.avatarUrl}
                    alt={user.fullName}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  getInitials(user?.fullName ?? "U")
                )}
              </span>
              <span className="max-w-[110px] truncate text-xs font-bold text-ink">
                {firstName}
              </span>
            </Link>

            <span className="h-5 w-px bg-mint-border/90" aria-hidden="true" />

            <button
              type="button"
              onClick={handleLogout}
              disabled={loggingOut}
              title="Keluar dari akun"
              aria-label="Keluar dari akun"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-ink-secondary transition-all duration-150 hover:bg-red-50 hover:text-red-700 active:scale-95 disabled:opacity-50"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      {/* ================================================================
          MOBILE (<md): Sidebar Popup Drawer with Blurred Backdrop
          ================================================================ */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-40 bg-ink/45 backdrop-blur-[2px] transition-opacity md:hidden"
          onClick={() => setDrawerOpen(false)}
          aria-hidden="true"
        />
      )}

      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-50 flex h-dvh w-[280px] max-w-[84vw] flex-col rounded-r-3xl border-r border-mint-border bg-white shadow-2xl transition-transform duration-250 ease-out md:hidden",
          drawerOpen ? "translate-x-0" : "-translate-x-full pointer-events-none"
        )}
        aria-label="Menu navigasi mobile"
      >
        <div className="flex items-center justify-between gap-2 border-b border-mint-border px-5 py-4">
          <Link href={mode === "owner" ? "/owner" : "/dashboard"} onClick={() => setDrawerOpen(false)}>
            <TataLogo />
          </Link>
          <button
            type="button"
            onClick={() => setDrawerOpen(false)}
            aria-label="Tutup menu"
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-mint-soft text-purple transition hover:bg-purple-soft active:scale-95"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        <nav className="flex flex-1 flex-col gap-1.5 overflow-y-auto px-3 py-4">
          <p className="px-3 pb-1 text-[10.5px] font-bold uppercase tracking-wider text-ink-muted">
            Menu Utama
          </p>
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.href + item.label}
                href={item.href}
                onClick={() => setDrawerOpen(false)}
                className={cn(
                  "relative flex items-center gap-3 rounded-xl px-3.5 py-3 text-[14px] transition-all duration-150 active:scale-[0.98]",
                  item.active
                    ? "bg-purple-soft font-bold text-purple"
                    : "font-medium text-ink-body hover:bg-mint-soft hover:text-purple"
                )}
              >
                {item.active && (
                  <span className="absolute top-2.5 bottom-2.5 left-0 w-1 rounded-r-full bg-purple" />
                )}
                <Icon className="h-[19px] w-[19px] shrink-0" />
                <span className="truncate">{item.label}</span>
              </Link>
            );
          })}

          {user?.isPlatformOwner && mode !== "owner" && (
            <div className="mt-4 border-t border-mint-border pt-3">
              <p className="px-3 pb-1 text-[10.5px] font-bold uppercase tracking-wider text-ink-muted">
                Administrasi
              </p>
              <Link
                href="/owner"
                onClick={() => setDrawerOpen(false)}
                className="flex items-center gap-3 rounded-xl px-3.5 py-3 text-[14px] font-medium text-ink-body hover:bg-purple-soft hover:text-purple"
              >
                <Shield className="h-[19px] w-[19px] shrink-0" />
                <span>Platform Owner</span>
              </Link>
            </div>
          )}
        </nav>

        <div className="space-y-2.5 border-t border-mint-border bg-mint-soft/70 p-3.5">
          {mode === "owner" ? (
            <div className="rounded-xl border border-purple-border bg-purple-soft p-3 text-xs leading-relaxed text-purple">
              <strong>Isolasi Data Private aktif.</strong> Admin hanya melihat angka agregat.
            </div>
          ) : (
            <Link
              href="/profile"
              onClick={() => setDrawerOpen(false)}
              className="flex items-center gap-2.5 rounded-xl border border-mint-border bg-white p-2.5 transition hover:border-purple-border"
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-purple text-xs font-bold text-white">
                {user?.avatarUrl ? (
                  <img
                    src={user.avatarUrl}
                    alt={user.fullName}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  getInitials(user?.fullName ?? "U")
                )}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px] font-bold text-ink">
                  {user?.fullName ?? "Pengguna"}
                </span>
                <span className="block text-[11px] text-ink-secondary">Lihat &amp; Edit Profil</span>
              </span>
              <ChevronRight className="h-4 w-4 shrink-0 text-ink-muted" />
            </Link>
          )}

          <button
            type="button"
            onClick={handleLogout}
            disabled={loggingOut}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-red-200 bg-white px-3.5 py-2.5 text-[13px] font-semibold text-red-700 transition hover:bg-red-50 active:scale-[0.98] disabled:opacity-50"
          >
            <LogOut className="h-4 w-4" />
            {loggingOut ? "Keluar..." : "Keluar dari Akun"}
          </button>
        </div>
      </aside>

      {/* ================================================================
          MAIN CONTENT AREA (Full-width centered container on Tablet & Desktop)
          ================================================================ */}
      <main className="mx-auto flex w-full max-w-[1280px] flex-1 flex-col gap-4 px-4 pt-4 pb-10 md:gap-5 md:px-6 md:pt-5">
        {/* Page Title & Action Strip */}
        <div className="space-y-2">
          <div className="flex items-start justify-between gap-2.5">
            <div className="flex min-w-0 flex-1 items-start gap-2.5">
              {backHref && (
                <Link
                  href={backHref}
                  aria-label="Kembali"
                  className="mt-0.5 inline-flex h-8.5 w-8.5 shrink-0 items-center justify-center rounded-xl border border-mint-border bg-white text-purple shadow-2xs transition-all duration-150 hover:-translate-x-0.5 hover:border-purple-border hover:bg-purple-soft active:scale-95"
                >
                  <ArrowLeft className="h-4 w-4" />
                </Link>
              )}
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-[19px] font-extrabold leading-tight tracking-tight text-purple md:text-[22px]">
                    {title}
                  </h1>
                  {badge}
                </div>
                {subtitle && (
                  <p className="mt-0.5 text-[12.5px] leading-snug text-ink-secondary md:text-[13px]">{subtitle}</p>
                )}
              </div>
            </div>

            {headerActions && (
              <div className="flex shrink-0 items-center gap-1.5 md:gap-2">{headerActions}</div>
            )}
          </div>

          {meta && <div className="flex flex-wrap items-center gap-1.5">{meta}</div>}
        </div>

        {children}
      </main>
    </div>
  );
}
