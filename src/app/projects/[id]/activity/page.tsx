"use client";

import React, { use, useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Search, History, Trash2, Upload, Download, Plus, Settings, RefreshCw } from "lucide-react";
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

          <ul className="relative space-y-0.5 p-3 before:absolute before:top-6 before:bottom-6 before:left-[31px] before:w-px before:bg-slate-200 md:hidden">
            {logs.map((l) => {
              const isDelete = l.action === "Delete";
              const isImport = l.action === "Import";
              const isExport = l.action === "Export";
              const isCreate = l.action === "Create";
              const iconWrap = isDelete
                ? "bg-red-50 text-red-600"
                : isExport
                ? "bg-mango-soft text-[#9a5700]"
                : isCreate
                ? "bg-green-50 text-green-700"
                : isImport
                ? "bg-purple-soft text-purple"
                : "bg-slate-100 text-purple";
              const Icon = isDelete
                ? Trash2
                : isImport
                ? Upload
                : isExport
                ? Download
                : isCreate
                ? Plus
                : l.action === "Config"
                ? Settings
                : RefreshCw;

              return (
                <li
                  key={l.id}
                  className="relative flex items-start gap-3 rounded-xl px-1.5 py-2.5 transition-colors hover:bg-slate-50"
                >
                  <span
                    className={`relative z-10 mt-0.5 flex h-6.5 w-6.5 shrink-0 items-center justify-center rounded-full ring-2 ring-white ${iconWrap}`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-[13px] font-semibold text-ink">{l.actorName}</span>
                      <Badge tone={badgeTone(l.action)} className="px-2 py-0.5 text-[10px]">
                        {l.action}
                      </Badge>
                    </div>
                    <p className="mt-0.5 text-[12.5px] leading-snug text-ink-body">{l.entityLabel}</p>
                    <p className="mt-1 text-[11px] text-ink-muted">
                      {l.subprojectName ? `${l.subprojectName} · ` : ""}
                      {formatRelativeTime(l.createdAt)}
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
        </Card>
      )}
    </AppShell>
  );
}
