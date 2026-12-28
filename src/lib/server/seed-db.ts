import crypto from "node:crypto";
import type { DatabaseSync } from "node:sqlite";

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, keyHex] = stored.split(":");
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(keyHex, "hex");
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

export function seedDatabaseIfEmpty(db: DatabaseSync): void {
  const countRow = db.prepare("SELECT COUNT(*) as cnt FROM users").get() as { cnt: number };
  if (countRow.cnt > 0) return;

  const t = new Date().toISOString();
  const minAgo = (m: number) => new Date(Date.now() - m * 60000).toISOString();

  db.exec("BEGIN IMMEDIATE");
  try {
    // 1. Seed Users (Real hashed passwords)
    const insertUser = db.prepare(`
      INSERT INTO users (id, email, password_hash, full_name, phone, business_name, is_platform_owner, is_active, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
    `);
    insertUser.run("usr_rina", "rina.po@gmail.com", hashPassword("Rina1234!"), "Rina Kusuma", "0812-3456-7890", "ROTG Donuts & Dimsum", 0, t, t);
    insertUser.run("usr_dimas", "dimas.bendahara@gmail.com", hashPassword("Dimas1234!"), "Dimas Aditya", "0813-9876-5432", "Komunitas Pentas Seni", 0, t, t);
    insertUser.run("usr_sari", "sari.tim@gmail.com", hashPassword("Sari1234!"), "Sari Rahma", "0857-1122-3344", "Tim Pendataan Lapangan", 0, t, t);
    insertUser.run("usr_admin", "owner@cdw.local", hashPassword("Admin1234!"), "Hana (Platform Owner)", "", "Collaborative Data Workspace", 1, t, t);

    // 2. Projects
    const insertProject = db.prepare(`
      INSERT INTO projects (id, name, description, owner_id, visibility, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    insertProject.run("proj_donuts", "Fundraising ROTG Donuts", "Pengelolaan seluruh batch Open PO donat untuk kegiatan fundraising tim.", "usr_rina", "Private", minAgo(600), minAgo(10));
    insertProject.run("proj_donasi", "Donasi Pentas Seni 2026", "Rekap pemasukan donatur dan dana operasional pentas seni kampus.", "usr_dimas", "Restricted", minAgo(1440), minAgo(45));
    insertProject.run("proj_inventaris", "Inventaris Komunitas 2026", "Pendataan barang inventaris dan kondisi aset komunitas.", "usr_sari", "Public", minAgo(2880), minAgo(120));

    // 3. Project Members
    const insertMember = db.prepare(`
      INSERT INTO project_members (id, project_id, user_id, invited_email, display_name, role, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    insertMember.run("mem_d1", "proj_donuts", "usr_rina", "rina.po@gmail.com", "Rina Kusuma", "Owner", minAgo(600));
    insertMember.run("mem_d2", "proj_donuts", "usr_sari", "sari.tim@gmail.com", "Sari Rahma", "Editor", minAgo(500));
    insertMember.run("mem_d3", "proj_donuts", "usr_dimas", "dimas.bendahara@gmail.com", "Dimas Aditya", "Viewer", minAgo(480));

    insertMember.run("mem_dn1", "proj_donasi", "usr_dimas", "dimas.bendahara@gmail.com", "Dimas Aditya", "Owner", minAgo(1440));
    insertMember.run("mem_dn2", "proj_donasi", "usr_rina", "rina.po@gmail.com", "Rina Kusuma", "Editor", minAgo(1200));

    insertMember.run("mem_in1", "proj_inventaris", "usr_sari", "sari.tim@gmail.com", "Sari Rahma", "Owner", minAgo(2880));
    insertMember.run("mem_in2", "proj_inventaris", "usr_rina", "rina.po@gmail.com", "Rina Kusuma", "Viewer", minAgo(2600));

    // 4. Subprojects (Fundraising ROTG Donuts has 2 separate batches!)
    const insertSub = db.prepare(`
      INSERT INTO subprojects (id, project_id, name, description, status, start_date, end_date, modal_amount, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insertSub.run("sub_batch1", "proj_donuts", "Open PO Donuts Batch 1", "Gelombang pertama PO donat untuk acara pembukaan.", "Open", "2026-12-01", "2026-12-15", 220000, minAgo(550), minAgo(10));
    insertSub.run("sub_batch2", "proj_donuts", "Open PO Donuts Batch 2", "Batch lanjutan dengan varian matcha dan paket keluarga.", "Draft", "2026-12-20", "2027-01-05", 150000, minAgo(300), minAgo(60));
    insertSub.run("sub_donasi1", "proj_donasi", "Rekap Donasi Tahap 1", "Pencatatan donasi alumni dan sponsor eksternal.", "Open", "2026-11-15", "2026-12-30", null, minAgo(1400), minAgo(45));
    insertSub.run("sub_inv1", "proj_inventaris", "Audit Aset Semester Ganjil", "Daftar inventaris aktif milik komunitas.", "Open", "2026-12-01", "2026-12-31", null, minAgo(2800), minAgo(120));

    // 5. Products & Variants (Batch 1)
    const insertProd = db.prepare(`
      INSERT INTO products (id, subproject_id, name, description, base_price, attributes_json, sort_order, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insertProd.run("prod_donuts_b1", "sub_batch1", "Donuts", "Donat lembut homemade dengan topping glaze premium.", 10000, JSON.stringify([{ key: "Berat", value: "65 gram" }, { key: "Halal", value: "Ya" }]), 0, t, t);
    insertProd.run("prod_donuts_b2", "sub_batch2", "Donuts Spesial", "Edisi Batch 2 dengan isian cream dan glaze matcha.", 12000, JSON.stringify([{ key: "Kemasan", value: "Box Eksklusif" }]), 0, t, t);

    const insertVar = db.prepare(`
      INSERT INTO product_variants (id, product_id, name, sku, price_adjustment, stock, sort_order)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    insertVar.run("var_cokelat", "prod_donuts_b1", "Cokelat", "DN-CKL", 0, 40, 0);
    insertVar.run("var_strawberry", "prod_donuts_b1", "Strawberry", "DN-STR", 0, 35, 1);
    insertVar.run("var_matcha", "prod_donuts_b1", "Matcha", "DN-MTC", 2000, 25, 2);
    insertVar.run("var_tiramisu", "prod_donuts_b2", "Tiramisu Cream", "DN2-TRM", 2000, 30, 0);
    insertVar.run("var_vanillaberry", "prod_donuts_b2", "Vanilla Berry", "DN2-VBR", 0, 30, 1);

    // 6. Bundles
    const insertBundle = db.prepare(`
      INSERT INTO bundles (id, subproject_id, name, description, price, items_json, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insertBundle.run(
      "bnd_p3",
      "sub_batch1",
      "Paket 3 Donuts",
      "Hemat 3 donat bebas pilih varian favorit.",
      28000,
      JSON.stringify([{ productId: "prod_donuts_b1", productName: "Donuts", variantId: null, variantName: "Bebas Pilih", qty: 3 }]),
      t,
      t
    );
    insertBundle.run(
      "bnd_p6",
      "sub_batch1",
      "Paket 6 Donuts",
      "Paket isi 6 donat cocok untuk berbagi bersama tim.",
      54000,
      JSON.stringify([{ productId: "prod_donuts_b1", productName: "Donuts", variantId: null, variantName: "Bebas Pilih", qty: 6 }]),
      t,
      t
    );
    insertBundle.run(
      "bnd_mix",
      "sub_batch1",
      "Paket Mix",
      "1 Cokelat, 1 Strawberry, dan 1 Matcha.",
      30000,
      JSON.stringify([
        { productId: "prod_donuts_b1", productName: "Donuts", variantId: "var_cokelat", variantName: "Cokelat", qty: 1 },
        { productId: "prod_donuts_b1", productName: "Donuts", variantId: "var_strawberry", variantName: "Strawberry", qty: 1 },
        { productId: "prod_donuts_b1", productName: "Donuts", variantId: "var_matcha", variantName: "Matcha", qty: 1 },
      ]),
      t,
      t
    );

    // 7. Custom Tables
    const insertTable = db.prepare(`
      INSERT INTO custom_tables (id, subproject_id, name, description, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    insertTable.run("tbl_b1_orders", "sub_batch1", "Data Pesanan Batch 1", "Seluruh pesanan masuk dari chat & form untuk Batch 1.", t, t);
    insertTable.run("tbl_b2_orders", "sub_batch2", "Data Pesanan Batch 2", "Daftar pesanan khusus Batch 2 (terpisah dari Batch 1).", t, t);
    insertTable.run("tbl_donasi", "sub_donasi1", "Daftar Donatur", "Catatan transaksi donatur tahap 1.", t, t);
    insertTable.run("tbl_inventaris", "sub_inv1", "Aset Komunitas", "Kondisi dan jumlah aset komunitas.", t, t);

    // 8. Columns
    const insertCol = db.prepare(`
      INSERT INTO table_columns (id, table_id, col_key, label, data_type, is_required, options_json, is_hidden, is_mobile_primary, sort_order)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    // Batch 1 Order Table (showcasing multiple column types!)
    insertCol.run("col_b1_nama", "tbl_b1_orders", "nama_pembeli", "Nama Pembeli", "text", 1, "[]", 0, 1, 0);
    insertCol.run("col_b1_telp", "tbl_b1_orders", "no_telepon", "No. Telepon", "phone", 0, "[]", 0, 0, 1);
    insertCol.run("col_b1_paket", "tbl_b1_orders", "paket", "Produk / Bundle", "select", 1, JSON.stringify(["Paket 3 Donuts", "Paket 6 Donuts", "Paket Mix", "Satuan"]), 0, 0, 2);
    insertCol.run("col_b1_varian", "tbl_b1_orders", "varian", "Varian", "multiselect", 0, JSON.stringify(["Cokelat", "Strawberry", "Matcha"]), 0, 0, 3);
    insertCol.run("col_b1_qty", "tbl_b1_orders", "jumlah", "Jumlah", "number", 1, "[]", 0, 1, 4);
    insertCol.run("col_b1_total", "tbl_b1_orders", "total", "Total (Rp)", "currency", 1, "[]", 0, 1, 5);
    insertCol.run("col_b1_status", "tbl_b1_orders", "status_bayar", "Status Bayar", "select", 1, JSON.stringify(["Lunas", "Belum Bayar"]), 0, 1, 6);
    insertCol.run("col_b1_diambil", "tbl_b1_orders", "sudah_diambil", "Diambil", "checkbox", 0, "[]", 0, 0, 7);
    insertCol.run("col_b1_tgl", "tbl_b1_orders", "tanggal_pesan", "Tanggal Pesan", "date", 0, "[]", 0, 0, 8);

    // Batch 2 Order Table (different structure!)
    insertCol.run("col_b2_nama", "tbl_b2_orders", "nama_pembeli", "Nama Pembeli", "text", 1, "[]", 0, 1, 0);
    insertCol.run("col_b2_divisi", "tbl_b2_orders", "divisi", "Divisi", "select", 0, JSON.stringify(["Acara", "Humas", "Sponsorship", "Umum"]), 0, 0, 1);
    insertCol.run("col_b2_email", "tbl_b2_orders", "email", "Email", "email", 0, "[]", 0, 0, 2);
    insertCol.run("col_b2_total", "tbl_b2_orders", "total", "Total (Rp)", "currency", 1, "[]", 0, 1, 3);
    insertCol.run("col_b2_status", "tbl_b2_orders", "status_bayar", "Status Bayar", "select", 1, JSON.stringify(["Lunas", "Belum Bayar"]), 0, 1, 4);

    // Donasi Table
    insertCol.run("col_dn_nama", "tbl_donasi", "donatur", "Nama Donatur", "text", 1, "[]", 0, 1, 0);
    insertCol.run("col_dn_nom", "tbl_donasi", "nominal", "Nominal (Rp)", "currency", 1, "[]", 0, 1, 1);
    insertCol.run("col_dn_st", "tbl_donasi", "status", "Status", "select", 1, JSON.stringify(["Terverifikasi", "Menunggu"]), 0, 1, 2);

    // Inventaris Table
    insertCol.run("col_in_nama", "tbl_inventaris", "nama_aset", "Nama Aset", "text", 1, "[]", 0, 1, 0);
    insertCol.run("col_in_qty", "tbl_inventaris", "qty", "Qty", "number", 1, "[]", 0, 1, 1);
    insertCol.run("col_in_kond", "tbl_inventaris", "kondisi", "Kondisi", "select", 1, JSON.stringify(["Baik", "Perlu Perbaikan"]), 0, 1, 2);

    // 9. Records
    const insertRec = db.prepare(`
      INSERT INTO table_records (id, table_id, data_json, version, updated_by_id, updated_by_name, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insertRec.run("rec_b1_1", "tbl_b1_orders", JSON.stringify({ nama_pembeli: "Nadia Putri", no_telepon: "081234567801", paket: "Paket Mix", varian: ["Cokelat", "Strawberry", "Matcha"], jumlah: 2, total: 60000, status_bayar: "Lunas", sudah_diambil: true, tanggal_pesan: "2026-12-08" }), 2, "usr_sari", "Sari Rahma", minAgo(300), minAgo(15));
    insertRec.run("rec_b1_2", "tbl_b1_orders", JSON.stringify({ nama_pembeli: "Bima Pratama", no_telepon: "085712341234", paket: "Paket 6 Donuts", varian: ["Cokelat", "Matcha"], jumlah: 1, total: 54000, status_bayar: "Belum Bayar", sudah_diambil: false, tanggal_pesan: "2026-12-09" }), 1, "usr_rina", "Rina Kusuma", minAgo(240), minAgo(240));
    insertRec.run("rec_b1_3", "tbl_b1_orders", JSON.stringify({ nama_pembeli: "Citra Lestari", no_telepon: "082199887766", paket: "Paket 3 Donuts", varian: ["Strawberry"], jumlah: 3, total: 84000, status_bayar: "Lunas", sudah_diambil: false, tanggal_pesan: "2026-12-10" }), 1, "usr_rina", "Rina Kusuma", minAgo(180), minAgo(180));
    insertRec.run("rec_b1_4", "tbl_b1_orders", JSON.stringify({ nama_pembeli: "Adelia Ramadhanti", no_telepon: "082151233016", paket: "Paket Mix", varian: ["Cokelat", "Matcha"], jumlah: 1, total: 30000, status_bayar: "Belum Bayar", sudah_diambil: false, tanggal_pesan: "2026-12-10" }), 1, "usr_sari", "Sari Rahma", minAgo(120), minAgo(120));
    insertRec.run("rec_b1_5", "tbl_b1_orders", JSON.stringify({ nama_pembeli: "Eka Wulandari", no_telepon: "081355667788", paket: "Paket 6 Donuts", varian: ["Cokelat", "Strawberry"], jumlah: 2, total: 108000, status_bayar: "Lunas", sudah_diambil: true, tanggal_pesan: "2026-12-11" }), 1, "usr_rina", "Rina Kusuma", minAgo(90), minAgo(90));

    insertRec.run("rec_b2_1", "tbl_b2_orders", JSON.stringify({ nama_pembeli: "Chalisa", divisi: "Acara", email: "chalisa@mail.com", total: 24000, status_bayar: "Lunas" }), 1, "usr_rina", "Rina Kusuma", minAgo(60), minAgo(60));

    insertRec.run("rec_dn_1", "tbl_donasi", JSON.stringify({ donatur: "Alumni Angkatan 2022", nominal: 500000, status: "Terverifikasi" }), 1, "usr_dimas", "Dimas Aditya", minAgo(900), minAgo(900));
    insertRec.run("rec_dn_2", "tbl_donasi", JSON.stringify({ donatur: "Toko Buku Pelajar", nominal: 750000, status: "Menunggu" }), 1, "usr_rina", "Rina Kusuma", minAgo(45), minAgo(45));

    insertRec.run("rec_in_1", "tbl_inventaris", JSON.stringify({ nama_aset: "Tenda Lipat 3x3", qty: 2, kondisi: "Baik" }), 1, "usr_sari", "Sari Rahma", minAgo(2400), minAgo(2400));
    insertRec.run("rec_in_2", "tbl_inventaris", JSON.stringify({ nama_aset: "Speaker Portable", qty: 1, kondisi: "Perlu Perbaikan" }), 1, "usr_sari", "Sari Rahma", minAgo(120), minAgo(120));

    // 10. Activity Logs
    const insertLog = db.prepare(`
      INSERT INTO activity_logs (id, project_id, subproject_id, actor_id, actor_name, action, entity_type, entity_label, before_json, after_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insertLog.run("log_1", "proj_donuts", "sub_batch1", "usr_sari", "Sari Rahma", "Update", "Record", 'Status bayar "Nadia Putri" → Lunas', JSON.stringify({ status_bayar: "Belum Bayar" }), JSON.stringify({ status_bayar: "Lunas" }), minAgo(15));
    insertLog.run("log_2", "proj_donuts", "sub_batch1", "usr_rina", "Rina Kusuma", "Create", "Bundle", "Membuat bundle Paket Mix (Rp 30.000)", null, JSON.stringify({ name: "Paket Mix", price: 30000 }), minAgo(320));
    insertLog.run("log_3", "proj_donuts", null, "usr_rina", "Rina Kusuma", "Update", "Member", "Mengubah role Dimas Aditya → Viewer", JSON.stringify({ role: "Editor" }), JSON.stringify({ role: "Viewer" }), minAgo(480));
    insertLog.run("log_4", "proj_donasi", "sub_donasi1", "usr_rina", "Rina Kusuma", "Create", "Record", 'Menambahkan donatur "Toko Buku Pelajar"', null, JSON.stringify({ donatur: "Toko Buku Pelajar", nominal: 750000 }), minAgo(45));
    insertLog.run("log_5", "proj_inventaris", "sub_inv1", "usr_sari", "Sari Rahma", "Update", "Record", 'Kondisi "Speaker Portable" → Perlu Perbaikan', JSON.stringify({ kondisi: "Baik" }), JSON.stringify({ kondisi: "Perlu Perbaikan" }), minAgo(120));

    // 11. Reviews, Reports, Settings
    db.prepare(`INSERT INTO reviews (id, user_id, author_name, rating, comment, created_at) VALUES (?, ?, ?, ?, ?, ?)`).run(
      "rev_1", "usr_rina", "Rina Kusuma", 5, "Tampilan kartu di ponsel sangat membantu saat mencatat pesanan Open PO donat.", minAgo(150)
    );
    db.prepare(`INSERT INTO support_reports (id, user_id, author_name, category, subject, message, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, 'Baru', ?, ?)`).run(
      "rep_1", "usr_dimas", "Dimas Aditya", "Kendala Teknis / Bug", "Format tanggal CSV ekspor", "Mohon pastikan format tanggal konsisten dd/mm/yyyy saat diimpor ulang.", minAgo(200), minAgo(200)
    );
    const setSetting = db.prepare(`INSERT INTO platform_settings (key, value, updated_at) VALUES (?, ?, ?)`);
    setSetting.run("platform_name", "Collaborative Data Workspace", t);
    setSetting.run("max_upload_mb", "10", t);
    setSetting.run("allow_auto_account", "true", t);
    setSetting.run("maintenance_note", "", t);

    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}
