export type Role = "Owner" | "Editor" | "Viewer";
export type Visibility = "Private" | "Restricted" | "Public";
export type SubprojectStatus = "Draft" | "Open" | "Closed" | "Completed";
export type ColumnType =
  | "text"
  | "number"
  | "date"
  | "currency"
  | "select"
  | "multiselect"
  | "checkbox"
  | "phone"
  | "email";

export const ALL_COLUMN_TYPES: ColumnType[] = [
  "text",
  "number",
  "date",
  "currency",
  "select",
  "multiselect",
  "checkbox",
  "phone",
  "email",
];

export const COLUMN_TYPE_LABELS: Record<ColumnType, string> = {
  text: "Text",
  number: "Number",
  date: "Date",
  currency: "Currency (Rp)",
  select: "Select",
  multiselect: "Multi-select",
  checkbox: "Checkbox",
  phone: "Phone",
  email: "Email",
};

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  phone: string;
  businessName: string;
  avatarUrl?: string | null;
  isPlatformOwner: boolean;
  isActive: boolean;
  createdAt: string;
}

export interface ProjectSummary {
  id: string;
  name: string;
  description: string;
  ownerId: string;
  ownerName: string;
  ownerEmail: string;
  visibility: Visibility;
  role: Role;
  subprojectCount: number;
  memberCount: number;
  lastActivityText: string | null;
  lastActivityAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectMemberDTO {
  id: string;
  projectId: string;
  userId: string | null;
  invitedEmail: string;
  displayName: string;
  role: Role;
  createdAt: string;
}

export interface SubprojectDTO {
  id: string;
  projectId: string;
  name: string;
  description: string;
  status: SubprojectStatus;
  startDate: string | null;
  endDate: string | null;
  modalAmount: number | null;
  productCount: number;
  bundleCount: number;
  tableCount: number;
  recordCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface ProductVariantDTO {
  id: string;
  productId: string;
  name: string;
  sku: string;
  costAdjustment: number;
  priceAdjustment: number;
  stock: number | null;
  sortOrder: number;
}

export interface ProductDTO {
  id: string;
  subprojectId: string;
  name: string;
  description: string;
  costPrice: number;
  resellerPrice: number;
  basePrice: number;
  attributes: { key: string; value: string }[];
  sortOrder: number;
  variants: ProductVariantDTO[];
}

export interface BundleItemDTO {
  productId: string;
  productName: string;
  variantId?: string | null;
  variantName?: string | null;
  qty: number;
}

export interface BundleDTO {
  id: string;
  subprojectId: string;
  name: string;
  description: string;
  costPrice: number;
  price: number;
  items: BundleItemDTO[];
}

export type PaymentBucket = "paid" | "unpaid" | "ignored";

export interface StatusDTO {
  id: string;
  subprojectId: string;
  label: string;
  color: string;
  sortOrder: number;
  isDefault: boolean;
  paymentBucket: PaymentBucket;
}

export interface OrderItemDTO {
  id: string;
  subprojectId: string;
  buyerName: string;
  phone: string;
  menuType: "product" | "bundle" | "custom";
  menuId: string | null;
  menuName: string;
  variantId: string | null;
  variantName: string | null;
  qty: number;
  unitCost: number;
  unitPrice: number;
  totalCost: number;
  totalPrice: number;
  profit: number;
  statusId: string | null;
  statusLabel: string | null;
  statusColor: string | null;
  statusPaymentBucket: PaymentBucket;
  note: string;
  updatedByName: string;
  createdAt: string;
  updatedAt: string;
}

export interface PaymentSummaryDTO {
  paidCount: number;
  paidAmount: number;
  paidCost: number;
  unpaidCount: number;
  unpaidAmount: number;
  unpaidCost: number;
  ignoredCount: number;
  ignoredAmount: number;
  billableCount: number;
  billableAmount: number;
  outstandingAmount: number;
  paidPercent: number;
}

export interface MenuRekapRowDTO {
  menuKey: string;
  menuName: string;
  variantName: string | null;
  menuType: "product" | "bundle" | "custom";
  totalQty: number;
  avgUnitCost: number;
  avgUnitPrice: number;
  totalCost: number;
  totalRevenue: number;
  totalProfit: number;
  orderCount: number;
}

export interface TableColumnDTO {
  id: string;
  tableId: string;
  colKey: string;
  label: string;
  dataType: ColumnType;
  isRequired: boolean;
  options: string[];
  isHidden: boolean;
  isMobilePrimary: boolean;
  sortOrder: number;
}

export interface TableRecordDTO {
  id: string;
  tableId: string;
  data: Record<string, string | number | boolean | string[]>;
  version: number;
  updatedByName: string;
  createdAt: string;
  updatedAt: string;
}

export interface CustomTableDTO {
  id: string;
  subprojectId: string;
  name: string;
  description: string;
  recordCount: number;
  columns: TableColumnDTO[];
  createdAt: string;
  updatedAt: string;
}

export interface ActivityLogDTO {
  id: string;
  projectId: string;
  subprojectId: string | null;
  subprojectName?: string | null;
  actorName: string;
  action: string;
  entityType: string;
  entityLabel: string;
  beforeData: Record<string, unknown> | null;
  afterData: Record<string, unknown> | null;
  createdAt: string;
}

export interface ReviewDTO {
  id: string;
  authorName: string;
  rating: number;
  comment: string;
  createdAt: string;
}

export interface ReportDTO {
  id: string;
  authorName: string;
  category: string;
  subject: string;
  message: string;
  status: "Baru" | "Ditinjau" | "Selesai";
  createdAt: string;
  updatedAt: string;
}
