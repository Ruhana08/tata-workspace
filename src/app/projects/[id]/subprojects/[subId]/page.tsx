"use client";

import React, { use, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  BarChart3,
  Table2,
  Package,
  Upload,
  Settings,
  Trash2,
  Check,
  Sparkles,
} from "lucide-react";
import { useAuth } from "@/lib/store";
import { apiFetch } from "@/lib/format";
import type {
  BundleDTO,
  CustomTableDTO,
  ProductDTO,
  Role,
  StatusDTO,
  SubprojectStatus,
  Visibility,
} from "@/lib/types";
import { AppShell } from "@/components/AppShell";
import { SubprojectRekapTab } from "@/components/SubprojectRekapTab";
import { SubprojectProductsTab } from "@/components/SubprojectProductsTab";
import { SubprojectOrderIntakeTab } from "@/components/SubprojectOrderIntakeTab";
import { SubprojectTableTab } from "@/components/SubprojectTableTab";
import { SubprojectImportTab } from "@/components/SubprojectImportTab";
import { useToast } from "@/components/Toast";
import { Badge, Button, Card, ConfirmDialog, Input, Select, Textarea } from "@/components/ui";

interface SubprojectDetailResponse {
  project: {
    id: string;
    name: string;
    visibility: Visibility;
    role: Role;
    canEditData: boolean;
    canManage: boolean;
  };
  subproject: {
    id: string;
    projectId: string;
    name: string;
    description: string;
    status: SubprojectStatus;
    startDate: string | null;
    endDate: string | null;
    modalAmount: number | null;
    createdAt: string;
    updatedAt: string;
  };
  statuses: StatusDTO[];
  products: ProductDTO[];
  bundles: BundleDTO[];
  tables: CustomTableDTO[];
}

export default function SubprojectWorkspacePage({
  params,
}: {
  params: Promise<{ id: string; subId: string }>;
}) {
  const { id: projectId, subId } = use(params);
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const { showToast } = useToast();

  const [data, setData] = useState<SubprojectDetailResponse | null>(null);
  const [fetching, setFetching] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [tab, setTab] = useState<"menu" | "intake" | "rekap" | "extra_table" | "extra_import" | "settings">("rekap");
  const [initialTabPicked, setInitialTabPicked] = useState(false);
  const [activeTableId, setActiveTableId] = useState("");

  // Settings form state
  const [sName, setSName] = useState("");
  const [sDesc, setSDesc] = useState("");
  const [sStatus, setSStatus] = useState<SubprojectStatus>("Open");
  const [sStart, setSStart] = useState("");
  const [sEnd, setSEnd] = useState("");
  const [sModal, setSModal] = useState("");
  const [delOpen, setDelOpen] = useState(false);

  const load = useCallback(
    async (selectTableId?: string) => {
      try {
        const res = await apiFetch<SubprojectDetailResponse>(`/api/subprojects/${subId}`);
        setData(res);
        setSName(res.subproject.name);
        setSDesc(res.subproject.description);
        setSStatus(res.subproject.status);
        setSStart(res.subproject.startDate ?? "");
        setSEnd(res.subproject.endDate ?? "");
        setSModal(res.subproject.modalAmount !== null ? String(res.subproject.modalAmount) : "");

        if (!initialTabPicked) {
          // Smart landing step so new users aren't confused where to start!
          const hasMenu = res.products.length > 0 || res.bundles.length > 0;
          if (!hasMenu && res.project.canManage) {
            setTab("menu");
          } else {
            setTab("rekap");
          }
          setInitialTabPicked(true);
        }

        if (selectTableId) {
          setActiveTableId(selectTableId);
        } else {
          setActiveTableId((prev) =>
            res.tables.some((t) => t.id === prev) ? prev : res.tables[0]?.id ?? ""
          );
        }
      } catch (err) {
        const e = err as Error & { status?: number };
        if (e.status === 401) {
          router.replace("/login");
          return;
        }
        if (e.status === 403) {
          router.replace("/akses-ditolak");
          return;
        }
        setError(e.message || "Gagal memuat subproject.");
      } finally {
        setFetching(false);
      }
    },
    [subId, router, initialTabPicked]
  );

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      router.replace("/login");
      return;
    }
    void load();
  }, [authLoading, user, router, load]);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch(`/api/subprojects/${subId}`, {
        method: "PATCH",
        body: JSON.stringify({
          name: sName.trim(),
          description: sDesc.trim(),
          status: sStatus,
          startDate: sStart || null,
          endDate: sEnd || null,
          modalAmount: sModal.trim() ? Number(sModal) : null,
        }),
      });
      showToast("Pengaturan kegiatan berhasil disimpan.");
      await load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Gagal menyimpan pengaturan.", "error");
    }
  };

  const handleDeleteSubproject = async () => {
    try {
      await apiFetch(`/api/subprojects/${subId}`, { method: "DELETE" });
      showToast("Subproject berhasil dihapus.");
      router.push(`/projects/${projectId}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Gagal menghapus subproject.", "error");
    }
  };

  if (fetching) {
    return (
      <AppShell title="Memuat Open PO..." mode="project" projectId={projectId} backHref={`/projects/${projectId}`} hideBottomNav>
        <div className="h-52 animate-pulse rounded-2xl border border-mint-border bg-white/70" />
      </AppShell>
    );
  }

  if (error || !data) {
    return (
      <AppShell title="Subproject Tidak Ditemukan" backHref={`/projects/${projectId}`} hideBottomNav>
        <Card className="space-y-3 py-12 text-center">
          <p className="text-sm text-ink-secondary">{error ?? "Data tidak tersedia."}</p>
          <Link href={`/projects/${projectId}`}>
            <Button variant="secondary">Kembali ke Project</Button>
          </Link>
        </Card>
      </AppShell>
    );
  }

  const { project, subproject, statuses, products, bundles, tables } = data;
  const hasMenu = products.length > 0 || bundles.length > 0;
  const statusTone =
    subproject.status === "Open"
      ? "success"
      : subproject.status === "Draft"
      ? "warning"
      : subproject.status === "Completed"
      ? "purple"
      : "neutral";

  const mainSteps = [
    {
      key: "menu" as const,
      num: "1",
      title: "Daftar Menu & Harga",
      sub: `${products.length} produk · ${bundles.length} bundle`,
      icon: Package,
      done: hasMenu,
    },
    {
      key: "intake" as const,
      num: "2",
      title: "Masukkan Pesanan",
      sub: "Excel / Paste WA / Manual",
      icon: Sparkles,
      done: false,
    },
    {
      key: "rekap" as const,
      num: "3",
      title: "Rekap, Status & Ekspor",
      sub: "Untung, checklist & download",
      icon: BarChart3,
      done: false,
    },
  ];

  return (
    <AppShell
      title={subproject.name}
      subtitle={`${project.name} · Role: ${project.role}${
        subproject.startDate || subproject.endDate
          ? ` · ${subproject.startDate ?? "—"} s/d ${subproject.endDate ?? "—"}`
          : ""
      }`}
      mode="project"
      projectId={project.id}
      backHref={`/projects/${project.id}`}
      hideBottomNav
      badge={<Badge tone={statusTone}>{subproject.status}</Badge>}
    >
      {/* Unified 3-Step Guided Flow (replaces confusing split tables!) */}
      <div className="space-y-2.5">
        <div className="grid grid-cols-1 gap-2.5 md:grid-cols-3">
          {mainSteps.map((st) => {
            const Icon = st.icon;
            const active = tab === st.key;
            return (
              <button
                key={st.key}
                type="button"
                onClick={() => setTab(st.key)}
                className={`flex items-center gap-3.5 rounded-2xl border p-3.5 text-left transition ${
                  active
                    ? "border-purple bg-purple text-white shadow-sm"
                    : "border-mint-border bg-white text-ink hover:border-purple-border"
                }`}
              >
                <span
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-sm font-extrabold ${
                    active
                      ? "bg-mango text-mango-ink"
                      : st.done
                      ? "bg-green-100 text-green-800"
                      : "bg-purple-soft text-purple"
                  }`}
                >
                  {!active && st.done ? <Check className="h-4 w-4" /> : st.num}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold">{st.title}</p>
                  <p className={`truncate text-[11.5px] ${active ? "text-purple-100" : "text-ink-secondary"}`}>
                    {st.sub}
                  </p>
                </div>
                <Icon className={`h-4 w-4 shrink-0 ${active ? "text-mango" : "text-ink-muted"}`} />
              </button>
            );
          })}
        </div>

        {/* Quiet secondary links for optional Custom Table / Settings */}
        <div className="flex flex-wrap items-center justify-end gap-2 text-xs">
          <span className="text-ink-muted">Opsi tambahan:</span>
          <button
            type="button"
            onClick={() => setTab("extra_table")}
            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-semibold transition ${
              tab === "extra_table" || tab === "extra_import"
                ? "bg-purple-soft text-purple"
                : "text-ink-secondary hover:bg-white hover:text-purple"
            }`}
          >
            <Table2 className="h-3.5 w-3.5" />
            Tabel Bebas ({tables.length})
          </button>
          <button
            type="button"
            onClick={() => setTab("extra_import")}
            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-semibold transition ${
              tab === "extra_import"
                ? "bg-purple-soft text-purple"
                : "text-ink-secondary hover:bg-white hover:text-purple"
            }`}
          >
            <Upload className="h-3.5 w-3.5" />
            Import ke Tabel Bebas
          </button>
          {project.canManage && (
            <button
              type="button"
              onClick={() => setTab("settings")}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-semibold transition ${
                tab === "settings"
                  ? "bg-purple-soft text-purple"
                  : "text-ink-secondary hover:bg-white hover:text-purple"
              }`}
            >
              <Settings className="h-3.5 w-3.5" />
              Pengaturan Batch
            </button>
          )}
        </div>
      </div>

      {/* STEP 1: Daftar Menu & Harga */}
      {tab === "menu" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-purple-border bg-purple-soft/60 px-4 py-3 text-xs text-purple">
            <span>
              <strong>Langkah 1:</strong> Tentukan produk, varian, atau bundle beserta <strong>Harga Awal (modal)</strong> &amp; <strong>Harga Reseller (jual)</strong> agar keuntungan &amp; pencocokan otomatis berjalan akurat.
            </span>
            <Button variant="primary" size="sm" onClick={() => setTab("intake")}>
              Lanjut ke Langkah 2: Masukkan Pesanan
            </Button>
          </div>
          <SubprojectProductsTab
            subprojectId={subproject.id}
            canManage={project.canManage}
            products={products}
            bundles={bundles}
            onReload={() => load()}
          />
        </div>
      )}

      {/* STEP 2: Unified Order Intake (Excel Smart Match / Paste WA / Manual) */}
      {tab === "intake" && (
        <SubprojectOrderIntakeTab
          subprojectId={subproject.id}
          statuses={statuses}
          canEdit={project.canEditData}
          onGoToMenu={() => setTab("menu")}
          onCompleted={async () => {
            await load();
            setTab("rekap");
          }}
        />
      )}

      {/* STEP 3: Rekap Menu, Keuntungan, Status Berwarna, Bulk Checklist & Export */}
      {tab === "rekap" && (
        <SubprojectRekapTab
          subprojectId={subproject.id}
          products={products}
          bundles={bundles}
          statuses={statuses}
          canEdit={project.canEditData}
          canManage={project.canManage}
          onRefreshSubproject={() => load()}
        />
      )}

      {/* Optional Advanced: Custom Table */}
      {tab === "extra_table" && (
        <div className="space-y-3">
          <p className="rounded-xl border border-mint-border bg-white px-4 py-2.5 text-xs text-ink-secondary">
            <strong>Tabel Bebas (opsional):</strong> Gunakan untuk catatan tambahan di luar rekap menu (misalnya jadwal kurir, inventaris, atau data divisi). Untuk pesanan yang masuk ke <strong>Rekap &amp; Keuntungan</strong>, gunakan <strong>Langkah 2: Masukkan Pesanan</strong>.
          </p>
          <SubprojectTableTab
            subprojectId={subproject.id}
            tables={tables}
            activeTableId={activeTableId}
            onSelectTable={setActiveTableId}
            canEdit={project.canEditData}
            canManage={project.canManage}
            onTablesChanged={load}
          />
        </div>
      )}

      {tab === "extra_import" && (
        <SubprojectImportTab
          tables={tables}
          canEdit={project.canEditData}
          onImported={async (targetTableId) => {
            await load(targetTableId);
            setTab("extra_table");
          }}
        />
      )}

      {tab === "settings" && project.canManage && (
        <Card className="max-w-2xl space-y-4">
          <h2 className="text-base font-bold text-ink">Konfigurasi Kegiatan Open PO</h2>
          <form onSubmit={handleSaveSettings} className="space-y-4">
            <div className="space-y-1.5">
              <label className="text-[13px] font-semibold text-ink">Nama Subproject</label>
              <Input value={sName} onChange={(e) => setSName(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <label className="text-[13px] font-semibold text-ink">Deskripsi</label>
              <Textarea value={sDesc} onChange={(e) => setSDesc(e.target.value)} />
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-ink">Status</label>
                <Select value={sStatus} onChange={(e) => setSStatus(e.target.value as SubprojectStatus)} className="w-full">
                  <option value="Draft">Draft</option>
                  <option value="Open">Open</option>
                  <option value="Closed">Closed</option>
                  <option value="Completed">Completed</option>
                </Select>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-ink">Tanggal Mulai</label>
                <Input type="date" value={sStart} onChange={(e) => setSStart(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-ink">Tanggal Selesai</label>
                <Input type="date" value={sEnd} onChange={(e) => setSEnd(e.target.value)} />
              </div>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-ink">Estimasi Modal (Rp, opsional)</label>
              <Input type="number" value={sModal} onChange={(e) => setSModal(e.target.value)} placeholder="Contoh: 220000" />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-mint-border pt-4">
              <Button type="button" variant="dangerOutline" size="sm" onClick={() => setDelOpen(true)}>
                <Trash2 className="h-3.5 w-3.5" />
                Hapus Subproject
              </Button>
              <Button type="submit" variant="primary">Simpan Perubahan</Button>
            </div>
          </form>
        </Card>
      )}

      <ConfirmDialog
        open={delOpen}
        title="Hapus Subproject?"
        message={`Menghapus "${subproject.name}" akan menghapus seluruh produk, bundle, tabel, dan pesanan pada batch ini secara permanen.`}
        confirmLabel="Ya, Hapus Permanen"
        onClose={() => setDelOpen(false)}
        onConfirm={handleDeleteSubproject}
      />
    </AppShell>
  );
}
