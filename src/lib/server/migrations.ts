import type { DatabaseSync } from "node:sqlite";

interface Migration {
  version: number;
  name: string;
  sql: string;
}

const MIGRATIONS: Migration[] = [
  {
    version: 1,
    name: "initial_cdw_schema",
    sql: `
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        email TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        full_name TEXT NOT NULL,
        phone TEXT NOT NULL DEFAULT '',
        business_name TEXT NOT NULL DEFAULT '',
        is_platform_owner INTEGER NOT NULL DEFAULT 0,
        is_active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS sessions (
        token_hash TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        expires_at TEXT NOT NULL,
        created_at TEXT NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS projects (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        owner_id TEXT NOT NULL,
        visibility TEXT NOT NULL DEFAULT 'Private' CHECK (visibility IN ('Private','Restricted','Public')),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS project_members (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL,
        user_id TEXT,
        invited_email TEXT NOT NULL,
        display_name TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'Viewer' CHECK (role IN ('Owner','Editor','Viewer')),
        created_at TEXT NOT NULL,
        UNIQUE (project_id, invited_email),
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
      );

      CREATE TABLE IF NOT EXISTS subprojects (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL,
        name TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'Open' CHECK (status IN ('Draft','Open','Closed','Completed')),
        start_date TEXT,
        end_date TEXT,
        modal_amount REAL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS products (
        id TEXT PRIMARY KEY,
        subproject_id TEXT NOT NULL,
        name TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        base_price REAL NOT NULL DEFAULT 0,
        attributes_json TEXT NOT NULL DEFAULT '[]',
        sort_order INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (subproject_id) REFERENCES subprojects(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS product_variants (
        id TEXT PRIMARY KEY,
        product_id TEXT NOT NULL,
        name TEXT NOT NULL,
        sku TEXT NOT NULL DEFAULT '',
        price_adjustment REAL NOT NULL DEFAULT 0,
        stock INTEGER,
        sort_order INTEGER NOT NULL DEFAULT 0,
        FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS bundles (
        id TEXT PRIMARY KEY,
        subproject_id TEXT NOT NULL,
        name TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        price REAL NOT NULL DEFAULT 0,
        items_json TEXT NOT NULL DEFAULT '[]',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (subproject_id) REFERENCES subprojects(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS custom_tables (
        id TEXT PRIMARY KEY,
        subproject_id TEXT NOT NULL,
        name TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (subproject_id) REFERENCES subprojects(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS table_columns (
        id TEXT PRIMARY KEY,
        table_id TEXT NOT NULL,
        col_key TEXT NOT NULL,
        label TEXT NOT NULL,
        data_type TEXT NOT NULL CHECK (data_type IN ('text','number','date','currency','select','multiselect','checkbox','phone','email')),
        is_required INTEGER NOT NULL DEFAULT 0,
        options_json TEXT NOT NULL DEFAULT '[]',
        is_hidden INTEGER NOT NULL DEFAULT 0,
        is_mobile_primary INTEGER NOT NULL DEFAULT 0,
        sort_order INTEGER NOT NULL DEFAULT 0,
        UNIQUE (table_id, col_key),
        FOREIGN KEY (table_id) REFERENCES custom_tables(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS table_records (
        id TEXT PRIMARY KEY,
        table_id TEXT NOT NULL,
        data_json TEXT NOT NULL DEFAULT '{}',
        version INTEGER NOT NULL DEFAULT 1,
        updated_by_id TEXT,
        updated_by_name TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (table_id) REFERENCES custom_tables(id) ON DELETE CASCADE,
        FOREIGN KEY (updated_by_id) REFERENCES users(id) ON DELETE SET NULL
      );

      CREATE TABLE IF NOT EXISTS activity_logs (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL,
        subproject_id TEXT,
        actor_id TEXT,
        actor_name TEXT NOT NULL,
        action TEXT NOT NULL,
        entity_type TEXT NOT NULL,
        entity_label TEXT NOT NULL,
        before_json TEXT,
        after_json TEXT,
        created_at TEXT NOT NULL,
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
        FOREIGN KEY (subproject_id) REFERENCES subprojects(id) ON DELETE SET NULL,
        FOREIGN KEY (actor_id) REFERENCES users(id) ON DELETE SET NULL
      );

      CREATE TABLE IF NOT EXISTS reviews (
        id TEXT PRIMARY KEY,
        user_id TEXT,
        author_name TEXT NOT NULL,
        rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
        comment TEXT NOT NULL,
        created_at TEXT NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
      );

      CREATE TABLE IF NOT EXISTS support_reports (
        id TEXT PRIMARY KEY,
        user_id TEXT,
        author_name TEXT NOT NULL,
        category TEXT NOT NULL,
        subject TEXT NOT NULL,
        message TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'Baru' CHECK (status IN ('Baru','Ditinjau','Selesai')),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
      );

      CREATE TABLE IF NOT EXISTS platform_settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_subprojects_project ON subprojects(project_id);
      CREATE INDEX IF NOT EXISTS idx_products_subproject ON products(subproject_id);
      CREATE INDEX IF NOT EXISTS idx_bundles_subproject ON bundles(subproject_id);
      CREATE INDEX IF NOT EXISTS idx_tables_subproject ON custom_tables(subproject_id);
      CREATE INDEX IF NOT EXISTS idx_columns_table ON table_columns(table_id, sort_order);
      CREATE INDEX IF NOT EXISTS idx_records_table ON table_records(table_id, created_at);
      CREATE INDEX IF NOT EXISTS idx_logs_project ON activity_logs(project_id, created_at);
      CREATE INDEX IF NOT EXISTS idx_members_project ON project_members(project_id);
    `,
  },
  {
    version: 2,
    name: "pricing_statuses_and_order_rekap",
    sql: `
      ALTER TABLE products ADD COLUMN cost_price REAL NOT NULL DEFAULT 0;
      ALTER TABLE products ADD COLUMN reseller_price REAL NOT NULL DEFAULT 0;
      UPDATE products SET reseller_price = base_price WHERE reseller_price = 0;

      ALTER TABLE product_variants ADD COLUMN cost_adjustment REAL NOT NULL DEFAULT 0;

      ALTER TABLE bundles ADD COLUMN cost_price REAL NOT NULL DEFAULT 0;

      CREATE TABLE IF NOT EXISTS subproject_statuses (
        id TEXT PRIMARY KEY,
        subproject_id TEXT NOT NULL,
        label TEXT NOT NULL,
        color TEXT NOT NULL DEFAULT '#4C2A89',
        sort_order INTEGER NOT NULL DEFAULT 0,
        is_default INTEGER NOT NULL DEFAULT 0,
        FOREIGN KEY (subproject_id) REFERENCES subprojects(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS order_items (
        id TEXT PRIMARY KEY,
        subproject_id TEXT NOT NULL,
        buyer_name TEXT NOT NULL,
        phone TEXT NOT NULL DEFAULT '',
        menu_type TEXT NOT NULL DEFAULT 'product' CHECK (menu_type IN ('product','bundle','custom')),
        menu_id TEXT,
        menu_name TEXT NOT NULL,
        variant_id TEXT,
        variant_name TEXT,
        qty INTEGER NOT NULL DEFAULT 1,
        unit_cost REAL NOT NULL DEFAULT 0,
        unit_price REAL NOT NULL DEFAULT 0,
        status_id TEXT,
        note TEXT NOT NULL DEFAULT '',
        updated_by_id TEXT,
        updated_by_name TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (subproject_id) REFERENCES subprojects(id) ON DELETE CASCADE,
        FOREIGN KEY (status_id) REFERENCES subproject_statuses(id) ON DELETE SET NULL,
        FOREIGN KEY (updated_by_id) REFERENCES users(id) ON DELETE SET NULL
      );

      CREATE INDEX IF NOT EXISTS idx_statuses_subproject ON subproject_statuses(subproject_id, sort_order);
      CREATE INDEX IF NOT EXISTS idx_order_items_subproject ON order_items(subproject_id, created_at);
      CREATE INDEX IF NOT EXISTS idx_order_items_status ON order_items(status_id);
    `,
  },
  {
    version: 3,
    name: "menu_aliases_for_smart_import",
    sql: `
      CREATE TABLE IF NOT EXISTS menu_aliases (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL,
        alias_text TEXT NOT NULL,
        menu_type TEXT NOT NULL CHECK (menu_type IN ('product','bundle')),
        menu_id TEXT NOT NULL,
        menu_name TEXT NOT NULL,
        variant_id TEXT,
        variant_name TEXT,
        created_at TEXT NOT NULL,
        UNIQUE (project_id, alias_text),
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS idx_menu_aliases_project ON menu_aliases(project_id);
    `,
  },
  {
    version: 4,
    name: "status_payment_bucket",
    sql: `
      ALTER TABLE subproject_statuses ADD COLUMN payment_bucket TEXT NOT NULL DEFAULT 'unpaid' CHECK (payment_bucket IN ('paid','unpaid','ignored'));
      UPDATE subproject_statuses SET payment_bucket = 'paid'
        WHERE LOWER(label) LIKE '%lunas%' OR LOWER(label) LIKE '%sudah bayar%' OR LOWER(label) LIKE '%diproses%' OR LOWER(label) LIKE '%selesai%';
      UPDATE subproject_statuses SET payment_bucket = 'ignored'
        WHERE LOWER(label) LIKE '%batal%';
    `,
  },
  {
    version: 5,
    name: "user_avatar_url",
    sql: `
      ALTER TABLE users ADD COLUMN avatar_url TEXT;
    `,
  },
];

export function seedDefaultStatusesForSubproject(db: DatabaseSync, subprojectId: string): { id: string; label: string }[] {
  const existing = db
    .prepare("SELECT id, label FROM subproject_statuses WHERE subproject_id = ? ORDER BY sort_order ASC")
    .all(subprojectId) as { id: string; label: string }[];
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
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  );
  const created: { id: string; label: string }[] = [];
  defaults.forEach((d, idx) => {
    const id = `sts_${subprojectId}_${d.suffix}`;
    ins.run(id, subprojectId, d.label, d.color, idx, d.isDefault, d.bucket);
    created.push({ id, label: d.label });
  });
  return created;
}

export function runMigrations(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TEXT NOT NULL
    );
  `);

  const appliedRows = db.prepare("SELECT version FROM schema_migrations").all() as { version: number }[];
  const applied = new Set(appliedRows.map((r) => r.version));

  for (const m of MIGRATIONS) {
    if (applied.has(m.version)) continue;
    db.exec("BEGIN IMMEDIATE");
    try {
      db.exec(m.sql);
      db.prepare("INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)").run(
        m.version,
        m.name,
        new Date().toISOString()
      );
      db.exec("COMMIT");
    } catch (err) {
      db.exec("ROLLBACK");
      throw err;
    }
  }

  // Ensure existing subprojects get default statuses & seed sample pricing/order items if empty
  const subs = db.prepare("SELECT id FROM subprojects").all() as { id: string }[];
  for (const s of subs) {
    seedDefaultStatusesForSubproject(db, s.id);
  }

  // Backfill realistic cost_price for seeded donuts products/bundles if still 0
  db.prepare("UPDATE products SET cost_price = 6000, reseller_price = 10000 WHERE id = 'prod_donuts_b1' AND cost_price = 0").run();
  db.prepare("UPDATE products SET cost_price = 7500, reseller_price = 12000 WHERE id = 'prod_donuts_b2' AND cost_price = 0").run();
  db.prepare("UPDATE bundles SET cost_price = 18000 WHERE id = 'bnd_p3' AND cost_price = 0").run();
  db.prepare("UPDATE bundles SET cost_price = 36000 WHERE id = 'bnd_p6' AND cost_price = 0").run();
  db.prepare("UPDATE bundles SET cost_price = 20000 WHERE id = 'bnd_mix' AND cost_price = 0").run();

  const b1OrdersCount = db
    .prepare("SELECT COUNT(*) as cnt FROM order_items WHERE subproject_id = 'sub_batch1'")
    .get() as { cnt: number };
  const hasB1 = db.prepare("SELECT id FROM subprojects WHERE id = 'sub_batch1'").get();
  if (hasB1 && b1OrdersCount.cnt === 0) {
    const t = new Date().toISOString();
    const insOrd = db.prepare(
      `INSERT INTO order_items (id, subproject_id, buyer_name, phone, menu_type, menu_id, menu_name, variant_id, variant_name, qty, unit_cost, unit_price, status_id, note, updated_by_id, updated_by_name, created_at, updated_at)
       VALUES (?, 'sub_batch1', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'usr_rina', 'Rina Kusuma', ?, ?)`
    );
    insOrd.run("ord_b1_1", "Nadia Putri", "081234567801", "bundle", "bnd_mix", "Paket Mix", null, "Cokelat + Strawberry + Matcha", 2, 20000, 30000, "sts_sub_batch1_lunas", "Kirim sore", t, t);
    insOrd.run("ord_b1_2", "Bima Pratama", "085712341234", "bundle", "bnd_p6", "Paket 6 Donuts", null, "Bebas Pilih", 1, 36000, 54000, "sts_sub_batch1_belum_bayar", "Minta box rapi", t, t);
    insOrd.run("ord_b1_3", "Citra Lestari", "082199887766", "bundle", "bnd_p3", "Paket 3 Donuts", null, "Strawberry", 3, 18000, 28000, "sts_sub_batch1_dp", "DP 50%", t, t);
    insOrd.run("ord_b1_4", "Adelia Ramadhanti", "082151233016", "product", "prod_donuts_b1", "Donuts", "var_matcha", "Matcha", 4, 6000, 12000, "sts_sub_batch1_diproses", "Nitip Sarah", t, t);
    insOrd.run("ord_b1_5", "Eka Wulandari", "081355667788", "bundle", "bnd_p6", "Paket 6 Donuts", null, "Cokelat + Strawberry", 2, 36000, 54000, "sts_sub_batch1_selesai", "Sudah diambil", t, t);
  }
}
