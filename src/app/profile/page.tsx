"use client";

import React, { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Camera, LogOut, Trash2 } from "lucide-react";
import { useAuth } from "@/lib/store";
import { apiFetch, getInitials } from "@/lib/format";
import type { AuthUser } from "@/lib/types";
import { AppShell } from "@/components/AppShell";
import { useToast } from "@/components/Toast";
import { Badge, Button, Card, FieldError, Input } from "@/components/ui";

async function resizeImageToDataUrl(file: File, maxSize = 256): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Gagal membaca file gambar."));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("File tidak dapat diproses sebagai gambar."));
      img.onload = () => {
        const ratio = Math.min(img.width, img.height);
        const sx = Math.max(0, (img.width - ratio) / 2);
        const sy = Math.max(0, (img.height - ratio) / 2);
        const canvas = document.createElement("canvas");
        canvas.width = maxSize;
        canvas.height = maxSize;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          reject(new Error("Browser tidak mendukung pemrosesan gambar."));
          return;
        }
        ctx.drawImage(img, sx, sy, ratio, ratio, 0, 0, maxSize, maxSize);
        const out = canvas.toDataURL("image/jpeg", 0.86);
        resolve(out);
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export default function ProfilePage() {
  const router = useRouter();
  const { user, loading, setUser, logout } = useAuth();
  const { showToast } = useToast();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [businessName, setBusinessName] = useState("");
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [avatarError, setAvatarError] = useState<string | null>(null);
  const [nameError, setNameError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  useEffect(() => {
    if (loading || loggingOut) return;
    if (!user) {
      router.replace("/login");
      return;
    }
    setFullName(user.fullName);
    setPhone(user.phone);
    setBusinessName(user.businessName);
    setAvatarUrl(user.avatarUrl ?? null);
  }, [loading, loggingOut, user, router]);

  if (loading || !user) return null;

  const handleAvatarChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      setAvatarError("Pilih file gambar ya (JPG, PNG, WebP, atau GIF).");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setAvatarError("Ukuran file maksimal 5 MB.");
      return;
    }

    setAvatarError(null);
    try {
      const dataUrl = await resizeImageToDataUrl(file, 256);
      setAvatarUrl(dataUrl);
      showToast("Foto dipilih — klik Simpan Perubahan untuk memasangnya.", "info");
    } catch (err) {
      setAvatarError(err instanceof Error ? err.message : "Gagal memproses foto.");
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (fullName.trim().length < 2) {
      setNameError("Nama lengkap minimal 2 karakter ya.");
      return;
    }
    setNameError(null);
    setSaving(true);
    try {
      const res = await apiFetch<{ user: AuthUser }>("/api/profile", {
        method: "PATCH",
        body: JSON.stringify({
          fullName: fullName.trim(),
          phone: phone.trim(),
          businessName: businessName.trim(),
          avatarUrl: avatarUrl ?? "",
        }),
      });
      setUser(res.user);
      showToast("Profil & foto berhasil disimpan!");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Gagal menyimpan profil.", "error");
    } finally {
      setSaving(false);
    }
  };

  return (
    <AppShell
      title="Pengaturan Profil"
      subtitle="Atur foto profil, info akun, dan sesi login kamu."
      mode={user.isPlatformOwner ? "owner" : "main"}
    >
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <Card className="animate-fade-up space-y-5">
          {/* Avatar Upload Header */}
          <div className="flex flex-wrap items-center gap-4">
            <div className="relative">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                aria-label="Ubah foto profil"
                className="group relative flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-full bg-purple-soft text-xl font-extrabold text-purple ring-2 ring-purple-border transition hover:ring-purple"
              >
                {avatarUrl ? (
                  <img src={avatarUrl} alt={fullName || user.fullName} className="h-full w-full object-cover" />
                ) : (
                  getInitials(fullName || user.fullName)
                )}
                <span className="absolute inset-0 flex items-center justify-center bg-ink/45 text-white opacity-0 transition-opacity duration-150 group-hover:opacity-100">
                  <Camera className="h-5 w-5" />
                </span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                onChange={handleAvatarChange}
                className="hidden"
              />
            </div>

            <div className="min-w-0 flex-1 space-y-2">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="truncate text-lg font-bold text-ink">{user.fullName}</h2>
                  {user.isPlatformOwner && <Badge tone="purple">Platform Owner</Badge>}
                </div>
                <p className="truncate text-sm text-ink-secondary">{user.email}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="outlinePurple"
                  size="sm"
                  onClick={() => fileInputRef.current?.click()}
                >
                  <Camera className="h-3.5 w-3.5" />
                  {avatarUrl ? "Ganti Foto" : "Upload Foto"}
                </Button>
                {avatarUrl && (
                  <Button
                    type="button"
                    variant="dangerOutline"
                    size="sm"
                    onClick={() => {
                      setAvatarUrl(null);
                      setAvatarError(null);
                    }}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Hapus Foto
                  </Button>
                )}
              </div>
              <p className="text-[11.5px] text-ink-muted">
                Format JPG, PNG, WebP, atau GIF (otomatis dipotong kotak rapi).
              </p>
              <FieldError message={avatarError} />
            </div>
          </div>

          <form onSubmit={handleSave} className="space-y-4 border-t border-mint-border pt-4" noValidate>
            <div>
              <label htmlFor="pf-name" className="mb-1.5 block text-[13px] font-semibold text-ink">
                Nama Lengkap <span className="text-red-700">*</span>
              </label>
              <Input
                id="pf-name"
                value={fullName}
                hasError={Boolean(nameError)}
                onChange={(e) => {
                  setFullName(e.target.value);
                  if (nameError) setNameError(null);
                }}
              />
              <FieldError message={nameError} />
            </div>
            <div>
              <label htmlFor="pf-email" className="mb-1.5 block text-[13px] font-semibold text-ink">
                Email
              </label>
              <Input id="pf-email" value={user.email} disabled className="bg-slate-50 text-ink-muted" />
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="pf-phone" className="mb-1.5 block text-[13px] font-semibold text-ink">
                  Nomor Telepon
                </label>
                <Input id="pf-phone" value={phone} onChange={(e) => setPhone(e.target.value)} />
              </div>
              <div>
                <label htmlFor="pf-biz" className="mb-1.5 block text-[13px] font-semibold text-ink">
                  Nama Tim / Usaha
                </label>
                <Input id="pf-biz" value={businessName} onChange={(e) => setBusinessName(e.target.value)} />
              </div>
            </div>
            <Button type="submit" variant="primary" disabled={saving}>
              {saving ? "Menyimpan..." : "Simpan Perubahan"}
            </Button>
          </form>
        </Card>

        <Card className="h-fit space-y-3">
          <h3 className="text-sm font-bold text-ink">Sesi Akun</h3>
          <p className="text-xs leading-relaxed text-ink-secondary">
            Keluar akan menghapus sesi aktif kamu di server dan langsung balik ke halaman login.
          </p>
          <Button
            variant="dangerOutline"
            className="w-full"
            disabled={loggingOut}
            onClick={async () => {
              setLoggingOut(true);
              await logout("/login");
            }}
          >
            <LogOut className="h-4 w-4" />
            {loggingOut ? "Mengeluarkan akun..." : "Keluar dari Akun"}
          </Button>
        </Card>
      </div>
    </AppShell>
  );
}
