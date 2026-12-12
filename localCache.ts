import sourceCatalog from '../data/sourceCatalog.json';
import type {
  AdminUser,
  AttendanceRecord,
  BackupLog,
  CashSession,
  CustomerRecord,
  DiningTable,
  ExpenseRecord,
  Floor,
  HeldSale,
  InventoryItem,
  MenuCategory,
  MenuItem,
  MenuModifierOption,
  NotificationLog,
  OrderRecord,
  PrintJob,
  RestaurantSettings,
  RiderAssignment,
  RiderRecord,
  RiderSOS,
  StaffMember,
  StockMovement,
  SupplierRecord,
} from '../types';

export interface CachedAdminSession {
  uid: string;
  email: string;
  name: string;
  role: AdminUser['role'];
  active: boolean;
  cachedAt: string;
}

export interface CachedWorkspaceSnapshot {
  settings?: RestaurantSettings;
  admins?: AdminUser[];
  categories?: MenuCategory[];
  menuItems?: MenuItem[];
  floors?: Floor[];
  tables?: DiningTable[];
  heldSales?: HeldSale[];
  orders?: OrderRecord[];
  printJobs?: PrintJob[];
  customers?: CustomerRecord[];
  riders?: RiderRecord[];
  riderAssignments?: RiderAssignment[];
  riderSOS?: RiderSOS[];
  inventoryItems?: InventoryItem[];
  stockMovements?: StockMovement[];
  suppliers?: SupplierRecord[];
  expenses?: ExpenseRecord[];
  cashSessions?: CashSession[];
  staff?: StaffMember[];
  attendance?: AttendanceRecord[];
  notifications?: NotificationLog[];
  backupLogs?: BackupLog[];
  lastSyncedAt?: string | null;
  shiftStartedAt?: string | null;
  savedAt: string;
}

const SESSION_KEY = 'dera_shanwari_admin_session_v1';
const SNAPSHOT_KEY = 'dera_shanwari_workspace_snapshot_v1';
const SHIFT_START_KEY = 'dera_shanwari_shift_started_v1';

export function readCachedAdminSession(): CachedAdminSession | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedAdminSession;
    if (!parsed || !parsed.uid || !parsed.active) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function writeCachedAdminSession(session: CachedAdminSession | null): void {
  try {
    if (!session) {
      localStorage.removeItem(SESSION_KEY);
      return;
    }
    localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  } catch {
    // ignore storage quota / private mode
  }
}

export function readShiftStartedAt(): string {
  try {
    const existing = localStorage.getItem(SHIFT_START_KEY);
    if (existing) return existing;
    const now = new Date().toISOString();
    localStorage.setItem(SHIFT_START_KEY, now);
    return now;
  } catch {
    return new Date().toISOString();
  }
}

export function writeShiftStartedAt(iso: string): void {
  try {
    localStorage.setItem(SHIFT_START_KEY, iso);
  } catch {
    // ignore
  }
}

interface SourceCatalogItemRaw {
  id: string;
  slug: string;
  categoryId: string;
  categoryName: string;
  name: string;
  description?: string;
  pricePkr: number;
  imageUrl: string;
  sortOrder: number;
  variants?: MenuModifierOption[];
}

const DEFAULT_VARIANTS_BY_ID = new Map<string, SourceCatalogItemRaw>();
for (const raw of sourceCatalog.items as SourceCatalogItemRaw[]) {
  if (raw.variants && raw.variants.length > 0) {
    DEFAULT_VARIANTS_BY_ID.set(raw.id, raw);
    DEFAULT_VARIANTS_BY_ID.set(raw.id.replace(/[^a-zA-Z0-9_-]/g, '_'), raw);
  }
}

export function applyDefaultCatalogVariants(item: MenuItem): MenuItem {
  if (item.variants !== undefined) return item;
  const fallback = DEFAULT_VARIANTS_BY_ID.get(item.id) || DEFAULT_VARIANTS_BY_ID.get(item.sourceId || '');
  if (!fallback?.variants?.length) return item;
  return {
    ...item,
    name: item.name === 'Drinks' ? fallback.name : item.name,
    description: !item.description || item.description === 'Small Water=60' ? fallback.description || item.description : item.description,
    variants: fallback.variants,
  };
}

export function getDefaultOfflineCatalog(): {
  categories: MenuCategory[];
  menuItems: MenuItem[];
} {
  const categories: MenuCategory[] = sourceCatalog.categories.map((c) => ({
    id: c.id.replace(/[^a-zA-Z0-9_-]/g, '_'),
    name: c.name,
    sortOrder: c.sortOrder,
    active: true,
    sourceId: c.id,
  }));
  const menuItems: MenuItem[] = (sourceCatalog.items as SourceCatalogItemRaw[]).map((item) => ({
    id: item.id.replace(/[^a-zA-Z0-9_-]/g, '_'),
    slug: item.slug,
    categoryId: item.categoryId.replace(/[^a-zA-Z0-9_-]/g, '_'),
    categoryName: item.categoryName,
    name: item.name,
    description: item.description || '',
    pricePkr: item.pricePkr,
    variants: item.variants,
    imageUrl: item.imageUrl,
    available: true,
    sortOrder: item.sortOrder,
    sourceId: item.id,
  }));
  return {categories, menuItems};
}

export function readWorkspaceSnapshot(): CachedWorkspaceSnapshot | null {
  try {
    const raw = localStorage.getItem(SNAPSHOT_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as CachedWorkspaceSnapshot;
  } catch {
    return null;
  }
}

export function writeWorkspaceSnapshot(snapshot: CachedWorkspaceSnapshot): void {
  try {
    const compact: CachedWorkspaceSnapshot = {
      ...snapshot,
      orders: snapshot.orders?.slice(0, 220),
      printJobs: snapshot.printJobs?.slice(0, 60),
      customers: snapshot.customers?.slice(0, 200),
      stockMovements: snapshot.stockMovements?.slice(0, 120),
      expenses: snapshot.expenses?.slice(0, 150),
      attendance: snapshot.attendance?.slice(0, 220),
      notifications: snapshot.notifications?.slice(0, 60),
      savedAt: new Date().toISOString(),
    };
    localStorage.setItem(SNAPSHOT_KEY, JSON.stringify(compact));
  } catch {
    // If quota is tight, save core POS/dashboard collections only
    try {
      const minimal: CachedWorkspaceSnapshot = {
        settings: snapshot.settings,
        categories: snapshot.categories,
        menuItems: snapshot.menuItems,
        floors: snapshot.floors,
        tables: snapshot.tables,
        heldSales: snapshot.heldSales,
        orders: snapshot.orders?.slice(0, 120),
        customers: snapshot.customers?.slice(0, 120),
        riders: snapshot.riders,
        cashSessions: snapshot.cashSessions?.slice(0, 20),
        lastSyncedAt: snapshot.lastSyncedAt,
        savedAt: new Date().toISOString(),
      };
      localStorage.setItem(SNAPSHOT_KEY, JSON.stringify(minimal));
    } catch {
      // ignore
    }
  }
}
