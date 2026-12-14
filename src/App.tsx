import { useCallback, useEffect, useMemo, useState } from 'react';
import { APIProvider } from '@vis.gl/react-google-maps';
import {
  Award,
  ClipboardList,
  Coffee,
  LayoutDashboard,
  ShoppingBag,
} from 'lucide-react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import { AdminDashboard } from './components/AdminDashboard';
import { BrandLogo } from './components/BrandLogo';
import { CartDrawer } from './components/CartDrawer';
import { CustomerView } from './components/CustomerView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { OrderTrackerModal } from './components/OrderTrackerModal';
import { ProductModal } from './components/ProductModal';
import { ProfileLoyaltyView } from './components/ProfileLoyaltyView';
import { SplashScreen } from './components/SplashScreen';
import {
  DEFAULT_STORE_SETTINGS,
  formatRupiah,
  SEED_LOYALTY_REWARDS,
  SEED_PRODUCT_OPTIONS,
  SEED_PRODUCTS,
  SEED_VOUCHERS,
} from './data/seedCatalog';
import {
  ADMIN_EMAIL,
  auth,
  db,
  handleFirestoreError,
  OperationType,
  signInWithGoogle,
  signOutUser,
  testConnection,
} from './lib/firebase';
import { SEED_PAYMENT_DEVICES } from './lib/paymentDevices';
import type {
  CartItem,
  DeliveryProvider,
  LoyaltyLog,
  LoyaltyReward,
  Order,
  OrderMethod,
  PaymentDevice,
  Product,
  ProductOption,
  StoreSettings,
  UserProfile,
  Voucher,
} from './types';

type AppView = 'menu' | 'orders' | 'loyalty' | 'admin';

function MainApp() {
  const [showSplash, setShowSplash] = useState(true);
  const [activeView, setActiveView] = useState<AppView>('menu');

  // Auth & User state
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);

  // Public Catalog & Store Settings state (seeded immediately, live-synced with Firestore)
  const [products, setProducts] = useState<Product[]>(() =>
    SEED_PRODUCTS.map((p) => ({ ...p })),
  );
  const [productOptions, setProductOptions] = useState<ProductOption[]>(() =>
    SEED_PRODUCT_OPTIONS.map((o) => ({ ...o })),
  );
  const [vouchers, setVouchers] = useState<Voucher[]>(() =>
    SEED_VOUCHERS.map((v) => ({ ...v })),
  );
  const [rewards, setRewards] = useState<LoyaltyReward[]>(() =>
    SEED_LOYALTY_REWARDS.map((r) => ({ ...r })),
  );
  const [storeSettings, setStoreSettings] = useState<StoreSettings>(DEFAULT_STORE_SETTINGS);
  const [paymentDevices, setPaymentDevices] = useState<PaymentDevice[]>(() =>
    SEED_PAYMENT_DEVICES.map((d) => ({ ...d })),
  );

  // Customer Orders & Loyalty Logs
  const [customerOrders, setCustomerOrders] = useState<Order[]>([]);
  const [loyaltyLogs, setLoyaltyLogs] = useState<LoyaltyLog[]>([]);

  // Ordering & Cart UI state
  const [orderMethod, setOrderMethod] = useState<OrderMethod>('pickup');
  const [tableNumber, setTableNumber] = useState('');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [deliveryLat, setDeliveryLat] = useState<number | null>(null);
  const [deliveryLng, setDeliveryLng] = useState<number | null>(null);
  const [deliveryDistanceKm, setDeliveryDistanceKm] = useState(1.5);
  const [deliveryDurationText, setDeliveryDurationText] = useState('12 mnt');
  const [deliveryProvider, setDeliveryProvider] =
    useState<Exclude<DeliveryProvider, ''>>('Gojek');
  const [deliveryFee, setDeliveryFee] = useState(8000);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [appliedVoucherCode, setAppliedVoucherCode] = useState('');
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [trackedOrder, setTrackedOrder] = useState<Order | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [mapsQuotaExceeded, setMapsQuotaExceeded] = useState(false);

  useEffect(() => {
    const onQuotaExceeded = () => setMapsQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuotaExceeded);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuotaExceeded);
  }, []);

  const notify = useCallback((msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => setToastMsg(null), 2800);
  }, []);

  // Test Firestore connection once on mount
  useEffect(() => {
    testConnection();
  }, []);

  // Auth state subscription
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      setAuthReady(true);

      if (!user) {
        setUserProfile(null);
        setIsAdmin(false);
        setCustomerOrders([]);
        setLoyaltyLogs([]);
        return;
      }

      // Check admin status
      let adminMatch =
        user.email?.toLowerCase() === ADMIN_EMAIL && user.emailVerified;
      if (!adminMatch) {
        try {
          const adminSnap = await getDoc(doc(db, 'admins', user.uid));
          if (adminSnap.exists()) adminMatch = true;
        } catch {
          // Non-admin user
        }
      }
      setIsAdmin(adminMatch);

      // Ensure user profile exists in Firestore
      const userRef = doc(db, 'users', user.uid);
      try {
        const snap = await getDoc(userRef);
        if (!snap.exists()) {
          const initialProfile: UserProfile = {
            uid: user.uid,
            name: user.displayName || 'Penikmat Kopi Braga',
            email: user.email || '',
            phone: '',
            address: '',
            points: 0,
            tier: 'Reguler',
            totalOrders: 0,
          };
          await setDoc(userRef, {
            ...initialProfile,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.GET, `users/${user.uid}`);
      }
    });
    return unsub;
  }, []);

  // Public Firestore listeners for Products, Options, Vouchers, Rewards, Settings
  useEffect(() => {
    let disposed = false;
    const timers = new Set<number>();
    const unsubs = new Set<() => void>();

    const subscribeWithRetry = (
      attach: (onErr: (err: unknown) => void) => () => void,
      operationType: OperationType,
      path: string,
    ) => {
      let attempts = 0;
      let currentUnsub: (() => void) | null = null;

      const start = () => {
        if (disposed) return;
        currentUnsub = attach((error: unknown) => {
          if (disposed) return;
          if (currentUnsub) {
            unsubs.delete(currentUnsub);
            currentUnsub();
            currentUnsub = null;
          }
          const code =
            error && typeof error === 'object' && 'code' in error
              ? String((error as { code?: unknown }).code)
              : '';
          if (code === 'permission-denied' && attempts < 4) {
            attempts += 1;
            const timerId = window.setTimeout(() => {
              timers.delete(timerId);
              start();
            }, attempts * 1200);
            timers.add(timerId);
            return;
          }
          handleFirestoreError(error, operationType, path);
        });
        unsubs.add(currentUnsub);
      };

      start();
    };

    subscribeWithRetry(
      (onErr) =>
        onSnapshot(
          query(collection(db, 'products'), limit(80)),
          (snap) => {
            if (!snap.empty) {
              setProducts(snap.docs.map((d) => d.data() as Product));
            }
          },
          onErr,
        ),
      OperationType.LIST,
      'products',
    );

    subscribeWithRetry(
      (onErr) =>
        onSnapshot(
          query(collection(db, 'product_options'), limit(50)),
          (snap) => {
            if (!snap.empty) {
              setProductOptions(snap.docs.map((d) => d.data() as ProductOption));
            }
          },
          onErr,
        ),
      OperationType.LIST,
      'product_options',
    );

    subscribeWithRetry(
      (onErr) =>
        onSnapshot(
          query(collection(db, 'vouchers'), limit(40)),
          (snap) => {
            if (!snap.empty) {
              setVouchers(snap.docs.map((d) => d.data() as Voucher));
            }
          },
          onErr,
        ),
      OperationType.LIST,
      'vouchers',
    );

    subscribeWithRetry(
      (onErr) =>
        onSnapshot(
          query(collection(db, 'loyalty_rewards'), limit(20)),
          (snap) => {
            if (!snap.empty) {
              setRewards(snap.docs.map((d) => d.data() as LoyaltyReward));
            }
          },
          onErr,
        ),
      OperationType.LIST,
      'loyalty_rewards',
    );

    subscribeWithRetry(
      (onErr) =>
        onSnapshot(
          doc(db, 'settings', 'braga_main'),
          (snap) => {
            if (snap.exists()) {
              setStoreSettings(snap.data() as StoreSettings);
            }
          },
          onErr,
        ),
      OperationType.GET,
      'settings/braga_main',
    );

    subscribeWithRetry(
      (onErr) =>
        onSnapshot(
          query(collection(db, 'payment_devices'), limit(20)),
          (snap) => {
            if (!snap.empty) {
              setPaymentDevices(snap.docs.map((d) => d.data() as PaymentDevice));
            }
          },
          onErr,
        ),
      OperationType.LIST,
      'payment_devices',
    );

    return () => {
      disposed = true;
      timers.forEach((id) => window.clearTimeout(id));
      timers.clear();
      unsubs.forEach((u) => u());
      unsubs.clear();
    };
  }, []);

  // Authenticated User Profile, Orders, and Loyalty Logs listeners
  const uid = firebaseUser?.uid;
  useEffect(() => {
    if (!authReady || !uid) return;

    const unsubProfile = onSnapshot(
      doc(db, 'users', uid),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as UserProfile;
          setUserProfile(data);
          if (data.address && !deliveryAddress) {
            setDeliveryAddress(data.address);
          }
        }
      },
      (error) => handleFirestoreError(error, OperationType.GET, `users/${uid}`),
    );

    const unsubOrders = onSnapshot(
      query(
        collection(db, 'orders'),
        where('userId', '==', uid),
        orderBy('createdAt', 'desc'),
        limit(30),
      ),
      (snap) => {
        setCustomerOrders(snap.docs.map((d) => d.data() as Order));
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'orders'),
    );

    const unsubLoyalty = onSnapshot(
      query(
        collection(db, 'loyalty_logs'),
        where('userId', '==', uid),
        orderBy('createdAt', 'desc'),
        limit(30),
      ),
      (snap) => {
        setLoyaltyLogs(snap.docs.map((d) => d.data() as LoyaltyLog));
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'loyalty_logs'),
    );

    return () => {
      unsubProfile();
      unsubOrders();
      unsubLoyalty();
    };
  }, [authReady, uid, deliveryAddress]);

  const handleSignIn = async () => {
    try {
      await signInWithGoogle();
    } catch (error) {
      console.error('Sign in failed:', error);
      notify('Login dibatalkan atau pop-up diblokir browser.');
    }
  };

  const handleAddToCart = (item: CartItem) => {
    setCart((prev) => [...prev, item]);
    notify(`${item.product.name} ditambahkan ke keranjang.`);
  };

  const handleUpdateQty = (cartItemId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((item) =>
          item.cartItemId === cartItemId
            ? { ...item, quantity: item.quantity + delta }
            : item,
        )
        .filter((item) => item.quantity > 0),
    );
  };

  const handleRemoveItem = (cartItemId: string) => {
    setCart((prev) => prev.filter((item) => item.cartItemId !== cartItemId));
  };

  const handleApplyPromoCode = (code: string) => {
    setAppliedVoucherCode(code);
    notify(`Kode promo ${code} disiapkan di keranjang.`);
    if (cart.length > 0) {
      setIsCartOpen(true);
    }
  };

  const cartItemCount = useMemo(
    () => cart.reduce((acc, item) => acc + item.quantity, 0),
    [cart],
  );

  return (
    <div className="min-h-screen bg-[#FAF6F2] text-[#4A2E1B] flex flex-col pb-20 md:pb-0">
      {mapsQuotaExceeded && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}
      {showSplash && <SplashScreen onFinish={() => setShowSplash(false)} />}

      {/* Strict 3-Zone Top Bar */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-[#4A2E1B]/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Brand Mark + Title */}
          <button
            type="button"
            onClick={() => setActiveView('menu')}
            className="flex items-center gap-2.5 whitespace-nowrap shrink-0 text-left focus:outline-none"
          >
            <BrandLogo size="sm" />
            <span className="font-[var(--font-display)] text-lg font-bold tracking-tight text-[#4A2E1B]">
              Goedang Kopi Braga
            </span>
          </button>

          {/* Zone 2: Clean Single-Line Nav Links */}
          <nav className="hidden md:flex items-center gap-7 text-sm font-medium">
            <button
              type="button"
              onClick={() => setActiveView('menu')}
              className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
                activeView === 'menu'
                  ? 'text-[#4A2E1B] border-[#9E5329] font-semibold'
                  : 'text-[#4A2E1B]/70 border-transparent hover:text-[#4A2E1B]'
              }`}
            >
              Menu
            </button>
            <button
              type="button"
              onClick={() => setActiveView('orders')}
              className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
                activeView === 'orders'
                  ? 'text-[#4A2E1B] border-[#9E5329] font-semibold'
                  : 'text-[#4A2E1B]/70 border-transparent hover:text-[#4A2E1B]'
              }`}
            >
              Pesanan
            </button>
            <button
              type="button"
              onClick={() => setActiveView('loyalty')}
              className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
                activeView === 'loyalty'
                  ? 'text-[#4A2E1B] border-[#9E5329] font-semibold'
                  : 'text-[#4A2E1B]/70 border-transparent hover:text-[#4A2E1B]'
              }`}
            >
              Braga Poin
            </button>
            <button
              type="button"
              onClick={() => setActiveView('admin')}
              className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
                activeView === 'admin'
                  ? 'text-[#4A2E1B] border-[#9E5329] font-semibold'
                  : 'text-[#4A2E1B]/70 border-transparent hover:text-[#4A2E1B]'
              }`}
            >
              Admin POS
            </button>
          </nav>

          {/* Zone 3: Single Primary Action */}
          <div className="shrink-0">
            <button
              type="button"
              onClick={() => setIsCartOpen(true)}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-[#9E5329] hover:bg-[#864521] text-white text-xs font-semibold transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
            >
              <ShoppingBag className="w-4 h-4" />
              <span>Keranjang</span>
              {cartItemCount > 0 && (
                <span className="font-mono tabular-nums bg-white/20 px-1.5 py-0.5 rounded-md">
                  {cartItemCount}
                </span>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Toast feedback */}
      {toastMsg && (
        <div className="fixed top-20 right-4 z-40 bg-[#4A2E1B] text-[#FAF6F2] px-4 py-2.5 rounded-xl shadow-lg text-xs font-medium">
          {toastMsg}
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1">
        {activeView === 'menu' && (
          <CustomerView
            products={products}
            storeSettings={storeSettings}
            userProfile={userProfile}
            activeOrders={customerOrders}
            orderMethod={orderMethod}
            onChangeOrderMethod={setOrderMethod}
            tableNumber={tableNumber}
            onChangeTableNumber={setTableNumber}
            onSelectProduct={setSelectedProduct}
            onOpenOrderTracker={setTrackedOrder}
            onGoToLoyalty={() => setActiveView('loyalty')}
            onApplyPromoCode={handleApplyPromoCode}
            onSignIn={handleSignIn}
          />
        )}

        {activeView === 'orders' && (
          <div className="max-w-4xl mx-auto px-4 sm:px-6 py-7 space-y-5">
            <div>
              <h1 className="font-[var(--font-display)] text-2xl font-bold text-[#4A2E1B]">
                Pesanan Saya
              </h1>
              <p className="text-xs text-[#4A2E1B]/70 mt-0.5">
                Pantau status racikan barista dan lihat struk digital transaksi.
              </p>
            </div>

            {!userProfile ? (
              <div className="bg-white rounded-2xl border border-[#4A2E1B]/12 p-8 text-center space-y-4">
                <p className="text-sm text-[#4A2E1B]/75">
                  Masuk untuk melihat status pesanan aktif dan riwayat struk digitalmu.
                </p>
                <button
                  type="button"
                  onClick={handleSignIn}
                  className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#4A2E1B] text-white text-xs font-semibold"
                >
                  Masuk dengan Google
                </button>
              </div>
            ) : customerOrders.length === 0 ? (
              <div className="bg-white rounded-2xl border border-[#4A2E1B]/12 p-10 text-center space-y-3">
                <ClipboardList className="w-10 h-10 mx-auto text-[#4A2E1B]/30" />
                <p className="text-sm font-semibold text-[#4A2E1B]">
                  Belum ada pesanan
                </p>
                <button
                  type="button"
                  onClick={() => setActiveView('menu')}
                  className="min-h-[42px] px-4 py-2 rounded-xl bg-[#9E5329] text-white text-xs font-semibold"
                >
                  Pesan Kopi Sekarang
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                {customerOrders.map((ord) => (
                  <button
                    key={ord.id}
                    type="button"
                    onClick={() => setTrackedOrder(ord)}
                    className="w-full bg-white rounded-2xl border border-[#4A2E1B]/12 p-5 text-left hover:border-[#9E5329] transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <p className="text-xs font-mono text-[#9E5329] font-semibold tabular-nums">
                        {ord.orderNumber} · {ord.orderMethod.toUpperCase()} · {ord.status}
                      </p>
                      <p className="text-sm font-bold text-[#4A2E1B]">
                        {ord.itemsSummary}
                      </p>
                      <p className="text-xs text-[#4A2E1B]/75">
                        {ord.paymentMethod} ·{' '}
                        <span
                          className={
                            ord.paymentStatus === 'paid'
                              ? 'text-emerald-700 font-semibold'
                              : 'text-amber-700 font-semibold'
                          }
                        >
                          {ord.paymentStatus === 'paid' ? 'Sudah Dibayar (Lunas)' : 'Belum Dibayar'}
                        </span>
                        {ord.paymentCode ? ` · ${ord.paymentCode}` : ''}
                      </p>
                    </div>
                    <div className="text-left sm:text-right shrink-0">
                      <p className="text-base font-bold font-mono tabular-nums text-[#4A2E1B]">
                        {formatRupiah(ord.totalAmount)}
                      </p>
                      <span className="text-xs font-semibold text-[#9E5329] underline underline-offset-4">
                        Lacak & Struk →
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {activeView === 'loyalty' && (
          <ProfileLoyaltyView
            userProfile={userProfile}
            orders={customerOrders}
            loyaltyLogs={loyaltyLogs}
            rewards={rewards}
            onSignIn={handleSignIn}
            onSignOut={signOutUser}
            onSelectOrder={setTrackedOrder}
            onClaimRewardVoucher={(code) => {
              setAppliedVoucherCode(code);
              notify(`Voucher hadiah ${code} siap dipakai di keranjang.`);
              setActiveView('menu');
            }}
          />
        )}

        {activeView === 'admin' && (
          <AdminDashboard
            authReady={authReady}
            currentUserEmail={firebaseUser?.email ?? null}
            currentUserUid={firebaseUser?.uid ?? null}
            isAdmin={isAdmin}
            products={products}
            productOptions={productOptions}
            vouchers={vouchers}
            rewards={rewards}
            storeSettings={storeSettings}
            paymentDevices={paymentDevices}
            onSignIn={handleSignIn}
          />
        )}
      </main>

      {/* Clean Footer */}
      <footer className="border-t border-[#4A2E1B]/10 bg-white mt-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[#4A2E1B]/70">
          <div className="flex items-center gap-2.5">
            <BrandLogo size="sm" />
            <span>
              Goedang Kopi Braga · Jl. Braga No. 17, Bandung · {storeSettings.openHours}
            </span>
          </div>
          <span>© 2026 Goedang Kopi Braga</span>
        </div>
      </footer>

      {/* Mobile Bottom Tab Bar (Compact 64px) */}
      <nav
        aria-label="Navigasi Mobile"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-[#4A2E1B]/12 grid grid-cols-4 h-16"
      >
        {(
          [
            { id: 'menu', label: 'Menu', icon: Coffee },
            { id: 'orders', label: 'Pesanan', icon: ClipboardList },
            { id: 'loyalty', label: 'Braga Poin', icon: Award },
            { id: 'admin', label: 'Kasir', icon: LayoutDashboard },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeView === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveView(tab.id)}
              className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
                active ? 'text-[#9E5329] font-semibold' : 'text-[#4A2E1B]/65'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Modals & Drawers */}
      {selectedProduct && (
        <ProductModal
          product={selectedProduct}
          options={productOptions}
          onClose={() => setSelectedProduct(null)}
          onAddToCart={handleAddToCart}
        />
      )}

      <CartDrawer
        isOpen={isCartOpen}
        onClose={() => setIsCartOpen(false)}
        cart={cart}
        onUpdateQty={handleUpdateQty}
        onRemoveItem={handleRemoveItem}
        onClearCart={() => setCart([])}
        orderMethod={orderMethod}
        onChangeOrderMethod={setOrderMethod}
        tableNumber={tableNumber}
        onChangeTableNumber={setTableNumber}
        deliveryAddress={deliveryAddress}
        onChangeDeliveryAddress={setDeliveryAddress}
        deliveryLat={deliveryLat}
        deliveryLng={deliveryLng}
        deliveryDistanceKm={deliveryDistanceKm}
        deliveryDurationText={deliveryDurationText}
        deliveryProvider={deliveryProvider}
        deliveryFee={deliveryFee}
        onChangeDeliverySelection={(next) => {
          setDeliveryAddress(next.address);
          setDeliveryLat(next.lat);
          setDeliveryLng(next.lng);
          setDeliveryDistanceKm(next.distanceKm);
          setDeliveryDurationText(next.durationText);
          setDeliveryProvider(next.provider);
          setDeliveryFee(next.fee);
        }}
        vouchers={vouchers}
        appliedVoucherCode={appliedVoucherCode}
        onApplyVoucherCode={setAppliedVoucherCode}
        userProfile={userProfile}
        storeSettings={storeSettings}
        paymentDevices={paymentDevices}
        onRequireSignIn={handleSignIn}
        onOrderCreated={(newOrder) => {
          setTrackedOrder(newOrder);
        }}
      />

      {trackedOrder && (
        <OrderTrackerModal
          order={trackedOrder}
          onClose={() => setTrackedOrder(null)}
        />
      )}
    </div>
  );
}

export default function App() {
  const mapsApiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '';
  return (
    <ErrorBoundary>
      <APIProvider
        apiKey={mapsApiKey}
        language="id"
        region="ID"
        libraries={['places', 'routes', 'marker']}
      >
        <MainApp />
      </APIProvider>
    </ErrorBoundary>
  );
}
