export type AppSection =
  | 'monitor'
  | 'orders'
  | 'operations'
  | 'riders'
  | 'accounts'
  | 'catalog'
  | 'finance';

export type LanguageCode = 'en' | 'ur';
export type ThemeMode = 'light' | 'dark';

export type OrderChannel =
  | 'pos_walkin'
  | 'counter_app'
  | 'whatsapp'
  | 'customer_web'
  | 'phone_call'
  | 'waiter_app';

export type OrderType = 'dine_in' | 'takeaway' | 'delivery';

export type OrderStatus =
  | 'pending'
  | 'accepted'
  | 'preparing'
  | 'ready'
  | 'dispatched'
  | 'delivered'
  | 'completed'
  | 'cancelled';

export type PaymentVerificationStatus =
  | 'not_required'
  | 'pending_verification'
  | 'verified'
  | 'rejected';

export type PaymentStatus = 'unpaid' | 'partial' | 'paid' | 'refunded';

export interface OrderItem {
  id?: string;
  menuItemId?: string;
  name: string;
  variantName?: string;
  quantity: number;
  unitPricePkr: number;
  lineTotalPkr?: number;
  department?: string;
  prepStation?: string;
  notes?: string;
}

export interface OrderDoc {
  id: string;
  orderNumber: string;
  channel: OrderChannel;
  orderType: OrderType;
  status: OrderStatus;
  operationalState?: string | null;
  paymentState?: string | null;
  paymentMethod?: string;
  paymentStatus?: PaymentStatus;
  paymentVerificationStatus?: PaymentVerificationStatus;
  paymentRejectedReason?: string | null;
  transactionId?: string | null;
  paymentProofDataUrl?: string | null;
  tableId?: string | null;
  tableLabel?: string | null;
  guestCount?: number | null;
  serverName?: string | null;
  customerName?: string | null;
  customerPhone?: string | null;
  deliveryAddress?: string | null;
  deliveryInstructions?: string | null;
  items: OrderItem[];
  subtotalPkr?: number;
  discountPkr?: number;
  taxPkr?: number;
  deliveryFeePkr?: number;
  totalPkr: number;
  paidPkr?: number;
  remainingBalancePkr?: number;
  riderId?: string | null;
  riderName?: string | null;
  riderPhone?: string | null;
  codCollectionStatus?: string | null;
  codCollectedByRiderPkr?: number | null;
  bumpedIncomplete?: boolean;
  bumpReason?: string | null;
  notes?: string | null;
  createdBy?: string | null;
  updatedBy?: string | null;
  createdAt?: string | { toDate?: () => Date } | null;
  updatedAt?: string | { toDate?: () => Date } | null;
}

export interface DeviceSyncDoc {
  id: string;
  deviceId: string;
  appRole: 'counter' | 'waiter' | 'rider' | 'admin';
  userId?: string | null;
  userEmail?: string | null;
  userName?: string | null;
  isOnline: boolean;
  pendingOpsCount?: number | null;
  lastSyncedAt?: string | { toDate?: () => Date } | null;
  lastSeenAt?: string | { toDate?: () => Date } | null;
  appVersion?: string | null;
}

export interface FloorDoc {
  id: string;
  name: string;
  sortOrder: number;
  active: boolean;
}

export interface TableDoc {
  id: string;
  floorId: string;
  number: string;
  seats: number;
  status: 'free' | 'occupied' | 'reserved';
  activeOrderId?: string | null;
  guestCount?: number | null;
  serverName?: string | null;
  updatedAt?: string | { toDate?: () => Date } | null;
}

export interface PrintJobDoc {
  id: string;
  orderId: string;
  orderNumber?: string | null;
  jobType: 'customer_receipt' | 'kitchen_ticket' | 'kitchen_addon_ticket' | 'duplicate_receipt';
  paperWidth: '58mm' | '80mm';
  status: 'queued' | 'sent' | 'sent_to_rawbt' | 'printed' | 'failed';
  channel?: string | null;
  printerTarget?: string | null;
  requestedByRole?: string | null;
  requestedByName?: string | null;
  lastError?: string | null;
  createdAt?: string | { toDate?: () => Date } | null;
  updatedAt?: string | { toDate?: () => Date } | null;
}

export interface HeldSaleDoc {
  id: string;
  label: string;
  orderType: OrderType;
  items: OrderItem[];
  subtotalPkr: number;
  createdAt?: string | { toDate?: () => Date } | null;
}

export type StaffRole =
  | 'owner'
  | 'manager'
  | 'cashier'
  | 'counter'
  | 'waiter'
  | 'kitchen'
  | 'accountant'
  | 'rider';

export interface AuthorizedEmailDoc {
  id: string;
  email: string;
  name: string;
  role: StaffRole;
  status: 'active' | 'suspended' | 'revoked';
  active: boolean;
  uid?: string | null;
  photoUrl?: string | null;
  notes?: string | null;
  createdBy: string;
  createdAt?: string | { toDate?: () => Date } | null;
  updatedAt?: string | { toDate?: () => Date } | null;
  lastLoginAt?: string | { toDate?: () => Date } | null;
  lastActivityAt?: string | { toDate?: () => Date } | null;
}

export interface WaiterDoc {
  id: string;
  uid?: string | null;
  email?: string | null;
  name: string;
  phone?: string | null;
  status: 'pending' | 'approved' | 'suspended';
  approvedBy?: string | null;
  approvedAt?: string | { toDate?: () => Date } | null;
  lastSeenAt?: string | { toDate?: () => Date } | null;
  createdAt?: string | { toDate?: () => Date } | null;
  updatedAt?: string | { toDate?: () => Date } | null;
}

export interface RiderDoc {
  id: string;
  uid?: string | null;
  email?: string | null;
  name: string;
  phone?: string | null;
  status: 'pending' | 'approved' | 'suspended';
  isOnline: boolean;
  vehicleType?: string | null;
  plateNumber?: string | null;
  activeOrderId?: string | null;
  totalDeliveries?: number | null;
  lastSeenAt?: string | { toDate?: () => Date } | null;
  updatedAt?: string | { toDate?: () => Date } | null;
}

export interface RiderAssignmentDoc {
  id: string;
  orderId: string;
  orderNumber?: string | null;
  riderId: string;
  riderName?: string | null;
  riderPhone?: string | null;
  customerName?: string | null;
  customerPhone?: string | null;
  deliveryAddress?: string | null;
  status:
    | 'assigned'
    | 'accepted'
    | 'arrived_restaurant'
    | 'picked_up'
    | 'arrived_customer'
    | 'delivered'
    | 'failed'
    | 'declined'
    | 'cancelled';
  paymentMethod?: string | null;
  paymentStatus?: string | null;
  totalPkr?: number | null;
  collectedCashPkr?: number | null;
  cashConfirmedPkr?: number | null;
  cashHandoverStatus?:
    | 'not_applicable'
    | 'pending_collection'
    | 'with_rider'
    | 'submitted_by_rider'
    | 'received_at_counter'
    | 'disputed'
    | null;
  cashReceivedByAdmin?: string | null;
  updatedAt?: string | { toDate?: () => Date } | null;
}

export interface RiderSosDoc {
  id: string;
  riderId: string;
  riderName?: string | null;
  riderPhone?: string | null;
  orderId?: string | null;
  reason: string;
  message?: string | null;
  status: 'open' | 'acknowledged' | 'resolved';
  createdAt?: string | { toDate?: () => Date } | null;
}

export interface CustomerDoc {
  id: string;
  phone: string;
  name: string;
  address?: string;
  addressLabel?: 'Home' | 'Office' | 'Other';
  source?: 'customer_web' | 'pos' | 'admin';
  websiteLoggedIn?: boolean;
  totalOrders?: number;
  khataBalancePkr?: number;
  creditLimitPkr?: number | null;
  totalCreditGivenPkr?: number | null;
  totalRepaidPkr?: number | null;
  creditStatus?: 'good' | 'near_limit' | 'over_limit' | 'suspended' | null;
  lastOrderAt?: string | null;
  updatedAt?: string | null;
}

export interface KhataTxDoc {
  id: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  type: 'credit_charge' | 'repayment' | 'adjustment' | 'reversal';
  amountPkr: number;
  balanceAfterPkr: number;
  orderNumber?: string | null;
  referenceNote?: string | null;
  createdBy: string;
  createdAt?: string | { toDate?: () => Date } | null;
}

export interface MenuCategoryDoc {
  id: string;
  name: string;
  urduName?: string;
  primaryCategory?: string | null;
  sortOrder: number;
  active: boolean;
}

export interface MenuItemDoc {
  id: string;
  categoryId: string;
  categoryName?: string;
  name: string;
  urduName?: string;
  pricePkr: number;
  costPricePkr?: number;
  available: boolean;
  department?: string;
  primaryCategory?: string | null;
  prepStation?: string;
  orderCount?: number;
}

export interface InventoryItemDoc {
  id: string;
  name: string;
  unit: string;
  currentStock: number;
  minStock?: number;
  costPerUnitPkr?: number;
  category?: string;
  updatedAt?: string | { toDate?: () => Date } | null;
}

export interface ExpenseDoc {
  id: string;
  category: string;
  title: string;
  amountPkr: number;
  dateKey: string;
  paymentMethod?: string;
  notes?: string;
  createdBy?: string;
  createdAt?: string | { toDate?: () => Date } | null;
}

export interface CashSessionDoc {
  id: string;
  status?: 'open' | 'closed';
  openedBy?: string;
  closedBy?: string;
  openingCashPkr?: number;
  closingCashPkr?: number;
  expectedCashPkr?: number;
  openedAt?: string | { toDate?: () => Date } | null;
  closedAt?: string | { toDate?: () => Date } | null;
}

export interface StaffDoc {
  id: string;
  name: string;
  role?: string;
  phone?: string;
  salaryPkr?: number;
  active?: boolean;
  shift?: string;
}

export interface AttendanceDoc {
  id: string;
  staffId?: string;
  staffName?: string;
  dateKey?: string;
  status?: 'present' | 'absent' | 'late' | 'leave';
  checkIn?: string;
  checkOut?: string;
}

export interface PermissionAuditLogDoc {
  id: string;
  action: string;
  targetEmail: string;
  targetName?: string | null;
  previousRole?: string | null;
  newRole?: string | null;
  previousStatus?: string | null;
  newStatus?: string | null;
  reason?: string | null;
  actorEmail: string;
  createdAt?: string | { toDate?: () => Date } | null;
}

export interface RestaurantSettingsDoc {
  id: string;
  name: string;
  urduName?: string;
  descriptor?: string;
  phone?: string;
  officialWhatsApp?: string;
  address?: string;
  openingHours?: string;
  deliveryAreas?: string;
  easypaisaNumber?: string;
  easypaisaTitle?: string;
  jazzcashNumber?: string;
  jazzcashTitle?: string;
  taxPercent?: number;
  defaultDeliveryFeePkr?: number;
  prepTargetMinutes?: number;
  dailyClosingTime?: string;
  openingCashPkr?: number;
  lastDayClosedAt?: string;
  customerWebUrl?: string;
}

export interface EcosystemData {
  settings: RestaurantSettingsDoc;
  orders: OrderDoc[];
  devices: DeviceSyncDoc[];
  floors: FloorDoc[];
  tables: TableDoc[];
  printJobs: PrintJobDoc[];
  heldSales: HeldSaleDoc[];
  authorizedEmails: AuthorizedEmailDoc[];
  waiters: WaiterDoc[];
  riders: RiderDoc[];
  riderAssignments: RiderAssignmentDoc[];
  riderSOS: RiderSosDoc[];
  customers: CustomerDoc[];
  khataTransactions: KhataTxDoc[];
  menuCategories: MenuCategoryDoc[];
  menuItems: MenuItemDoc[];
  inventoryItems: InventoryItemDoc[];
  expenses: ExpenseDoc[];
  cashSessions: CashSessionDoc[];
  staff: StaffDoc[];
  attendance: AttendanceDoc[];
  permissionLogs: PermissionAuditLogDoc[];
}
