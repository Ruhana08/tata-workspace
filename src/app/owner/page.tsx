"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Shield, Lock, Star } from "lucide-react";
import { useAuth } from "@/lib/store";
import { apiFetch, formatRelativeTime } from "@/lib/format";
import type { ReportDTO, ReviewDTO } from "@/lib/types";
import { AppShell } from "@/components/AppShell";
import { useToast } from "@/components/Toast";
import { Badge, Button, Card, Input, Select } from "@/components/ui";

interface OwnerOverviewResponse {
  stats: {
    totalUsers: number;
    totalProjects: number;
    totalSubprojects: number;
    totalRecords: number;
    avgRating: number;
    newReports: number;
  };
  users: {
    id: string;
    email: string;
    fullName: string;
    isPlatformOwner: boolean;
    isActive: boolean;
    projectCount: number;
    privateCount: number;
    createdAt: string;
  }[];
  reviews: ReviewDTO[];
  reports: ReportDTO[];
  settings: Record<string, string>;
}

export default function PlatformOwnerPage() {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const { showToast } = useToast();

  const [data, setData] = useState<OwnerOverviewResponse | null>(null);
  const [fetching, setFetching] = useState(true);
  const [maxUpload, setMaxUpload] = useState("10");
  const [allowAuto, setAllowAuto] = useState("true");

  const load = useCallback(async () => {
    setFetching(true);
    try {
      const res = await apiFetch<OwnerOverviewResponse>("/api/owner/overview");
      setData(res);
      setMaxUpload(res.settings.max_upload_mb ?? "10");
      setAllowAuto(res.settings.allow_auto_account ?? "true");
    } catch (err) {
      const e = err as Error & { status?: number };
      if (e.status === 401) router.replace("/login");
      else if (e.status === 403) router.replace("/akses-ditolak");
      else showToast(e.message, "error");
    } finally {
      setFetching(false);
    }
  }, [router, showToast]);

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      router.replace("/login");
      return;
    }
    if (!user.isPlatformOwner) {
      router.replace("/akses-ditolak");
      return;
    }
    void load();
  }, [authLoading, user, router, load]);

  const toggleUserActive = async (id: string, nextActive: boolean) => {
    try {
      await apiFetch(`/api/owner/users/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ isActive: nextActive }),
      });
      showToast(nextActive ? "Akun diaktifkan kembali." : "Akun dinonaktifkan.");
      await load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Gagal mengubah status akun.", "error");
    }
  };

  const updateReportStatus = async (id: string, status: "Baru" | "Ditinjau" | "Selesai") => {
    try {
      await apiFetch(`/api/owner/reports/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      showToast(`Status laporan diubah menjadi ${status}.`);
      await load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Gagal memperbarui laporan.", "error");
    }
  };

  const saveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch("/api/owner/settings", {
        method: "PATCH",
        body: JSON.stringify({
          max_upload_mb: maxUpload,
          allow_auto_account: allowAuto,
        }),
      });
      showToast("Pengaturan platform berhasil disimpan.");
      await load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Gagal menyimpan pengaturan.", "error");
    }
  };

  if (fetching || !data) {
    return (
      <AppShell title="Dashboard Platform Owner" mode="owner" hideBottomNav>
        <div className="h-48 animate-pulse rounded-2xl border border-mint-border bg-white/70" />
      </AppShell>
    );
  }

  return (
    <AppShell
      title="Dashboard Platform Owner"
      subtitle="Statistik agregat, pengelolaan akun, ulasan, laporan masuk, dan pengaturan platform."
      mode="owner"
      hideBottomNav
      badge={
        <Badge tone="purple">
          <Shield className="h-3.5 w-3.5" />
          Isolasi Data Private Aktif
        </Badge>
      }
    >
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-6">
        <Card interactive className="p-4">
          <p className="text-[11.5px] font-semibold text-ink-secondary">Pengguna</p>
          <p className="mt-1 text-2xl font-extrabold text-ink">{data.stats.totalUsers}</p>
        </Card>
        <Card interactive className="p-4">
          <p className="text-[11.5px] font-semibold text-ink-secondary">Project</p>
          <p className="mt-1 text-2xl font-extrabold text-purple">{data.stats.totalProjects}</p>
        </Card>
        <Card interactive className="p-4">
          <p className="text-[11.5px] font-semibold text-ink-secondary">Subproject</p>
          <p className="mt-1 text-2xl font-extrabold text-ink">{data.stats.totalSubprojects}</p>
        </Card>
        <Card interactive className="p-4">
          <p className="text-[11.5px] font-semibold text-ink-secondary">Total Record</p>
          <p className="mt-1 text-2xl font-extrabold text-ink">{data.stats.totalRecords}</p>
        </Card>
        <Card interactive className="border-mango-border bg-mango-soft p-4">
          <p className="text-[11.5px] font-semibold text-[#8A4B00]">Rata-rata Rating</p>
          <p className="mt-1 text-2xl font-extrabold text-ink">{data.stats.avgRating} / 5</p>
        </Card>
        <Card interactive className="p-4">
          <p className="text-[11.5px] font-semibold text-ink-secondary">Laporan Baru</p>
          <p className="mt-1 text-2xl font-extrabold text-purple">{data.stats.newReports}</p>
        </Card>
      </div>

      <div className="flex items-start gap-2.5 rounded-2xl border border-purple-border bg-purple-soft p-4 text-xs text-purple">
        <Lock className="mt-0.5 h-4 w-4 shrink-0" />
        <p>
          <strong>Perlindungan Data Private:</strong> API Platform Owner secara ketat hanya mengirim metadata akun dan angka agregat — isi project Private milik pengguna tidak dapat dibaca dari halaman ini.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        {/* Users Table */}
        <Card className="overflow-hidden p-0">
          <div className="border-b border-mint-border px-5 py-4">
            <h2 className="text-base font-bold text-ink">Daftar Pengguna</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-[13px]">
              <thead>
                <tr className="border-b border-mint-border bg-mint-soft text-xs font-bold text-ink-secondary">
                  <th className="px-4 py-3">Pengguna</th>
                  <th className="px-4 py-3 whitespace-nowrap">Project</th>
                  <th className="px-4 py-3 whitespace-nowrap">Status</th>
                  <th className="px-4 py-3 text-right whitespace-nowrap">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {data.users.map((u) => (
                  <tr key={u.id} className="border-b border-mint-border last:border-0">
                    <td className="px-4 py-3">
                      <p className="font-bold text-ink">{u.fullName}</p>
                      <p className="text-xs text-ink-secondary">{u.email}</p>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-xs">
                      {u.projectCount} total ({u.privateCount} Private)
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <Badge tone={u.isPlatformOwner ? "purple" : u.isActive ? "success" : "danger"}>
                        {u.isPlatformOwner ? "Admin" : u.isActive ? "Aktif" : "Nonaktif"}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      {!u.isPlatformOwner && (
                        <Button
                          variant={u.isActive ? "dangerOutline" : "outlinePurple"}
                          size="sm"
                          onClick={() => void toggleUserActive(u.id, !u.isActive)}
                        >
                          {u.isActive ? "Nonaktifkan" : "Aktifkan"}
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        {/* Platform Settings + Upgrade (PERLU KONFIRMASI) */}
        <div className="space-y-4">
          <Card className="space-y-3.5">
            <h2 className="text-base font-bold text-ink">Pengaturan Platform</h2>
            <form onSubmit={saveSettings} className="space-y-3">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-ink">Batas Maksimal Upload (MB)</label>
                <Input type="number" min={1} max={50} value={maxUpload} onChange={(e) => setMaxUpload(e.target.value)} />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-ink">Pembuatan Akun Otomatis saat Login Pertama</label>
                <Select value={allowAuto} onChange={(e) => setAllowAuto(e.target.value)} className="w-full">
                  <option value="true">Diizinkan</option>
                  <option value="false">Dinonaktifkan</option>
                </Select>
              </div>
              <Button type="submit" variant="secondary" size="sm">Simpan Pengaturan</Button>
            </form>
          </Card>

          <Card className="space-y-2 border-purple-border bg-purple-soft/45">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-ink">Upgrade Platform</h2>
              <Badge tone="warning">PERLU KONFIRMASI</Badge>
            </div>
            <p className="text-xs leading-relaxed text-ink-secondary">
              Spesifikasi fitur upgrade platform belum dirinci dalam BRD. Tidak ada sistem paket, langganan, atau pembayaran yang ditambahkan.
            </p>
          </Card>
        </div>
      </div>

      {/* Reviews & Support Reports */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Card className="space-y-3">
          <h2 className="text-base font-bold text-ink">Review Masuk ({data.reviews.length})</h2>
          <div className="space-y-2.5">
            {data.reviews.map((rv) => (
              <div key={rv.id} className="rounded-xl border border-mint-border bg-mint-soft p-3.5 text-xs">
                <div className="flex items-center justify-between gap-2 font-bold">
                  <span className="inline-flex items-center gap-1 text-amber-600">
                    <Star className="h-3.5 w-3.5 fill-current" />
                    {rv.rating}/5 · <span className="text-ink">{rv.authorName}</span>
                  </span>
                  <span className="text-[11px] font-medium text-ink-muted">{formatRelativeTime(rv.createdAt)}</span>
                </div>
                <p className="mt-1 text-ink-body">&ldquo;{rv.comment}&rdquo;</p>
              </div>
            ))}
          </div>
        </Card>

        <Card className="space-y-3">
          <h2 className="text-base font-bold text-ink">Contact Form Masuk ({data.reports.length})</h2>
          <div className="space-y-2.5">
            {data.reports.map((rp) => (
              <div key={rp.id} className="space-y-2 rounded-xl border border-mango-border bg-mango-soft p-3.5 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-bold text-[#8A4B00]">{rp.category}</p>
                    <p className="font-semibold text-ink">{rp.subject}</p>
                  </div>
                  <Select
                    value={rp.status}
                    onChange={(e) => void updateReportStatus(rp.id, e.target.value as "Baru" | "Ditinjau" | "Selesai")}
                    className="min-h-[30px] min-w-[106px] py-1 text-[11px] font-semibold"
                  >
                    <option value="Baru">Baru</option>
                    <option value="Ditinjau">Ditinjau</option>
                    <option value="Selesai">Selesai</option>
                  </Select>
                </div>
                <p className="text-ink-body">&ldquo;{rp.message}&rdquo;</p>
                <p className="text-[11px] text-ink-muted">{rp.authorName} · {formatRelativeTime(rp.createdAt)}</p>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </AppShell>
  );
}
