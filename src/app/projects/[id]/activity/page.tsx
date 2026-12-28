"use client";

import React, { use, useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Search, History } from "lucide-react";
import { useAuth } from "@/lib/store";
import { apiFetch, formatRelativeTime } from "@/lib/format";
import type { ActivityLogDTO } from "@/lib/types";
import { AppShell } from "@/components/AppShell";
import { Badge, Card, Input, Select } from "@/components/ui";

export default function ProjectActivityPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();

  const [projectName, setProjectName] = useState("Activity Log");
  const [logs, setLogs] = useState<ActivityLogDTO[]>([]);
  const [query, setQuery] = useState("");
  const [action, setAction] = useState("ALL");
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const sp = new URLSearchParams();
      if (query.trim()) sp.set("q", query.trim());
      if (action !== "ALL") sp.set("action", action);
      const res = await apiFetch<{ projectName: string; logs: ActivityLogDTO[] }>(
        `/api/projects/${id}/activity?${sp.toString()}`
      );
      setProjectName(res.projectName);
      setLogs(res.logs);
    } catch (err) {
      const e = err as Error & { status?: number };
      if (e.status === 403) router.replace("/akses-ditolak");
      if (e.status === 401) router.replace("/login");
    } finally {
      setLoading(false);
    }
  }, [id, query, action, router]);

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      router.replace("/login");
      return;
    }
    const timer = setTimeout(() => void load(), 150);
    return () => clearTimeout(timer);
  }, [authLoading, user, router, load]);

  const badgeTone = (act: string) =>
    act === "Delete" ? "danger" : act === "Import" || act === "Export" ? "mango" : "purple";

  return (
    <AppShell
      title="Activity Log"
      subtitle={`${projectName} · Riwayat permanen perubahan data & konfigurasi`}
      mode="project"
      projectId={id}
      backHref={`/projects/${id}`}
      hideBottomNav
    >
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="relative min-w-[200px] max-w-sm flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari pelaku, objek, atau perubahan..."
            className="pl-9"
          />
        </div>
        <Select value={action} onChange={(e) => setAction(e.target.value)} className="min-w-[165px]">
          <option value="ALL">Semua Aktivitas</option>
          <option value="Create">Create</option>
          <option value="Update">Update</option>
          <option value="Delete">Delete</option>
          <option value="Import">Import</option>
          <option value="Export">Export</option>
          <option value="Config">Config</option>
        </Select>
      </div>

      {loading ? (
        <div className="h-40 animate-pulse rounded-2xl border border-mint-border bg-white/70" />
      ) : logs.length === 0 ? (
        <Card className="flex flex-col items-center gap-2 py-12 text-center">
          <History className="h-8 w-8 text-purple/50" />
          <p className="text-sm font-semibold text-ink">Belum ada log yang sesuai filter.</p>
        </Card>
      ) : (
        <Card className="overflow-hidden p-0">
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full border-collapse text-left text-[13px]">
              <thead>
                <tr className="border-b border-mint-border bg-mint-soft text-xs font-bold text-ink-secondary">
                  <th className="px-4 py-3">Pengguna</th>
                  <th className="px-4 py-3">Aksi</th>
                  <th className="px-4 py-3">Perubahan</th>
                  <th className="px-4 py-3">Detail Sebelum / Sesudah</th>
                  <th className="whitespace-nowrap px-4 py-3 text-right">Waktu</th>
                </tr>
              </thead>
              <tbody>
                {logs.map((l) => (
                  <tr key={l.id} className="border-b border-mint-border last:border-0 align-top">
                    <td className="px-4 py-3 font-semibold text-ink whitespace-nowrap">{l.actorName}</td>
                    <td className="px-4 py-3">
                      <Badge tone={badgeTone(l.action)}>{l.action}</Badge>
                    </td>
                    <td className="px-4 py-3 text-ink-body">
                      <p>{l.entityLabel}</p>
                      {l.subprojectName && (
                        <p className="text-[11px] text-ink-muted">{l.subprojectName}</p>
                      )}
                    </td>
                    <td className="max-w-xs px-4 py-3 text-[11px] text-ink-secondary">
                      {l.beforeData && (
                        <p className="truncate">
                          <span className="font-semibold text-red-700">Sebelum:</span>{" "}
                          {JSON.stringify(l.beforeData)}
                        </p>
                      )}
                      {l.afterData && (
                        <p className="truncate">
                          <span className="font-semibold text-green-700">Sesudah:</span>{" "}
                          {JSON.stringify(l.afterData)}
                        </p>
                      )}
                      {!l.beforeData && !l.afterData && "—"}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right text-xs text-ink-muted">
                      {formatRelativeTime(l.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="space-y-2.5 p-4 md:hidden">
            {logs.map((l) => (
              <div key={l.id} className="rounded-r-xl border-l-[3px] border-purple bg-mint-soft px-3.5 py-2.5">
                <div className="mb-1 flex items-center justify-between gap-2">
                  <span className="text-[13px] font-bold text-ink">{l.actorName}</span>
                  <Badge tone={badgeTone(l.action)}>{l.action}</Badge>
                </div>
                <p className="text-[13px] text-ink-body">{l.entityLabel}</p>
                <p className="mt-1 text-[11px] text-ink-muted">
                  {l.subprojectName ? `${l.subprojectName} · ` : ""}
                  {formatRelativeTime(l.createdAt)}
                </p>
              </div>
            ))}
          </div>
        </Card>
      )}
    </AppShell>
  );
}
