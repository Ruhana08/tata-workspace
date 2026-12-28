import type { DbClient } from "./db";

export async function seedDefaultStatusesForSubproject(
  db: DbClient,
  subprojectId: string
): Promise<{ id: string; label: string }[]> {
  const existing = await db
    .prepare("SELECT id, label FROM subproject_statuses WHERE subproject_id = ? ORDER BY sort_order ASC")
    .all<{ id: string; label: string }>(subprojectId);
  if (existing.length > 0) return existing;

  const defaults = [
    { suffix: "belum_bayar", label: "Belum Bayar", color: "#D97706", isDefault: 1, bucket: "unpaid" },
    { suffix: "dp", label: "DP", color: "#6D28D9", isDefault: 0, bucket: "unpaid" },
    { suffix: "lunas", label: "Lunas", color: "#16A34A", isDefault: 0, bucket: "paid" },
    { suffix: "diproses", label: "Diproses", color: "#2563EB", isDefault: 0, bucket: "paid" },
    { suffix: "selesai", label: "Selesai", color: "#0D9488", isDefault: 0, bucket: "paid" },
    { suffix: "batal", label: "Dibatalkan", color: "#DC2626", isDefault: 0, bucket: "ignored" },
  ];

  const ins = db.prepare(
    `INSERT INTO subproject_statuses (id, subproject_id, label, color, sort_order, is_default, payment_bucket)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (id) DO NOTHING`
  );
  const created: { id: string; label: string }[] = [];
  for (let idx = 0; idx < defaults.length; idx++) {
    const d = defaults[idx];
    const id = `sts_${subprojectId}_${d.suffix}`;
    await ins.run(id, subprojectId, d.label, d.color, idx, d.isDefault, d.bucket);
    created.push({ id, label: d.label });
  }
  return created;
}
