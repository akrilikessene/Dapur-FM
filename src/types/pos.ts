export type UserRole = 'OWNER' | 'KASIR';

export type OrderType = 'TAKEAWAY' | 'DINE_IN';

export type PaymentMethod = 'CASH' | 'QRIS' | 'TRANSFER';

export type DiscountType = 'NONE' | 'NOMINAL' | 'PERCENT';

export type ShiftStatus = 'OPEN' | 'CLOSED';

export type CashMovementType = 'IN' | 'OUT';

export type TransactionStatus = 'PAID' | 'VOID';

export type StockMovementType = 'SALE' | 'OPNAME' | 'RESTOCK' | 'VOID_RETURN';

export type AppTab =
  | 'pos'
  | 'shift'
  | 'history'
  | 'members'
  | 'menu'
  | 'stock'
  | 'reports'
  | 'backup';

export interface BannerItem {
  id: string;
  imageUrl: string;
  title: string;
  subtitle: string;
}

export interface StoreSettings {
  storeName: string;
  address: string;
  phone: string;
  footerNote: string;
  qrisMdrPercent: number;
  logoUrl: string | null;
  qrisImageUrl: string | null;
  bankName: string;
  bankAccountNumber: string;
  bankAccountHolder: string;
  banners: BannerItem[];
  paperWidth: '58mm' | '80mm';
  autoPrintBluetooth: boolean;
  bluetoothPrinterName: string | null;
  memberEarnPerAmount: number;
  memberPointValue: number;
  whatsappNumber?: string;
  instagramHandle?: string;
  tiktokHandle?: string;
  lastBackupAt: string | null;
}

export interface UserAccount {
  id: string;
  name: string;
  pin?: string;
  role: UserRole;
  isActive: boolean;
}

export interface Category {
  id: string;
  name: string;
  sortOrder: number;
}

export interface ProductVariant {
  id: string;
  name: string;
  price: number;
  hpp: number;
  stockMultiplier: number;
}

export interface BundleComponent {
  productId: string;
  qty: number;
}

export interface Product {
  id: string;
  categoryId: string;
  name: string;
  image: string;
  stockQty: number;
  lowStockThreshold: number;
  unitLabel: string;
  isAvailable: boolean;
  isBundle: boolean;
  bundleComponents?: BundleComponent[];
  variants: ProductVariant[];
}

export interface CartItem {
  cartId: string;
  productId: string;
  variantId: string;
  name: string;
  variantName: string;
  price: number;
  hpp: number;
  stockMultiplier: number;
  qty: number;
  notes: string;
}

export interface ShiftRecord {
  id: string;
  userId: string;
  cashierName: string;
  openedAt: string;
  closedAt: string | null;
  openingCash: number;
  expectedCash: number;
  actualCash: number;
  difference: number;
  totalSales: number;
  cashSales: number;
  qrisSales: number;
  transferSales: number;
  cashRefunds: number;
  trxCount: number;
  status: ShiftStatus;
}

export interface CashMovement {
  id: string;
  shiftId: string;
  type: CashMovementType;
  amount: number;
  reason: string;
  userName: string;
  createdAt: string;
}

export interface TransactionItem {
  cartId: string;
  productId: string;
  variantId: string;
  name: string;
  variantName: string;
  price: number;
  hpp: number;
  stockMultiplier: number;
  qty: number;
  notes: string;
}

export interface TransactionRecord {
  id: string;
  invoiceNo: string;
  shiftId: string;
  userId: string;
  cashierName: string;
  orderType: OrderType;
  subtotal: number;
  discountType: DiscountType;
  discountValue: number;
  discountAmount: number;
  total: number;
  paymentMethod: PaymentMethod;
  cashReceived: number;
  changeAmount: number;
  qrisFeeAmount: number;
  status: TransactionStatus;
  voidReason: string;
  voidedAt?: string;
  voidedBy?: string;
  memberId?: string;
  memberName?: string;
  pointsEarned?: number;
  pointsRedeemed?: number;
  pointsDiscountAmount?: number;
  createdAt: string;
  items: TransactionItem[];
}

export interface StockMovement {
  id: string;
  productId: string;
  productName: string;
  type: StockMovementType;
  qtyChange: number;
  notes: string;
  userName: string;
  createdAt: string;
}

export interface AuditLog {
  id: string;
  userName: string;
  action: string;
  detail: string;
  createdAt: string;
}

export interface RawMaterial {
  id: string;
  name: string;
  unit: string;
  stockQty: number;
  lowStockThreshold: number;
  costPerUnit: number;
  supplierName: string;
}

export interface SupplierPurchase {
  id: string;
  materialId: string;
  materialName: string;
  unit: string;
  qty: number;
  totalCost: number;
  unitCost: number;
  supplierName: string;
  paidFromDrawer: boolean;
  notes: string;
  userName: string;
  createdAt: string;
}

export interface RecipeItem {
  materialId: string;
  qty: number;
}

export interface ProductRecipe {
  productId: string;
  yieldQty: number;
  items: RecipeItem[];
}

export interface ProductionLog {
  id: string;
  productId: string;
  productName: string;
  batches: number;
  producedQty: number;
  unitLabel: string;
  estimatedTotalCost: number;
  estimatedCostPerUnit: number;
  userName: string;
  createdAt: string;
}

export interface Member {
  id: string;
  name: string;
  phone: string;
  points: number;
  totalSpent: number;
  visitCount: number;
  notes: string;
  createdAt: string;
}

export interface PosDatabase {
  version: number;
  settings: StoreSettings;
  users: UserAccount[];
  categories: Category[];
  products: Product[];
  shifts: ShiftRecord[];
  cashMovements: CashMovement[];
  transactions: TransactionRecord[];
  stockMovements: StockMovement[];
  auditLogs: AuditLog[];
  rawMaterials: RawMaterial[];
  supplierPurchases: SupplierPurchase[];
  recipes: ProductRecipe[];
  productionLogs: ProductionLog[];
  members: Member[];
}

export interface ShiftSummary {
  trxCount: number;
  voidCount: number;
  totalSales: number;
  cashSales: number;
  qrisSales: number;
  transferSales: number;
  cashRefunds: number;
  cashIn: number;
  cashOut: number;
  expectedCash: number;
  moves: CashMovement[];
}

export interface PublicProductVariant {
  id: string;
  name: string;
  price: number;
  stockMultiplier: number;
}

export interface PublicProduct {
  id: string;
  categoryId: string;
  name: string;
  image: string;
  unitLabel: string;
  isAvailable: boolean;
  isBundle: boolean;
  availableStock: number;
  variants: PublicProductVariant[];
}

export interface PublicStoreInfo {
  storeName: string;
  address: string;
  phone: string;
  logoUrl: string | null;
  banners: BannerItem[];
  whatsappNumber: string;
  instagramHandle: string;
  tiktokHandle: string;
}

export interface PublicCatalog {
  rev: number;
  updatedAt: string;
  store: PublicStoreInfo;
  categories: Category[];
  products: PublicProduct[];
}
