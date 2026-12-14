import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  Bell,
  Bike,
  CheckCircle2,
  ChefHat,
  Clock,
  Coffee,
  Copy,
  Database,
  Download,
  Lock,
  Navigation,
  Package,
  Plug,
  Plus,
  Printer,
  RefreshCw,
  Tag,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  DEFAULT_STORE_SETTINGS,
  formatRupiah,
  getTierForPoints,
  MENU_CATEGORIES,
  PRODUCT_IMAGES,
  resolveProductImage,
  SEED_LOYALTY_REWARDS,
  SEED_PRODUCT_OPTIONS,
  SEED_PRODUCTS,
  SEED_VOUCHERS,
} from '../data/seedCatalog';
import { MOBILE_CLIENT_BLUEPRINT, RELATIONAL_SQL_SCHEMA } from '../docs/sqlSchema';
import {
  COURIER_PROVIDERS,
  generateCourierDriver,
  interpolateAlongPath,
  type LatLngPoint,
} from '../lib/deliveryCourier';
import { ADMIN_EMAIL, db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  mapPaymentMethodToDeviceChannel,
  SEED_PAYMENT_DEVICES,
} from '../lib/paymentDevices';
import {
  dispatchThermalPrint,
  SEED_THERMAL_PRINTERS,
} from '../lib/thermalPrinter';
import { BANDUNG_CITY_VIEWPORT, useOutletLocation } from '../lib/useOutletLocation';
import type {
  DeliveryProvider,
  DeliveryTrackingStatus,
  LoyaltyReward,
  Order,
  OrderItem,
  OrderStatus,
  PaymentDevice,
  Product,
  ProductCategory,
  ProductOption,
  StoreSettings,
  ThermalPrinterDevice,
  ThermalPrinterRole,
  UserProfile,
  Voucher,
} from '../types';
import { BrandLogo } from './BrandLogo';
import { LiveDeliveryMap } from './LiveDeliveryMap';
import { PaymentDevicePanel } from './PaymentDevicePanel';
import {
  ThermalPrinterPanel,
  ThermalReceiptPreviewModal,
} from './ThermalPrinterPanel';

interface AdminDashboardProps {
  authReady: boolean;
  currentUserEmail: string | null;
  currentUserUid: string | null;
  isAdmin: boolean;
  products: Product[];
  productOptions: ProductOption[];
  vouchers: Voucher[];
  rewards: LoyaltyReward[];
  storeSettings: StoreSettings;
  paymentDevices: PaymentDevice[];
  onSignIn: () => void;
}

type AdminTab =
  | 'orders'
  | 'devices'
  | 'printers'
  | 'menu'
  | 'promo'
  | 'analytics'
  | 'architecture';

function playOrderChime() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    [587.33, 880].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.14);
      gain.gain.setValueAtTime(0.08, now + idx * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.14 + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.14);
      osc.stop(now + idx * 0.14 + 0.36);
    });
  } catch {
    // Ignore audio context restriction before user gesture
  }
}

function toDateValue(ts: unknown): Date {
  if (!ts) return new Date();
  if (ts instanceof Date) return ts;
  if (typeof ts === 'object' && ts !== null && 'toDate' in ts && typeof (ts as { toDate: () => Date }).toDate === 'function') {
    return (ts as { toDate: () => Date }).toDate();
  }
  return new Date();
}

export function AdminDashboard({
  authReady,
  currentUserEmail,
  isAdmin,
  products,
  productOptions,
  vouchers,
  rewards,
  storeSettings,
  paymentDevices,
  onSignIn,
}: AdminDashboardProps) {
  const [activeTab, setActiveTab] = useState<AdminTab>('orders');
  const [orders, setOrders] = useState<Order[]>([]);
  const [orderItemsMap, setOrderItemsMap] = useState<Record<string, OrderItem[]>>({});
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [newOrderBanner, setNewOrderBanner] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<'active' | 'unpaid' | 'all'>('active');
  const prevReceivedIdsRef = useRef<Set<string>>(new Set());
  const initialOrdersLoadedRef = useRef(false);
  const { outletPoint } = useOutletLocation();
  const routePathsRef = useRef<Record<string, LatLngPoint[]>>({});
  const [expandedDeliveryMapId, setExpandedDeliveryMapId] = useState<string | null>(null);
  const [thermalPrinters, setThermalPrinters] = useState<ThermalPrinterDevice[]>(() =>
    SEED_THERMAL_PRINTERS.map((p) => ({ ...p })),
  );
  const [printPreviewState, setPrintPreviewState] = useState<{
    printer: ThermalPrinterDevice;
    order: Order;
  } | null>(null);

  // Sync / Seeding state
  const [syncingSeed, setSyncingSeed] = useState(false);
  const [adminToast, setAdminToast] = useState<string | null>(null);

  // Menu form state
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [showProductForm, setShowProductForm] = useState(false);
  const [prodName, setProdName] = useState('');
  const [prodCat, setProdCat] = useState<ProductCategory>('Kopi Susu Gula Aren');
  const [prodPrice, setProdPrice] = useState('24000');
  const [prodDesc, setProdDesc] = useState('');
  const [prodImageKey, setProdImageKey] = useState('kopi_susu_aren');
  const [prodImageUrl, setProdImageUrl] = useState('');
  const [prodPrep, setProdPrep] = useState('10');
  const [prodBestSeller, setProdBestSeller] = useState(false);
  const [prodCustomizable, setProdCustomizable] = useState(true);

  // Voucher form state
  const [vchCode, setVchCode] = useState('');
  const [vchTitle, setVchTitle] = useState('');
  const [vchType, setVchType] = useState<'fixed' | 'percent'>('fixed');
  const [vchValue, setVchValue] = useState('10000');
  const [vchMin, setVchMin] = useState('30000');
  const [vchMax, setVchMax] = useState('20000');
  const [vchValidUntil, setVchValidUntil] = useState('2026-12-31');

  // Settings form state
  const [pointsRatio, setPointsRatio] = useState(String(storeSettings.pointsPerTenThousand));
  const [prepEstimateInput, setPrepEstimateInput] = useState(storeSettings.prepEstimate);
  const [isOpenInput, setIsOpenInput] = useState(storeSettings.isOpen);

  // Analytics filter
  const [reportPeriod, setReportPeriod] = useState<'daily' | 'weekly' | 'monthly' | 'all'>('all');
  const [copiedSql, setCopiedSql] = useState(false);

  useEffect(() => {
    setPointsRatio(String(storeSettings.pointsPerTenThousand));
    setPrepEstimateInput(storeSettings.prepEstimate);
    setIsOpenInput(storeSettings.isOpen);
  }, [storeSettings]);

  const showToast = (msg: string) => {
    setAdminToast(msg);
    window.setTimeout(() => setAdminToast(null), 3200);
  };

  // Real-time Orders Listener (Admin only)
  useEffect(() => {
    if (!authReady || !isAdmin) return;
    const q = query(
      collection(db, 'orders'),
      orderBy('createdAt', 'desc'),
      limit(60),
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => d.data() as Order);
        setOrders(list);

        const receivedIds = new Set(
          list.filter((o) => o.status === 'received').map((o) => o.id),
        );
        if (initialOrdersLoadedRef.current) {
          for (const o of list) {
            if (o.status === 'received' && !prevReceivedIdsRef.current.has(o.id)) {
              setNewOrderBanner(`Pesanan Baru Masuk: ${o.orderNumber} (${o.customerName})`);
              if (soundEnabled) {
                playOrderChime();
              }
              break;
            }
          }
        }
        prevReceivedIdsRef.current = receivedIds;
        initialOrdersLoadedRef.current = true;
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'orders');
      },
    );
    return unsub;
  }, [authReady, isAdmin, soundEnabled]);

  // Load items for visible orders
  useEffect(() => {
    if (!isAdmin || orders.length === 0) return;
    const missing = orders.filter((o) => !orderItemsMap[o.id]).slice(0, 12);
    if (missing.length === 0) return;

    missing.forEach(async (ord) => {
      try {
        const snap = await getDocs(collection(db, 'orders', ord.id, 'items'));
        const items = snap.docs.map((d) => d.data() as OrderItem);
        setOrderItemsMap((prev) => ({ ...prev, [ord.id]: items }));
      } catch {
        // Ignore transient item load
      }
    });
  }, [isAdmin, orders, orderItemsMap]);

  // Real-time Thermal Printers Listener (Admin only)
  useEffect(() => {
    if (!authReady || !isAdmin) return;
    const unsubPrinters = onSnapshot(
      query(collection(db, 'printer_devices'), limit(10)),
      (snap) => {
        if (!snap.empty) {
          setThermalPrinters(snap.docs.map((d) => d.data() as ThermalPrinterDevice));
        }
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'printer_devices');
      },
    );
    return unsubPrinters;
  }, [authReady, isAdmin]);

  // Analytics computations (placed before early return so hooks are unconditional)
  const filteredReportOrders = useMemo(() => {
    const now = Date.now();
    return orders.filter((o) => {
      if (o.status === 'cancelled') return false;
      if (reportPeriod === 'all') return true;
      const created = toDateValue(o.createdAt).getTime();
      const diffDays = (now - created) / (1000 * 60 * 60 * 24);
      if (reportPeriod === 'daily') return diffDays <= 1;
      if (reportPeriod === 'weekly') return diffDays <= 7;
      return diffDays <= 30;
    });
  }, [orders, reportPeriod]);

  const analytics = useMemo(() => {
    const totalRevenue = filteredReportOrders.reduce((s, o) => s + o.totalAmount, 0);
    const totalTx = filteredReportOrders.length;
    const avgTx = totalTx > 0 ? Math.round(totalRevenue / totalTx) : 0;

    const pmCounts: Record<string, number> = {};
    filteredReportOrders.forEach((o) => {
      pmCounts[o.paymentMethod] = (pmCounts[o.paymentMethod] || 0) + 1;
    });
    const sortedPm = Object.entries(pmCounts).sort((a, b) => b[1] - a[1]);
    const topPaymentMethod = sortedPm[0]?.[0] || 'QRIS';

    const topProducts = [...products]
      .sort((a, b) => b.salesCount - a.salesCount)
      .slice(0, 5);

    return {
      totalRevenue,
      totalTx,
      avgTx,
      topPaymentMethod,
      sortedPm,
      topProducts,
    };
  }, [filteredReportOrders, products]);

  // Admin Login Gate
  if (!isAdmin) {
    return (
      <div className="max-w-md mx-auto py-14 px-4">
        <div className="bg-white rounded-2xl border border-[#4A2E1B]/12 p-7 text-center space-y-5 shadow-xs">
          <div className="flex justify-center">
            <BrandLogo size="lg" />
          </div>
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#9E5329]">
              <Lock className="w-3.5 h-3.5" />
              <span>Portal Kasir & Barista</span>
            </div>
            <h2 className="mt-1 font-[var(--font-display)] text-2xl font-bold text-[#4A2E1B]">
              Admin Goedang Kopi Braga
            </h2>
            <p className="mt-2 text-xs text-[#4A2E1B]/75 leading-relaxed">
              Masuk menggunakan akun pengelola outlet ({ADMIN_EMAIL}) untuk mengelola
              pesanan masuk secara real-time, stok menu, voucher, dan laporan omzet.
            </p>
            {currentUserEmail && (
              <p className="mt-2 text-xs text-red-700 font-medium">
                Akun saat ini ({currentUserEmail}) belum terdaftar sebagai admin outlet.
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onSignIn}
            className="w-full min-h-[46px] px-5 py-3 rounded-xl bg-[#4A2E1B] hover:bg-[#3A2314] text-white text-sm font-semibold transition-colors"
          >
            Masuk sebagai Admin Outlet
          </button>
        </div>
      </div>
    );
  }

  const handleSyncSeedToCloud = async () => {
    setSyncingSeed(true);
    try {
      const [
        existingProductsSnap,
        existingOptionsSnap,
        existingVouchersSnap,
        existingRewardsSnap,
        existingSettingsSnap,
        existingDevicesSnap,
        existingPrintersSnap,
      ] = await Promise.all([
        getDocs(collection(db, 'products')),
        getDocs(collection(db, 'product_options')),
        getDocs(collection(db, 'vouchers')),
        getDocs(collection(db, 'loyalty_rewards')),
        getDoc(doc(db, 'settings', 'braga_main')),
        getDocs(collection(db, 'payment_devices')),
        getDocs(collection(db, 'printer_devices')),
      ]);

      const existingProductIds = new Set(existingProductsSnap.docs.map((d) => d.id));
      const existingOptionIds = new Set(existingOptionsSnap.docs.map((d) => d.id));
      const existingVoucherIds = new Set(existingVouchersSnap.docs.map((d) => d.id));
      const existingRewardIds = new Set(existingRewardsSnap.docs.map((d) => d.id));
      const existingDeviceIds = new Set(existingDevicesSnap.docs.map((d) => d.id));
      const existingPrinterIds = new Set(existingPrintersSnap.docs.map((d) => d.id));

      const batch = writeBatch(db);

      SEED_PRODUCTS.forEach((p) => {
        const ref = doc(db, 'products', p.id);
        if (existingProductIds.has(p.id)) {
          batch.update(ref, {
            name: p.name.slice(0, 100),
            category: p.category,
            description: p.description.slice(0, 400),
            price: p.price,
            imageKey: p.imageKey.slice(0, 120),
            imageUrl: p.imageUrl.slice(0, 500),
            isBestSeller: p.isBestSeller,
            isCustomizable: p.isCustomizable,
            prepMinutes: p.prepMinutes,
            updatedAt: serverTimestamp(),
          });
        } else {
          batch.set(ref, {
            ...p,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      });

      SEED_PRODUCT_OPTIONS.forEach((opt) => {
        const ref = doc(db, 'product_options', opt.id);
        if (existingOptionIds.has(opt.id)) {
          batch.update(ref, {
            group: opt.group,
            label: opt.label.slice(0, 60),
            extraPrice: opt.extraPrice,
            sortOrder: opt.sortOrder,
            updatedAt: serverTimestamp(),
          });
        } else {
          batch.set(ref, {
            ...opt,
            updatedAt: serverTimestamp(),
          });
        }
      });

      SEED_VOUCHERS.forEach((v) => {
        const ref = doc(db, 'vouchers', v.id);
        if (existingVoucherIds.has(v.id)) {
          batch.update(ref, {
            code: v.code,
            title: v.title.slice(0, 100),
            discountType: v.discountType,
            discountValue: v.discountValue,
            minPurchase: v.minPurchase,
            maxDiscount: v.maxDiscount,
            validUntil: v.validUntil,
            updatedAt: serverTimestamp(),
          });
        } else {
          batch.set(ref, {
            ...v,
            updatedAt: serverTimestamp(),
          });
        }
      });

      SEED_LOYALTY_REWARDS.forEach((r) => {
        const ref = doc(db, 'loyalty_rewards', r.id);
        if (existingRewardIds.has(r.id)) {
          batch.update(ref, {
            title: r.title.slice(0, 100),
            description: r.description.slice(0, 250),
            pointsCost: r.pointsCost,
            voucherCode: r.voucherCode.slice(0, 30),
            discountValue: r.discountValue,
            updatedAt: serverTimestamp(),
          });
        } else {
          batch.set(ref, {
            ...r,
            updatedAt: serverTimestamp(),
          });
        }
      });

      const settingsRef = doc(db, 'settings', 'braga_main');
      const settingsPayload = {
        id: 'braga_main',
        outletName: (storeSettings.outletName || DEFAULT_STORE_SETTINGS.outletName).slice(0, 100),
        address: (storeSettings.address || DEFAULT_STORE_SETTINGS.address).slice(0, 200),
        isOpen: typeof storeSettings.isOpen === 'boolean' ? storeSettings.isOpen : true,
        openHours: (storeSettings.openHours || DEFAULT_STORE_SETTINGS.openHours).slice(0, 60),
        prepEstimate: (storeSettings.prepEstimate || DEFAULT_STORE_SETTINGS.prepEstimate).slice(0, 60),
        pointsPerTenThousand: Math.max(1, Math.min(1000, storeSettings.pointsPerTenThousand || 10)),
        updatedAt: serverTimestamp(),
      };
      if (existingSettingsSnap.exists()) {
        batch.update(settingsRef, settingsPayload);
      } else {
        batch.set(settingsRef, settingsPayload);
      }

      SEED_PAYMENT_DEVICES.forEach((dev) => {
        const ref = doc(db, 'payment_devices', dev.id);
        if (!existingDeviceIds.has(dev.id)) {
          batch.set(ref, {
            ...dev,
            updatedAt: serverTimestamp(),
          });
        }
      });

      SEED_THERMAL_PRINTERS.forEach((pr) => {
        const ref = doc(db, 'printer_devices', pr.id);
        if (!existingPrinterIds.has(pr.id)) {
          batch.set(ref, {
            ...pr,
            updatedAt: serverTimestamp(),
          });
        }
      });

      await batch.commit();
      showToast('Katalog menu, opsi kustomisasi, voucher, dan pengaturan berhasil disinkronkan ke Cloud.');
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'products/seed');
    } finally {
      setSyncingSeed(false);
    }
  };

  const getOrderSchemaDefaults = (order: Order) => ({
    deliveryProvider: (['', 'Gojek', 'Grab', 'inDriver'].includes(order.deliveryProvider)
      ? order.deliveryProvider
      : '') as Order['deliveryProvider'],
    deliveryDistanceKm: Math.max(0, Math.min(100, Number(order.deliveryDistanceKm) || 0)),
    deliveryDurationText: (order.deliveryDurationText || '').slice(0, 40),
    customerLat: Math.max(-90, Math.min(90, Number(order.customerLat) || 0)),
    customerLng: Math.max(-180, Math.min(180, Number(order.customerLng) || 0)),
    driverLat: Math.max(-90, Math.min(90, Number(order.driverLat) || 0)),
    driverLng: Math.max(-180, Math.min(180, Number(order.driverLng) || 0)),
    driverName: (order.driverName || '').slice(0, 80),
    driverPhone: (order.driverPhone || '').slice(0, 25),
    driverPlate: (order.driverPlate || '').slice(0, 24),
    deliveryTrackingStatus: ([
      '',
      'searching_driver',
      'driver_assigned',
      'picked_up',
      'on_the_way',
      'arrived',
    ].includes(order.deliveryTrackingStatus)
      ? order.deliveryTrackingStatus
      : '') as Order['deliveryTrackingStatus'],
    paymentReference: (order.paymentReference || '').slice(0, 64),
    paymentCode: (order.paymentCode || '').slice(0, 160),
    paymentExpiresAt: (order.paymentExpiresAt || '').slice(0, 40),
    paidAt: (order.paidAt || '').slice(0, 40),
  });

  const handleDispatchCourier = async (
    order: Order,
    provider: Exclude<DeliveryProvider, ''>,
  ) => {
    try {
      const origin = outletPoint || BANDUNG_CITY_VIEWPORT;
      const driver = generateCourierDriver(provider, order.orderNumber);
      await updateDoc(doc(db, 'orders', order.id), {
        ...getOrderSchemaDefaults(order),
        deliveryProvider: provider,
        driverName: driver.driverName.slice(0, 80),
        driverPhone: driver.driverPhone.slice(0, 25),
        driverPlate: driver.driverPlate.slice(0, 24),
        driverLat: Math.max(-90, Math.min(90, origin.lat)),
        driverLng: Math.max(-180, Math.min(180, origin.lng)),
        deliveryTrackingStatus: 'driver_assigned',
        updatedAt: serverTimestamp(),
      });
      setExpandedDeliveryMapId(order.id);
      showToast(`Driver ${provider} (${driver.driverName}) ditugaskan ke ${order.orderNumber}`);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `orders/${order.id}`);
    }
  };

  const handleUpdateCourierProgress = async (
    order: Order,
    trackingStatus: Exclude<DeliveryTrackingStatus, ''>,
    progress01: number,
  ) => {
    try {
      const origin = outletPoint || BANDUNG_CITY_VIEWPORT;
      const dest: LatLngPoint =
        order.customerLat || order.customerLng
          ? { lat: order.customerLat, lng: order.customerLng }
          : origin;
      const routePts = routePathsRef.current[order.id] || [];
      const driverPos = interpolateAlongPath(routePts, origin, dest, progress01);
      const activeProvider: Exclude<DeliveryProvider, ''> =
        order.deliveryProvider === 'Grab' || order.deliveryProvider === 'inDriver'
          ? order.deliveryProvider
          : 'Gojek';
      const driver = order.driverName
        ? {
            driverName: order.driverName,
            driverPhone: order.driverPhone || '',
            driverPlate: order.driverPlate || '',
          }
        : generateCourierDriver(activeProvider, order.orderNumber);

      await updateDoc(doc(db, 'orders', order.id), {
        ...getOrderSchemaDefaults(order),
        deliveryProvider: activeProvider,
        driverName: driver.driverName.slice(0, 80),
        driverPhone: driver.driverPhone.slice(0, 25),
        driverPlate: driver.driverPlate.slice(0, 24),
        driverLat: Math.max(-90, Math.min(90, Number(driverPos.lat) || origin.lat)),
        driverLng: Math.max(-180, Math.min(180, Number(driverPos.lng) || origin.lng)),
        deliveryTrackingStatus: trackingStatus,
        updatedAt: serverTimestamp(),
      });
      showToast(`Posisi kurir ${activeProvider} (${order.orderNumber}) diperbarui real-time.`);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `orders/${order.id}`);
    }
  };

  const handleAdvanceOrder = async (order: Order, nextStatus: OrderStatus) => {
    try {
      const willBePaid = nextStatus !== 'cancelled' && order.paymentStatus !== 'paid';
      await updateDoc(doc(db, 'orders', order.id), {
        ...getOrderSchemaDefaults(order),
        status: nextStatus,
        paymentStatus: nextStatus === 'cancelled' ? order.paymentStatus : 'paid',
        paidAt: willBePaid ? new Date().toISOString() : (order.paidAt || '').slice(0, 40),
        updatedAt: serverTimestamp(),
      });

      if (nextStatus === 'completed' && order.pointsEarned > 0) {
        const userRef = doc(db, 'users', order.userId);
        const userSnap = await getDoc(userRef);
        if (userSnap.exists()) {
          const profile = userSnap.data() as UserProfile;
          const newPoints = profile.points + order.pointsEarned;
          const newTier = getTierForPoints(newPoints);
          await updateDoc(userRef, {
            points: newPoints,
            tier: newTier,
            totalOrders: (profile.totalOrders || 0) + 1,
            updatedAt: serverTimestamp(),
          });
          const logId = `log_${Date.now()}_earn`;
          await setDoc(doc(db, 'loyalty_logs', logId), {
            id: logId,
            userId: order.userId,
            orderId: order.id,
            type: 'earn',
            pointsDelta: order.pointsEarned,
            description: `Poin pesanan ${order.orderNumber} selesai`,
            createdAt: serverTimestamp(),
          });
        }
      }
      if (nextStatus === 'received') {
        const cashierPrinter = thermalPrinters.find(
          (p) => p.role === 'cashier' && p.status !== 'disconnected',
        );
        if (cashierPrinter?.autoPrintOnPaid) {
          const printRes = await dispatchThermalPrint({
            printer: cashierPrinter,
            order: { ...order, status: 'received', paymentStatus: 'paid' },
            items: orderItemsMap[order.id] || [],
          });
          if (printRes.dispatchedToHardware) {
            showToast(`Pesanan ${order.orderNumber} lunas & dicetak ke ${cashierPrinter.printerName}.`);
            return;
          }
        }
      }
      showToast(`Pesanan ${order.orderNumber} diperbarui ke status: ${nextStatus}`);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `orders/${order.id}`);
    }
  };

  const handlePrintOrderThermal = async (
    order: Order,
    role: ThermalPrinterRole,
  ) => {
    const printer =
      thermalPrinters.find((p) => p.role === role) ||
      SEED_THERMAL_PRINTERS.find((p) => p.role === role) ||
      SEED_THERMAL_PRINTERS[0];
    if (printer.status === 'disconnected') {
      showToast(`${printer.printerName} sedang terputus. Hubungkan di tab Printer Thermal.`);
      return;
    }
    const items = orderItemsMap[order.id] || [];
    const res = await dispatchThermalPrint({ printer, order, items });
    showToast(res.message);
    if (!res.dispatchedToHardware) {
      setPrintPreviewState({ printer, order });
    }
  };

  const handleToggleProductStock = async (product: Product) => {
    try {
      const ref = doc(db, 'products', product.id);
      const snap = await getDoc(ref);
      if (snap.exists()) {
        await updateDoc(ref, {
          isAvailable: !product.isAvailable,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(ref, {
          id: product.id,
          name: product.name.slice(0, 100),
          category: product.category,
          description: product.description.slice(0, 400),
          price: product.price,
          imageKey: product.imageKey.slice(0, 120),
          imageUrl: product.imageUrl.slice(0, 500),
          isAvailable: !product.isAvailable,
          isBestSeller: product.isBestSeller,
          isCustomizable: product.isCustomizable,
          prepMinutes: product.prepMinutes,
          salesCount: product.salesCount,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      showToast(`${product.name} kini ${!product.isAvailable ? 'Tersedia' : 'Sold Out'}.`);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `products/${product.id}`);
    }
  };

  const handleToggleOptionStock = async (opt: ProductOption) => {
    try {
      const ref = doc(db, 'product_options', opt.id);
      const snap = await getDoc(ref);
      if (snap.exists()) {
        await updateDoc(ref, {
          isAvailable: !opt.isAvailable,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(ref, {
          id: opt.id,
          group: opt.group,
          label: opt.label.slice(0, 60),
          extraPrice: opt.extraPrice,
          isAvailable: !opt.isAvailable,
          sortOrder: opt.sortOrder,
          updatedAt: serverTimestamp(),
        });
      }
      showToast(`Opsi ${opt.label} kini ${!opt.isAvailable ? 'Tersedia' : 'Sold Out'}.`);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `product_options/${opt.id}`);
    }
  };

  const openNewProductForm = () => {
    setEditingProduct(null);
    setProdName('');
    setProdCat('Kopi Susu Gula Aren');
    setProdPrice('24000');
    setProdDesc('');
    setProdImageKey('kopi_susu_aren');
    setProdImageUrl('');
    setProdPrep('10');
    setProdBestSeller(false);
    setProdCustomizable(true);
    setShowProductForm(true);
  };

  const openEditProductForm = (p: Product) => {
    setEditingProduct(p);
    setProdName(p.name);
    setProdCat(p.category);
    setProdPrice(String(p.price));
    setProdDesc(p.description);
    setProdImageKey(p.imageKey || 'kopi_susu_aren');
    setProdImageUrl(p.imageUrl || '');
    setProdPrep(String(p.prepMinutes));
    setProdBestSeller(p.isBestSeller);
    setProdCustomizable(p.isCustomizable);
    setShowProductForm(true);
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    const priceNum = Math.max(1000, Number(prodPrice) || 20000);
    const prepNum = Math.max(1, Math.min(60, Number(prodPrep) || 10));
    const id = editingProduct?.id || `prod_${Date.now()}`;
    const resolvedUrl =
      prodImageUrl.trim() || PRODUCT_IMAGES[prodImageKey] || PRODUCT_IMAGES.kopi_susu_aren;

    try {
      const ref = doc(db, 'products', id);
      const snap = editingProduct ? await getDoc(ref) : null;
      if (snap?.exists()) {
        await updateDoc(ref, {
          name: prodName.trim().slice(0, 100),
          category: prodCat,
          description: prodDesc.trim().slice(0, 400),
          price: priceNum,
          imageKey: prodImageKey.slice(0, 120),
          imageUrl: resolvedUrl.slice(0, 500),
          isBestSeller: prodBestSeller,
          isCustomizable: prodCustomizable,
          prepMinutes: prepNum,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(ref, {
          id,
          name: prodName.trim().slice(0, 100),
          category: prodCat,
          description: prodDesc.trim().slice(0, 400),
          price: priceNum,
          imageKey: prodImageKey.slice(0, 120),
          imageUrl: resolvedUrl.slice(0, 500),
          isAvailable: editingProduct ? editingProduct.isAvailable : true,
          isBestSeller: prodBestSeller,
          isCustomizable: prodCustomizable,
          prepMinutes: prepNum,
          salesCount: editingProduct ? editingProduct.salesCount : 0,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      setShowProductForm(false);
      showToast(`Menu "${prodName.trim()}" berhasil disimpan.`);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `products/${id}`);
    }
  };

  const handleDeleteProduct = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'products', id));
      showToast('Menu berhasil dihapus.');
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `products/${id}`);
    }
  };

  const handleCreateVoucher = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCode = vchCode.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    if (cleanCode.length < 2) return;
    const id = `vch_${cleanCode.toLowerCase()}_${Date.now().toString().slice(-4)}`;
    try {
      await setDoc(doc(db, 'vouchers', id), {
        id,
        code: cleanCode.slice(0, 30),
        title: (vchTitle.trim() || `Promo ${cleanCode}`).slice(0, 100),
        discountType: vchType,
        discountValue: Math.max(1, Math.min(5000000, Number(vchValue) || 10000)),
        minPurchase: Math.max(0, Number(vchMin) || 0),
        maxDiscount: Math.max(0, Number(vchMax) || 0),
        validUntil: (vchValidUntil || '2026-12-31').slice(0, 40),
        isActive: true,
        usageCount: 0,
        updatedAt: serverTimestamp(),
      });
      setVchCode('');
      setVchTitle('');
      showToast(`Voucher ${cleanCode} aktif.`);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `vouchers/${id}`);
    }
  };

  const handleToggleVoucher = async (v: Voucher) => {
    try {
      const ref = doc(db, 'vouchers', v.id);
      const snap = await getDoc(ref);
      if (snap.exists()) {
        await updateDoc(ref, {
          isActive: !v.isActive,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(ref, {
          id: v.id,
          code: v.code,
          title: v.title.slice(0, 100),
          discountType: v.discountType,
          discountValue: v.discountValue,
          minPurchase: v.minPurchase,
          maxDiscount: v.maxDiscount,
          validUntil: v.validUntil,
          isActive: !v.isActive,
          usageCount: v.usageCount,
          updatedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `vouchers/${v.id}`);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await setDoc(doc(db, 'settings', 'braga_main'), {
        id: 'braga_main',
        outletName: (storeSettings.outletName || DEFAULT_STORE_SETTINGS.outletName).slice(0, 100),
        address: (storeSettings.address || DEFAULT_STORE_SETTINGS.address).slice(0, 200),
        isOpen: isOpenInput,
        openHours: (storeSettings.openHours || DEFAULT_STORE_SETTINGS.openHours).slice(0, 60),
        prepEstimate: (prepEstimateInput.trim() || 'Siap dalam 10-15 menit').slice(0, 60),
        pointsPerTenThousand: Math.max(1, Math.min(1000, Number(pointsRatio) || 10)),
        updatedAt: serverTimestamp(),
      });
      showToast('Pengaturan outlet & rasio Braga Poin diperbarui.');
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'settings/braga_main');
    }
  };

  const handleExportCsv = () => {
    const headers = [
      'No Order',
      'Pelanggan',
      'Tipe',
      'Status',
      'Metode Pembayaran',
      'Subtotal',
      'Ongkir',
      'Diskon Voucher',
      'Potongan Poin',
      'Total Omzet',
      'Ringkasan Item',
    ];
    const rows = filteredReportOrders.map((o) => [
      o.orderNumber,
      `"${o.customerName.replace(/"/g, '""')}"`,
      o.orderMethod,
      o.status,
      o.paymentMethod,
      o.subtotal,
      o.deliveryFee,
      o.voucherDiscount,
      o.pointsDiscount,
      o.totalAmount,
      `"${o.itemsSummary.replace(/"/g, '""')}"`,
    ]);
    const csvContent = `\uFEFF${[headers.join(','), ...rows.map((r) => r.join(','))].join('\n')}`;
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `laporan-goedang-kopi-braga-${reportPeriod}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const displayedOrders =
    statusFilter === 'active'
      ? orders.filter((o) => !['completed', 'cancelled'].includes(o.status))
      : statusFilter === 'unpaid'
        ? orders.filter((o) => o.paymentStatus === 'pending' && o.status !== 'cancelled')
        : orders;

  const maxProductSales = Math.max(1, ...analytics.topProducts.map((p) => p.salesCount));

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      {/* Top Admin Toolbar */}
      <div className="bg-white rounded-2xl border border-[#4A2E1B]/12 p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <p className="text-xs text-[#9E5329] font-semibold">
            POS & Manajemen Outlet · Jl. Braga No. 17
          </p>
          <h1 className="font-[var(--font-display)] text-2xl font-bold text-[#4A2E1B]">
            Dashboard Kasir Goedang Kopi Braga
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setSoundEnabled((s) => !s)}
            className="min-h-[40px] px-3.5 py-2 rounded-xl border border-[#4A2E1B]/15 bg-[#FAF6F2] text-xs font-semibold text-[#4A2E1B] inline-flex items-center gap-1.5"
          >
            {soundEnabled ? (
              <Volume2 className="w-4 h-4 text-[#9E5329]" />
            ) : (
              <VolumeX className="w-4 h-4 text-[#4A2E1B]/50" />
            )}
            <span>{soundEnabled ? 'Suara Notifikasi Aktif' : 'Suara Bisu'}</span>
          </button>

          <button
            type="button"
            disabled={syncingSeed}
            onClick={handleSyncSeedToCloud}
            className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#4A2E1B] hover:bg-[#3A2314] text-white text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncingSeed ? 'animate-spin' : ''}`} />
            <span>{syncingSeed ? 'Menyinkronkan...' : 'Sinkronkan Menu Awal ke Cloud'}</span>
          </button>
        </div>
      </div>

      {/* Live New Order Notification Banner */}
      {newOrderBanner && (
        <div className="bg-[#9E5329] text-white rounded-2xl px-5 py-3.5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 text-sm font-semibold">
            <Bell className="w-4 h-4 shrink-0" />
            <span>{newOrderBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => setNewOrderBanner(null)}
            className="text-xs underline underline-offset-4 whitespace-nowrap"
          >
            Tutup
          </button>
        </div>
      )}

      {adminToast && (
        <div className="bg-[#4A2E1B] text-[#FAF6F2] rounded-xl px-4 py-3 text-xs font-medium flex items-center justify-between">
          <span>{adminToast}</span>
          <button type="button" onClick={() => setAdminToast(null)} className="underline">
            Tutup
          </button>
        </div>
      )}

      {/* Navigation Sub-tabs */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
        {(
          [
            { id: 'orders', label: 'Antrean Pesanan', icon: ChefHat },
            { id: 'devices', label: 'Perangkat Bayar', icon: Plug },
            { id: 'printers', label: 'Printer Thermal', icon: Printer },
            { id: 'menu', label: 'Menu & Stok', icon: Package },
            { id: 'promo', label: 'Voucher & Braga Poin', icon: Tag },
            { id: 'analytics', label: 'Laporan & Omzet', icon: BarChart3 },
            { id: 'architecture', label: 'Arsitektur & SQL', icon: Database },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`min-h-[42px] px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors ${
                active
                  ? 'bg-[#4A2E1B] text-white'
                  : 'bg-white text-[#4A2E1B] border border-[#4A2E1B]/12 hover:border-[#9E5329]'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: REAL-TIME KITCHEN & ORDER DISPLAY */}
      {activeTab === 'orders' && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setStatusFilter('active')}
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold ${
                  statusFilter === 'active'
                    ? 'bg-[#9E5329] text-white'
                    : 'bg-white border border-[#4A2E1B]/15 text-[#4A2E1B]'
                }`}
              >
                Antrean Aktif (
                {orders.filter((o) => !['completed', 'cancelled'].includes(o.status)).length})
              </button>
              <button
                type="button"
                onClick={() => setStatusFilter('unpaid')}
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold ${
                  statusFilter === 'unpaid'
                    ? 'bg-amber-700 text-white'
                    : 'bg-white border border-[#4A2E1B]/15 text-[#4A2E1B]'
                }`}
              >
                Belum Dibayar (
                {orders.filter((o) => o.paymentStatus === 'pending' && o.status !== 'cancelled').length})
              </button>
              <button
                type="button"
                onClick={() => setStatusFilter('all')}
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold ${
                  statusFilter === 'all'
                    ? 'bg-[#9E5329] text-white'
                    : 'bg-white border border-[#4A2E1B]/15 text-[#4A2E1B]'
                }`}
              >
                Semua Pesanan ({orders.length})
              </button>
            </div>
            <p className="text-xs text-[#4A2E1B]/65">
              Perubahan status langsung memperbarui layar HP pelanggan secara real-time.
            </p>
          </div>

          {displayedOrders.length === 0 ? (
            <div className="bg-white rounded-2xl border border-[#4A2E1B]/12 p-12 text-center">
              <Clock className="w-10 h-10 mx-auto text-[#4A2E1B]/30" />
              <p className="mt-3 text-sm font-semibold text-[#4A2E1B]">
                Belum ada pesanan di antrean
              </p>
              <p className="mt-1 text-xs text-[#4A2E1B]/65">
                Pesanan baru dari aplikasi pelanggan akan muncul otomatis di sini.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {displayedOrders.map((ord) => {
                const lineItems = orderItemsMap[ord.id] || [];
                return (
                  <div
                    key={ord.id}
                    className="bg-white rounded-2xl border border-[#4A2E1B]/12 p-5 flex flex-col justify-between space-y-4"
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="font-mono text-xs font-bold text-[#9E5329] tabular-nums">
                            {ord.orderNumber}
                          </p>
                          <h3 className="text-base font-bold text-[#4A2E1B]">
                            {ord.customerName}
                          </h3>
                          <p className="text-xs text-[#4A2E1B]/70 mt-0.5">
                            {ord.orderMethod === 'pickup'
                              ? 'Pick Up Outlet'
                              : ord.orderMethod === 'dine_in'
                                ? `Dine-In · ${ord.tableNumber || 'Tanpa No. Meja'}`
                                : `Delivery · ${ord.deliveryAddress}`}
                          </p>
                        </div>
                        <span className="text-xs font-semibold px-2.5 py-1 rounded-lg bg-[#FAF6F2] border border-[#4A2E1B]/15 text-[#4A2E1B]">
                          {ord.status}
                        </span>
                      </div>

                      {/* Item details */}
                      <div className="pt-3 border-t border-[#4A2E1B]/10 space-y-2">
                        {lineItems.length > 0 ? (
                          lineItems.map((it) => (
                            <div key={it.id} className="text-xs">
                              <p className="font-semibold text-[#4A2E1B]">
                                {it.quantity}x {it.productName}
                              </p>
                              {it.size !== 'Standar' && (
                                <p className="text-[#4A2E1B]/70">
                                  {it.size} · {it.temperature} · {it.sugarLevel}
                                  {it.iceLevel !== 'Tanpa Es' ? ` · ${it.iceLevel}` : ''}
                                </p>
                              )}
                              {it.addons.length > 0 && (
                                <p className="text-[#9E5329]">
                                  Add-on: {it.addons.join(', ')}
                                </p>
                              )}
                              {it.notes && (
                                <p className="text-[#4A2E1B] italic bg-[#FAF6F2] px-2 py-1 rounded mt-1">
                                  Catatan: {it.notes}
                                </p>
                              )}
                            </div>
                          ))
                        ) : (
                          <p className="text-xs text-[#4A2E1B]/80">{ord.itemsSummary}</p>
                        )}
                      </div>
                    </div>

                    <div className="pt-3 border-t border-[#4A2E1B]/10 space-y-3">
                      {ord.orderMethod === 'delivery' && (
                        <div className="rounded-xl p-3 bg-[#FAF6F2] border border-[#9E5329]/25 space-y-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 text-xs font-bold text-[#4A2E1B]">
                              <Bike className="w-3.5 h-3.5 text-[#9E5329]" />
                              <span>
                                {ord.deliveryProvider || 'Gojek'}
                                {ord.deliveryDistanceKm > 0
                                  ? ` · ${ord.deliveryDistanceKm.toFixed(1)} km`
                                  : ''}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedDeliveryMapId((prev) =>
                                  prev === ord.id ? null : ord.id,
                                )
                              }
                              className="text-[11px] font-semibold text-[#9E5329] underline underline-offset-2 inline-flex items-center gap-1"
                            >
                              <Navigation className="w-3 h-3" />
                              <span>
                                {expandedDeliveryMapId === ord.id ? 'Tutup Peta' : 'Peta & Kurir'}
                              </span>
                            </button>
                          </div>

                          <div className="grid grid-cols-3 gap-1.5">
                            {COURIER_PROVIDERS.map((cp) => {
                              const activeProv = ord.deliveryProvider === cp.id;
                              return (
                                <button
                                  key={cp.id}
                                  type="button"
                                  onClick={() => handleDispatchCourier(ord, cp.id)}
                                  className={`py-1.5 px-2 rounded-lg text-[11px] font-semibold border transition-colors ${
                                    activeProv
                                      ? 'bg-[#4A2E1B] text-white border-[#4A2E1B]'
                                      : 'bg-white text-[#4A2E1B] border-[#4A2E1B]/15 hover:border-[#9E5329]'
                                  }`}
                                >
                                  {cp.id}
                                </button>
                              );
                            })}
                          </div>

                          <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                            <button
                              type="button"
                              onClick={() =>
                                handleUpdateCourierProgress(ord, 'picked_up', 0.12)
                              }
                              className="py-1.5 px-2 rounded-lg bg-white border border-[#4A2E1B]/15 text-[#4A2E1B] font-semibold hover:border-[#9E5329]"
                            >
                              Kurir Ambil (12%)
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                handleUpdateCourierProgress(ord, 'on_the_way', 0.55)
                              }
                              className="py-1.5 px-2 rounded-lg bg-white border border-[#4A2E1B]/15 text-[#4A2E1B] font-semibold hover:border-[#9E5329]"
                            >
                              Di Jalan (55%)
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                handleUpdateCourierProgress(ord, 'on_the_way', 0.85)
                              }
                              className="py-1.5 px-2 rounded-lg bg-white border border-[#4A2E1B]/15 text-[#4A2E1B] font-semibold hover:border-[#9E5329]"
                            >
                              Dekat Tujuan (85%)
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                handleUpdateCourierProgress(ord, 'arrived', 1)
                              }
                              className="py-1.5 px-2 rounded-lg bg-emerald-700 text-white font-semibold"
                            >
                              Tiba di Lokasi
                            </button>
                          </div>

                          {expandedDeliveryMapId === ord.id && (
                            <div className="pt-1">
                              <LiveDeliveryMap
                                order={ord}
                                onRoutePathReady={(pts) => {
                                  routePathsRef.current[ord.id] = pts;
                                }}
                              />
                            </div>
                          )}
                        </div>
                      )}

                      <div className="rounded-xl p-2.5 bg-[#FAF6F2] border border-[#4A2E1B]/10 space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-[#4A2E1B]">
                            {ord.paymentMethod}
                          </span>
                          <span
                            className={`font-semibold ${
                              ord.paymentStatus === 'paid' ? 'text-emerald-700' : 'text-amber-700'
                            }`}
                          >
                            {ord.paymentStatus === 'paid' ? 'Sudah Dibayar (Lunas)' : 'Belum Dibayar'}
                          </span>
                        </div>
                        {(ord.paymentCode || ord.paymentReference) && (
                          <p className="text-[11px] font-mono text-[#4A2E1B]/70 truncate">
                            {ord.paymentCode || ord.paymentReference}
                          </p>
                        )}
                        {(() => {
                          const ch = mapPaymentMethodToDeviceChannel(ord.paymentMethod);
                          const dev = ch
                            ? paymentDevices.find((d) => d.channelKey === ch)
                            : undefined;
                          if (!dev) return null;
                          return (
                            <p className="text-[10px] font-mono text-[#4A2E1B]/60 truncate">
                              Terminal: {dev.terminalId} · {dev.status === 'connected' ? 'Terhubung' : dev.status}
                            </p>
                          );
                        })()}
                      </div>

                      <div className="flex items-center justify-between text-xs">
                        <span className="text-[#4A2E1B]/70">Total Tagihan</span>
                        <span className="font-mono font-bold text-sm text-[#4A2E1B] tabular-nums">
                          {formatRupiah(ord.totalAmount)}
                        </span>
                      </div>

                      {/* Quick Action Buttons */}
                      <div className="flex flex-wrap gap-2">
                        {ord.status === 'awaiting_payment' && (
                          <button
                            type="button"
                            onClick={() => handleAdvanceOrder(ord, 'received')}
                            className="flex-1 min-h-[40px] px-3 py-2 rounded-xl bg-emerald-700 text-white text-xs font-semibold"
                          >
                            Verifikasi Lunas & Terima
                          </button>
                        )}
                        {ord.status === 'received' && (
                          <button
                            type="button"
                            onClick={() => handleAdvanceOrder(ord, 'preparing')}
                            className="flex-1 min-h-[40px] px-3 py-2 rounded-xl bg-[#9E5329] text-white text-xs font-semibold"
                          >
                            Mulai Buat
                          </button>
                        )}
                        {ord.status === 'preparing' && (
                          <button
                            type="button"
                            onClick={() => handleAdvanceOrder(ord, 'ready')}
                            className="flex-1 min-h-[40px] px-3 py-2 rounded-xl bg-[#4A2E1B] text-white text-xs font-semibold"
                          >
                            Siap Diambil / Kirim
                          </button>
                        )}
                        {ord.status === 'ready' && (
                          <button
                            type="button"
                            onClick={() => handleAdvanceOrder(ord, 'completed')}
                            className="flex-1 min-h-[40px] px-3 py-2 rounded-xl bg-emerald-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Selesai (+{ord.pointsEarned} Poin)</span>
                          </button>
                        )}
                        {!['completed', 'cancelled'].includes(ord.status) && (
                          <button
                            type="button"
                            onClick={() => handleAdvanceOrder(ord, 'cancelled')}
                            className="min-h-[40px] px-3 py-2 rounded-xl border border-red-200 text-red-700 text-xs font-semibold hover:bg-red-50"
                          >
                            Batalkan
                          </button>
                        )}
                      </div>

                      <div className="grid grid-cols-2 gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => void handlePrintOrderThermal(ord, 'cashier')}
                          className="min-h-[34px] px-2.5 py-1.5 rounded-lg bg-[#FAF6F2] border border-[#4A2E1B]/15 hover:border-[#9E5329] text-[11px] font-semibold text-[#4A2E1B] inline-flex items-center justify-center gap-1"
                        >
                          <Printer className="w-3 h-3 text-[#9E5329]" />
                          <span>Cetak Struk</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handlePrintOrderThermal(ord, 'kitchen')}
                          className="min-h-[34px] px-2.5 py-1.5 rounded-lg bg-[#FAF6F2] border border-[#4A2E1B]/15 hover:border-[#9E5329] text-[11px] font-semibold text-[#4A2E1B] inline-flex items-center justify-center gap-1"
                        >
                          <ChefHat className="w-3 h-3 text-[#9E5329]" />
                          <span>Tiket Barista</span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* TAB 1B: KONEKSI PERANGKAT PEMBAYARAN POS */}
      {activeTab === 'devices' && (
        <PaymentDevicePanel
          devices={paymentDevices}
          orders={orders}
          onMarkOrderPaid={(ord) => handleAdvanceOrder(ord, 'received')}
          onToast={showToast}
        />
      )}

      {/* TAB 1C: PENGATURAN KONEKSI PRINTER THERMAL */}
      {activeTab === 'printers' && (
        <ThermalPrinterPanel
          printers={thermalPrinters}
          orders={orders}
          orderItemsMap={orderItemsMap}
          onToast={showToast}
        />
      )}

      {/* TAB 2: MANAJEMEN MENU & STOK */}
      {activeTab === 'menu' && (
        <section className="space-y-8">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-lg font-bold text-[#4A2E1B]">Katalog Menu & Stok Outlet</h2>
              <p className="text-xs text-[#4A2E1B]/70">
                Ubah status In-Stock / Sold Out atau tambah varian kopi baru.
              </p>
            </div>
            <button
              type="button"
              onClick={openNewProductForm}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-[#9E5329] hover:bg-[#864521] text-white text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              <span>Tambah Menu</span>
            </button>
          </div>

          {showProductForm && (
            <form
              onSubmit={handleSaveProduct}
              className="bg-white rounded-2xl border border-[#9E5329]/30 p-5 space-y-4"
            >
              <h3 className="text-sm font-bold text-[#4A2E1B]">
                {editingProduct ? `Edit Menu: ${editingProduct.name}` : 'Tambah Menu Baru'}
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#4A2E1B] mb-1">
                    Nama Produk
                  </label>
                  <input
                    required
                    type="text"
                    value={prodName}
                    onChange={(e) => setProdName(e.target.value)}
                    className="w-full min-h-[40px] px-3 rounded-xl border border-[#4A2E1B]/15 bg-[#FAF6F2] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#4A2E1B] mb-1">
                    Kategori
                  </label>
                  <select
                    value={prodCat}
                    onChange={(e) => setProdCat(e.target.value as ProductCategory)}
                    className="w-full min-h-[40px] px-3 rounded-xl border border-[#4A2E1B]/15 bg-[#FAF6F2] text-sm"
                  >
                    {MENU_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#4A2E1B] mb-1">
                    Harga (Rp)
                  </label>
                  <input
                    required
                    type="number"
                    min={1000}
                    value={prodPrice}
                    onChange={(e) => setProdPrice(e.target.value)}
                    className="w-full min-h-[40px] px-3 rounded-xl border border-[#4A2E1B]/15 bg-[#FAF6F2] text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#4A2E1B] mb-1">
                    Preset Foto Menu
                  </label>
                  <select
                    value={prodImageKey}
                    onChange={(e) => setProdImageKey(e.target.value)}
                    className="w-full min-h-[40px] px-3 rounded-xl border border-[#4A2E1B]/15 bg-[#FAF6F2] text-sm"
                  >
                    <option value="kopi_susu_aren">Kopi Susu Gula Aren</option>
                    <option value="espresso_latte">Espresso & Latte</option>
                    <option value="non_coffee_matcha">Matcha & Mocktail</option>
                    <option value="pastry_croissant">Pastry & Makanan</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#4A2E1B] mb-1">
                    URL Foto Kustom (Opsional)
                  </label>
                  <input
                    type="text"
                    value={prodImageUrl}
                    onChange={(e) => setProdImageUrl(e.target.value)}
                    placeholder="Kosongkan untuk pakai preset"
                    className="w-full min-h-[40px] px-3 rounded-xl border border-[#4A2E1B]/15 bg-[#FAF6F2] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#4A2E1B] mb-1">
                    Estimasi Racik (menit)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={60}
                    value={prodPrep}
                    onChange={(e) => setProdPrep(e.target.value)}
                    className="w-full min-h-[40px] px-3 rounded-xl border border-[#4A2E1B]/15 bg-[#FAF6F2] text-sm font-mono"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#4A2E1B] mb-1">
                  Deskripsi Menu
                </label>
                <input
                  type="text"
                  value={prodDesc}
                  onChange={(e) => setProdDesc(e.target.value)}
                  className="w-full min-h-[40px] px-3 rounded-xl border border-[#4A2E1B]/15 bg-[#FAF6F2] text-sm"
                />
              </div>
              <div className="flex flex-wrap items-center gap-5 text-xs">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={prodBestSeller}
                    onChange={(e) => setProdBestSeller(e.target.checked)}
                  />
                  <span>Tandai Best Seller Braga</span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={prodCustomizable}
                    onChange={(e) => setProdCustomizable(e.target.checked)}
                  />
                  <span>Aktifkan Kustomisasi Minuman (Gula/Es/Topping)</span>
                </label>
              </div>
              <div className="flex items-center gap-2 justify-end">
                <button
                  type="button"
                  onClick={() => setShowProductForm(false)}
                  className="px-4 py-2 rounded-xl border border-[#4A2E1B]/20 text-xs font-semibold"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-[#4A2E1B] text-white text-xs font-semibold"
                >
                  Simpan Menu
                </button>
              </div>
            </form>
          )}

          {/* Product Inventory Table */}
          <div className="bg-white rounded-2xl border border-[#4A2E1B]/12 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#4A2E1B]/10 text-xs text-[#4A2E1B]/70 bg-[#FAF6F2]">
                    <th className="py-3 px-4 font-semibold">Menu</th>
                    <th className="py-3 px-4 font-semibold">Kategori</th>
                    <th className="py-3 px-4 font-semibold text-right">Harga</th>
                    <th className="py-3 px-4 font-semibold text-right">Terjual</th>
                    <th className="py-3 px-4 font-semibold">Stok</th>
                    <th className="py-3 px-4 font-semibold text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#4A2E1B]/8 text-sm">
                  {products.map((p) => (
                    <tr key={p.id} className="hover:bg-[#FAF6F2]/50">
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-3">
                          <img
                            src={resolveProductImage(p)}
                            alt={p.name}
                            referrerPolicy="no-referrer"
                            className="w-10 h-10 rounded-lg object-cover bg-[#EFE7DF] shrink-0"
                          />
                          <span className="font-semibold text-[#4A2E1B]">{p.name}</span>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs text-[#4A2E1B]/75">{p.category}</td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold">
                        {formatRupiah(p.price)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-xs">
                        {p.salesCount}
                      </td>
                      <td className="py-3 px-4">
                        <button
                          type="button"
                          onClick={() => handleToggleProductStock(p)}
                          className={`px-3 py-1 rounded-lg text-xs font-semibold ${
                            p.isAvailable
                              ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                              : 'bg-red-50 text-red-800 border border-red-200'
                          }`}
                        >
                          {p.isAvailable ? 'In-Stock' : 'Sold Out'}
                        </button>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditProductForm(p)}
                            className="px-2.5 py-1.5 rounded-lg border border-[#4A2E1B]/15 text-xs font-medium hover:bg-[#FAF6F2]"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteProduct(p.id)}
                            aria-label={`Hapus ${p.name}`}
                            className="p-1.5 text-[#4A2E1B]/50 hover:text-red-700"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Add-on & Customization Stock Toggles */}
          <div className="bg-white rounded-2xl border border-[#4A2E1B]/12 p-5 space-y-4">
            <h3 className="text-base font-bold text-[#4A2E1B]">
              Ketersediaan Topping & Kustomisasi
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {productOptions
                .filter((o) => o.group === 'addon' || o.group === 'size')
                .map((opt) => (
                  <div
                    key={opt.id}
                    className="p-3 rounded-xl bg-[#FAF6F2] border border-[#4A2E1B]/10 flex items-center justify-between gap-3"
                  >
                    <div>
                      <p className="text-sm font-semibold text-[#4A2E1B]">{opt.label}</p>
                      <p className="text-xs text-[#4A2E1B]/65 font-mono tabular-nums">
                        {opt.extraPrice > 0 ? `+${formatRupiah(opt.extraPrice)}` : 'Gratis'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleToggleOptionStock(opt)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                        opt.isAvailable
                          ? 'bg-emerald-700 text-white'
                          : 'bg-red-100 text-red-800'
                      }`}
                    >
                      {opt.isAvailable ? 'Tersedia' : 'Habis'}
                    </button>
                  </div>
                ))}
            </div>
          </div>
        </section>
      )}

      {/* TAB 3: PROMO, VOUCHER & BRAGA POIN */}
      {activeTab === 'promo' && (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 space-y-5">
            <form
              onSubmit={handleCreateVoucher}
              className="bg-white rounded-2xl border border-[#4A2E1B]/12 p-5 space-y-4"
            >
              <h2 className="text-base font-bold text-[#4A2E1B]">Buat Kode Voucher Baru</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  required
                  type="text"
                  value={vchCode}
                  onChange={(e) => setVchCode(e.target.value.toUpperCase())}
                  placeholder="Kode (mis. WEEKEND20)"
                  className="min-h-[42px] px-3 rounded-xl border border-[#4A2E1B]/15 bg-[#FAF6F2] text-sm font-mono uppercase"
                />
                <input
                  required
                  type="text"
                  value={vchTitle}
                  onChange={(e) => setVchTitle(e.target.value)}
                  placeholder="Nama Promo"
                  className="min-h-[42px] px-3 rounded-xl border border-[#4A2E1B]/15 bg-[#FAF6F2] text-sm"
                />
                <select
                  value={vchType}
                  onChange={(e) => setVchType(e.target.value as 'fixed' | 'percent')}
                  className="min-h-[42px] px-3 rounded-xl border border-[#4A2E1B]/15 bg-[#FAF6F2] text-sm"
                >
                  <option value="fixed">Potongan Nominal (Rp)</option>
                  <option value="percent">Persentase (%)</option>
                </select>
                <input
                  required
                  type="number"
                  value={vchValue}
                  onChange={(e) => setVchValue(e.target.value)}
                  placeholder="Nilai diskon"
                  className="min-h-[42px] px-3 rounded-xl border border-[#4A2E1B]/15 bg-[#FAF6F2] text-sm font-mono"
                />
                <input
                  type="number"
                  value={vchMin}
                  onChange={(e) => setVchMin(e.target.value)}
                  placeholder="Minimum belanja (Rp)"
                  className="min-h-[42px] px-3 rounded-xl border border-[#4A2E1B]/15 bg-[#FAF6F2] text-sm font-mono"
                />
                <input
                  type="date"
                  value={vchValidUntil}
                  onChange={(e) => setVchValidUntil(e.target.value)}
                  className="min-h-[42px] px-3 rounded-xl border border-[#4A2E1B]/15 bg-[#FAF6F2] text-sm font-mono"
                />
              </div>
              <button
                type="submit"
                className="min-h-[42px] px-5 py-2 rounded-xl bg-[#9E5329] text-white text-xs font-semibold"
              >
                Terbitkan Voucher
              </button>
            </form>

            <div className="bg-white rounded-2xl border border-[#4A2E1B]/12 p-5 space-y-3">
              <h3 className="text-base font-bold text-[#4A2E1B]">Daftar Voucher</h3>
              <div className="divide-y divide-[#4A2E1B]/10">
                {vouchers.map((v) => (
                  <div
                    key={v.id}
                    className="py-3 flex items-center justify-between gap-3 text-xs"
                  >
                    <div>
                      <p className="font-mono font-bold text-[#4A2E1B]">
                        {v.code} ·{' '}
                        {v.discountType === 'fixed'
                          ? formatRupiah(v.discountValue)
                          : `${v.discountValue}%`}
                      </p>
                      <p className="text-[#4A2E1B]/70 mt-0.5">
                        {v.title} · Min. {formatRupiah(v.minPurchase)} · Terpakai {v.usageCount}x
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleToggleVoucher(v)}
                      className={`px-3 py-1.5 rounded-lg font-semibold ${
                        v.isActive
                          ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                          : 'bg-neutral-100 text-neutral-600'
                      }`}
                    >
                      {v.isActive ? 'Aktif' : 'Nonaktif'}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="lg:col-span-5 space-y-5">
            <form
              onSubmit={handleSaveSettings}
              className="bg-white rounded-2xl border border-[#4A2E1B]/12 p-5 space-y-4"
            >
              <h2 className="text-base font-bold text-[#4A2E1B]">
                Rasio Braga Poin & Status Outlet
              </h2>
              <div>
                <label className="block text-xs font-medium text-[#4A2E1B] mb-1">
                  Perolehan Poin per Rp 10.000 Transaksi
                </label>
                <input
                  type="number"
                  min={1}
                  max={500}
                  value={pointsRatio}
                  onChange={(e) => setPointsRatio(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-xl border border-[#4A2E1B]/15 bg-[#FAF6F2] text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#4A2E1B] mb-1">
                  Estimasi Waktu Pembuatan
                </label>
                <input
                  type="text"
                  value={prepEstimateInput}
                  onChange={(e) => setPrepEstimateInput(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-xl border border-[#4A2E1B]/15 bg-[#FAF6F2] text-sm"
                />
              </div>
              <label className="flex items-center gap-2 text-xs font-medium text-[#4A2E1B] cursor-pointer">
                <input
                  type="checkbox"
                  checked={isOpenInput}
                  onChange={(e) => setIsOpenInput(e.target.checked)}
                />
                <span>Outlet Goedang Kopi Braga Sedang Buka</span>
              </label>
              <button
                type="submit"
                className="w-full min-h-[42px] px-4 py-2 rounded-xl bg-[#4A2E1B] text-white text-xs font-semibold"
              >
                Simpan Pengaturan Loyalty & Outlet
              </button>
            </form>

            <div className="bg-white rounded-2xl border border-[#4A2E1B]/12 p-5 space-y-3">
              <h3 className="text-base font-bold text-[#4A2E1B]">Katalog Hadiah Poin</h3>
              {rewards.map((r) => (
                <div
                  key={r.id}
                  className="p-3 rounded-xl bg-[#FAF6F2] border border-[#4A2E1B]/10 text-xs"
                >
                  <p className="font-bold text-[#4A2E1B]">
                    {r.title} ({r.pointsCost} pts)
                  </p>
                  <p className="text-[#4A2E1B]/70 mt-0.5">Kode: {r.voucherCode}</p>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* TAB 4: LAPORAN KEUANGAN & ANALITIK PENJUALAN */}
      {activeTab === 'analytics' && (
        <section className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-1.5 bg-white p-1 rounded-xl border border-[#4A2E1B]/12">
              {(
                [
                  { id: 'daily', label: 'Harian' },
                  { id: 'weekly', label: 'Mingguan' },
                  { id: 'monthly', label: 'Bulanan' },
                  { id: 'all', label: 'Semua' },
                ] as const
              ).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setReportPeriod(p.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                    reportPeriod === p.id
                      ? 'bg-[#4A2E1B] text-white'
                      : 'text-[#4A2E1B]/75 hover:text-[#4A2E1B]'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={handleExportCsv}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-[#9E5329] hover:bg-[#864521] text-white text-xs font-semibold inline-flex items-center gap-2"
            >
              <Download className="w-4 h-4" />
              <span>Ekspor Laporan CSV / Excel</span>
            </button>
          </div>

          {/* KPI Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white rounded-2xl border border-[#4A2E1B]/12 p-5">
              <p className="text-xs text-[#4A2E1B]/65">Total Omzet</p>
              <p className="mt-2 text-2xl font-bold font-mono tabular-nums text-[#4A2E1B]">
                {formatRupiah(analytics.totalRevenue)}
              </p>
            </div>
            <div className="bg-white rounded-2xl border border-[#4A2E1B]/12 p-5">
              <p className="text-xs text-[#4A2E1B]/65">Jumlah Transaksi</p>
              <p className="mt-2 text-2xl font-bold font-mono tabular-nums text-[#4A2E1B]">
                {analytics.totalTx}
              </p>
            </div>
            <div className="bg-white rounded-2xl border border-[#4A2E1B]/12 p-5">
              <p className="text-xs text-[#4A2E1B]/65">Rata-rata Nilai Order</p>
              <p className="mt-2 text-2xl font-bold font-mono tabular-nums text-[#4A2E1B]">
                {formatRupiah(analytics.avgTx)}
              </p>
            </div>
            <div className="bg-white rounded-2xl border border-[#4A2E1B]/12 p-5">
              <p className="text-xs text-[#4A2E1B]/65">Pembayaran Terpopuler</p>
              <p className="mt-2 text-2xl font-bold text-[#9E5329]">
                {analytics.topPaymentMethod}
              </p>
            </div>
          </div>

          {/* Menu Terlaris & Payment Breakdown */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 bg-white rounded-2xl border border-[#4A2E1B]/12 p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-[#4A2E1B]">
                  Menu Terlaris Goedang Kopi Braga
                </h3>
                <Coffee className="w-4 h-4 text-[#9E5329]" />
              </div>
              <div className="space-y-3.5">
                {analytics.topProducts.map((p) => {
                  const pct = Math.round((p.salesCount / maxProductSales) * 100);
                  return (
                    <div key={p.id} className="space-y-1.5">
                      <div className="flex justify-between text-xs">
                        <span className="font-semibold text-[#4A2E1B]">{p.name}</span>
                        <span className="font-mono tabular-nums text-[#4A2E1B]/75">
                          {p.salesCount} cup
                        </span>
                      </div>
                      <div className="h-2.5 rounded-full bg-[#FAF6F2] overflow-hidden">
                        <div
                          className="h-full bg-[#9E5329] rounded-full"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="lg:col-span-5 bg-white rounded-2xl border border-[#4A2E1B]/12 p-5 space-y-4">
              <h3 className="text-base font-bold text-[#4A2E1B]">
                Distribusi Metode Pembayaran
              </h3>
              {analytics.sortedPm.length === 0 ? (
                <p className="text-xs text-[#4A2E1B]/65 py-8 text-center">
                  Belum ada transaksi masuk pada periode ini.
                </p>
              ) : (
                <div className="space-y-3">
                  {analytics.sortedPm.map(([method, count]) => (
                    <div
                      key={method}
                      className="flex items-center justify-between text-xs py-2 border-b border-[#4A2E1B]/8 last:border-b-0"
                    >
                      <span className="font-semibold text-[#4A2E1B]">{method}</span>
                      <span className="font-mono tabular-nums text-[#9E5329] font-bold">
                        {count} transaksi
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* TAB 5: ARSITEKTUR SISTEM & SKEMA RELASIONAL */}
      {activeTab === 'architecture' && (
        <section className="space-y-6">
          <div className="bg-white rounded-2xl border border-[#4A2E1B]/12 p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-[#4A2E1B]">
                  Skema Database Relasional (7 Tabel Utama)
                </h2>
                <p className="text-xs text-[#4A2E1B]/70">
                  users, products, product_options, orders, order_items, vouchers, loyalty_logs
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(RELATIONAL_SQL_SCHEMA);
                  setCopiedSql(true);
                  window.setTimeout(() => setCopiedSql(false), 2000);
                }}
                className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#4A2E1B] text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>{copiedSql ? 'SQL Disalin' : 'Salin DDL SQL'}</span>
              </button>
            </div>
            <pre className="p-4 rounded-xl bg-[#2A190E] text-[#FAF6F2] text-xs font-mono overflow-x-auto leading-relaxed">
              {RELATIONAL_SQL_SCHEMA}
            </pre>
          </div>

          <div className="bg-white rounded-2xl border border-[#4A2E1B]/12 p-5 space-y-3">
            <h3 className="text-base font-bold text-[#4A2E1B]">
              Arsitektur Aplikasi Lintas Platform (iOS & Android)
            </h3>
            <pre className="p-4 rounded-xl bg-[#FAF6F2] text-[#4A2E1B] border border-[#4A2E1B]/10 text-xs font-mono overflow-x-auto leading-relaxed">
              {MOBILE_CLIENT_BLUEPRINT}
            </pre>
          </div>
        </section>
      )}
      {printPreviewState && (
        <ThermalReceiptPreviewModal
          printer={printPreviewState.printer}
          order={printPreviewState.order}
          items={orderItemsMap[printPreviewState.order.id] || []}
          onClose={() => setPrintPreviewState(null)}
        />
      )}
    </div>
  );
}
