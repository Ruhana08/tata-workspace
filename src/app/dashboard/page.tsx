"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Plus, ArrowRight, Layers, Users } from "lucide-react";
import { useAuth } from "@/lib/store";
import { apiFetch, formatRelativeTime } from "@/lib/format";
import type { ProjectSummary } from "@/lib/types";
import { AppShell } from "@/components/AppShell";
import { Badge, Button, Card } from "@/components/ui";

function DashboardContent() {
  const router = useRouter();
  const params = useSearchParams();
  const { user, loading: authLoading } = useAuth();

  const [myProjects, setMyProjects] = useState<ProjectSummary[]>([]);
  const [sharedProjects, setSharedProjects] = useState<ProjectSummary[]>([]);
  const [fetching, setFetching] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<"mine" | "shared">(
    params.get("tab") === "shared" ? "shared" : "mine"
  );

  useEffect(() => {
    const q = params.get("tab");
    if (q === "shared" || q === "mine") setTab(q);
  }, [params]);

  const loadProjects = useCallback(async () => {
    setFetching(true);
    setError(null);
    try {
      const data = await apiFetch<{
        myProjects: ProjectSummary[];
        sharedProjects: ProjectSummary[];
      }>("/api/projects");
      setMyProjects(data.myProjects);
      setSharedProjects(data.sharedProjects);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat daftar project.");
    } finally {
      setFetching(false);
    }
  }, []);

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      router.replace("/login");
      return;
    }
    void loadProjects();
  }, [authLoading, user, router, loadProjects]);

  if (authLoading || !user) return null;

  const renderCard = (p: ProjectSummary, isShared: boolean) => {
    const roleTone = p.role === "Owner" ? "purple" : p.role === "Editor" ? "mango" : "neutral";
    return (
      <article
        key={p.id}
        className="cdw-card-interactive animate-fade-up group flex flex-col justify-between gap-4 rounded-2xl border border-mint-border bg-white p-5 shadow-xs hover:border-purple-border"
      >
        <div className="space-y-2.5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h3 className="truncate text-[16.5px] font-extrabold tracking-tight text-ink transition-colors group-hover:text-purple">
                {p.name}
              </h3>
              <p className="mt-1 line-clamp-2 text-[13px] leading-relaxed text-ink-secondary">
                {p.description || "Belum ada catatan singkat untuk project ini."}
              </p>
            </div>
            <Badge tone={roleTone}>{p.role}</Badge>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs font-medium text-ink-secondary">
            <span className="inline-flex items-center gap-1.5 rounded-lg bg-purple-soft px-2 py-1 font-bold text-purple">
              <Layers className="h-3.5 w-3.5" />
              {p.subprojectCount} Batch
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Users className="h-3.5 w-3.5 text-ink-muted" />
              {p.memberCount} tim
            </span>
            <Badge tone={p.visibility === "Private" ? "purple" : p.visibility === "Restricted" ? "mango" : "mint"}>
              {p.visibility}
            </Badge>
          </div>

          {isShared && (
            <p className="text-xs text-ink-muted">
              Punya: <strong className="text-ink-body">{p.ownerName}</strong>
            </p>
          )}
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-mint-border pt-3">
          <div className="min-w-0">
            <p className="truncate text-[11.5px] text-ink-muted">
              {p.lastActivityText ?? "Belum ada update terbaru"}
            </p>
            <p className="text-[11px] text-ink-muted">
              {formatRelativeTime(p.lastActivityAt ?? p.updatedAt)}
            </p>
          </div>
          <Link href={`/projects/${p.id}`} className="shrink-0">
            <Button variant={p.role === "Viewer" ? "outlinePurple" : "secondary"} size="sm">
              Buka
              <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
            </Button>
          </Link>
        </div>
      </article>
    );
  };

  const firstName = user.fullName.split(" ")[0] || user.fullName;

  return (
    <AppShell
      title={`Halo, ${firstName}!`}
      subtitle="Mau lanjutin Open PO yang mana hari ini?"
      headerActions={
        <Link href="/projects/new" className="hidden md:inline-flex">
          <Button variant="primary">
            <Plus className="h-4 w-4" />
            Buat Project Baru
          </Button>
        </Link>
      }
    >
      <div className="flex flex-col gap-3 md:hidden">
        <Link href="/projects/new">
          <Button variant="primary" size="lg" className="w-full">
            <Plus className="h-4 w-4" />
            Buat Project
          </Button>
        </Link>
        <div className="flex gap-1 rounded-xl border border-mint-border bg-mint-subtle p-1">
          <button
            type="button"
            onClick={() => setTab("mine")}
            className={`flex-1 rounded-lg py-2 text-[13px] font-semibold transition ${
              tab === "mine" ? "bg-white text-purple shadow-xs" : "text-ink-body"
            }`}
          >
            My Projects ({myProjects.length})
          </button>
          <button
            type="button"
            onClick={() => setTab("shared")}
            className={`flex-1 rounded-lg py-2 text-[13px] font-semibold transition ${
              tab === "shared" ? "bg-white text-purple shadow-xs" : "text-ink-body"
            }`}
          >
            Shared ({sharedProjects.length})
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          {error}
        </div>
      )}

      {fetching ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {[1, 2].map((i) => (
            <div key={i} className="h-44 animate-pulse rounded-2xl border border-mint-border bg-white/70" />
          ))}
        </div>
      ) : (
        <div className="space-y-8">
          <section className={tab === "shared" ? "hidden md:block" : "block"}>
            <div className="mb-3.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-full bg-purple" />
                <h2 className="text-base font-bold text-ink">My Projects</h2>
                <Badge tone="purple">{myProjects.length}</Badge>
              </div>
              <span className="hidden text-xs text-ink-secondary sm:inline">
                Project yang Anda buat dan miliki
              </span>
            </div>

            {myProjects.length === 0 ? (
              <Card className="py-10 text-center space-y-3">
                <p className="text-sm text-ink-secondary">
                  Belum ada project nih. Yuk buat project pertamamu buat mulai catat pesanan Open PO!
                </p>
                <Link href="/projects/new">
                  <Button variant="primary" size="sm">
                    <Plus className="h-4 w-4" />
                    Buat Project Pertama
                  </Button>
                </Link>
              </Card>
            ) : (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                {myProjects.map((p) => renderCard(p, false))}
              </div>
            )}
          </section>

          <section className={tab === "mine" ? "hidden md:block" : "block"}>
            <div className="mb-3.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-full bg-mango" />
                <h2 className="text-base font-bold text-ink">Shared with Me</h2>
                <Badge tone="mango">{sharedProjects.length}</Badge>
              </div>
              <span className="hidden text-xs text-ink-secondary sm:inline">
                Project kolaborasi bareng timmu
              </span>
            </div>

            {sharedProjects.length === 0 ? (
              <Card className="py-8 text-center">
                <p className="text-sm text-ink-secondary">
                  Belum ada project yang dibagikan ke akunmu.
                </p>
              </Card>
            ) : (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                {sharedProjects.map((p) => renderCard(p, true))}
              </div>
            )}
          </section>
        </div>
      )}
    </AppShell>
  );
}

export default function DashboardPage() {
  return (
    <Suspense fallback={<div className="flex min-h-screen items-center justify-center bg-mint-canvas text-sm text-purple">Memuat dashboard...</div>}>
      <DashboardContent />
    </Suspense>
  );
}
