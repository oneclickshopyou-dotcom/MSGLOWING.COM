import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  User,
} from 'firebase/auth';
import {
  collection,
  limit,
  onSnapshot,
  orderBy,
  query,
} from 'firebase/firestore';
import {
  LayoutDashboard,
  ClipboardList,
  Plus,
  FileSpreadsheet,
  ShoppingBag,
  Truck,
  Users,
  ShieldCheck,
  Settings,
  LogOut,
  ArrowLeft,
  Search,
  Camera,
  CheckCircle2,
  RefreshCw,
  Bell,
  BellRing,
  Tag,
  Copy,
  MessageCircle,
  X,
  Menu,
} from 'lucide-react';

import { auth, db, googleProvider } from '../../lib/firebase';
import {
  ActivityLog,
  BOOTSTRAP_ADMIN_EMAIL,
  Courier,
  Customer,
  DEFAULT_OPERATIONS_SETTINGS,
  DEFAULT_STOREFRONT_SETTINGS,
  OperationsSettings,
  ORDER_STATUS_META,
  Order,
  OrderStatus,
  Product,
  StaffRole,
  StorefrontSettings,
  WaybillRange,
} from '../../types';
import {
  bulkTransitionOrders,
  fetchActivityLogs,
  fetchAllProducts,
  fetchAllStaffRoles,
  fetchCouriers,
  fetchCustomers,
  fetchMyStaffRole,
  fetchOperationsSettings,
  fetchOrderCounter,
  fetchProductCosts,
  fetchStorefrontSettings,
  fetchWaybillRanges,
} from '../../lib/firestoreService';
import { extractFriendlyErrorMessage, handleFirestoreError, OperationType } from '../../lib/firestoreErrors';
import {
  buildWhatsAppUrl,
  extractItemColor,
  fillWhatsAppTemplate,
  formatDateTime,
  formatRs,
  getColorSwatchHex,
  timestampToMillis,
} from '../../utils/formatters';
import {
  registerNotificationSW,
  requestOrderNotificationPermission,
  sendTestOrderNotification,
  triggerOrderNotification,
  unlockOrderAudio,
} from '../../utils/notifications';
import { OrderFormModal } from './OrderFormModal';
import { OrderDetailPanel } from './OrderDetailPanel';
import { CourierExportView } from './CourierExportView';
import { ProductsManager } from './ProductsManager';
import { SettingsAndTeamView } from './SettingsAndTeamView';
import { BatchWaybillModal } from './BatchWaybillModal';
import { BarcodeScannerModal } from '../BarcodeScannerModal';
import { PWAInstallButton } from '../PWAInstallButton';

const BRAND_LOGO = './assets/aistudio/icon_c6e90e2b.png';
const DEVELOPER_NAME = 'Prabhahth Sudarsha';
const DEVELOPER_PHONE_DISPLAY = '071 3422529';
const DEVELOPER_PHONE_RAW = '0713422529';

type AdminTab =
  | 'dashboard'
  | 'orders'
  | 'export'
  | 'products'
  | 'couriers'
  | 'customers'
  | 'team'
  | 'settings';

interface AdminPortalProps {
  onBackToStore: () => void;
  onStoreDataChanged: () => void;
  onNotify: (text: string, tone: 'success' | 'error' | 'info') => void;
}

export function AdminPortal({
  onBackToStore,
  onStoreDataChanged,
  onNotify,
}: AdminPortalProps) {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [role, setRole] = useState<'admin' | 'staff' | 'none'>('none');
  const [checkingRole, setCheckingRole] = useState(false);

  const [tab, setTab] = useState<AdminTab>('dashboard');
  const [exportSubMode, setExportSubMode] = useState<'excel' | 'whatsapp' | 'sms'>('excel');
  const [packingScope, setPackingScope] = useState<'pending' | 'new_and_pending' | 'ready'>('pending');
  const [orders, setOrders] = useState<Order[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [productCosts, setProductCosts] = useState<Record<string, number>>({});
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [couriers, setCouriers] = useState<Courier[]>([]);
  const [waybillRanges, setWaybillRanges] = useState<WaybillRange[]>([]);
  const [staffRoles, setStaffRoles] = useState<StaffRole[]>([]);
  const [activityLogs, setActivityLogs] = useState<ActivityLog[]>([]);
  const [storefrontSettings, setStorefrontSettings] = useState<StorefrontSettings>(
    DEFAULT_STOREFRONT_SETTINGS
  );
  const [opsSettings, setOpsSettings] = useState<OperationsSettings>(DEFAULT_OPERATIONS_SETTINGS);
  const [nextOrderNumber, setNextOrderNumber] = useState(1001);
  const [loadingData, setLoadingData] = useState(false);

  // Order filters & selection
  const [statusFilter, setStatusFilter] = useState<'all' | OrderStatus>('all');
  const [paymentFilter, setPaymentFilter] = useState<'all' | 'unpaid' | 'paid'>('all');
  const [sortBy, setSortBy] = useState<'newest' | 'oldest' | 'unpaid_first' | 'cod_desc'>('newest');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedOrderIds, setSelectedOrderIds] = useState<Set<string>>(new Set());
  const [confirmBulkReady, setConfirmBulkReady] = useState(false);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [quickLookup, setQuickLookup] = useState('');

  // Notifications
  const [notifPermission, setNotifPermission] = useState<NotificationPermission | 'unsupported'>(() =>
    typeof window !== 'undefined' && 'Notification' in window
      ? Notification.permission
      : 'unsupported'
  );

  // Modals
  const [orderFormOpen, setOrderFormOpen] = useState(false);
  const [editingOrder, setEditingOrder] = useState<Order | null>(null);
  const [activeOrderId, setActiveOrderId] = useState<string | null>(null);
  const [batchModalOpen, setBatchModalOpen] = useState(false);
  const [scannerCallback, setScannerCallback] = useState<((val: string) => void) | null>(null);
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);

  const seenOrderIdsRef = useRef<Set<string> | null>(null);

  const isAdmin = role === 'admin';
  const isAuthorized = role === 'admin' || role === 'staff';

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (!nextUser) {
        setRole('none');
        seenOrderIdsRef.current = null;
        return;
      }
      setCheckingRole(true);
      try {
        const email = (nextUser.email || '').toLowerCase();
        if (nextUser.emailVerified && email === BOOTSTRAP_ADMIN_EMAIL) {
          setRole('admin');
        } else if (nextUser.emailVerified && email) {
          const staffDoc = await fetchMyStaffRole(email);
          setRole(staffDoc ? staffDoc.role : 'none');
        } else {
          setRole('none');
        }
      } catch {
        setRole('none');
      } finally {
        setCheckingRole(false);
      }
    });
    return unsub;
  }, []);

  const loadAuxiliaryData = useCallback(async () => {
    if (!isAuthorized) return;
    setLoadingData(true);
    try {
      const [
        prods,
        custs,
        cours,
        ranges,
        sfSet,
        opsSet,
        counterVal,
      ] = await Promise.all([
        fetchAllProducts(),
        fetchCustomers(),
        fetchCouriers(),
        fetchWaybillRanges(),
        fetchStorefrontSettings(),
        fetchOperationsSettings(),
        fetchOrderCounter(),
      ]);
      setProducts(prods);
      setCustomers(custs);
      setCouriers(cours);
      setWaybillRanges(ranges);
      setStorefrontSettings(sfSet);
      setOpsSettings(opsSet);
      setNextOrderNumber(counterVal);

      if (isAdmin) {
        const [costs, rolesList, logs] = await Promise.all([
          fetchProductCosts(),
          fetchAllStaffRoles(),
          fetchActivityLogs(),
        ]);
        setProductCosts(costs);
        setStaffRoles(rolesList);
        setActivityLogs(logs);
      }
      onStoreDataChanged();
    } catch (error) {
      onNotify(extractFriendlyErrorMessage(error), 'error');
    } finally {
      setLoadingData(false);
    }
  }, [isAuthorized, isAdmin, onNotify, onStoreDataChanged]);

  useEffect(() => {
    if (authReady && isAuthorized) {
      loadAuxiliaryData();
    }
  }, [authReady, isAuthorized, loadAuxiliaryData]);

  useEffect(() => {
    registerNotificationSW();
  }, []);

  // Real-time orders listener (bounded to 150 recent orders)
  useEffect(() => {
    if (!authReady || !isAuthorized) return;
    const path = 'orders';
    const liveQuery = query(
      collection(db, path),
      orderBy('createdAt', 'desc'),
      limit(150)
    );
    const unsub = onSnapshot(
      liveQuery,
      (snapshot) => {
        const nextOrders = snapshot.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<Order, 'id'>),
        }));

        // Alert with chime + browser/mobile notification on newly arrived customer orders
        if (seenOrderIdsRef.current !== null) {
          const addedCustomerOrders = nextOrders.filter(
            (o) => !seenOrderIdsRef.current!.has(o.id) && o.status === 'customer_order'
          );
          if (addedCustomerOrders.length > 0) {
            const first = addedCustomerOrders[0];
            const title = `New MS Glowing Order (${addedCustomerOrders.length})`;
            const body = `${first.receiverName} · ${formatRs(first.codAmount)} · ${first.description}`;
            onNotify(body, 'info');
            void triggerOrderNotification(title, body, `order-${first.id}`);
          }
        }
        seenOrderIdsRef.current = new Set(nextOrders.map((o) => o.id));
        setOrders(nextOrders);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, path);
      }
    );
    return unsub;
  }, [authReady, isAuthorized, onNotify]);

  const activeOrder = useMemo(
    () => orders.find((o) => o.id === activeOrderId) || null,
    [orders, activeOrderId]
  );

  const existingWaybills = useMemo(
    () => orders.map((o) => o.waybillId).filter(Boolean),
    [orders]
  );

  // Dashboard Metrics
  const metrics = useMemo(() => {
    const newOrders = orders.filter((o) => o.status === 'customer_order');
    const pending = orders.filter((o) => o.status === 'pending');
    const ready = orders.filter((o) => o.status === 'ready');
    const dispatched = orders.filter((o) => o.status === 'dispatched');
    const completed = orders.filter((o) => o.status === 'completed');
    const completedCod = completed.reduce((s, o) => s + (o.codAmount || 0), 0);
    const completedProfit = completed.reduce((s, o) => s + ((o.subtotal || 0) - (o.totalCost || 0)), 0);
    const lowStockProducts = products.filter((p) => p.stock <= p.lowStockThreshold);

    return {
      newOrders,
      pendingCount: pending.length,
      pendingBags: pending.reduce((s, o) => s + (o.totalQty || 0), 0),
      readyCount: ready.length,
      dispatchedCount: dispatched.length,
      completedCount: completed.length,
      completedCod,
      completedProfit,
      lowStockProducts,
    };
  }, [orders, products]);

  // Daily Packing Summary (for Office Staff & Admin)
  const packingSummary = useMemo(() => {
    const targetOrders = orders.filter((o) => {
      if (packingScope === 'pending') return o.status === 'pending';
      if (packingScope === 'new_and_pending') {
        return o.status === 'customer_order' || o.status === 'pending';
      }
      return o.status === 'ready';
    });

    const map = new Map<
      string,
      { name: string; totalQty: number; orderRefs: string[] }
    >();

    for (const order of targetOrders) {
      if (order.items && order.items.length > 0) {
        for (const item of order.items) {
          const cleanName = (item.name || 'Item').trim();
          const key = cleanName.toLowerCase();
          const qty = Math.max(1, Number(item.qty) || 1);
          const existing = map.get(key);
          const refLabel = qty > 1 ? `${order.orderNumber} ×${qty}` : order.orderNumber;
          if (existing) {
            existing.totalQty += qty;
            existing.orderRefs.push(refLabel);
          } else {
            map.set(key, { name: cleanName, totalQty: qty, orderRefs: [refLabel] });
          }
        }
      } else if (order.description) {
        const cleanName = order.description.trim();
        const key = cleanName.toLowerCase();
        const qty = Math.max(1, Number(order.totalQty) || 1);
        const existing = map.get(key);
        const refLabel = qty > 1 ? `${order.orderNumber} ×${qty}` : order.orderNumber;
        if (existing) {
          existing.totalQty += qty;
          existing.orderRefs.push(refLabel);
        } else {
          map.set(key, { name: cleanName, totalQty: qty, orderRefs: [refLabel] });
        }
      }
    }

    const items = Array.from(map.values()).sort((a, b) => b.totalQty - a.totalQty);
    const totalPcs = items.reduce((s, i) => s + i.totalQty, 0);
    return {
      orderCount: targetOrders.length,
      totalPcs,
      items,
    };
  }, [orders, packingScope]);

  async function handleCopyPackingList() {
    if (!packingSummary.items.length) {
      onNotify('No items to copy in this packing list.', 'info');
      return;
    }
    const scopeLabel =
      packingScope === 'pending'
        ? 'Pending to Pack'
        : packingScope === 'new_and_pending'
          ? 'New + Pending'
          : 'Ready for Pickup';
    const header = `${storefrontSettings.shopName} Packing List (${scopeLabel}) — ${packingSummary.orderCount} order(s), ${packingSummary.totalPcs} total pcs:`;
    const lines = packingSummary.items.map(
      (item) => `- ${item.totalQty}x ${item.name} (${item.orderRefs.join(', ')})`
    );
    try {
      await navigator.clipboard.writeText([header, ...lines].join('\n'));
      onNotify(`Copied packing list (${packingSummary.totalPcs} pcs).`, 'success');
    } catch {
      onNotify('Clipboard copy failed.', 'error');
    }
  }

  const unpaidCount = useMemo(
    () =>
      orders.filter(
        (o) => !o.codReceived && o.status !== 'cancelled' && o.status !== 'returned'
      ).length,
    [orders]
  );

  function getDirectOrderWhatsAppUrl(order: Order): string {
    const vars = {
      name: order.receiverName,
      order_number: order.orderNumber,
      description: order.description,
      qty: order.totalQty,
      cod: order.codAmount,
      waybill: order.waybillId || '-',
      courier: order.courier || opsSettings.defaultCourier || '-',
      shop: storefrontSettings.shopName,
    };
    let text = `Hi ${order.receiverName}, regarding your order ${order.orderNumber} (${order.description}) - ${storefrontSettings.shopName}`;
    if (order.status === 'customer_order' || order.status === 'pending') {
      text = fillWhatsAppTemplate(opsSettings.confirmTemplate, vars);
    } else if (order.status === 'ready') {
      text = fillWhatsAppTemplate(
        'Hi {name}, your order {order_number} ({description}) is packed & ready for courier pickup via {courier}. Tracking / Waybill: {waybill}. Total COD: Rs {cod}. - {shop}',
        vars
      );
    } else if (order.status === 'dispatched') {
      text = fillWhatsAppTemplate(opsSettings.dispatchTemplate, vars);
    } else if (order.status === 'completed') {
      text = fillWhatsAppTemplate(opsSettings.deliveredTemplate, vars);
    }
    return buildWhatsAppUrl(order.receiverPhone, text);
  }

  const quickLookupResults = useMemo(() => {
    const q = quickLookup.trim().toLowerCase();
    if (!q) return { orders: [] as Order[], customers: [] as Customer[] };
    const qDigits = q.replace(/\D/g, '');
    const qPhoneTail = qDigits.length >= 9 ? qDigits.slice(-9) : qDigits;
    const matchesPhone = (phone?: string) => {
      if (!qDigits || qDigits.length < 7) return false;
      const pDigits = String(phone || '').replace(/\D/g, '');
      return pDigits.endsWith(qPhoneTail) || pDigits.includes(qDigits);
    };
    const matchedOrders = orders
      .filter((o) =>
        [
          o.orderNumber,
          o.waybillId,
          o.receiverName,
          o.receiverPhone,
          o.city,
          o.district,
          o.description,
        ].some((v) => String(v || '').toLowerCase().includes(q)) || matchesPhone(o.receiverPhone)
      )
      .slice(0, 6);
    const matchedCustomers = customers
      .filter((c) =>
        [c.name, c.phone, c.address, c.city, c.district].some((v) =>
          String(v || '').toLowerCase().includes(q)
        ) || matchesPhone(c.phone)
      )
      .slice(0, 6);
    return { orders: matchedOrders, customers: matchedCustomers };
  }, [quickLookup, orders, customers]);

  function handleGlobalQuickScan() {
    setScannerCallback(() => (rawVal: string) => {
      const code = rawVal.trim();
      if (!code) return;
      const lower = code.toLowerCase();
      const digits = code.replace(/\D/g, '');
      const phoneTail = digits.length >= 9 ? digits.slice(-9) : digits;
      const exactOrder = orders.find(
        (o) =>
          (o.waybillId && o.waybillId.trim().toLowerCase() === lower) ||
          (o.orderNumber && o.orderNumber.trim().toLowerCase() === lower) ||
          (digits.length >= 7 &&
            o.receiverPhone &&
            o.receiverPhone.replace(/\D/g, '').endsWith(phoneTail))
      );
      if (exactOrder) {
        setActiveOrderId(exactOrder.id);
        setQuickLookup(code);
        onNotify(`Found order ${exactOrder.orderNumber} (${exactOrder.receiverName}).`, 'success');
      } else {
        setTab('dashboard');
        setQuickLookup(code);
        onNotify(`Showing lookup results for "${code}".`, 'info');
      }
    });
  }

  const filteredOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = orders.filter((o) => {
      if (statusFilter !== 'all' && o.status !== statusFilter) return false;
      if (paymentFilter === 'paid' && !o.codReceived) return false;
      if (
        paymentFilter === 'unpaid' &&
        (o.codReceived || o.status === 'cancelled' || o.status === 'returned')
      ) {
        return false;
      }
      if (!q) return true;
      return [
        o.orderNumber,
        o.waybillId,
        o.receiverName,
        o.receiverPhone,
        o.description,
        o.city,
        o.district,
      ].some((v) => String(v || '').toLowerCase().includes(q));
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'oldest') {
        return timestampToMillis(a.createdAt) - timestampToMillis(b.createdAt);
      }
      if (sortBy === 'cod_desc') {
        return (b.codAmount || 0) - (a.codAmount || 0);
      }
      if (sortBy === 'unpaid_first') {
        const aUnpaid = !a.codReceived && a.status !== 'cancelled' && a.status !== 'returned' ? 0 : 1;
        const bUnpaid = !b.codReceived && b.status !== 'cancelled' && b.status !== 'returned' ? 0 : 1;
        if (aUnpaid !== bUnpaid) return aUnpaid - bUnpaid;
        return timestampToMillis(b.createdAt) - timestampToMillis(a.createdAt);
      }
      return timestampToMillis(b.createdAt) - timestampToMillis(a.createdAt);
    });
  }, [orders, statusFilter, paymentFilter, sortBy, searchQuery]);

  const newInFiltered = filteredOrders.filter((o) => o.status === 'customer_order');
  const pendingInFiltered = filteredOrders.filter((o) => o.status === 'pending');
  const selectableInFiltered = filteredOrders.filter(
    (o) => o.status === 'customer_order' || o.status === 'pending'
  );
  const selectedOrders = useMemo(
    () =>
      orders.filter(
        (o) =>
          selectedOrderIds.has(o.id) &&
          (o.status === 'customer_order' || o.status === 'pending')
      ),
    [orders, selectedOrderIds]
  );

  async function handleEnableNotifications() {
    unlockOrderAudio();
    const result = await requestOrderNotificationPermission();
    setNotifPermission(result);
    if (result === 'granted') {
      await sendTestOrderNotification();
      onNotify('Order alerts enabled! A test alert was just sent.', 'success');
    } else if (result === 'denied') {
      onNotify('Notifications are blocked in browser settings. Enable them to get mobile alerts.', 'info');
    } else {
      onNotify('This browser does not support native push notifications. Chime alerts stay active while open.', 'info');
    }
  }

  async function handleTestNotification() {
    const shown = await sendTestOrderNotification();
    if (shown) {
      onNotify('Test alert sent with sound & notification.', 'success');
    } else {
      onNotify('Sound tested. Allow browser notifications to see popup alerts on phone.', 'info');
    }
  }

  async function handleGoogleLogin() {
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (error) {
      onNotify(extractFriendlyErrorMessage(error), 'error');
    }
  }

  async function handleLogout() {
    await signOut(auth);
    onBackToStore();
  }

  function toggleOrderSelection(id: string) {
    setSelectedOrderIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function handleBulkMarkReadyDirect() {
    const targets = selectedOrders.filter((o) => o.status === 'pending');
    if (!targets.length) {
      setConfirmBulkReady(false);
      onNotify('Select pending orders or use Assign Waybills & Mark Ready for new orders.', 'info');
      return;
    }
    setBulkBusy(true);
    try {
      await bulkTransitionOrders(targets, 'ready');
      setSelectedOrderIds(new Set());
      setConfirmBulkReady(false);
      onNotify(`${targets.length} order(s) marked Ready for courier.`, 'success');
    } catch (error) {
      onNotify(extractFriendlyErrorMessage(error), 'error');
    } finally {
      setBulkBusy(false);
    }
  }

  // ---------- Auth Gate Screens ----------
  if (!authReady || checkingRole) {
    return (
      <div className="min-h-screen bg-[#f8fafc] flex items-center justify-center p-6">
        <p className="text-sm text-neutral-500">Checking access...</p>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-[#faf8f5] flex items-center justify-center p-4 sm:p-6">
        <div className="w-full max-w-md bg-white border border-[#e5dfd3] rounded-2xl p-6 sm:p-8 text-center space-y-5 shadow-sm">
          <div className="flex flex-col items-center gap-3">
            <div className="w-20 h-20 rounded-2xl bg-[#f5f5f5] border border-[#dfd8ca] overflow-hidden shadow-xs">
              <img
                src={BRAND_LOGO}
                alt="MS Glowing logo"
                className="w-full h-full object-cover scale-105"
              />
            </div>
            <div>
              <p className="font-display text-3xl text-neutral-900">MS Glowing</p>
              <p className="text-sm text-neutral-500 mt-0.5">Order Manager App</p>
            </div>
          </div>
          <p className="text-xs text-neutral-600 leading-relaxed">
            Sign in with your authorized Google account to manage orders, colors, inventory, waybills, and courier exports.
          </p>
          <button
            type="button"
            onClick={handleGoogleLogin}
            className="w-full py-3 px-4 bg-[#121110] text-white text-sm font-medium rounded-lg hover:bg-[#26231f] transition-colors cursor-pointer"
          >
            Sign in with Google
          </button>
          <button
            type="button"
            onClick={onBackToStore}
            className="text-xs text-neutral-500 hover:text-neutral-900 underline underline-offset-4 cursor-pointer"
          >
            Return to Storefront
          </button>
          <a
            href={buildWhatsAppUrl(
              DEVELOPER_PHONE_RAW,
              `Hi ${DEVELOPER_NAME}, I saw your contact on the MS Glowing Admin Portal.`
            )}
            target="_blank"
            rel="noopener noreferrer"
            className="pt-3 border-t border-neutral-100 flex flex-col items-center gap-0.5 text-[11px] text-neutral-500 hover:text-neutral-900 transition-colors w-full leading-relaxed"
          >
            <span>
              Developed by <strong className="font-medium text-neutral-800">{DEVELOPER_NAME}</strong>
            </span>
            <span className="font-mono text-[11px] text-neutral-600 tabular-nums">
              {DEVELOPER_PHONE_DISPLAY}
            </span>
          </a>
        </div>
      </div>
    );
  }

  if (!isAuthorized) {
    return (
      <div className="min-h-screen bg-[#faf9f7] flex items-center justify-center p-6">
        <div className="w-full max-w-md bg-white border border-neutral-200 rounded-2xl p-8 text-center space-y-5">
          <h1 className="font-display text-3xl text-neutral-900">Access Restricted</h1>
          <p className="text-sm text-neutral-600">
            The account <span className="font-medium">{user.email}</span> is not authorized to access the staff portal. Ask the store owner to grant access under Team Access.
          </p>
          <div className="flex flex-col gap-2">
            <button
              type="button"
              onClick={handleLogout}
              className="w-full py-2.5 bg-neutral-900 text-white text-sm font-medium rounded-lg hover:bg-neutral-800 cursor-pointer"
            >
              Sign Out
            </button>
            <button
              type="button"
              onClick={onBackToStore}
              className="w-full py-2.5 border border-neutral-300 text-neutral-800 text-sm font-medium rounded-lg hover:bg-neutral-50 cursor-pointer"
            >
              Back to Storefront
            </button>
          </div>
        </div>
      </div>
    );
  }

  const allNavItems: Array<{
    id: AdminTab;
    label: string;
    icon: typeof LayoutDashboard;
    badge?: number;
    adminOnly?: boolean;
  }> = [
    { id: 'dashboard', label: 'Overview', icon: LayoutDashboard },
    {
      id: 'orders',
      label: 'Orders',
      icon: ClipboardList,
      badge: metrics.newOrders.length || undefined,
    },
    { id: 'export', label: 'Courier Export', icon: FileSpreadsheet },
    { id: 'products', label: 'Products & Stock', icon: ShoppingBag },
    { id: 'couriers', label: 'Waybill & Couriers', icon: Truck },
    { id: 'customers', label: 'Customers', icon: Users },
    { id: 'team', label: 'Team & Logs', icon: ShieldCheck, adminOnly: true },
    { id: 'settings', label: 'Settings', icon: Settings, adminOnly: true },
  ];
  const navItems = allNavItems.filter((item) => !item.adminOnly || isAdmin);

  return (
    <div className="min-h-screen bg-[#f8fafc] text-neutral-900 flex flex-col md:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex md:flex-col md:w-60 bg-[#141414] text-neutral-200 shrink-0 sticky top-0 h-screen">
        <div className="px-4 py-4 border-b border-neutral-800 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#f5f5f5] border border-[#c9a24b]/40 overflow-hidden shrink-0">
            <img
              src={BRAND_LOGO}
              alt="MS Glowing logo"
              className="w-full h-full object-cover scale-105"
            />
          </div>
          <div className="min-w-0">
            <p className="font-display text-xl text-white leading-none truncate">MS Glowing</p>
            <p className="text-[11px] text-neutral-400 mt-1 truncate">
              {isAdmin ? 'Administrator' : 'Staff'} · {user.email}
            </p>
          </div>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-white text-neutral-900'
                    : 'text-neutral-300 hover:bg-neutral-800/80 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.badge !== undefined && (
                  <span className="px-2 py-0.5 text-xs font-semibold rounded-full bg-amber-500 text-neutral-950 tabular-nums">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-neutral-800 space-y-1">
          <PWAInstallButton variant="sidebar" label="Install Order App" />
          <button
            type="button"
            onClick={onBackToStore}
            className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-neutral-300 hover:text-white hover:bg-neutral-800 rounded-lg cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>View Storefront</span>
          </button>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-neutral-400 hover:text-white hover:bg-neutral-800 rounded-lg cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign Out</span>
          </button>
          <a
            href={buildWhatsAppUrl(
              DEVELOPER_PHONE_RAW,
              `Hi ${DEVELOPER_NAME}, I saw your contact on the MS Glowing Admin Portal.`
            )}
            target="_blank"
            rel="noopener noreferrer"
            className="flex flex-col px-3 pt-2 pb-1 text-[10px] text-neutral-400 hover:text-amber-300 transition-colors leading-relaxed"
          >
            <span>Developed by {DEVELOPER_NAME}</span>
            <span className="font-mono tabular-nums text-neutral-500">{DEVELOPER_PHONE_DISPLAY}</span>
          </a>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0 pb-24 md:pb-8">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 bg-white border-b border-neutral-200 px-3 sm:px-4 md:px-8 h-16 flex items-center justify-between gap-2 sm:gap-4">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <div className="md:hidden w-8 h-8 rounded-lg bg-[#f5f5f5] border border-neutral-200 overflow-hidden shrink-0">
              <img
                src={BRAND_LOGO}
                alt="MS Glowing"
                className="w-full h-full object-cover scale-105"
              />
            </div>
            <h1 className="text-sm sm:text-base md:text-lg font-semibold text-neutral-900 truncate">
              {navItems.find((n) => n.id === tab)?.label || 'Overview'}
            </h1>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={handleGlobalQuickScan}
              title="Scan waybill or barcode to find customer"
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 border border-neutral-300 bg-white rounded-lg text-xs font-medium text-neutral-800 hover:bg-neutral-50 cursor-pointer whitespace-nowrap"
            >
              <Camera className="w-4 h-4 shrink-0" />
              <span className="hidden sm:inline">Scan</span>
            </button>
            <PWAInstallButton variant="header" label="Install App" />
            <button
              type="button"
              onClick={notifPermission === 'granted' ? handleTestNotification : handleEnableNotifications}
              title={
                notifPermission === 'granted'
                  ? 'Alerts enabled — tap to send a test notification'
                  : 'Enable mobile & sound alerts for new orders'
              }
              className={`p-2 border rounded-lg cursor-pointer transition-colors ${
                notifPermission === 'granted'
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                  : 'border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100'
              }`}
              aria-label={notifPermission === 'granted' ? 'Send test order alert' : 'Enable order notifications'}
            >
              {notifPermission === 'granted' ? (
                <BellRing className="w-4 h-4" />
              ) : (
                <Bell className="w-4 h-4" />
              )}
            </button>
            <button
              type="button"
              onClick={loadAuxiliaryData}
              disabled={loadingData}
              title="Refresh data"
              className="hidden sm:inline-flex p-2 border border-neutral-300 rounded-lg text-neutral-600 hover:bg-neutral-50 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-4 h-4 ${loadingData ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={() => {
                setEditingOrder(null);
                setOrderFormOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3 sm:px-4 py-2 bg-neutral-900 text-white text-xs font-medium rounded-lg hover:bg-neutral-800 cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">New Order</span>
              <span className="sm:hidden">New</span>
            </button>
          </div>
        </header>

        <main className="flex-1 px-4 md:px-8 py-6 max-w-6xl w-full mx-auto">
          {(tab === 'dashboard' || tab === 'orders') && notifPermission !== 'granted' && (
            <div className="mb-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 text-xs text-amber-950">
              <div className="flex items-start gap-2.5">
                <Bell className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold">
                    {notifPermission === 'denied'
                      ? 'Order notifications are blocked in browser settings.'
                      : 'Enable New Order Alerts'}
                  </p>
                  <p className="text-amber-900/80 mt-0.5">
                    {notifPermission === 'denied'
                      ? 'Allow Notifications for this site in your phone/browser settings to hear alerts while the Order App is open.'
                      : 'Tap Enable Alerts to get sound & popup alerts whenever a new order arrives while this app is open.'}
                  </p>
                </div>
              </div>
              {notifPermission !== 'denied' && notifPermission !== 'unsupported' && (
                <button
                  type="button"
                  onClick={handleEnableNotifications}
                  className="px-3.5 py-2 bg-neutral-900 text-white font-medium rounded-lg hover:bg-neutral-800 cursor-pointer whitespace-nowrap shrink-0"
                >
                  Enable Alerts
                </button>
              )}
            </div>
          )}
          {tab === 'dashboard' && (
            <div className="space-y-6">
              {/* Quick Scan & Customer Lookup Shortcut */}
              <div className="bg-[#141414] text-white rounded-2xl p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h2 className="text-base font-semibold">
                      Quick Scan &amp; Customer Lookup
                    </h2>
                    <p className="text-xs text-neutral-400 mt-0.5">
                      Scan a waybill barcode or search name, phone, order # to view details or WhatsApp right away.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() => setTab('team')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white/10 hover:bg-white/20 text-white rounded-lg cursor-pointer whitespace-nowrap"
                      >
                        <ShieldCheck className="w-3.5 h-3.5 text-amber-300" />
                        <span>Add Admin / Staff</span>
                      </button>
                    )}
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() => setTab('settings')}
                        className="md:hidden inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white/10 hover:bg-white/20 text-white rounded-lg cursor-pointer whitespace-nowrap"
                      >
                        <Settings className="w-3.5 h-3.5" />
                        <span>Settings</span>
                      </button>
                    )}
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row gap-2.5">
                  <div className="relative flex-1">
                    <Search className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={quickLookup}
                      onChange={(e) => setQuickLookup(e.target.value)}
                      placeholder="Type customer name, 07X phone, order #, or waybill..."
                      className="w-full pl-10 pr-9 py-2.5 text-sm bg-white text-neutral-900 placeholder:text-neutral-500 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-400"
                    />
                    {quickLookup && (
                      <button
                        type="button"
                        onClick={() => setQuickLookup('')}
                        aria-label="Clear lookup"
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-neutral-400 hover:text-neutral-900 cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={handleGlobalQuickScan}
                    className="inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-amber-500 text-neutral-950 text-sm font-semibold rounded-xl hover:bg-amber-400 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Camera className="w-4 h-4" />
                    <span>Scan Barcode</span>
                  </button>
                </div>

                {quickLookup.trim() !== '' && (
                  <div className="bg-white text-neutral-900 rounded-xl border border-neutral-200 overflow-hidden divide-y divide-neutral-100">
                    {quickLookupResults.orders.length === 0 &&
                    quickLookupResults.customers.length === 0 ? (
                      <p className="px-4 py-6 text-center text-xs text-neutral-500">
                        No matching orders or saved customers found for &ldquo;{quickLookup}&rdquo;.
                      </p>
                    ) : (
                      <>
                        {quickLookupResults.orders.map((o) => (
                          <div
                            key={`lookup-o-${o.id}`}
                            onClick={() => setActiveOrderId(o.id)}
                            className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-neutral-50 cursor-pointer"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                <span className="font-mono text-xs font-semibold text-neutral-900">
                                  {o.orderNumber}
                                </span>
                                {o.waybillId && (
                                  <span className="font-mono text-[11px] text-neutral-500">
                                    WB: {o.waybillId}
                                  </span>
                                )}
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${
                                    ORDER_STATUS_META[o.status].colorClass
                                  }`}
                                >
                                  {ORDER_STATUS_META[o.status].label}
                                </span>
                                {o.codReceived ? (
                                  <span className="text-[11px] font-semibold text-emerald-700">
                                    Paid
                                  </span>
                                ) : (
                                  o.status !== 'cancelled' &&
                                  o.status !== 'returned' && (
                                    <span className="text-[11px] font-medium text-amber-700">
                                      Unpaid
                                    </span>
                                  )
                                )}
                              </div>
                              <p className="text-sm font-medium text-neutral-900 truncate mt-0.5">
                                {o.receiverName} ·{' '}
                                <span className="font-mono text-xs text-neutral-600">
                                  {o.receiverPhone}
                                </span>
                              </p>
                              <p className="text-xs text-neutral-500 truncate tabular-nums">
                                {o.description} · COD {formatRs(o.codAmount)}
                              </p>
                              {o.items?.some((it) => extractItemColor(it.name).color) && (
                                <div className="flex flex-wrap gap-1 mt-1">
                                  {o.items.map((it, idx) => {
                                    const parsed = extractItemColor(it.name);
                                    if (!parsed.color) return null;
                                    return (
                                      <span
                                        key={`${o.id}-lkc-${idx}`}
                                        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-neutral-100 border border-neutral-200 text-[10px] font-medium text-neutral-800"
                                      >
                                        <span
                                          className="w-2 h-2 rounded-full border border-black/20 shrink-0"
                                          style={{ backgroundColor: getColorSwatchHex(parsed.color) }}
                                          aria-hidden="true"
                                        />
                                        <span>{parsed.color}</span>
                                      </span>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                            <a
                              href={getDirectOrderWhatsAppUrl(o)}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={(e) => e.stopPropagation()}
                              className="inline-flex items-center gap-1.5 px-3 py-2 bg-emerald-600 text-white text-xs font-medium rounded-lg hover:bg-emerald-700 shrink-0 whitespace-nowrap"
                            >
                              <MessageCircle className="w-3.5 h-3.5" />
                              <span>WhatsApp</span>
                            </a>
                          </div>
                        ))}

                        {quickLookupResults.customers.map((c) => (
                          <div
                            key={`lookup-c-${c.id}`}
                            className="px-4 py-3 flex items-center justify-between gap-3 bg-[#faf9f7]"
                          >
                            <div className="min-w-0 flex-1">
                              <p className="text-xs font-semibold text-neutral-500">
                                Saved Customer · {c.orderCount} order(s)
                              </p>
                              <p className="text-sm font-medium text-neutral-900 truncate">
                                {c.name} ·{' '}
                                <span className="font-mono text-xs text-neutral-600">
                                  {c.phone}
                                </span>
                              </p>
                              <p className="text-xs text-neutral-500 truncate">
                                {c.address}
                                {c.city ? `, ${c.city}` : ''}
                              </p>
                            </div>
                            <a
                              href={buildWhatsAppUrl(
                                c.phone,
                                `Hi ${c.name}, ${storefrontSettings.shopName} here. `
                              )}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 px-3 py-2 border border-emerald-300 bg-emerald-50 text-emerald-800 text-xs font-medium rounded-lg hover:bg-emerald-100 shrink-0 whitespace-nowrap"
                            >
                              <MessageCircle className="w-3.5 h-3.5" />
                              <span>Message</span>
                            </a>
                          </div>
                        ))}
                      </>
                    )}
                  </div>
                )}
              </div>

              {/* New Customer Orders Queue */}
              {metrics.newOrders.length > 0 && (
                <div className="bg-amber-50 border border-amber-200 rounded-xl p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-sm font-semibold text-amber-950">
                      New Storefront Orders Awaiting Review ({metrics.newOrders.length})
                    </h2>
                    <button
                      type="button"
                      onClick={() => {
                        setStatusFilter('customer_order');
                        setTab('orders');
                      }}
                      className="text-xs font-medium text-amber-900 underline underline-offset-4 cursor-pointer"
                    >
                      View all
                    </button>
                  </div>
                  <div className="divide-y divide-amber-200/70">
                    {metrics.newOrders.slice(0, 5).map((o) => (
                      <div
                        key={o.id}
                        onClick={() => setActiveOrderId(o.id)}
                        className="w-full py-2.5 flex items-center justify-between gap-3 text-left hover:bg-amber-100/50 rounded-lg px-2 transition-colors cursor-pointer"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium text-neutral-900 truncate">
                            {o.receiverName} · {o.receiverPhone}
                          </p>
                          <p className="text-xs text-neutral-600 truncate">
                            {o.description}
                          </p>
                          {o.items?.some((it) => extractItemColor(it.name).color) && (
                            <div className="flex flex-wrap gap-1 mt-1">
                              {o.items.map((it, idx) => {
                                const parsed = extractItemColor(it.name);
                                if (!parsed.color) return null;
                                return (
                                  <span
                                    key={`${o.id}-qkc-${idx}`}
                                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-white border border-amber-300 text-[10px] font-medium text-neutral-800"
                                  >
                                    <span
                                      className="w-2 h-2 rounded-full border border-black/20 shrink-0"
                                      style={{ backgroundColor: getColorSwatchHex(parsed.color) }}
                                      aria-hidden="true"
                                    />
                                    <span>{parsed.color}</span>
                                  </span>
                                );
                              })}
                            </div>
                          )}
                        </div>
                        <span className="font-mono text-sm font-semibold text-neutral-900 tabular-nums shrink-0">
                          {formatRs(o.codAmount)}
                        </span>
                        <a
                          href={getDirectOrderWhatsAppUrl(o)}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          title={`WhatsApp ${o.receiverName}`}
                          aria-label={`WhatsApp ${o.receiverName}`}
                          className="p-2 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 shrink-0"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                        </a>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Metrics Grid */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white border border-neutral-200 rounded-xl p-5">
                  <p className="text-xs text-neutral-500">Pending Orders</p>
                  <p className="text-3xl font-semibold text-neutral-900 mt-1 tabular-nums">
                    {metrics.pendingCount}
                  </p>
                  <p className="text-xs text-neutral-400 mt-1 tabular-nums">
                    {metrics.pendingBags} bag(s) to pack
                  </p>
                </div>
                <div className="bg-white border border-neutral-200 rounded-xl p-5">
                  <p className="text-xs text-neutral-500">Ready for Courier</p>
                  <p className="text-3xl font-semibold text-emerald-700 mt-1 tabular-nums">
                    {metrics.readyCount}
                  </p>
                  <button
                    type="button"
                    onClick={() => setTab('export')}
                    className="text-xs text-emerald-700 underline underline-offset-4 mt-1 cursor-pointer"
                  >
                    Export Excel
                  </button>
                </div>
                <div className="bg-white border border-neutral-200 rounded-xl p-5">
                  <p className="text-xs text-neutral-500">Dispatched</p>
                  <p className="text-3xl font-semibold text-neutral-900 mt-1 tabular-nums">
                    {metrics.dispatchedCount}
                  </p>
                  <p className="text-xs text-neutral-400 mt-1">In transit</p>
                </div>
                <div className="bg-white border border-neutral-200 rounded-xl p-5">
                  <p className="text-xs text-neutral-500">Completed</p>
                  <p className="text-3xl font-semibold text-neutral-900 mt-1 tabular-nums">
                    {metrics.completedCount}
                  </p>
                  <p className="text-xs text-neutral-400 mt-1 tabular-nums">
                    COD {formatRs(metrics.completedCod)}
                  </p>
                </div>
              </div>

              {/* Daily Packing List — Visible to both Admin and Office Staff */}
              <div className="bg-white border border-neutral-200 rounded-xl overflow-hidden">
                <div className="p-5 border-b border-neutral-200 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div>
                    <h2 className="text-base font-semibold text-neutral-900">
                      Daily Packing List — Items to Prepare
                    </h2>
                    <p className="text-xs text-neutral-500 mt-0.5 tabular-nums">
                      {packingSummary.orderCount} order(s) ·{' '}
                      <strong className="text-neutral-900">{packingSummary.totalPcs}</strong> total item(s) across{' '}
                      {packingSummary.items.length} product type(s)
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <div className="flex items-center gap-1 p-1 bg-neutral-100 rounded-lg overflow-x-auto">
                      {(
                        [
                          ['pending', 'Pending'],
                          ['new_and_pending', 'New + Pending'],
                          ['ready', 'Ready'],
                        ] as const
                      ).map(([key, label]) => (
                        <button
                          key={key}
                          type="button"
                          onClick={() => setPackingScope(key)}
                          className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                            packingScope === key
                              ? 'bg-white text-neutral-900 shadow-sm'
                              : 'text-neutral-600 hover:text-neutral-900'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>

                    <button
                      type="button"
                      onClick={handleCopyPackingList}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-neutral-900 text-white rounded-lg hover:bg-neutral-800 cursor-pointer whitespace-nowrap"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy List</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setExportSubMode('whatsapp');
                        setTab('export');
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-emerald-300 bg-emerald-50 text-emerald-900 rounded-lg hover:bg-emerald-100 cursor-pointer whitespace-nowrap"
                    >
                      <MessageCircle className="w-3.5 h-3.5 text-emerald-700" />
                      <span>WhatsApp List</span>
                    </button>
                  </div>
                </div>

                {packingSummary.items.length === 0 ? (
                  <div className="px-5 py-10 text-center text-sm text-neutral-500">
                    No items to prepare in this view right now.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead className="bg-neutral-50 border-b border-neutral-200 text-xs text-neutral-500">
                        <tr>
                          <th className="px-5 py-2.5 font-medium">Item / Bag Name</th>
                          <th className="px-5 py-2.5 font-medium text-right w-28">Qty</th>
                          <th className="px-5 py-2.5 font-medium">Orders</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-neutral-100">
                        {packingSummary.items.map((item) => {
                          const parsed = extractItemColor(item.name);
                          return (
                            <tr key={item.name} className="hover:bg-neutral-50">
                              <td className="px-5 py-3 font-medium text-neutral-900">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span>{parsed.baseName}</span>
                                  {parsed.color && (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-neutral-100 border border-neutral-200 text-[11px] font-medium text-neutral-800">
                                      <span
                                        className="w-2.5 h-2.5 rounded-full border border-black/20 shrink-0"
                                        style={{ backgroundColor: getColorSwatchHex(parsed.color) }}
                                        aria-hidden="true"
                                      />
                                      <span>{parsed.color}</span>
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td className="px-5 py-3 text-right font-semibold text-neutral-900 tabular-nums">
                                {item.totalQty} pcs
                              </td>
                              <td className="px-5 py-3 text-xs text-neutral-600 font-mono">
                                {item.orderRefs.join(', ')}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}

                <div className="px-5 py-3 bg-neutral-50 border-t border-neutral-200 flex items-center justify-between text-xs text-neutral-600">
                  <span>Pack these items and assign waybill numbers under Orders.</span>
                  <button
                    type="button"
                    onClick={() => {
                      setStatusFilter(packingScope === 'ready' ? 'ready' : 'pending');
                      setTab('orders');
                    }}
                    className="font-medium text-neutral-900 underline underline-offset-4 cursor-pointer whitespace-nowrap"
                  >
                    Open Orders
                  </button>
                </div>
              </div>

              {isAdmin && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="bg-white border border-neutral-200 rounded-xl p-5 flex items-center justify-between">
                    <div>
                      <p className="text-xs text-neutral-500">Completed Revenue (COD)</p>
                      <p className="text-2xl font-semibold text-neutral-900 mt-1 tabular-nums">
                        {formatRs(metrics.completedCod)}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-xs text-neutral-500">Net Profit (Completed)</p>
                      <p className="text-2xl font-semibold text-emerald-700 mt-1 tabular-nums">
                        {formatRs(metrics.completedProfit)}
                      </p>
                    </div>
                  </div>

                  <div className="bg-white border border-neutral-200 rounded-xl p-5">
                    <div className="flex items-center justify-between mb-2">
                      <p className="text-xs font-medium text-neutral-500">Low Stock Alerts</p>
                      <button
                        type="button"
                        onClick={() => setTab('products')}
                        className="text-xs text-neutral-700 underline underline-offset-4 cursor-pointer"
                      >
                        Manage stock
                      </button>
                    </div>
                    {metrics.lowStockProducts.length === 0 ? (
                      <p className="text-sm text-neutral-600">All products are well stocked.</p>
                    ) : (
                      <p className="text-sm text-rose-700 font-medium">
                        {metrics.lowStockProducts.length} item(s) low:{' '}
                        {metrics.lowStockProducts
                          .slice(0, 3)
                          .map((p) => `${p.name} (${p.stock})`)
                          .join(', ')}
                      </p>
                    )}
                  </div>
                </div>
              )}

              {/* Quick Catalog Setup prompt if empty */}
              {isAdmin && products.length === 0 && (
                <div className="bg-white border border-neutral-200 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <h3 className="text-base font-semibold text-neutral-900">
                      Set up your product catalog
                    </h3>
                    <p className="text-sm text-neutral-500 mt-0.5">
                      Add your bags in Products &amp; Stock (or load 4 studio sample bags) so customers can order from your storefront.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setTab('products')}
                    className="px-5 py-2.5 bg-neutral-900 text-white text-xs font-medium rounded-lg hover:bg-neutral-800 cursor-pointer whitespace-nowrap"
                  >
                    Open Products
                  </button>
                </div>
              )}
            </div>
          )}

          {tab === 'orders' && (
            <div className="space-y-5">
              {/* Search & Status Tabs */}
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div className="relative flex-1 max-w-md">
                  <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search name, phone, order #, waybill..."
                    className="w-full pl-9 pr-11 py-2 text-sm bg-white border border-neutral-300 rounded-lg focus:outline-none focus:border-neutral-900"
                  />
                  <button
                    type="button"
                    onClick={() => setScannerCallback(() => (val: string) => setSearchQuery(val))}
                    title="Scan barcode to search"
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-neutral-500 hover:text-neutral-900 cursor-pointer"
                  >
                    <Camera className="w-4 h-4" />
                  </button>
                </div>

                <div className="flex items-center gap-1 p-1 bg-neutral-100 rounded-lg overflow-x-auto">
                  {(
                    [
                      ['all', 'All'],
                      ['customer_order', 'New'],
                      ['pending', 'Pending'],
                      ['ready', 'Ready'],
                      ['dispatched', 'Dispatched'],
                      ['completed', 'Completed'],
                      ['returned', 'Returned'],
                      ['cancelled', 'Cancelled'],
                    ] as Array<['all' | OrderStatus, string]>
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setStatusFilter(key)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 cursor-pointer ${
                        statusFilter === key
                          ? 'bg-white text-neutral-900 shadow-sm'
                          : 'text-neutral-600 hover:text-neutral-900'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setExportSubMode('whatsapp');
                    setTab('export');
                  }}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-emerald-300 bg-emerald-50 text-emerald-900 rounded-lg hover:bg-emerald-100 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <MessageCircle className="w-3.5 h-3.5 text-emerald-700" />
                  <span>WhatsApp List</span>
                </button>
              </div>

              {/* Payment Filter & Sort Controls */}
              <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-neutral-200 rounded-xl px-4 py-2.5 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-neutral-500 font-medium">Payment:</span>
                  {(
                    [
                      ['all', 'All'],
                      ['unpaid', `Unpaid (${unpaidCount})`],
                      ['paid', 'Paid'],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setPaymentFilter(key)}
                      className={`px-3 py-1 rounded-md font-medium whitespace-nowrap cursor-pointer transition-colors ${
                        paymentFilter === key
                          ? key === 'unpaid'
                            ? 'bg-amber-600 text-white'
                            : key === 'paid'
                              ? 'bg-emerald-700 text-white'
                              : 'bg-neutral-900 text-white'
                          : 'bg-neutral-100 text-neutral-700 hover:bg-neutral-200'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-2">
                  <label htmlFor="orders-sort-select" className="text-neutral-500 font-medium whitespace-nowrap">
                    Sort by:
                  </label>
                  <select
                    id="orders-sort-select"
                    value={sortBy}
                    onChange={(e) =>
                      setSortBy(
                        e.target.value as 'newest' | 'oldest' | 'unpaid_first' | 'cod_desc'
                      )
                    }
                    className="px-2.5 py-1.5 text-xs bg-white border border-neutral-300 rounded-lg focus:outline-none focus:border-neutral-900"
                  >
                    <option value="newest">Newest First</option>
                    <option value="oldest">Oldest First</option>
                    <option value="unpaid_first">Unpaid First</option>
                    <option value="cod_desc">Highest COD</option>
                  </select>
                </div>
              </div>

              {/* Prompt to set up Waybill Range for automatic numbering */}
              {isAdmin && waybillRanges.length === 0 && (
                <div className="flex flex-wrap items-center justify-between gap-3 bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 text-xs text-amber-950">
                  <span>
                    Add your courier <strong>Waybill Range</strong> (e.g. PX10001 – PX10500) to auto-fill waybill numbers on every new order automatically.
                  </span>
                  <button
                    type="button"
                    onClick={() => setTab('couriers')}
                    className="px-3 py-1.5 bg-neutral-900 text-white font-medium rounded-lg hover:bg-neutral-800 cursor-pointer whitespace-nowrap"
                  >
                    Set Up Waybill Range
                  </button>
                </div>
              )}

              {/* Bulk New & Pending Selection Bar */}
              {selectableInFiltered.length > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-neutral-200 rounded-xl px-4 py-3 text-xs">
                  <span className="text-neutral-700 tabular-nums font-medium">
                    {selectedOrders.length} selected ({newInFiltered.length} new · {pendingInFiltered.length} pending)
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    {newInFiltered.length > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedOrderIds(new Set(newInFiltered.map((o) => o.id)))
                        }
                        className="px-3 py-1.5 border border-amber-300 bg-amber-50 text-amber-900 rounded-lg hover:bg-amber-100 cursor-pointer"
                      >
                        Select All New
                      </button>
                    )}
                    {pendingInFiltered.length > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedOrderIds(new Set(pendingInFiltered.map((o) => o.id)))
                        }
                        className="px-3 py-1.5 border border-neutral-300 rounded-lg hover:bg-neutral-50 cursor-pointer"
                      >
                        Select All Pending
                      </button>
                    )}
                    {selectedOrders.length > 0 && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedOrderIds(new Set());
                            setConfirmBulkReady(false);
                          }}
                          className="px-3 py-1.5 border border-neutral-300 rounded-lg hover:bg-neutral-50 cursor-pointer"
                        >
                          Clear
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmBulkReady(false);
                            setBatchModalOpen(true);
                          }}
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-neutral-900 text-white rounded-lg hover:bg-neutral-800 cursor-pointer"
                        >
                          <Tag className="w-3.5 h-3.5" />
                          <span>Assign Waybills &amp; Mark Ready</span>
                        </button>
                        {selectedOrders.some((o) => o.status === 'pending') &&
                          selectedOrders.every((o) => o.status === 'pending') &&
                          (confirmBulkReady ? (
                            <>
                              <button
                                type="button"
                                disabled={bulkBusy}
                                onClick={handleBulkMarkReadyDirect}
                                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-emerald-700 text-white rounded-lg hover:bg-emerald-800 disabled:opacity-60 cursor-pointer"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>
                                  {bulkBusy
                                    ? 'Updating...'
                                    : `Confirm Mark ${selectedOrders.length} Ready`}
                                </span>
                              </button>
                              <button
                                type="button"
                                disabled={bulkBusy}
                                onClick={() => setConfirmBulkReady(false)}
                                className="px-3 py-1.5 border border-neutral-300 bg-white text-neutral-700 rounded-lg hover:bg-neutral-50 cursor-pointer"
                              >
                                Cancel
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmBulkReady(true)}
                              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-emerald-700 text-white rounded-lg hover:bg-emerald-800 cursor-pointer"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>Quick Mark Ready</span>
                            </button>
                          ))}
                      </>
                    )}
                  </div>
                </div>
              )}

              {/* Orders Table */}
              <div className="bg-white border border-neutral-200 rounded-xl overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-neutral-50 border-b border-neutral-200 text-xs text-neutral-500">
                      <tr>
                        <th className="px-4 py-3 w-10"></th>
                        <th className="px-4 py-3 font-medium">Order / Waybill</th>
                        <th className="px-4 py-3 font-medium">Customer</th>
                        <th className="px-4 py-3 font-medium">Items</th>
                        <th className="px-4 py-3 font-medium">Status / Payment</th>
                        <th className="px-4 py-3 font-medium text-right">COD</th>
                        <th className="px-4 py-3 font-medium">Date</th>
                        <th className="px-4 py-3 font-medium text-right">Chat</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-100">
                      {filteredOrders.length === 0 ? (
                        <tr>
                          <td colSpan={8} className="px-4 py-14 text-center text-neutral-500">
                            No orders match the current filter.
                          </td>
                        </tr>
                      ) : (
                        filteredOrders.map((order) => (
                          <tr
                            key={order.id}
                            onClick={() => setActiveOrderId(order.id)}
                            className="hover:bg-neutral-50 cursor-pointer"
                          >
                            <td
                              className="px-4 py-3"
                              onClick={(e) => e.stopPropagation()}
                            >
                              {(order.status === 'customer_order' || order.status === 'pending') && (
                                <input
                                  type="checkbox"
                                  checked={selectedOrderIds.has(order.id)}
                                  onChange={() => toggleOrderSelection(order.id)}
                                  aria-label={`Select order ${order.orderNumber}`}
                                  className="accent-neutral-900 cursor-pointer w-4 h-4"
                                />
                              )}
                            </td>
                            <td className="px-4 py-3 whitespace-nowrap">
                              <p className="font-mono text-xs font-semibold text-neutral-900">
                                {order.orderNumber}
                              </p>
                              <p className="font-mono text-xs text-neutral-400">
                                {order.waybillId || 'No waybill'}
                              </p>
                            </td>
                            <td className="px-4 py-3">
                              <p className="font-medium text-neutral-900">{order.receiverName}</p>
                              <p className="text-xs font-mono text-neutral-500 tabular-nums">
                                {order.receiverPhone}
                              </p>
                            </td>
                            <td className="px-4 py-3">
                              <p className="text-xs text-neutral-700 truncate max-w-[220px]">
                                {order.description}
                              </p>
                              <div className="flex flex-wrap items-center gap-1.5 mt-1">
                                <span className="text-[11px] text-neutral-400 tabular-nums">
                                  {order.totalQty} item(s)
                                </span>
                                {order.items?.map((it, idx) => {
                                  const parsed = extractItemColor(it.name);
                                  if (!parsed.color) return null;
                                  return (
                                    <span
                                      key={`${order.id}-tblc-${idx}`}
                                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-neutral-100 border border-neutral-200 text-[10px] font-medium text-neutral-800"
                                    >
                                      <span
                                        className="w-2 h-2 rounded-full border border-black/20 shrink-0"
                                        style={{ backgroundColor: getColorSwatchHex(parsed.color) }}
                                        aria-hidden="true"
                                      />
                                      <span>{parsed.color}</span>
                                    </span>
                                  );
                                })}
                              </div>
                            </td>
                            <td className="px-4 py-3 whitespace-nowrap">
                              <span
                                className={`inline-block px-2 py-0.5 rounded-md text-xs font-medium ${
                                  ORDER_STATUS_META[order.status].colorClass
                                }`}
                              >
                                {ORDER_STATUS_META[order.status].label}
                              </span>
                              {order.codReceived ? (
                                <span className="ml-1.5 text-xs text-emerald-700 font-semibold">
                                  Paid
                                </span>
                              ) : (
                                order.status !== 'cancelled' &&
                                order.status !== 'returned' && (
                                  <span className="ml-1.5 text-xs text-amber-700 font-medium">
                                    Unpaid
                                  </span>
                                )
                              )}
                            </td>
                            <td className="px-4 py-3 text-right font-semibold text-neutral-900 tabular-nums whitespace-nowrap">
                              {formatRs(order.codAmount)}
                            </td>
                            <td className="px-4 py-3 text-xs text-neutral-500 whitespace-nowrap">
                              {formatDateTime(order.createdAt)}
                            </td>
                            <td
                              className="px-4 py-3 text-right whitespace-nowrap"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <a
                                href={getDirectOrderWhatsAppUrl(order)}
                                target="_blank"
                                rel="noopener noreferrer"
                                title={`Send WhatsApp to ${order.receiverName}`}
                                aria-label={`Send WhatsApp to ${order.receiverName}`}
                                className="inline-flex items-center justify-center p-2 rounded-lg border border-emerald-300 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 transition-colors"
                              >
                                <MessageCircle className="w-4 h-4" />
                              </a>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {tab === 'export' && (
            <CourierExportView
              orders={orders}
              opsSettings={opsSettings}
              shopName={storefrontSettings.shopName}
              isAdmin={isAdmin}
              onOpenSettings={() => setTab('settings')}
              initialMode={exportSubMode}
              onNotify={onNotify}
            />
          )}

          {tab === 'products' && (
            <ProductsManager
              products={products}
              productCosts={productCosts}
              isAdmin={isAdmin}
              onRefresh={loadAuxiliaryData}
              onNotify={onNotify}
            />
          )}

          {(tab === 'couriers' || tab === 'customers' || tab === 'team' || tab === 'settings') && (
            <SettingsAndTeamView
              section={tab}
              orders={orders}
              products={products}
              customers={customers}
              couriers={couriers}
              waybillRanges={waybillRanges}
              staffRoles={staffRoles}
              activityLogs={activityLogs}
              storefrontSettings={storefrontSettings}
              opsSettings={opsSettings}
              nextOrderNumber={nextOrderNumber}
              isAdmin={isAdmin}
              onRefresh={loadAuxiliaryData}
              onNotify={onNotify}
            />
          )}
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white border-t border-neutral-200 flex items-center justify-around px-1 pt-1.5 pb-[max(0.4rem,env(safe-area-inset-bottom))]">
        {navItems.slice(0, 4).map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setMobileMoreOpen(false);
                setTab(item.id);
              }}
              className={`relative flex flex-col items-center gap-0.5 px-2 py-1 text-[11px] font-medium cursor-pointer min-w-0 ${
                active ? 'text-neutral-900' : 'text-neutral-400'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="whitespace-nowrap truncate max-w-[68px]">
                {item.id === 'export' ? 'Export' : item.label.split(' ')[0]}
              </span>
              {item.badge !== undefined && (
                <span className="absolute -top-0.5 right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-amber-500 text-neutral-950 text-[10px] font-bold flex items-center justify-center">
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setMobileMoreOpen(true)}
          className={`flex flex-col items-center gap-0.5 px-2 py-1 text-[11px] font-medium cursor-pointer ${
            !navItems.slice(0, 4).some((n) => n.id === tab) ? 'text-neutral-900' : 'text-neutral-400'
          }`}
        >
          <Menu className="w-5 h-5" />
          <span className="whitespace-nowrap">More</span>
        </button>
      </nav>

      {/* Mobile More Menu Drawer */}
      {mobileMoreOpen && (
        <div
          className="md:hidden fixed inset-0 z-50 bg-neutral-950/50 backdrop-blur-xs flex items-end"
          onClick={() => setMobileMoreOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="More admin menu"
        >
          <div
            className="w-full bg-white rounded-t-2xl p-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] space-y-4 shadow-2xl max-h-[82dvh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-neutral-100 pb-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-lg bg-[#f5f5f5] border border-neutral-200 overflow-hidden shrink-0">
                  <img
                    src={BRAND_LOGO}
                    alt="MS Glowing"
                    className="w-full h-full object-cover scale-105"
                  />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-neutral-900">MS Glowing Admin</p>
                  <p className="text-[11px] text-neutral-500 truncate">{user.email}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMobileMoreOpen(false)}
                aria-label="Close menu"
                className="p-1.5 text-neutral-500 hover:text-neutral-900 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {navItems.slice(4).map((item) => {
                const Icon = item.icon;
                const active = tab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setTab(item.id);
                      setMobileMoreOpen(false);
                    }}
                    className={`flex items-center gap-2.5 px-3 py-3 rounded-xl text-left text-xs font-medium border cursor-pointer ${
                      active
                        ? 'bg-neutral-900 text-white border-neutral-900'
                        : 'bg-[#faf8f5] text-neutral-800 border-neutral-200 hover:bg-neutral-100'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="border-t border-neutral-100 pt-3 space-y-2">
              <button
                type="button"
                onClick={() => {
                  setMobileMoreOpen(false);
                  if (notifPermission === 'granted') {
                    void handleTestNotification();
                  } else {
                    void handleEnableNotifications();
                  }
                }}
                className={`w-full inline-flex items-center justify-center gap-1.5 py-2.5 px-3 border rounded-lg text-xs font-medium cursor-pointer ${
                  notifPermission === 'granted'
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                    : 'border-amber-300 bg-amber-50 text-amber-900'
                }`}
              >
                {notifPermission === 'granted' ? (
                  <BellRing className="w-3.5 h-3.5" />
                ) : (
                  <Bell className="w-3.5 h-3.5" />
                )}
                <span>
                  {notifPermission === 'granted' ? 'Send Test Order Alert' : 'Enable Order Alerts'}
                </span>
              </button>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    loadAuxiliaryData();
                    setMobileMoreOpen(false);
                  }}
                  className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 border border-neutral-300 rounded-lg text-xs font-medium text-neutral-800 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingData ? 'animate-spin' : ''}`} />
                  <span>Refresh</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileMoreOpen(false);
                    onBackToStore();
                  }}
                  className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 border border-neutral-300 rounded-lg text-xs font-medium text-neutral-800 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Storefront</span>
                </button>
              </div>
              <button
                type="button"
                onClick={() => {
                  setMobileMoreOpen(false);
                  handleLogout();
                }}
                className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 px-3 bg-rose-50 text-rose-700 border border-rose-200 rounded-lg text-xs font-medium cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign Out</span>
              </button>
              <a
                href={buildWhatsAppUrl(
                  DEVELOPER_PHONE_RAW,
                  `Hi ${DEVELOPER_NAME}, I saw your contact on the MS Glowing Admin Portal.`
                )}
                target="_blank"
                rel="noopener noreferrer"
                className="flex flex-col items-center gap-0.5 text-[11px] text-neutral-500 hover:text-neutral-900 pt-1 leading-relaxed"
              >
                <span>Developed by {DEVELOPER_NAME}</span>
                <span className="font-mono text-[11px] tabular-nums">{DEVELOPER_PHONE_DISPLAY}</span>
              </a>
            </div>
          </div>
        </div>
      )}

      {/* Modals */}
      <OrderFormModal
        open={orderFormOpen}
        editingOrder={editingOrder}
        products={products}
        productCosts={productCosts}
        customers={customers}
        couriers={couriers}
        waybillRanges={waybillRanges}
        existingWaybills={existingWaybills}
        opsSettings={opsSettings}
        nextOrderNumber={nextOrderNumber}
        isAdmin={isAdmin}
        onClose={() => {
          setOrderFormOpen(false);
          setEditingOrder(null);
          loadAuxiliaryData();
        }}
        onRangesChanged={loadAuxiliaryData}
        onOpenScanner={(cb) => setScannerCallback(() => cb)}
        onNotify={onNotify}
      />

      <OrderDetailPanel
        order={activeOrder}
        shopName={storefrontSettings.shopName}
        opsSettings={opsSettings}
        productCosts={productCosts}
        waybillRanges={waybillRanges}
        existingWaybills={existingWaybills}
        isAdmin={isAdmin}
        onClose={() => setActiveOrderId(null)}
        onEdit={(order) => {
          setActiveOrderId(null);
          setEditingOrder(order);
          setOrderFormOpen(true);
        }}
        onOpenScanner={(cb) => setScannerCallback(() => cb)}
        onOpenCouriers={() => setTab('couriers')}
        onNotify={onNotify}
      />

      <BatchWaybillModal
        open={batchModalOpen}
        orders={selectedOrders}
        couriers={couriers}
        waybillRanges={waybillRanges}
        existingWaybills={existingWaybills}
        opsSettings={opsSettings}
        productCosts={productCosts}
        isAdmin={isAdmin}
        onClose={() => setBatchModalOpen(false)}
        onSuccess={() => {
          setSelectedOrderIds(new Set());
          loadAuxiliaryData();
        }}
        onRangesChanged={loadAuxiliaryData}
        onOpenScanner={(cb) => setScannerCallback(() => cb)}
        onNotify={onNotify}
      />

      <BarcodeScannerModal
        open={scannerCallback !== null}
        onClose={() => setScannerCallback(null)}
        onScan={(value) => {
          scannerCallback?.(value);
          setScannerCallback(null);
          onNotify(`Scanned ${value}`, 'success');
        }}
      />
    </div>
  );
}
