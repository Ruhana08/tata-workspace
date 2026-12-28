-- =============================================================================
-- tata. Collaborative Data Workspace — Neon PostgreSQL Schema (v5, Exact Match)
-- Jalankan SQL ini di Neon Console -> SQL Editor (atau via scripts/push-neon.mjs)
-- =============================================================================

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  full_name TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  business_name TEXT NOT NULL DEFAULT '',
  avatar_url TEXT,
  is_platform_owner INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  visibility TEXT NOT NULL DEFAULT 'Private' CHECK (visibility IN ('Private','Restricted','Public')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS project_members (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  invited_email TEXT NOT NULL,
  display_name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'Viewer' CHECK (role IN ('Owner','Editor','Viewer')),
  created_at TEXT NOT NULL,
  UNIQUE (project_id, invited_email)
);

CREATE TABLE IF NOT EXISTS subprojects (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'Open' CHECK (status IN ('Draft','Open','Closed','Completed')),
  start_date TEXT,
  end_date TEXT,
  modal_amount DOUBLE PRECISION,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS products (
  id TEXT PRIMARY KEY,
  subproject_id TEXT NOT NULL REFERENCES subprojects(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  base_price DOUBLE PRECISION NOT NULL DEFAULT 0,
  cost_price DOUBLE PRECISION NOT NULL DEFAULT 0,
  reseller_price DOUBLE PRECISION NOT NULL DEFAULT 0,
  attributes_json TEXT NOT NULL DEFAULT '[]',
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS product_variants (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  sku TEXT NOT NULL DEFAULT '',
  price_adjustment DOUBLE PRECISION NOT NULL DEFAULT 0,
  cost_adjustment DOUBLE PRECISION NOT NULL DEFAULT 0,
  stock INTEGER,
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS bundles (
  id TEXT PRIMARY KEY,
  subproject_id TEXT NOT NULL REFERENCES subprojects(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  cost_price DOUBLE PRECISION NOT NULL DEFAULT 0,
  price DOUBLE PRECISION NOT NULL DEFAULT 0,
  items_json TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS custom_tables (
  id TEXT PRIMARY KEY,
  subproject_id TEXT NOT NULL REFERENCES subprojects(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS table_columns (
  id TEXT PRIMARY KEY,
  table_id TEXT NOT NULL REFERENCES custom_tables(id) ON DELETE CASCADE,
  col_key TEXT NOT NULL,
  label TEXT NOT NULL,
  data_type TEXT NOT NULL CHECK (data_type IN ('text','number','date','currency','select','multiselect','checkbox','phone','email')),
  is_required INTEGER NOT NULL DEFAULT 0,
  options_json TEXT NOT NULL DEFAULT '[]',
  is_hidden INTEGER NOT NULL DEFAULT 0,
  is_mobile_primary INTEGER NOT NULL DEFAULT 0,
  sort_order INTEGER NOT NULL DEFAULT 0,
  UNIQUE (table_id, col_key)
);

CREATE TABLE IF NOT EXISTS table_records (
  id TEXT PRIMARY KEY,
  table_id TEXT NOT NULL REFERENCES custom_tables(id) ON DELETE CASCADE,
  data_json TEXT NOT NULL DEFAULT '{}',
  version INTEGER NOT NULL DEFAULT 1,
  updated_by_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  updated_by_name TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS activity_logs (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  subproject_id TEXT REFERENCES subprojects(id) ON DELETE SET NULL,
  actor_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  actor_name TEXT NOT NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_label TEXT NOT NULL,
  before_json TEXT,
  after_json TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS reviews (
  id TEXT PRIMARY KEY,
  user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  author_name TEXT NOT NULL,
  rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS support_reports (
  id TEXT PRIMARY KEY,
  user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  author_name TEXT NOT NULL,
  category TEXT NOT NULL,
  subject TEXT NOT NULL,
  message TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Baru' CHECK (status IN ('Baru','Ditinjau','Selesai')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS platform_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS subproject_statuses (
  id TEXT PRIMARY KEY,
  subproject_id TEXT NOT NULL REFERENCES subprojects(id) ON DELETE CASCADE,
  label TEXT NOT NULL,
  color TEXT NOT NULL DEFAULT '#4C2A89',
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_default INTEGER NOT NULL DEFAULT 0,
  payment_bucket TEXT NOT NULL DEFAULT 'unpaid' CHECK (payment_bucket IN ('paid','unpaid','ignored'))
);

CREATE TABLE IF NOT EXISTS order_items (
  id TEXT PRIMARY KEY,
  subproject_id TEXT NOT NULL REFERENCES subprojects(id) ON DELETE CASCADE,
  buyer_name TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  menu_type TEXT NOT NULL DEFAULT 'product' CHECK (menu_type IN ('product','bundle','custom')),
  menu_id TEXT,
  menu_name TEXT NOT NULL,
  variant_id TEXT,
  variant_name TEXT,
  qty INTEGER NOT NULL DEFAULT 1,
  unit_cost DOUBLE PRECISION NOT NULL DEFAULT 0,
  unit_price DOUBLE PRECISION NOT NULL DEFAULT 0,
  status_id TEXT REFERENCES subproject_statuses(id) ON DELETE SET NULL,
  note TEXT NOT NULL DEFAULT '',
  updated_by_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  updated_by_name TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS menu_aliases (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  alias_text TEXT NOT NULL,
  menu_type TEXT NOT NULL CHECK (menu_type IN ('product','bundle')),
  menu_id TEXT NOT NULL,
  menu_name TEXT NOT NULL,
  variant_id TEXT,
  variant_name TEXT,
  created_at TEXT NOT NULL,
  UNIQUE (project_id, alias_text)
);

CREATE INDEX IF NOT EXISTS idx_subprojects_project ON subprojects(project_id);
CREATE INDEX IF NOT EXISTS idx_products_subproject ON products(subproject_id);
CREATE INDEX IF NOT EXISTS idx_bundles_subproject ON bundles(subproject_id);
CREATE INDEX IF NOT EXISTS idx_tables_subproject ON custom_tables(subproject_id);
CREATE INDEX IF NOT EXISTS idx_columns_table ON table_columns(table_id, sort_order);
CREATE INDEX IF NOT EXISTS idx_records_table ON table_records(table_id, created_at);
CREATE INDEX IF NOT EXISTS idx_logs_project ON activity_logs(project_id, created_at);
CREATE INDEX IF NOT EXISTS idx_members_project ON project_members(project_id);
CREATE INDEX IF NOT EXISTS idx_statuses_subproject ON subproject_statuses(subproject_id, sort_order);
CREATE INDEX IF NOT EXISTS idx_order_items_subproject ON order_items(subproject_id, created_at);
CREATE INDEX IF NOT EXISTS idx_order_items_status ON order_items(status_id);
CREATE INDEX IF NOT EXISTS idx_menu_aliases_project ON menu_aliases(project_id);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

INSERT INTO platform_settings (key, value, updated_at) VALUES
  ('platform_name', 'tata. Collaborative Data Workspace', NOW()::TEXT),
  ('max_upload_mb', '10', NOW()::TEXT),
  ('allow_auto_account', 'true', NOW()::TEXT),
  ('maintenance_note', '', NOW()::TEXT)
ON CONFLICT (key) DO NOTHING;
