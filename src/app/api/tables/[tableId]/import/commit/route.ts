import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/server/auth";
import { dbTransaction, newId, nowIso, safeJsonParse } from "@/lib/server/db";
import { denyResponse, logActivity, notFoundResponse, resolveTableAccess } from "@/lib/server/access";
import { slugifyColKey, validateAndCoerceRecord } from "@/lib/server/validation";
import type { TableColumnDTO } from "@/lib/types";

const mappingItemSchema = z.object({
  header: z.string(),
  action: z.enum(["map", "create", "skip"]),
  targetColKey: z.string().nullable().optional(),
  newLabel: z.string().optional(),
  newType: z
    .enum(["text", "number", "date", "currency", "select", "multiselect", "checkbox", "phone", "email"])
    .optional(),
  newOptions: z.array(z.string()).optional(),
});

const commitSchema = z.object({
  sourceLabel: z.string().min(1),
  mappings: z.array(mappingItemSchema).min(1),
  rows: z.array(z.record(z.string(), z.string())).min(1),
  dedupeKey: z.string().nullable().optional(),
});

export async function POST(
  req: Request,
  { params }: { params: Promise<{ tableId: string }> }
) {
  const auth = await requireUser();
  if (auth.error) return auth.error;
  const { tableId } = await params;

  const ctx = await resolveTableAccess(auth.user, tableId);
  if (!ctx) return notFoundResponse();
  if (!ctx.access.canEditData) return denyResponse("Role Viewer tidak dapat mengimpor data.");

  const body = await req.json();
  const parsed = commitSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Payload import tidak valid." }, { status: 400 });
  }

  const { sourceLabel, mappings, rows, dedupeKey } = parsed.data;

  try {
    const result = await dbTransaction(async (db) => {
      const existingColsRaw = await db
        .prepare("SELECT * FROM table_columns WHERE table_id = ? ORDER BY sort_order ASC")
        .all(tableId) as Record<string, unknown>[];

      const usedKeys = new Set(existingColsRaw.map((c) => String(c.col_key)));
      let sortCursor = existingColsRaw.length;
      const headerToColKey = new Map<string, string>();
      let createdColumnsCount = 0;

      const columns: TableColumnDTO[] = existingColsRaw.map((c) => ({
        id: String(c.id),
        tableId,
        colKey: String(c.col_key),
        label: String(c.label),
        dataType: String(c.data_type) as TableColumnDTO["dataType"],
        isRequired: Boolean(c.is_required),
        options: safeJsonParse<string[]>(c.options_json, []),
        isHidden: Boolean(c.is_hidden),
        isMobilePrimary: Boolean(c.is_mobile_primary),
        sortOrder: Number(c.sort_order ?? 0),
      }));

      for (const m of mappings) {
        if (m.action === "skip") continue;
        if (m.action === "map" && m.targetColKey && usedKeys.has(m.targetColKey)) {
          headerToColKey.set(m.header, m.targetColKey);
          continue;
        }
        if (m.action === "create") {
          const label = (m.newLabel || m.header).trim();
          const dataType = m.newType || "text";
          let colKey = slugifyColKey(label, `col_${sortCursor + 1}`);
          let suffix = 2;
          while (usedKeys.has(colKey)) {
            colKey = `${slugifyColKey(label)}_${suffix++}`;
          }
          usedKeys.add(colKey);
          const colId = newId("col");
          const opts = (m.newOptions ?? []).map((s) => s.trim()).filter(Boolean);

          await db.prepare(
            `INSERT INTO table_columns (id, table_id, col_key, label, data_type, is_required, options_json, is_hidden, is_mobile_primary, sort_order)
             VALUES (?, ?, ?, ?, ?, 0, ?, 0, 0, ?)`
          ).run(colId, tableId, colKey, label, dataType, JSON.stringify(opts), sortCursor++);

          columns.push({
            id: colId,
            tableId,
            colKey,
            label,
            dataType,
            isRequired: false,
            options: opts,
            isHidden: false,
            isMobilePrimary: false,
            sortOrder: sortCursor - 1,
          });
          headerToColKey.set(m.header, colKey);
          createdColumnsCount++;
        }
      }

      // Existing values for duplicate prevention (optional)
      const existingDedupeValues = new Set<string>();
      if (dedupeKey) {
        const existingRecs = await db
          .prepare("SELECT data_json FROM table_records WHERE table_id = ?")
          .all(tableId) as { data_json: string }[];
        for (const r of existingRecs) {
          const parsedRow = safeJsonParse<Record<string, unknown>>(r.data_json, {});
          const v = String(parsedRow[dedupeKey] ?? "").trim().toLowerCase();
          if (v) existingDedupeValues.add(v);
        }
      }

      const insRec = db.prepare(
        `INSERT INTO table_records (id, table_id, data_json, version, updated_by_id, updated_by_name, created_at, updated_at)
         VALUES (?, ?, ?, 1, ?, ?, ?, ?)`
      );

      let inserted = 0;
      let skippedDuplicates = 0;
      const failedRows: { rowNumber: number; errors: Record<string, string> }[] = [];
      const ts = nowIso();

      for (let idx = 0; idx < rows.length; idx++) {
        const rawRow = rows[idx];
        const mappedObj: Record<string, unknown> = {};
        headerToColKey.forEach((colKey, header) => {
          mappedObj[colKey] = rawRow[header] ?? "";
        });

        // For columns not mapped at all, skip strict required error if importing partial data
        const activeCols = columns.filter((c) => Array.from(headerToColKey.values()).includes(c.colKey));
        const validated = validateAndCoerceRecord(activeCols, mappedObj);

        if (!validated.ok) {
          failedRows.push({ rowNumber: idx + 1, errors: validated.errors });
          continue;
        }

        if (dedupeKey) {
          const keyVal = String(validated.data[dedupeKey] ?? "").trim().toLowerCase();
          if (keyVal && existingDedupeValues.has(keyVal)) {
            skippedDuplicates++;
            continue;
          }
          if (keyVal) existingDedupeValues.add(keyVal);
        }

        await insRec.run(newId("rec"), tableId, JSON.stringify(validated.data), auth.user.id, auth.user.fullName, ts, ts);
        inserted++;
      }

      await logActivity({
        projectId: ctx.access.id,
        subprojectId: ctx.table.subproject_id,
        actor: auth.user,
        action: "Import",
        entityType: "Table",
        entityLabel: `Mengimpor ${inserted} baris dari "${sourceLabel}" ke ${ctx.table.name}`,
        afterData: { sourceLabel, inserted, skippedDuplicates, failedCount: failedRows.length, createdColumnsCount },
      }, db);

      return { inserted, skippedDuplicates, failedRows, createdColumnsCount };
    });

    return NextResponse.json(result);
  } catch (err) {
    console.error("Import commit error:", err);
    return NextResponse.json({ error: "Gagal menyimpan data hasil impor." }, { status: 500 });
  }
}
