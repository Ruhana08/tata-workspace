"use client";

import React, { use, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Plus,
  Layers,
  UserPlus,
  Trash2,
  Pencil,
  CheckSquare,
  ArrowRight,
  Settings,
  AlertTriangle,
  Package,
  Table2,
  Upload,
  Download,
  RefreshCw,
} from "lucide-react";
import { useAuth } from "@/lib/store";
import { apiFetch, formatRelativeTime } from "@/lib/format";
import type {
  ActivityLogDTO,
  ProjectMemberDTO,
  Role,
  SubprojectDTO,
  SubprojectStatus,
  Visibility,
} from "@/lib/types";
import { AppShell } from "@/components/AppShell";
import { useToast } from "@/components/Toast";
import { DateRangePicker } from "@/components/DateRangePicker";
import { Badge, Button, Card, ConfirmDialog, FieldError, Input, Modal, Select, Textarea } from "@/components/ui";

interface ProjectDetailResponse {
  project: {
    id: string;
    name: string;
    description: string;
    ownerId: string;
    ownerName: string;
    ownerEmail: string;
    visibility: Visibility;
    role: Role;
    canEditData: boolean;
    canManage: boolean;
    createdAt: string;
    updatedAt: string;
  };
  subprojects: SubprojectDTO[];
  members: ProjectMemberDTO[];
  recentLogs: ActivityLogDTO[];
}

export default function ProjectOverviewPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const { showToast } = useToast();

  const [data, setData] = useState<ProjectDetailResponse | null>(null);
  const [fetching, setFetching] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Add Subproject Modal
  const [addSubOpen, setAddSubOpen] = useState(false);
  const [subName, setSubName] = useState("");
  const [subDesc, setSubDesc] = useState("");
  const [subStatus, setSubStatus] = useState<SubprojectStatus>("Open");
  const [subStart, setSubStart] = useState("");
  const [subEnd, setSubEnd] = useState("");

  // Edit Subproject Modal & Single Delete
  const [editingSub, setEditingSub] = useState<SubprojectDTO | null>(null);
  const [esName, setEsName] = useState("");
  const [esDesc, setEsDesc] = useState("");
  const [esStatus, setEsStatus] = useState<SubprojectStatus>("Open");
  const [esStart, setEsStart] = useState("");
  const [esEnd, setEsEnd] = useState("");
  const [deletingSub, setDeletingSub] = useState<SubprojectDTO | null>(null);

  // Subproject Bulk Select Mode
  const [selectMode, setSelectMode] = useState(false);
  const [selectedSubIds, setSelectedSubIds] = useState<Record<string, boolean>>({});
  const [bulkSubStatus, setBulkSubStatus] = useState<SubprojectStatus>("Closed");
  const [bulkDelSubOpen, setBulkDelSubOpen] = useState(false);
  const [bulkBusy, setBulkBusy] = useState(false);

  // Edit Project Settings Modal
  const [editProjOpen, setEditProjOpen] = useState(false);
  const [projName, setProjName] = useState("");
  const [projDesc, setProjDesc] = useState("");
  const [projVis, setProjVis] = useState<Visibility>("Private");
  const [deleteProjOpen, setDeleteProjOpen] = useState(false);

  // Invite Member Modal
  const [inviteOpen, setInviteOpen] = useState(false);
  const [invName, setInvName] = useState("");
  const [invEmail, setInvEmail] = useState("");
  const [invRole, setInvRole] = useState<Role>("Editor");

  // Inline validation errors per modal
  const [subErrors, setSubErrors] = useState<{ name?: string; endDate?: string }>({});
  const [editSubErrors, setEditSubErrors] = useState<{ name?: string; endDate?: string }>({});
  const [projErrors, setProjErrors] = useState<{ name?: string }>({});
  const [invErrors, setInvErrors] = useState<{ name?: string; email?: string }>({});
  const tipShownRef = useRef(false);

  const load = useCallback(async () => {
    setFetching(true);
    setError(null);
    try {
      const res = await apiFetch<ProjectDetailResponse>(`/api/projects/${id}`);
      setData(res);
      setProjName(res.project.name);
      setProjDesc(res.project.description);
      setProjVis(res.project.visibility);
      if (!tipShownRef.current && res.project.canManage && res.subprojects.length === 0) {
        tipShownRef.current = true;
        showToast("Belum ada batch — ketuk tombol + untuk menambah subproject.", "info");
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
      setError(e.message || "Gagal memuat project.");
    } finally {
      setFetching(false);
    }
  }, [id, router, showToast]);

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      router.replace("/login");
      return;
    }
    void load();
  }, [authLoading, user, router, load]);

  const handleAddSubproject = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs: { name?: string; endDate?: string } = {};
    if (subName.trim().length < 2) {
      errs.name = "Yuk isi nama subproject minimal 2 karakter (contoh: Batch 3).";
    }
    if (subStart && subEnd && subEnd < subStart) {
      errs.endDate = "Tanggal selesai nggak boleh lebih awal dari tanggal mulai.";
    }
    if (Object.keys(errs).length > 0) {
      setSubErrors(errs);
      return;
    }
    setSubErrors({});
    try {
      const res = await apiFetch<{ id: string }>(`/api/projects/${id}/subprojects`, {
        method: "POST",
        body: JSON.stringify({
          name: subName.trim(),
          description: subDesc.trim(),
          status: subStatus,
          startDate: subStart || null,
          endDate: subEnd || null,
          createDefaultOrderTable: true,
        }),
      });
      setAddSubOpen(false);
      setSubName("");
      setSubDesc("");
      setSubStart("");
      setSubEnd("");
      showToast("Mantap! Subproject baru siap dipakai.");
      router.push(`/projects/${id}/subprojects/${res.id}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Gagal menambah subproject.", "error");
    }
  };

  const openEditSub = (sub: SubprojectDTO) => {
    setEditingSub(sub);
    setEsName(sub.name);
    setEsDesc(sub.description || "");
    setEsStatus(sub.status);
    setEsStart(sub.startDate || "");
    setEsEnd(sub.endDate || "");
    setEditSubErrors({});
  };

  const handleUpdateSubproject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSub) return;
    const errs: { name?: string; endDate?: string } = {};
    if (esName.trim().length < 2) {
      errs.name = "Nama subproject nggak boleh kosong (minimal 2 karakter).";
    }
    if (esStart && esEnd && esEnd < esStart) {
      errs.endDate = "Tanggal selesai nggak boleh lebih awal dari tanggal mulai.";
    }
    if (Object.keys(errs).length > 0) {
      setEditSubErrors(errs);
      return;
    }
    setEditSubErrors({});
    try {
      await apiFetch(`/api/subprojects/${editingSub.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          name: esName.trim(),
          description: esDesc.trim(),
          status: esStatus,
          startDate: esStart || null,
          endDate: esEnd || null,
        }),
      });
      setEditingSub(null);
      showToast("Perubahan subproject tersimpan.");
      void load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Gagal menyimpan perubahan subproject.", "error");
    }
  };

  const handleDeleteSubproject = async () => {
    if (!deletingSub) return;
    try {
      await apiFetch(`/api/subprojects/${deletingSub.id}`, { method: "DELETE" });
      showToast(`Subproject "${deletingSub.name}" dihapus permanen.`);
      setDeletingSub(null);
      setSelectedSubIds((prev) => {
        const next = { ...prev };
        delete next[deletingSub.id];
        return next;
      });
      void load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Gagal menghapus subproject.", "error");
    }
  };

  const toggleSubSelect = (subId: string) => {
    setSelectedSubIds((prev) => ({ ...prev, [subId]: !prev[subId] }));
  };

  const handleBulkSubStatus = async () => {
    const ids = Object.keys(selectedSubIds).filter((k) => selectedSubIds[k]);
    if (ids.length === 0) return;
    setBulkBusy(true);
    try {
      const res = await apiFetch<{ affected: number }>(`/api/projects/${id}/subprojects/bulk`, {
        method: "POST",
        body: JSON.stringify({
          subprojectIds: ids,
          action: "set_status",
          status: bulkSubStatus,
        }),
      });
      showToast(`Status ${res.affected} subproject diubah ke ${bulkSubStatus}.`);
      setSelectedSubIds({});
      setSelectMode(false);
      void load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Gagal mengubah status subproject.", "error");
    } finally {
      setBulkBusy(false);
    }
  };

  const handleBulkSubDelete = async () => {
    const ids = Object.keys(selectedSubIds).filter((k) => selectedSubIds[k]);
    if (ids.length === 0) return;
    setBulkBusy(true);
    try {
      const res = await apiFetch<{ affected: number }>(`/api/projects/${id}/subprojects/bulk`, {
        method: "POST",
        body: JSON.stringify({
          subprojectIds: ids,
          action: "delete",
        }),
      });
      showToast(`${res.affected} subproject dihapus permanen.`);
      setBulkDelSubOpen(false);
      setSelectedSubIds({});
      setSelectMode(false);
      void load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Gagal menghapus subproject terpilih.", "error");
    } finally {
      setBulkBusy(false);
    }
  };

  const handleUpdateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (projName.trim().length < 2) {
      setProjErrors({ name: "Nama project minimal 2 karakter ya." });
      return;
    }
    setProjErrors({});
    try {
      await apiFetch(`/api/projects/${id}`, {
        method: "PATCH",
        body: JSON.stringify({
          name: projName.trim(),
          description: projDesc.trim(),
          visibility: projVis,
        }),
      });
      setEditProjOpen(false);
      showToast("Pengaturan project sudah disimpan.");
      void load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Gagal menyimpan pengaturan project.", "error");
    }
  };

  const handleDeleteProject = async () => {
    try {
      await apiFetch(`/api/projects/${id}`, { method: "DELETE" });
      showToast("Project sudah dihapus permanen.");
      router.push("/dashboard");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Gagal menghapus project.", "error");
    }
  };

  const handleInviteMember = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs: { name?: string; email?: string } = {};
    if (invName.trim().length < 2) {
      errs.name = "Isi nama lengkap teman timmu dulu ya.";
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(invEmail.trim())) {
      errs.email = "Format email belum valid (contoh: budi@email.com).";
    }
    if (Object.keys(errs).length > 0) {
      setInvErrors(errs);
      return;
    }
    setInvErrors({});
    try {
      await apiFetch(`/api/projects/${id}/members`, {
        method: "POST",
        body: JSON.stringify({
          displayName: invName.trim(),
          email: invEmail.trim(),
          role: invRole,
        }),
      });
      setInviteOpen(false);
      setInvName("");
      setInvEmail("");
      showToast("Yeay! Anggota baru sudah ditambahkan.");
      void load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Gagal mengundang anggota.", "error");
    }
  };

  const handleRoleChange = async (memberId: string, role: Role) => {
    try {
      await apiFetch(`/api/projects/${id}/members/${memberId}`, {
        method: "PATCH",
        body: JSON.stringify({ role }),
      });
      showToast(`Role diubah menjadi ${role}.`);
      void load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Gagal mengubah role.", "error");
    }
  };

  const handleRemoveMember = async (memberId: string, name: string) => {
    try {
      await apiFetch(`/api/projects/${id}/members/${memberId}`, { method: "DELETE" });
      showToast(`${name} dihapus dari project.`);
      void load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Gagal menghapus anggota.", "error");
    }
  };

  if (fetching) {
    return (
      <AppShell title="Memuat Project..." mode="project" projectId={id} backHref="/dashboard">
        <div className="h-48 animate-pulse rounded-2xl border border-mint-border bg-white/70" />
      </AppShell>
    );
  }

  if (error || !data) {
    return (
      <AppShell title="Project Tidak Ditemukan" backHref="/dashboard">
        <Card className="py-12 text-center space-y-3">
          <p className="text-sm text-ink-secondary">{error ?? "Data project tidak tersedia."}</p>
          <Link href="/dashboard">
            <Button variant="secondary">Kembali ke Dashboard</Button>
          </Link>
        </Card>
      </AppShell>
    );
  }

  const { project, subprojects, members, recentLogs } = data;
  const statusTone = (s: SubprojectStatus) =>
    s === "Open" ? "success" : s === "Draft" ? "warning" : s === "Completed" ? "purple" : "neutral";
  const selectedSubList = subprojects.filter((s) => selectedSubIds[s.id]);
  const selectedSubOrderTotal = selectedSubList.reduce((acc, s) => acc + s.recordCount, 0);
  const allSubsSelected = subprojects.length > 0 && selectedSubList.length === subprojects.length;
  const toggleSelectAllSubs = () => {
    if (allSubsSelected) {
      setSelectedSubIds({});
    } else {
      const next: Record<string, boolean> = {};
      subprojects.forEach((s) => {
        next[s.id] = true;
      });
      setSelectedSubIds(next);
    }
  };

  return (
    <AppShell
      title={project.name}
      mode="project"
      projectId={project.id}
      backHref="/dashboard"
      hideBottomNav
      meta={
        <>
          <Badge tone={project.visibility === "Private" ? "purple" : project.visibility === "Restricted" ? "mango" : "mint"}>
            {project.visibility}
          </Badge>
          <Badge tone={project.role === "Owner" ? "purple" : project.role === "Editor" ? "success" : "neutral"}>
            Role: {project.role}
          </Badge>
          <span className="inline-flex items-center rounded-full border border-mint-border bg-white/80 px-2.5 py-1 text-[11.5px] font-medium text-ink-secondary">
            Pemilik: <strong className="ml-1 text-ink">{project.ownerName}</strong>
          </span>
        </>
      }
      headerActions={
        project.canManage && (
          <>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setEditProjOpen(true)}
              aria-label="Pengaturan Project"
              title="Pengaturan Project"
              className="px-2.5 md:px-3"
            >
              <Settings className="h-4 w-4 md:h-3.5 md:w-3.5" />
              <span className="hidden md:inline">Pengaturan</span>
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={() => setAddSubOpen(true)}
              aria-label="Tambah Subproject"
              title="Tambah Subproject"
              className="px-2.5 md:px-3"
            >
              <Plus className="h-4 w-4" />
              <span className="hidden md:inline">Tambah Subproject</span>
            </Button>
          </>
        )
      }
    >
      {/* Project Description Strip — only shown if owner actually added a description */}
      {project.description && (
        <div className="rounded-2xl border border-mint-border bg-white px-4 py-3 text-[13px] leading-relaxed text-ink-body shadow-2xs">
          {project.description}
        </div>
      )}

      {/* Subprojects Section (Core Hierarchy!) */}
      <section className="space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Layers className="h-4.5 w-4.5 text-purple" />
            <h2 className="text-base font-bold text-ink">Daftar Subproject / Kegiatan Open PO</h2>
            <Badge tone="purple">{subprojects.length}</Badge>
          </div>
          {project.canManage && subprojects.length > 0 && (
            <div className="flex items-center gap-2">
              <Button
                variant={selectMode ? "secondary" : "outline"}
                size="sm"
                onClick={() => {
                  setSelectMode((v) => !v);
                  setSelectedSubIds({});
                }}
              >
                <CheckSquare className="h-3.5 w-3.5" />
                {selectMode ? "Selesai Pilih" : "Pilih"}
              </Button>
            </div>
          )}
        </div>

        {/* Contextual Bulk Action Bar (shown only when selectMode is enabled) */}
        {project.canManage && selectMode && subprojects.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-purple-border bg-purple-soft px-4 py-3">
            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-bold text-purple">
                <input
                  type="checkbox"
                  checked={allSubsSelected}
                  onChange={toggleSelectAllSubs}
                  className="h-4 w-4 accent-purple"
                />
                Pilih Semua ({subprojects.length})
              </label>
              <span className="text-xs font-semibold text-ink-body">
                {selectedSubList.length} dipilih
                {selectedSubList.length > 0 && ` · ${selectedSubOrderTotal} pesanan terdampak`}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Select
                value={bulkSubStatus}
                aria-label="Status massal subproject"
                onChange={(e) => setBulkSubStatus(e.target.value as SubprojectStatus)}
                className="min-h-[34px] min-w-[120px] py-1 text-xs font-semibold"
              >
                <option value="Draft">Draft</option>
                <option value="Open">Open</option>
                <option value="Closed">Closed</option>
                <option value="Completed">Completed</option>
              </Select>
              <Button
                variant="outlinePurple"
                size="sm"
                disabled={bulkBusy || selectedSubList.length === 0}
                onClick={handleBulkSubStatus}
              >
                Terapkan Status
              </Button>
              <Button
                variant="dangerOutline"
                size="sm"
                disabled={bulkBusy || selectedSubList.length === 0}
                onClick={() => setBulkDelSubOpen(true)}
              >
                <Trash2 className="h-3.5 w-3.5" />
                Hapus Terpilih ({selectedSubList.length})
              </Button>
            </div>
          </div>
        )}

        {subprojects.length === 0 ? (
          <Card className="flex flex-col items-center gap-3 py-12 text-center">
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-purple-soft text-purple">
              <Layers className="h-6 w-6" />
            </span>
            <h3 className="text-base font-bold text-ink">Belum ada subproject</h3>
            <p className="max-w-sm text-sm text-ink-secondary">
              Buat subproject pertama untuk mewakili satu batch Open PO beserta produk, bundle, dan data pesanannya sendiri.
            </p>
            {project.canManage && (
              <Button variant="primary" size="sm" onClick={() => setAddSubOpen(true)}>
                <Plus className="h-4 w-4" />
                Tambah Subproject
              </Button>
            )}
          </Card>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {subprojects.map((sub) => {
              const isSelected = Boolean(selectedSubIds[sub.id]);
              return (
                <article
                  key={sub.id}
                  onClick={selectMode && project.canManage ? () => toggleSubSelect(sub.id) : undefined}
                  className={`cdw-card-interactive flex flex-col justify-between gap-4 rounded-2xl border bg-white p-5 shadow-xs ${
                    selectMode && project.canManage ? "cursor-pointer select-none" : ""
                  } ${
                    isSelected
                      ? "border-purple ring-2 ring-purple/20 bg-purple-soft/25"
                      : "border-mint-border hover:border-purple-border"
                  }`}
                >
                  <div className="space-y-2.5">
                    <div className="flex items-start justify-between gap-2.5">
                      <div className="flex min-w-0 items-start gap-2.5">
                        {selectMode && project.canManage && (
                          <input
                            type="checkbox"
                            checked={isSelected}
                            aria-label={`Pilih ${sub.name}`}
                            onChange={() => toggleSubSelect(sub.id)}
                            onClick={(e) => e.stopPropagation()}
                            className="mt-1 h-4.5 w-4.5 shrink-0 accent-purple"
                          />
                        )}
                        <div className="min-w-0">
                          <h3 className="truncate text-base font-bold text-ink">{sub.name}</h3>
                          <p className="mt-0.5 line-clamp-2 text-[13px] text-ink-secondary">
                            {sub.description || "Tidak ada deskripsi kegiatan."}
                          </p>
                        </div>
                      </div>
                      <Badge tone={statusTone(sub.status)}>{sub.status}</Badge>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 text-xs text-ink-secondary">
                      <span className="inline-flex items-center gap-1">
                        <Package className="h-3.5 w-3.5 text-purple" />
                        {sub.productCount} produk · {sub.bundleCount} bundle
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Table2 className="h-3.5 w-3.5 text-ink-muted" />
                        {sub.tableCount} tabel · <strong className="text-ink">{sub.recordCount} pesanan</strong>
                      </span>
                    </div>

                    {(sub.startDate || sub.endDate) && (
                      <p className="text-[11.5px] text-ink-muted">
                        Periode: {sub.startDate || "—"} s/d {sub.endDate || "—"}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-mint-border pt-3">
                    <span className="text-[11.5px] text-ink-muted">
                      Diperbarui {formatRelativeTime(sub.updatedAt)}
                    </span>
                    <div className="flex items-center gap-1.5">
                      {project.canManage && !selectMode && (
                        <>
                          <button
                            type="button"
                            onClick={() => openEditSub(sub)}
                            aria-label={`Edit ${sub.name}`}
                            title="Edit subproject"
                            className="rounded-lg border border-mint-border p-1.5 text-ink-secondary transition hover:border-purple-border hover:bg-purple-soft hover:text-purple"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeletingSub(sub)}
                            aria-label={`Hapus ${sub.name}`}
                            title="Hapus subproject"
                            className="rounded-lg border border-red-200 p-1.5 text-red-700 transition hover:bg-red-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </>
                      )}
                      {selectMode ? (
                        <span className="text-xs font-bold text-purple">
                          {isSelected ? "Terpilih" : "Klik untuk pilih"}
                        </span>
                      ) : (
                        <Link href={`/projects/${project.id}/subprojects/${sub.id}`}>
                          <Button variant="secondary" size="sm">
                            Buka Workspace
                            <ArrowRight className="h-3.5 w-3.5" />
                          </Button>
                        </Link>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Members & Visibility + Activity Preview */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
        <Card className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-ink">Anggota &amp; Hak Akses ({members.length})</h2>
              <p className="text-xs text-ink-secondary">Izin dicek langsung di server pada setiap aksi.</p>
            </div>
            {project.canManage && (
              <Button variant="secondary" size="sm" onClick={() => setInviteOpen(true)}>
                <UserPlus className="h-3.5 w-3.5" />
                Undang
              </Button>
            )}
          </div>

          <div className="divide-y divide-mint-border">
            {members.map((m) => (
              <div key={m.id} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                <div className="min-w-0">
                  <p className="text-sm font-bold text-ink">{m.displayName}</p>
                  <p className="break-all text-xs text-ink-secondary">{m.invitedEmail}</p>
                </div>
                <div className="flex items-center gap-2">
                  {m.role === "Owner" || !project.canManage ? (
                    <Badge tone={m.role === "Owner" ? "purple" : m.role === "Editor" ? "mango" : "neutral"}>
                      {m.role}
                    </Badge>
                  ) : (
                    <>
                      <Select
                        value={m.role}
                        aria-label={`Role ${m.displayName}`}
                        onChange={(e) => void handleRoleChange(m.id, e.target.value as Role)}
                        className="min-h-[34px] min-w-[112px] py-1 text-xs font-semibold"
                      >
                        <option value="Editor">Editor</option>
                        <option value="Viewer">Viewer</option>
                      </Select>
                      <button
                        type="button"
                        onClick={() => void handleRemoveMember(m.id, m.displayName)}
                        aria-label={`Hapus ${m.displayName}`}
                        className="rounded-lg border border-red-200 p-2 text-red-700 hover:bg-red-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        </Card>

        <Card className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-bold text-ink">Aktivitas Terbaru</h2>
            <Link href={`/projects/${project.id}/activity`}>
              <Button variant="outlinePurple" size="sm">
                Semua Log
                <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </Link>
          </div>

          {recentLogs.length === 0 ? (
            <p className="py-6 text-center text-xs text-ink-muted">Belum ada aktivitas tercatat.</p>
          ) : (
            <ul className="relative space-y-0.5 before:absolute before:top-4 before:bottom-4 before:left-[19px] before:w-px before:bg-slate-200">
              {recentLogs.slice(0, 5).map((log) => {
                const isDelete = log.action === "Delete";
                const isImport = log.action === "Import";
                const isExport = log.action === "Export";
                const isCreate = log.action === "Create";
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
                  : log.action === "Config"
                  ? Settings
                  : RefreshCw;
                const badgeTone = isDelete
                  ? "danger"
                  : isImport || isExport
                  ? "mango"
                  : isCreate
                  ? "success"
                  : "purple";

                return (
                  <li
                    key={log.id}
                    className="group relative flex items-start gap-3 rounded-xl px-1.5 py-2 transition-colors duration-150 hover:bg-slate-50/90"
                  >
                    <span
                      className={`relative z-10 mt-0.5 flex h-6.5 w-6.5 shrink-0 items-center justify-center rounded-full ring-2 ring-white transition-transform duration-150 group-hover:scale-105 ${iconWrap}`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                    </span>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5 text-[12.5px] leading-snug">
                        <strong className="font-semibold text-ink">{log.actorName}</strong>
                        <Badge tone={badgeTone} className="px-2 py-0.5 text-[10px]">
                          {log.action}
                        </Badge>
                      </div>
                      <p className="mt-0.5 text-[12.5px] leading-snug text-ink-body">
                        {log.entityLabel}
                      </p>
                      <p className="mt-1 text-[11px] text-ink-muted">
                        {log.subprojectName ? `${log.subprojectName} · ` : ""}
                        {formatRelativeTime(log.createdAt)}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </div>

      {/* Add Subproject Modal */}
      <Modal
        open={addSubOpen}
        title="Tambah Subproject Baru"
        wide
        onClose={() => {
          setAddSubOpen(false);
          setSubErrors({});
        }}
        footer={
          <>
            <Button
              variant="outline"
              onClick={() => {
                setAddSubOpen(false);
                setSubErrors({});
              }}
            >
              Batal
            </Button>
            <Button variant="primary" onClick={handleAddSubproject}>Simpan &amp; Mulai</Button>
          </>
        }
      >
        <form onSubmit={handleAddSubproject} className="space-y-4" noValidate>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_160px]">
            <div>
              <label htmlFor="sub-name" className="mb-1.5 block text-[13px] font-semibold text-ink">
                Nama Subproject / Batch <span className="text-red-700">*</span>
              </label>
              <Input
                id="sub-name"
                placeholder="Contoh: Open PO Donuts Batch 3"
                value={subName}
                hasError={Boolean(subErrors.name)}
                onChange={(e) => {
                  setSubName(e.target.value);
                  if (subErrors.name) setSubErrors((prev) => ({ ...prev, name: undefined }));
                }}
              />
              <FieldError message={subErrors.name} />
            </div>
            <div>
              <label htmlFor="sub-status" className="mb-1.5 block text-[13px] font-semibold text-ink">Status</label>
              <Select id="sub-status" value={subStatus} onChange={(e) => setSubStatus(e.target.value as SubprojectStatus)} className="w-full">
                <option value="Draft">Draft</option>
                <option value="Open">Open</option>
                <option value="Closed">Closed</option>
                <option value="Completed">Completed</option>
              </Select>
            </div>
          </div>

          <div>
            <label htmlFor="sub-desc" className="mb-1.5 block text-[13px] font-semibold text-ink">Catatan Singkat</label>
            <Textarea
              id="sub-desc"
              placeholder="Ceritain sedikit tentang batch ini (opsional)..."
              value={subDesc}
              onChange={(e) => setSubDesc(e.target.value)}
              className="min-h-[76px]"
            />
          </div>

          <DateRangePicker
            startDate={subStart}
            endDate={subEnd}
            onChange={(s, e) => {
              setSubStart(s);
              setSubEnd(e);
              if (subErrors.endDate) setSubErrors((prev) => ({ ...prev, endDate: undefined }));
            }}
            usedRanges={subprojects.map((sp) => ({
              startDate: sp.startDate,
              endDate: sp.endDate,
              label: sp.name,
            }))}
            endError={subErrors.endDate}
          />
        </form>
      </Modal>

      {/* Edit Project Modal */}
      <Modal
        open={editProjOpen}
        title="Pengaturan Project"
        onClose={() => {
          setEditProjOpen(false);
          setProjErrors({});
        }}
        footer={
          <div className="flex w-full items-center justify-between gap-2">
            <Button variant="dangerOutline" size="sm" onClick={() => { setEditProjOpen(false); setDeleteProjOpen(true); }}>
              <Trash2 className="h-3.5 w-3.5" />
              Hapus Project
            </Button>
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => setEditProjOpen(false)}>Batal</Button>
              <Button variant="primary" onClick={handleUpdateProject}>Simpan</Button>
            </div>
          </div>
        }
      >
        <form onSubmit={handleUpdateProject} className="space-y-3.5" noValidate>
          <div>
            <label htmlFor="ep-name" className="mb-1.5 block text-[13px] font-semibold text-ink">
              Nama Project <span className="text-red-700">*</span>
            </label>
            <Input
              id="ep-name"
              value={projName}
              hasError={Boolean(projErrors.name)}
              onChange={(e) => {
                setProjName(e.target.value);
                if (projErrors.name) setProjErrors({});
              }}
            />
            <FieldError message={projErrors.name} />
          </div>
          <div>
            <label htmlFor="ep-desc" className="mb-1.5 block text-[13px] font-semibold text-ink">Deskripsi</label>
            <Textarea id="ep-desc" value={projDesc} onChange={(e) => setProjDesc(e.target.value)} />
          </div>
          <div>
            <label htmlFor="ep-vis" className="mb-1.5 block text-[13px] font-semibold text-ink">Siapa yang Bisa Lihat?</label>
            <Select id="ep-vis" value={projVis} onChange={(e) => setProjVis(e.target.value as Visibility)} className="w-full">
              <option value="Private">Private — Hanya kamu &amp; anggota tim</option>
              <option value="Restricted">Restricted — Pengguna tertentu saja</option>
              <option value="Public">Public — Siapa saja bisa lihat (tanpa edit)</option>
            </Select>
            {projVis === "Public" && (
              <p className="mt-2 flex items-start gap-1.5 rounded-lg bg-amber-50 p-2.5 text-xs text-amber-900">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                Hati-hati ya, jangan simpan data pribadi sensitif di project Public.
              </p>
            )}
          </div>
        </form>
      </Modal>

      {/* Invite Member Modal */}
      <Modal
        open={inviteOpen}
        title="Ajak Anggota Tim"
        onClose={() => {
          setInviteOpen(false);
          setInvErrors({});
        }}
        footer={
          <>
            <Button variant="outline" onClick={() => setInviteOpen(false)}>Batal</Button>
            <Button variant="primary" onClick={handleInviteMember}>Tambahkan</Button>
          </>
        }
      >
        <form onSubmit={handleInviteMember} className="space-y-3.5" noValidate>
          <div>
            <label htmlFor="im-name" className="mb-1.5 block text-[13px] font-semibold text-ink">
              Nama Lengkap <span className="text-red-700">*</span>
            </label>
            <Input
              id="im-name"
              placeholder="Contoh: Budi Santoso"
              value={invName}
              hasError={Boolean(invErrors.name)}
              onChange={(e) => {
                setInvName(e.target.value);
                if (invErrors.name) setInvErrors((prev) => ({ ...prev, name: undefined }));
              }}
            />
            <FieldError message={invErrors.name} />
          </div>
          <div>
            <label htmlFor="im-email" className="mb-1.5 block text-[13px] font-semibold text-ink">
              Email <span className="text-red-700">*</span>
            </label>
            <Input
              id="im-email"
              type="email"
              placeholder="budi@email.com"
              value={invEmail}
              hasError={Boolean(invErrors.email)}
              onChange={(e) => {
                setInvEmail(e.target.value);
                if (invErrors.email) setInvErrors((prev) => ({ ...prev, email: undefined }));
              }}
            />
            <FieldError message={invErrors.email} />
          </div>
          <div>
            <label htmlFor="im-role" className="mb-1.5 block text-[13px] font-semibold text-ink">Peran di Project</label>
            <Select id="im-role" value={invRole} onChange={(e) => setInvRole(e.target.value as Role)} className="w-full">
              <option value="Editor">Editor — Bisa kelola data &amp; impor</option>
              <option value="Viewer">Viewer — Cuma bisa lihat &amp; pantau</option>
            </Select>
          </div>
        </form>
      </Modal>

      {/* Edit Subproject Modal */}
      <Modal
        open={Boolean(editingSub)}
        title="Edit Subproject"
        wide
        onClose={() => {
          setEditingSub(null);
          setEditSubErrors({});
        }}
        footer={
          <div className="flex w-full items-center justify-between gap-2">
            <Button
              variant="dangerOutline"
              size="sm"
              onClick={() => {
                if (editingSub) {
                  const target = editingSub;
                  setEditingSub(null);
                  setDeletingSub(target);
                }
              }}
            >
              <Trash2 className="h-3.5 w-3.5" />
              Hapus
            </Button>
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => setEditingSub(null)}>Batal</Button>
              <Button variant="primary" onClick={handleUpdateSubproject}>Simpan Perubahan</Button>
            </div>
          </div>
        }
      >
        <form onSubmit={handleUpdateSubproject} className="space-y-4" noValidate>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_160px]">
            <div>
              <label htmlFor="es-name" className="mb-1.5 block text-[13px] font-semibold text-ink">
                Nama Subproject / Batch <span className="text-red-700">*</span>
              </label>
              <Input
                id="es-name"
                value={esName}
                hasError={Boolean(editSubErrors.name)}
                onChange={(e) => {
                  setEsName(e.target.value);
                  if (editSubErrors.name) setEditSubErrors((prev) => ({ ...prev, name: undefined }));
                }}
              />
              <FieldError message={editSubErrors.name} />
            </div>
            <div>
              <label htmlFor="es-status" className="mb-1.5 block text-[13px] font-semibold text-ink">Status</label>
              <Select id="es-status" value={esStatus} onChange={(e) => setEsStatus(e.target.value as SubprojectStatus)} className="w-full">
                <option value="Draft">Draft</option>
                <option value="Open">Open</option>
                <option value="Closed">Closed</option>
                <option value="Completed">Completed</option>
              </Select>
            </div>
          </div>
          <div>
            <label htmlFor="es-desc" className="mb-1.5 block text-[13px] font-semibold text-ink">Catatan Singkat</label>
            <Textarea id="es-desc" value={esDesc} onChange={(e) => setEsDesc(e.target.value)} className="min-h-[76px]" />
          </div>
          <DateRangePicker
            startDate={esStart}
            endDate={esEnd}
            onChange={(s, e) => {
              setEsStart(s);
              setEsEnd(e);
              if (editSubErrors.endDate) setEditSubErrors((prev) => ({ ...prev, endDate: undefined }));
            }}
            usedRanges={subprojects
              .filter((sp) => sp.id !== editingSub?.id)
              .map((sp) => ({
                startDate: sp.startDate,
                endDate: sp.endDate,
                label: sp.name,
              }))}
            endError={editSubErrors.endDate}
          />
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deletingSub)}
        title="Hapus Subproject Permanen?"
        message={
          deletingSub
            ? `Subproject "${deletingSub.name}" beserta ${deletingSub.productCount} produk, ${deletingSub.bundleCount} bundle, dan ${deletingSub.recordCount} data pesanan di dalamnya akan dihapus permanen (tidak ada Trash).`
            : ""
        }
        confirmLabel="Ya, Hapus Permanen"
        onClose={() => setDeletingSub(null)}
        onConfirm={handleDeleteSubproject}
      />

      <ConfirmDialog
        open={bulkDelSubOpen}
        title={`Hapus ${selectedSubList.length} Subproject Terpilih?`}
        message={`Tindakan ini akan menghapus ${selectedSubList.length} subproject (${selectedSubList.map((s) => s.name).join(", ")}) beserta total ${selectedSubOrderTotal} data pesanan di dalamnya secara permanen (tidak ada Trash).`}
        confirmLabel="Ya, Hapus Semua Terpilih"
        onClose={() => setBulkDelSubOpen(false)}
        onConfirm={handleBulkSubDelete}
      />

      <ConfirmDialog
        open={deleteProjOpen}
        title="Hapus Project?"
        message={`Menghapus "${project.name}" akan menghapus seluruh subproject, produk, bundle, tabel, dan data pesanan di dalamnya secara permanen (tidak ada Trash).`}
        confirmLabel="Ya, Hapus Permanen"
        onClose={() => setDeleteProjOpen(false)}
        onConfirm={handleDeleteProject}
      />
    </AppShell>
  );
}
