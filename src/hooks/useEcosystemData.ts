import { useCallback, useEffect, useState } from 'react';
import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  updateDoc,
  type Unsubscribe,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import {
  db,
  handleFirestoreError,
  OperationType,
  OWNER_EMAILS,
} from '../firebase/client';
import type {
  AuthorizedEmailDoc,
  CashSessionDoc,
  CustomerDoc,
  DeviceSyncDoc,
  EcosystemData,
  ExpenseDoc,
  FloorDoc,
  HeldSaleDoc,
  InventoryItemDoc,
  KhataTxDoc,
  MenuCategoryDoc,
  MenuItemDoc,
  OrderDoc,
  OrderStatus,
  PermissionAuditLogDoc,
  PrintJobDoc,
  RestaurantSettingsDoc,
  RiderAssignmentDoc,
  RiderDoc,
  RiderSosDoc,
  StaffDoc,
  StaffRole,
  TableDoc,
  WaiterDoc,
  AttendanceDoc,
} from '../types/restaurant';
import { createDemoEcosystemData } from '../data/demoData';
import { isValidEmailAddress, normalizeEmail } from '../utils/monitoring';

const EMPTY_SETTINGS: RestaurantSettingsDoc = {
  id: 'default',
  name: 'Dera Shanwari Restaurant',
  urduName: 'دیرہ شنواری ریسٹورنٹ',
  dailyClosingTime: '12:00',
  defaultDeliveryFeePkr: 150,
  prepTargetMinutes: 25,
};

function createEmptyData(): EcosystemData {
  return {
    settings: EMPTY_SETTINGS,
    orders: [],
    devices: [],
    floors: [],
    tables: [],
    printJobs: [],
    heldSales: [],
    authorizedEmails: [],
    waiters: [],
    riders: [],
    riderAssignments: [],
    riderSOS: [],
    customers: [],
    khataTransactions: [],
    menuCategories: [],
    menuItems: [],
    inventoryItems: [],
    expenses: [],
    cashSessions: [],
    staff: [],
    attendance: [],
    permissionLogs: [],
  };
}

export interface ToastNotice {
  id: string;
  tone: 'success' | 'error' | 'info';
  message: string;
}

export function useEcosystemData(user: User | null, isDemoMode: boolean) {
  const [data, setData] = useState<EcosystemData>(() =>
    isDemoMode ? createDemoEcosystemData() : createEmptyData(),
  );
  const [loading, setLoading] = useState<boolean>(!isDemoMode);
  const [accessStatus, setAccessStatus] = useState<'checking' | 'authorized' | 'denied'>(
    isDemoMode ? 'authorized' : 'checking',
  );
  const [syncError, setSyncError] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastNotice | null>(null);

  const notify = useCallback((tone: ToastNotice['tone'], message: string) => {
    setToast({ id: `${Date.now()}`, tone, message });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  // Verify admin authorization and attach bounded live Firestore listeners
  useEffect(() => {
    if (isDemoMode) {
      setData(createDemoEcosystemData());
      setAccessStatus('authorized');
      setLoading(false);
      setSyncError(null);
      return;
    }

    if (!user) {
      setData(createEmptyData());
      setAccessStatus('checking');
      setLoading(false);
      return;
    }

    let cancelled = false;
    const unsubs: Unsubscribe[] = [];

    async function verifyAndSubscribe(activeUser: User) {
      setLoading(true);
      setSyncError(null);
      setAccessStatus('checking');

      const emailLower = normalizeEmail(activeUser.email || '');
      let allowed = Boolean(activeUser.emailVerified && OWNER_EMAILS.has(emailLower));

      if (!allowed && emailLower && activeUser.emailVerified) {
        try {
          const authEmailSnap = await getDoc(doc(db, 'authorizedEmails', emailLower));
          if (authEmailSnap.exists()) {
            const d = authEmailSnap.data() as Partial<AuthorizedEmailDoc>;
            if (
              d.active === true &&
              d.status === 'active' &&
              ['owner', 'manager', 'accountant', 'cashier', 'kitchen'].includes(String(d.role || ''))
            ) {
              allowed = true;
            }
          }
        } catch (err) {
          handleFirestoreError(err, OperationType.GET, `authorizedEmails/${emailLower}`);
        }
      }

      if (!allowed) {
        try {
          const adminSnap = await getDoc(doc(db, 'admins', activeUser.uid));
          if (adminSnap.exists()) {
            const d = adminSnap.data() as { active?: boolean; role?: string };
            if (d.active === true && d.role !== 'counter') {
              allowed = true;
            }
          }
        } catch (err) {
          handleFirestoreError(err, OperationType.GET, `admins/${activeUser.uid}`);
        }
      }

      if (cancelled) return;

      if (!allowed) {
        setAccessStatus('denied');
        setLoading(false);
        return;
      }

      setAccessStatus('authorized');

      // Register admin device heartbeat so connected ecosystem knows Admin is live
      const adminDeviceId = `admin_web_${activeUser.uid.slice(0, 12)}`;
      const nowIso = new Date().toISOString();
      setDoc(
        doc(db, 'deviceSyncState', adminDeviceId),
        {
          id: adminDeviceId,
          deviceId: adminDeviceId,
          appRole: 'admin',
          userId: activeUser.uid,
          userEmail: emailLower,
          userName: activeUser.displayName || 'Admin Console',
          isOnline: true,
          pendingOpsCount: 0,
          lastSeenAt: nowIso,
          lastSyncedAt: nowIso,
          appVersion: '3.0.0',
        },
        { merge: true },
      ).catch((err) => {
        handleFirestoreError(err, OperationType.WRITE, `deviceSyncState/${adminDeviceId}`);
      });

      const listenColl = <T extends { id: string }>(
        path: string,
        key: keyof Omit<EcosystemData, 'settings'>,
        maxDocs: number,
        orderField?: string,
      ) => {
        const ref = collection(db, path);
        const q = orderField
          ? query(ref, orderBy(orderField, 'desc'), limit(maxDocs))
          : query(ref, limit(maxDocs));
        const unsub = onSnapshot(
          q,
          (snap) => {
            const rows = snap.docs.map((d) => ({
              ...(d.data() as Omit<T, 'id'>),
              id: d.id,
            })) as T[];
            setData((prev) => ({ ...prev, [key]: rows }));
            if (path === 'orders') setLoading(false);
          },
          (err) => {
            handleFirestoreError(err, OperationType.LIST, path);
            if (path === 'orders') {
              setSyncError(err.message);
              setLoading(false);
            }
          },
        );
        unsubs.push(unsub);
      };

      // Restaurant settings document
      unsubs.push(
        onSnapshot(
          doc(db, 'restaurantSettings', 'default'),
          (snap) => {
            if (snap.exists()) {
              setData((prev) => ({
                ...prev,
                settings: { ...EMPTY_SETTINGS, ...(snap.data() as RestaurantSettingsDoc), id: 'default' },
              }));
            }
          },
          (err) => handleFirestoreError(err, OperationType.GET, 'restaurantSettings/default'),
        ),
      );

      // Bounded live listeners across all connected ecosystem collections
      listenColl<OrderDoc>('orders', 'orders', 250, 'createdAt');
      listenColl<DeviceSyncDoc>('deviceSyncState', 'devices', 60);
      listenColl<FloorDoc>('floors', 'floors', 20);
      listenColl<TableDoc>('tables', 'tables', 100);
      listenColl<PrintJobDoc>('printJobs', 'printJobs', 80, 'createdAt');
      listenColl<HeldSaleDoc>('heldSales', 'heldSales', 40);
      listenColl<AuthorizedEmailDoc>('authorizedEmails', 'authorizedEmails', 120);
      listenColl<WaiterDoc>('waiters', 'waiters', 80);
      listenColl<RiderDoc>('riders', 'riders', 80);
      listenColl<RiderAssignmentDoc>('riderAssignments', 'riderAssignments', 120, 'updatedAt');
      listenColl<RiderSosDoc>('riderSOS', 'riderSOS', 30);
      listenColl<CustomerDoc>('customers', 'customers', 180);
      listenColl<KhataTxDoc>('khataTransactions', 'khataTransactions', 100, 'createdAt');
      listenColl<MenuCategoryDoc>('menuCategories', 'menuCategories', 60);
      listenColl<MenuItemDoc>('menuItems', 'menuItems', 250);
      listenColl<InventoryItemDoc>('inventoryItems', 'inventoryItems', 120);
      listenColl<ExpenseDoc>('expenses', 'expenses', 120, 'createdAt');
      listenColl<CashSessionDoc>('cashSessions', 'cashSessions', 30);
      listenColl<StaffDoc>('staff', 'staff', 80);
      listenColl<AttendanceDoc>('attendance', 'attendance', 120);
      listenColl<PermissionAuditLogDoc>('permissionAuditLogs', 'permissionLogs', 60, 'createdAt');
    }

    verifyAndSubscribe(user);

    return () => {
      cancelled = true;
      for (const u of unsubs) u();
    };
  }, [user, isDemoMode]);

  const actorEmail = user?.email || 'derashanwariresturantfastfood@gmail.com';

  // --- Operational Actions (Work seamlessly in Live Firestore AND Demo Mode) ---

  const verifyOrderPayment = useCallback(
    async (order: OrderDoc, decision: 'verified' | 'rejected', rejectReason = '') => {
      const nowIso = new Date().toISOString();
      const nextPatch: Partial<OrderDoc> =
        decision === 'verified'
          ? {
              paymentVerificationStatus: 'verified',
              paymentStatus: 'paid',
              paymentState: 'ONLINE_PAID_VERIFIED',
              paidPkr: order.totalPkr,
              remainingBalancePkr: 0,
              status: order.status === 'pending' ? 'accepted' : order.status,
              updatedBy: actorEmail,
              updatedAt: nowIso,
            }
          : {
              paymentVerificationStatus: 'rejected',
              paymentStatus: 'unpaid',
              paymentState: 'PAYMENT_ISSUE',
              paymentRejectedReason: rejectReason.trim() || 'TRX ID could not be verified',
              updatedBy: actorEmail,
              updatedAt: nowIso,
            };

      if (isDemoMode) {
        setData((prev) => ({
          ...prev,
          orders: prev.orders.map((o) => (o.id === order.id ? { ...o, ...nextPatch } : o)),
        }));
        notify(
          decision === 'verified' ? 'success' : 'info',
          decision === 'verified'
            ? `Payment verified for ${order.orderNumber}`
            : `Payment rejected for ${order.orderNumber}`,
        );
        return;
      }

      try {
        await updateDoc(doc(db, 'orders', order.id), nextPatch);
        await setDoc(
          doc(db, 'publicOrderTracking', order.id),
          {
            id: order.id,
            orderNumber: order.orderNumber,
            orderType: order.orderType,
            status: nextPatch.status || order.status,
            paymentMethod: order.paymentMethod || 'Online',
            paymentStatus: nextPatch.paymentStatus || order.paymentStatus || 'unpaid',
            paymentVerificationStatus: nextPatch.paymentVerificationStatus,
            paymentRejectedReason: nextPatch.paymentRejectedReason || '',
            paidPkr: nextPatch.paidPkr ?? order.paidPkr ?? 0,
            remainingBalancePkr: nextPatch.remainingBalancePkr ?? order.totalPkr,
            totalPkr: order.totalPkr,
            updatedAt: nowIso,
          },
          { merge: true },
        );
        notify(
          decision === 'verified' ? 'success' : 'info',
          decision === 'verified'
            ? `Payment approved for ${order.orderNumber}`
            : `Payment marked rejected for ${order.orderNumber}`,
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `orders/${order.id}`);
        notify('error', 'Failed to update payment verification.');
      }
    },
    [actorEmail, isDemoMode, notify],
  );

  const updateOrderStatus = useCallback(
    async (order: OrderDoc, nextStatus: OrderStatus) => {
      const nowIso = new Date().toISOString();
      const patch: Partial<OrderDoc> = {
        status: nextStatus,
        updatedBy: actorEmail,
        updatedAt: nowIso,
      };
      if (isDemoMode) {
        setData((prev) => ({
          ...prev,
          orders: prev.orders.map((o) => (o.id === order.id ? { ...o, ...patch } : o)),
        }));
        notify('success', `Order ${order.orderNumber} marked ${nextStatus}`);
        return;
      }
      try {
        await updateDoc(doc(db, 'orders', order.id), patch);
        await setDoc(
          doc(db, 'publicOrderTracking', order.id),
          {
            id: order.id,
            orderNumber: order.orderNumber,
            orderType: order.orderType,
            status: nextStatus,
            paymentMethod: order.paymentMethod || 'Cash',
            paymentStatus: order.paymentStatus || 'unpaid',
            totalPkr: order.totalPkr,
            updatedAt: nowIso,
          },
          { merge: true },
        );
        notify('success', `Order ${order.orderNumber} updated to ${nextStatus}`);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `orders/${order.id}`);
        notify('error', 'Could not update order status.');
      }
    },
    [actorEmail, isDemoMode, notify],
  );

  const retryPrintJob = useCallback(
    async (job: PrintJobDoc) => {
      const nowIso = new Date().toISOString();
      if (isDemoMode) {
        setData((prev) => ({
          ...prev,
          printJobs: prev.printJobs.map((p) =>
            p.id === job.id ? { ...p, status: 'queued', lastError: null, updatedAt: nowIso } : p,
          ),
        }));
        notify('success', `Re-queued print job for ${job.orderNumber || job.orderId}`);
        return;
      }
      try {
        await updateDoc(doc(db, 'printJobs', job.id), {
          status: 'queued',
          lastError: null,
          updatedAt: nowIso,
        });
        notify('success', `Print job re-queued for ${job.orderNumber || job.orderId}`);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `printJobs/${job.id}`);
        notify('error', 'Could not retry print job.');
      }
    },
    [isDemoMode, notify],
  );

  const updateWaiterStatus = useCallback(
    async (waiter: WaiterDoc, status: 'approved' | 'suspended') => {
      const nowIso = new Date().toISOString();
      const patch: Partial<WaiterDoc> = {
        status,
        approvedBy: status === 'approved' ? actorEmail : waiter.approvedBy || null,
        approvedAt: status === 'approved' ? nowIso : waiter.approvedAt || null,
        updatedAt: nowIso,
      };
      if (isDemoMode) {
        setData((prev) => ({
          ...prev,
          waiters: prev.waiters.map((w) => (w.id === waiter.id ? { ...w, ...patch } : w)),
        }));
        notify('success', `${waiter.name} marked ${status}`);
        return;
      }
      try {
        await updateDoc(doc(db, 'waiters', waiter.id), patch);
        notify('success', `Waiter ${waiter.name} is now ${status}`);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `waiters/${waiter.id}`);
        notify('error', 'Failed to update waiter status.');
      }
    },
    [actorEmail, isDemoMode, notify],
  );

  const updateRiderStatus = useCallback(
    async (rider: RiderDoc, status: 'approved' | 'suspended') => {
      const nowIso = new Date().toISOString();
      if (isDemoMode) {
        setData((prev) => ({
          ...prev,
          riders: prev.riders.map((r) =>
            r.id === rider.id ? { ...r, status, isOnline: status === 'approved' ? r.isOnline : false, updatedAt: nowIso } : r,
          ),
        }));
        notify('success', `Rider ${rider.name} marked ${status}`);
        return;
      }
      try {
        await updateDoc(doc(db, 'riders', rider.id), {
          status,
          isOnline: status === 'approved' ? rider.isOnline : false,
          updatedAt: nowIso,
        });
        notify('success', `Rider ${rider.name} updated to ${status}`);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `riders/${rider.id}`);
        notify('error', 'Failed to update rider status.');
      }
    },
    [isDemoMode, notify],
  );

  const confirmCodHandover = useCallback(
    async (assignment: RiderAssignmentDoc) => {
      const nowIso = new Date().toISOString();
      const confirmedPkr = Number(assignment.collectedCashPkr ?? assignment.totalPkr) || 0;
      if (isDemoMode) {
        setData((prev) => ({
          ...prev,
          riderAssignments: prev.riderAssignments.map((a) =>
            a.id === assignment.id
              ? {
                  ...a,
                  cashHandoverStatus: 'received_at_counter',
                  cashConfirmedPkr: confirmedPkr,
                  cashReceivedByAdmin: actorEmail,
                  updatedAt: nowIso,
                }
              : a,
          ),
          orders: prev.orders.map((o) =>
            o.id === assignment.orderId
              ? {
                  ...o,
                  status: 'completed',
                  paymentStatus: 'paid',
                  paidPkr: confirmedPkr,
                  codCollectionStatus: 'received_at_counter',
                  updatedAt: nowIso,
                }
              : o,
          ),
        }));
        notify('success', `COD Rs ${confirmedPkr.toLocaleString('en-PK')} confirmed for ${assignment.orderNumber}`);
        return;
      }
      try {
        await updateDoc(doc(db, 'riderAssignments', assignment.id), {
          cashHandoverStatus: 'received_at_counter',
          cashConfirmedPkr: confirmedPkr,
          cashReceivedAtCounterAt: nowIso,
          cashReceivedByAdmin: actorEmail,
          updatedAt: nowIso,
        });
        await updateDoc(doc(db, 'orders', assignment.orderId), {
          status: 'completed',
          paymentStatus: 'paid',
          paidPkr: confirmedPkr,
          codCollectionStatus: 'received_at_counter',
          paymentState: 'COD_HANDED_TO_COUNTER',
          updatedBy: actorEmail,
          updatedAt: nowIso,
        });
        notify('success', `COD cash confirmed for ${assignment.orderNumber || assignment.orderId}`);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `riderAssignments/${assignment.id}`);
        notify('error', 'Failed to confirm COD handover.');
      }
    },
    [actorEmail, isDemoMode, notify],
  );

  const resolveSos = useCallback(
    async (sos: RiderSosDoc) => {
      const nowIso = new Date().toISOString();
      if (isDemoMode) {
        setData((prev) => ({
          ...prev,
          riderSOS: prev.riderSOS.map((s) => (s.id === sos.id ? { ...s, status: 'resolved' } : s)),
        }));
        notify('success', `Resolved SOS alert from ${sos.riderName || sos.riderId}`);
        return;
      }
      try {
        await updateDoc(doc(db, 'riderSOS', sos.id), {
          status: 'resolved',
          resolvedBy: actorEmail,
          resolvedReason: 'Handled by Admin Monitor',
          updatedAt: nowIso,
        });
        notify('success', 'SOS alert resolved.');
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `riderSOS/${sos.id}`);
        notify('error', 'Failed to resolve SOS alert.');
      }
    },
    [actorEmail, isDemoMode, notify],
  );

  const grantStaffAccess = useCallback(
    async (input: { email: string; name: string; role: StaffRole; notes?: string }) => {
      const emailKey = normalizeEmail(input.email);
      const cleanName = input.name.trim();
      if (!isValidEmailAddress(emailKey) || cleanName.length < 2) {
        notify('error', 'Enter a valid email address and staff name.');
        return false;
      }
      const nowIso = new Date().toISOString();
      const record: AuthorizedEmailDoc = {
        id: emailKey,
        email: emailKey,
        name: cleanName.slice(0, 120),
        role: input.role,
        status: 'active',
        active: true,
        notes: (input.notes || '').trim().slice(0, 300),
        createdBy: actorEmail,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      const logId = `perm_${Date.now()}`;
      const logRecord: PermissionAuditLogDoc = {
        id: logId,
        action: 'grant',
        targetEmail: emailKey,
        targetName: record.name,
        newRole: record.role,
        newStatus: 'active',
        actorEmail,
        createdAt: nowIso,
      };

      if (isDemoMode) {
        setData((prev) => ({
          ...prev,
          authorizedEmails: [
            record,
            ...prev.authorizedEmails.filter((a) => normalizeEmail(a.email) !== emailKey),
          ],
          permissionLogs: [logRecord, ...prev.permissionLogs],
        }));
        notify('success', `Access granted to ${record.name} (${record.role})`);
        return true;
      }

      try {
        await setDoc(doc(db, 'authorizedEmails', emailKey), record, { merge: true });
        await setDoc(doc(db, 'permissionAuditLogs', logId), logRecord);
        notify('success', `Staff access saved for ${emailKey}`);
        return true;
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `authorizedEmails/${emailKey}`);
        notify('error', 'Failed to grant staff access.');
        return false;
      }
    },
    [actorEmail, isDemoMode, notify],
  );

  const toggleStaffAccount = useCallback(
    async (account: AuthorizedEmailDoc) => {
      const nextActive = !account.active;
      const nextStatus = nextActive ? 'active' : 'suspended';
      const nowIso = new Date().toISOString();
      const logId = `perm_${Date.now()}`;
      const logRecord: PermissionAuditLogDoc = {
        id: logId,
        action: nextActive ? 'activate' : 'suspend',
        targetEmail: account.email,
        targetName: account.name,
        previousStatus: account.status,
        newStatus: nextStatus,
        actorEmail,
        createdAt: nowIso,
      };

      if (isDemoMode) {
        setData((prev) => ({
          ...prev,
          authorizedEmails: prev.authorizedEmails.map((a) =>
            a.id === account.id ? { ...a, active: nextActive, status: nextStatus, updatedAt: nowIso } : a,
          ),
          permissionLogs: [logRecord, ...prev.permissionLogs],
        }));
        notify('info', `${account.name} is now ${nextStatus}`);
        return;
      }

      try {
        await updateDoc(doc(db, 'authorizedEmails', account.id), {
          active: nextActive,
          status: nextStatus,
          updatedAt: nowIso,
        });
        await setDoc(doc(db, 'permissionAuditLogs', logId), logRecord);
        notify('success', `${account.name} updated to ${nextStatus}`);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `authorizedEmails/${account.id}`);
        notify('error', 'Failed to update staff account status.');
      }
    },
    [actorEmail, isDemoMode, notify],
  );

  const toggleMenuAvailability = useCallback(
    async (item: MenuItemDoc) => {
      const nextAvailable = !item.available;
      const nowIso = new Date().toISOString();
      if (isDemoMode) {
        setData((prev) => ({
          ...prev,
          menuItems: prev.menuItems.map((m) =>
            m.id === item.id ? { ...m, available: nextAvailable } : m,
          ),
        }));
        notify('success', `${item.name}: ${nextAvailable ? 'Available' : 'Out of stock'}`);
        return;
      }
      try {
        await updateDoc(doc(db, 'menuItems', item.id), {
          available: nextAvailable,
          updatedAt: nowIso,
        });
        notify('success', `${item.name} synced across all apps (${nextAvailable ? 'Available' : 'Sold Out'})`);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `menuItems/${item.id}`);
        notify('error', 'Failed to update menu availability.');
      }
    },
    [isDemoMode, notify],
  );

  const adjustInventoryStock = useCallback(
    async (item: InventoryItemDoc, delta: number) => {
      const nextStock = Math.max(0, Number(item.currentStock) + delta);
      const nowIso = new Date().toISOString();
      if (isDemoMode) {
        setData((prev) => ({
          ...prev,
          inventoryItems: prev.inventoryItems.map((inv) =>
            inv.id === item.id ? { ...inv, currentStock: nextStock, updatedAt: nowIso } : inv,
          ),
        }));
        notify('success', `${item.name} stock updated to ${nextStock} ${item.unit}`);
        return;
      }
      try {
        await updateDoc(doc(db, 'inventoryItems', item.id), {
          currentStock: nextStock,
          updatedAt: nowIso,
        });
        notify('success', `${item.name} updated to ${nextStock} ${item.unit}`);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `inventoryItems/${item.id}`);
        notify('error', 'Failed to update inventory stock.');
      }
    },
    [isDemoMode, notify],
  );

  const addExpense = useCallback(
    async (input: { title: string; category: string; amountPkr: number; notes?: string }) => {
      const cleanTitle = input.title.trim();
      const amount = Number(input.amountPkr);
      if (!cleanTitle || !Number.isFinite(amount) || amount <= 0) {
        notify('error', 'Enter an expense title and a positive PKR amount.');
        return false;
      }
      const nowIso = new Date().toISOString();
      const id = `exp_${Date.now()}`;
      const record: ExpenseDoc = {
        id,
        title: cleanTitle.slice(0, 160),
        category: input.category.trim().slice(0, 80) || 'Operations',
        amountPkr: Math.round(amount),
        dateKey: nowIso.slice(0, 10),
        paymentMethod: 'Cash',
        notes: (input.notes || '').trim().slice(0, 300),
        createdBy: actorEmail,
        createdAt: nowIso,
      };
      if (isDemoMode) {
        setData((prev) => ({ ...prev, expenses: [record, ...prev.expenses] }));
        notify('success', `Logged expense: ${record.title}`);
        return true;
      }
      try {
        await setDoc(doc(db, 'expenses', id), record);
        notify('success', `Expense recorded: Rs ${record.amountPkr.toLocaleString('en-PK')}`);
        return true;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `expenses/${id}`);
        notify('error', 'Failed to record expense.');
        return false;
      }
    },
    [actorEmail, isDemoMode, notify],
  );

  const saveSettings = useCallback(
    async (patch: Partial<RestaurantSettingsDoc>) => {
      const merged: RestaurantSettingsDoc = {
        ...data.settings,
        ...patch,
        id: 'default',
        name: (patch.name ?? data.settings.name).trim() || 'Dera Shanwari Restaurant',
      };
      if (isDemoMode) {
        setData((prev) => ({ ...prev, settings: merged }));
        notify('success', 'Restaurant settings updated.');
        return true;
      }
      try {
        await setDoc(doc(db, 'restaurantSettings', 'default'), merged, { merge: true });
        notify('success', 'Settings synced to all connected apps.');
        return true;
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, 'restaurantSettings/default');
        notify('error', 'Failed to save restaurant settings.');
        return false;
      }
    },
    [data.settings, isDemoMode, notify],
  );

  return {
    data,
    loading,
    accessStatus,
    syncError,
    toast,
    dismissToast: () => setToast(null),
    actions: {
      verifyOrderPayment,
      updateOrderStatus,
      retryPrintJob,
      updateWaiterStatus,
      updateRiderStatus,
      confirmCodHandover,
      resolveSos,
      grantStaffAccess,
      toggleStaffAccount,
      toggleMenuAvailability,
      adjustInventoryStock,
      addExpense,
      saveSettings,
    },
  };
}
