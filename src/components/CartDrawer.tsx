import { useMemo, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  Coins,
  CreditCard,
  Minus,
  Plus,
  QrCode,
  ShoppingBag,
  Smartphone,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import {
  doc,
  increment,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import { formatRupiah } from '../data/seedCatalog';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { isPaymentChannelEnabled } from '../lib/paymentDevices';
import {
  generateBuyerPaymentDetails,
  PAYMENT_CHANNELS,
} from '../lib/paymentGateway';
import { BANDUNG_CITY_VIEWPORT } from '../lib/useOutletLocation';
import type {
  CartItem,
  DeliveryProvider,
  Order,
  OrderMethod,
  PaymentDevice,
  PaymentMethod,
  StoreSettings,
  UserProfile,
  Voucher,
} from '../types';
import {
  DeliveryLocationPicker,
  type DeliverySelectionResult,
} from './DeliveryLocationPicker';

interface CartDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  cart: CartItem[];
  onUpdateQty: (cartItemId: string, delta: number) => void;
  onRemoveItem: (cartItemId: string) => void;
  onClearCart: () => void;
  orderMethod: OrderMethod;
  onChangeOrderMethod: (m: OrderMethod) => void;
  tableNumber: string;
  onChangeTableNumber: (t: string) => void;
  deliveryAddress: string;
  onChangeDeliveryAddress: (addr: string) => void;
  deliveryLat: number | null;
  deliveryLng: number | null;
  deliveryDistanceKm: number;
  deliveryDurationText: string;
  deliveryProvider: Exclude<DeliveryProvider, ''>;
  deliveryFee: number;
  onChangeDeliverySelection: (next: DeliverySelectionResult) => void;
  vouchers: Voucher[];
  appliedVoucherCode: string;
  onApplyVoucherCode: (code: string) => void;
  userProfile: UserProfile | null;
  storeSettings: StoreSettings;
  paymentDevices: PaymentDevice[];
  onRequireSignIn: () => void;
  onOrderCreated: (order: Order) => void;
}

export function CartDrawer({
  isOpen,
  onClose,
  cart,
  onUpdateQty,
  onRemoveItem,
  onClearCart,
  orderMethod,
  onChangeOrderMethod,
  tableNumber,
  onChangeTableNumber,
  deliveryAddress,
  deliveryLat,
  deliveryLng,
  deliveryDistanceKm,
  deliveryDurationText,
  deliveryProvider,
  deliveryFee: selectedDeliveryFee,
  onChangeDeliverySelection,
  vouchers,
  appliedVoucherCode,
  onApplyVoucherCode,
  userProfile,
  storeSettings,
  paymentDevices,
  onRequireSignIn,
  onOrderCreated,
}: CartDrawerProps) {
  const [voucherInput, setVoucherInput] = useState(appliedVoucherCode);
  const [voucherFeedback, setVoucherFeedback] = useState('');
  const [useBragaPoin, setUseBragaPoin] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('IDC');
  const [buyerPhoneInput, setBuyerPhoneInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const subtotal = useMemo(
    () => cart.reduce((acc, item) => acc + item.unitPrice * item.quantity, 0),
    [cart],
  );

  const deliveryFee = orderMethod === 'delivery' ? selectedDeliveryFee : 0;

  const matchedVoucher = useMemo(() => {
    const code = appliedVoucherCode.trim().toUpperCase();
    if (!code) return null;
    const found = vouchers.find((v) => v.code.toUpperCase() === code && v.isActive);
    if (!found) return null;
    if (subtotal < found.minPurchase) return null;
    return found;
  }, [appliedVoucherCode, vouchers, subtotal]);

  const voucherDiscount = useMemo(() => {
    if (!matchedVoucher) return 0;
    if (matchedVoucher.discountType === 'fixed') {
      return Math.min(matchedVoucher.discountValue, subtotal);
    }
    const raw = Math.round((subtotal * matchedVoucher.discountValue) / 100);
    return matchedVoucher.maxDiscount > 0
      ? Math.min(raw, matchedVoucher.maxDiscount, subtotal)
      : Math.min(raw, subtotal);
  }, [matchedVoucher, subtotal]);

  const availablePoints = userProfile?.points ?? 0;
  const maxRedeemableDiscount = Math.max(0, Math.floor((subtotal - voucherDiscount) * 0.5));
  const maxPointsUsable = Math.min(availablePoints, Math.floor(maxRedeemableDiscount / 100));
  const pointsUsed = useBragaPoin ? maxPointsUsable : 0;
  const pointsDiscount = pointsUsed * 100;

  const totalAmount = Math.max(0, subtotal + deliveryFee - voucherDiscount - pointsDiscount);
  const pointsEarned = Math.floor(totalAmount / 10000) * storeSettings.pointsPerTenThousand;

  if (!isOpen) return null;

  const handleApplyCode = (codeRaw: string) => {
    const clean = codeRaw.trim().toUpperCase();
    setVoucherInput(clean);
    if (!clean) {
      onApplyVoucherCode('');
      setVoucherFeedback('');
      return;
    }
    const found = vouchers.find((v) => v.code.toUpperCase() === clean && v.isActive);
    if (!found) {
      setVoucherFeedback('Kode voucher tidak ditemukan atau sudah tidak aktif.');
      return;
    }
    if (subtotal < found.minPurchase) {
      setVoucherFeedback(
        `Minimum belanja ${formatRupiah(found.minPurchase)} untuk memakai kode ${clean}.`,
      );
      return;
    }
    onApplyVoucherCode(clean);
    setVoucherFeedback(`Voucher ${clean} berhasil diterapkan.`);
  };

  const handleCheckout = async () => {
    setErrorMsg('');
    if (cart.length === 0) return;

    if (!userProfile) {
      onRequireSignIn();
      return;
    }

    if (orderMethod === 'dine_in' && !tableNumber.trim()) {
      setErrorMsg('Silakan isi nomor meja untuk pesanan Dine-In.');
      return;
    }

    if (orderMethod === 'delivery' && !deliveryAddress.trim()) {
      setErrorMsg('Silakan isi alamat pengiriman di area Bandung.');
      return;
    }

    if (!isPaymentChannelEnabled(paymentMethod, paymentDevices)) {
      setErrorMsg(
        `Perangkat pembayaran ${paymentMethod} sedang offline atau dinonaktifkan kasir. Silakan pilih metode lain.`,
      );
      return;
    }

    setSubmitting(true);
    const now = new Date();
    const dateStamp = `${String(now.getFullYear()).slice(-2)}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
    const randSuffix = Math.floor(100 + Math.random() * 900);
    const orderId = `ord_${Date.now()}_${randSuffix}`;
    const orderNumber = `GKB-${dateStamp}-${randSuffix}`;

    const effectivePhone = buyerPhoneInput.trim() || userProfile.phone || '-';
    const generatedPayment = generateBuyerPaymentDetails({
      method: paymentMethod,
      orderNumber,
      buyerPhone: effectivePhone,
      totalAmount,
    });

    const totalItemCount = cart.reduce((acc, item) => acc + item.quantity, 0);
    const itemsSummary = cart
      .map((item) => `${item.quantity}x ${item.product.name}`)
      .join(', ')
      .slice(0, 290);

    try {
      const batch = writeBatch(db);
      const orderRef = doc(db, 'orders', orderId);

      const newOrderPayload: Order = {
        id: orderId,
        orderNumber,
        userId: userProfile.uid,
        customerName: userProfile.name,
        customerPhone: effectivePhone,
        orderMethod,
        tableNumber: orderMethod === 'dine_in' ? tableNumber.trim() : '',
        deliveryAddress:
          orderMethod === 'delivery'
            ? deliveryAddress.trim().slice(0, 245)
            : 'Jl. Braga No. 17, Bandung',
        deliveryFee,
        deliveryProvider: orderMethod === 'delivery' ? deliveryProvider : '',
        deliveryDistanceKm: orderMethod === 'delivery' ? deliveryDistanceKm : 0,
        deliveryDurationText: orderMethod === 'delivery' ? deliveryDurationText : '',
        customerLat:
          orderMethod === 'delivery'
            ? deliveryLat ?? BANDUNG_CITY_VIEWPORT.lat
            : 0,
        customerLng:
          orderMethod === 'delivery'
            ? deliveryLng ?? BANDUNG_CITY_VIEWPORT.lng
            : 0,
        driverLat: 0,
        driverLng: 0,
        driverName: '',
        driverPhone: '',
        driverPlate: '',
        deliveryTrackingStatus:
          orderMethod === 'delivery' ? 'searching_driver' : '',
        subtotal,
        voucherCode: matchedVoucher ? matchedVoucher.code : '',
        voucherDiscount,
        pointsUsed,
        pointsDiscount,
        pointsEarned,
        totalAmount,
        paymentMethod,
        paymentStatus: 'pending',
        paymentReference: generatedPayment.paymentReference,
        paymentCode: generatedPayment.paymentCode,
        paymentExpiresAt: generatedPayment.paymentExpiresAt,
        paidAt: '',
        status: 'awaiting_payment',
        itemCount: totalItemCount,
        itemsSummary,
      };

      batch.set(orderRef, {
        ...newOrderPayload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      cart.forEach((item, index) => {
        const itemId = `item_${index + 1}_${Date.now()}`;
        const itemRef = doc(db, 'orders', orderId, 'items', itemId);
        batch.set(itemRef, {
          id: itemId,
          orderId,
          productId: item.product.id,
          productName: item.product.name,
          quantity: item.quantity,
          basePrice: item.product.price,
          unitPrice: item.unitPrice,
          totalPrice: item.unitPrice * item.quantity,
          size: item.size,
          temperature: item.temperature,
          sugarLevel: item.sugarLevel,
          iceLevel: item.iceLevel,
          addons: item.addons,
          notes: item.notes,
        });
      });

      if (pointsUsed > 0) {
        const userRef = doc(db, 'users', userProfile.uid);
        batch.update(userRef, {
          points: Math.max(0, userProfile.points - pointsUsed),
          updatedAt: serverTimestamp(),
        });

        const logId = `log_${Date.now()}_redeem`;
        const logRef = doc(db, 'loyalty_logs', logId);
        batch.set(logRef, {
          id: logId,
          userId: userProfile.uid,
          orderId,
          type: 'redeem',
          pointsDelta: -pointsUsed,
          description: `Penukaran ${pointsUsed} Braga Poin pada pesanan ${orderNumber}`,
          createdAt: serverTimestamp(),
        });
      }

      if (matchedVoucher && vouchers.some((v) => v.id === matchedVoucher.id)) {
        // Safely attempt voucher usage increment only if doc exists in Firestore
        const voucherRef = doc(db, 'vouchers', matchedVoucher.id);
        batch.update(voucherRef, {
          usageCount: increment(1),
          updatedAt: serverTimestamp(),
        });
      }

      try {
        await batch.commit();
      } catch (err) {
        // If voucher wasn't synced yet to Firestore, retry without voucher increment
        if (matchedVoucher) {
          const fallbackBatch = writeBatch(db);
          fallbackBatch.set(orderRef, {
            ...newOrderPayload,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          cart.forEach((item, index) => {
            const itemId = `item_${index + 1}_${Date.now()}`;
            fallbackBatch.set(doc(db, 'orders', orderId, 'items', itemId), {
              id: itemId,
              orderId,
              productId: item.product.id,
              productName: item.product.name,
              quantity: item.quantity,
              basePrice: item.product.price,
              unitPrice: item.unitPrice,
              totalPrice: item.unitPrice * item.quantity,
              size: item.size,
              temperature: item.temperature,
              sugarLevel: item.sugarLevel,
              iceLevel: item.iceLevel,
              addons: item.addons,
              notes: item.notes,
            });
          });
          await fallbackBatch.commit();
        } else {
          throw err;
        }
      }

      onClearCart();
      onOrderCreated({
        ...newOrderPayload,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      onClose();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `orders/${orderId}`);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Keranjang Pesanan"
    >
      <div className="bg-[#FAF6F2] w-full max-w-lg h-full flex flex-col border-l border-[#4A2E1B]/12 shadow-2xl">
        {/* Header */}
        <div className="bg-white px-5 py-4 border-b border-[#4A2E1B]/10 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <ShoppingBag className="w-5 h-5 text-[#9E5329]" />
            <h2 className="text-base font-bold text-[#4A2E1B]">
              Keranjang Goedang Kopi
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup keranjang"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#4A2E1B] hover:bg-[#FAF6F2]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-6">
          {cart.length === 0 ? (
            <div className="py-16 text-center">
              <ShoppingBag className="w-12 h-12 mx-auto text-[#4A2E1B]/30" />
              <p className="mt-4 text-base font-semibold text-[#4A2E1B]">
                Keranjang masih kosong
              </p>
              <p className="mt-1 text-sm text-[#4A2E1B]/65">
                Pilih kopi susu gula aren atau pastry favoritmu di menu.
              </p>
            </div>
          ) : (
            <>
              {/* Metode Pesan */}
              <div className="bg-white rounded-2xl p-4 border border-[#4A2E1B]/10 space-y-3">
                <span className="text-xs font-semibold text-[#4A2E1B]/70">
                  Metode Pesanan
                </span>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'pickup', label: 'Pick Up' },
                      { id: 'delivery', label: 'Delivery' },
                      { id: 'dine_in', label: 'Dine-In' },
                    ] as const
                  ).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => onChangeOrderMethod(m.id)}
                      className={`min-h-[40px] px-2.5 py-2 rounded-xl text-xs font-semibold transition-colors ${
                        orderMethod === m.id
                          ? 'bg-[#4A2E1B] text-white'
                          : 'bg-[#FAF6F2] text-[#4A2E1B] hover:bg-[#EFE7DF]'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>

                {orderMethod === 'pickup' && (
                  <p className="text-xs text-[#4A2E1B]/75">
                    Ambil langsung di kasir outlet Goedang Kopi Braga, Jl. Braga No. 17 tanpa antre.
                  </p>
                )}

                {orderMethod === 'dine_in' && (
                  <div>
                    <label
                      htmlFor="cart-table-num"
                      className="block text-xs font-medium text-[#4A2E1B] mb-1.5"
                    >
                      Nomor Meja
                    </label>
                    <input
                      id="cart-table-num"
                      type="text"
                      value={tableNumber}
                      onChange={(e) => onChangeTableNumber(e.target.value)}
                      placeholder="Contoh: Meja 07 / Teras Braga"
                      className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#4A2E1B]/15 text-sm bg-[#FAF6F2] focus:outline-none focus:ring-2 focus:ring-[#9E5329]"
                    />
                  </div>
                )}

                {orderMethod === 'delivery' && (
                  <DeliveryLocationPicker
                    address={deliveryAddress}
                    lat={deliveryLat}
                    lng={deliveryLng}
                    provider={deliveryProvider}
                    showProviderSelector
                    onChangeSelection={onChangeDeliverySelection}
                  />
                )}
              </div>

              {/* Cart Items */}
              <div className="space-y-3">
                <h3 className="text-sm font-semibold text-[#4A2E1B]">
                  Daftar Pesanan ({cart.reduce((s, i) => s + i.quantity, 0)} item)
                </h3>
                {cart.map((item) => (
                  <div
                    key={item.cartItemId}
                    className="bg-white rounded-2xl p-4 border border-[#4A2E1B]/10"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[#4A2E1B] truncate">
                          {item.product.name}
                        </p>
                        {item.product.isCustomizable && (
                          <p className="mt-1 text-xs text-[#4A2E1B]/70">
                            {item.size} · {item.temperature} · {item.sugarLevel}
                            {item.temperature !== 'Hot' ? ` · ${item.iceLevel}` : ''}
                          </p>
                        )}
                        {item.addons.length > 0 && (
                          <p className="mt-0.5 text-xs text-[#9E5329]">
                            Topping: {item.addons.join(', ')}
                          </p>
                        )}
                        {item.notes && (
                          <p className="mt-1 text-xs text-[#4A2E1B]/65 italic">
                            Catatan: “{item.notes}”
                          </p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => onRemoveItem(item.cartItemId)}
                        aria-label={`Hapus ${item.product.name}`}
                        className="p-2 text-[#4A2E1B]/45 hover:text-red-700 transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="mt-3 pt-3 border-t border-[#4A2E1B]/8 flex items-center justify-between">
                      <span className="text-sm font-semibold text-[#4A2E1B] tabular-nums font-mono">
                        {formatRupiah(item.unitPrice * item.quantity)}
                      </span>
                      <div className="flex items-center border border-[#4A2E1B]/15 rounded-lg bg-[#FAF6F2]">
                        <button
                          type="button"
                          onClick={() => onUpdateQty(item.cartItemId, -1)}
                          aria-label="Kurangi item"
                          className="min-h-[36px] min-w-[36px] flex items-center justify-center text-[#4A2E1B]"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <span className="w-7 text-center text-xs font-semibold tabular-nums">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() => onUpdateQty(item.cartItemId, 1)}
                          aria-label="Tambah item"
                          className="min-h-[36px] min-w-[36px] flex items-center justify-center text-[#4A2E1B]"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {/* Voucher Promo */}
              <div className="bg-white rounded-2xl p-4 border border-[#4A2E1B]/10 space-y-3">
                <div className="flex items-center gap-2 text-sm font-semibold text-[#4A2E1B]">
                  <Tag className="w-4 h-4 text-[#9E5329]" />
                  <span>Voucher Promo</span>
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={voucherInput}
                    onChange={(e) => setVoucherInput(e.target.value.toUpperCase())}
                    placeholder="Masukkan kode (mis. BRAGAPAGI)"
                    className="flex-1 min-h-[42px] px-3 py-2 rounded-xl border border-[#4A2E1B]/15 text-sm font-mono uppercase bg-[#FAF6F2] focus:outline-none focus:ring-2 focus:ring-[#9E5329]"
                  />
                  <button
                    type="button"
                    onClick={() => handleApplyCode(voucherInput)}
                    className="min-h-[42px] px-4 rounded-xl bg-[#4A2E1B] text-white text-xs font-semibold whitespace-nowrap hover:bg-[#3A2314]"
                  >
                    Pakai
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {vouchers
                    .filter((v) => v.isActive)
                    .map((v) => (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => handleApplyCode(v.code)}
                        className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                          matchedVoucher?.code === v.code
                            ? 'bg-[#9E5329] text-white border-[#9E5329]'
                            : 'bg-[#FAF6F2] text-[#4A2E1B] border-[#4A2E1B]/15 hover:border-[#9E5329]'
                        }`}
                      >
                        {v.code}
                      </button>
                    ))}
                </div>
                {voucherFeedback && (
                  <p
                    className={`text-xs ${
                      matchedVoucher ? 'text-emerald-700' : 'text-red-700'
                    }`}
                  >
                    {voucherFeedback}
                  </p>
                )}
              </div>

              {/* Braga Poin Redemption */}
              <div className="bg-white rounded-2xl p-4 border border-[#4A2E1B]/10 flex items-center justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <Coins className="w-5 h-5 text-[#9E5329] shrink-0 mt-0.5" />
                  <div>
                    <p className="text-sm font-semibold text-[#4A2E1B]">
                      Gunakan Braga Poin
                    </p>
                    <p className="text-xs text-[#4A2E1B]/70 tabular-nums">
                      Saldo: {availablePoints} poin (1 poin = Rp 100)
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={!userProfile || maxPointsUsable <= 0}
                  onClick={() => setUseBragaPoin((p) => !p)}
                  className={`min-h-[38px] px-3.5 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap ${
                    !userProfile || maxPointsUsable <= 0
                      ? 'bg-neutral-100 text-neutral-400 cursor-not-allowed'
                      : useBragaPoin
                        ? 'bg-[#9E5329] text-white'
                        : 'bg-[#FAF6F2] text-[#4A2E1B] border border-[#4A2E1B]/20'
                  }`}
                >
                  {useBragaPoin ? `Dipakai (-${formatRupiah(pointsDiscount)})` : 'Tukar Poin'}
                </button>
              </div>

              {/* Metode Pembayaran Terintegrasi */}
              <div className="bg-white rounded-2xl p-4 border border-[#4A2E1B]/10 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-semibold text-[#4A2E1B]">
                    <CreditCard className="w-4 h-4 text-[#9E5329]" />
                    <span>Metode Pembayaran Otomatis</span>
                  </div>
                  <span className="text-[11px] text-[#9E5329] font-medium">
                    Status Real-Time
                  </span>
                </div>

                <div>
                  <label
                    htmlFor="buyer-pay-phone"
                    className="block text-xs font-medium text-[#4A2E1B]/80 mb-1"
                  >
                    No. HP / Akun Pembeli (untuk VA, GrabPay, GoPay, OVO, DANA, IDC)
                  </label>
                  <input
                    id="buyer-pay-phone"
                    type="tel"
                    value={buyerPhoneInput || userProfile?.phone || ''}
                    onChange={(e) => setBuyerPhoneInput(e.target.value)}
                    placeholder="Contoh: 081234567890"
                    className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-[#4A2E1B]/15 text-xs font-mono bg-[#FAF6F2] focus:outline-none focus:ring-2 focus:ring-[#9E5329]"
                  />
                </div>

                {(['Instan & Digital', 'E-Wallet', 'Virtual Account All Bank'] as const).map(
                  (category) => {
                    const channels = PAYMENT_CHANNELS.filter((c) => c.category === category);
                    return (
                      <div key={category} className="space-y-2">
                        <p className="text-[11px] font-semibold text-[#4A2E1B]/70">
                          {category}
                        </p>
                        <div className="grid grid-cols-2 gap-2">
                          {channels.map((pm) => {
                            const active = paymentMethod === pm.id;
                            const channelOnline = isPaymentChannelEnabled(pm.id, paymentDevices);
                            return (
                              <button
                                key={pm.id}
                                type="button"
                                disabled={!channelOnline}
                                onClick={() => setPaymentMethod(pm.id)}
                                className={`p-2.5 rounded-xl border text-left transition-colors flex items-center justify-between gap-1.5 ${
                                  !channelOnline
                                    ? 'bg-neutral-100 text-neutral-400 border-neutral-200 cursor-not-allowed'
                                    : active
                                      ? 'bg-[#4A2E1B] text-white border-[#4A2E1B]'
                                      : 'bg-[#FAF6F2] text-[#4A2E1B] border-[#4A2E1B]/12 hover:border-[#9E5329]'
                                }`}
                              >
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5">
                                    {category === 'Instan & Digital' ? (
                                      <QrCode className="w-3.5 h-3.5 shrink-0" />
                                    ) : category === 'E-Wallet' ? (
                                      <Smartphone className="w-3.5 h-3.5 shrink-0" />
                                    ) : (
                                      <Building2 className="w-3.5 h-3.5 shrink-0" />
                                    )}
                                    <span className="text-xs font-semibold truncate">
                                      {pm.id}
                                    </span>
                                  </div>
                                  {!channelOnline ? (
                                    <p className="text-[10px] text-red-600 mt-0.5">
                                      Terminal Offline
                                    </p>
                                  ) : (
                                    pm.bankCode && (
                                      <p
                                        className={`text-[10px] font-mono mt-0.5 ${
                                          active ? 'text-white/75' : 'text-[#4A2E1B]/55'
                                        }`}
                                      >
                                        Kode Bank {pm.bankCode}
                                      </p>
                                    )
                                  )}
                                </div>
                                {active && channelOnline && (
                                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  },
                )}
              </div>

              {/* Ringkasan Harga */}
              <div className="bg-white rounded-2xl p-4 border border-[#4A2E1B]/10 space-y-2 text-sm">
                <div className="flex justify-between text-[#4A2E1B]/75">
                  <span>Subtotal Menu</span>
                  <span className="tabular-nums font-mono">{formatRupiah(subtotal)}</span>
                </div>
                {deliveryFee > 0 && (
                  <div className="flex justify-between text-[#4A2E1B]/75">
                    <span>
                      Ongkir {deliveryProvider} ({deliveryDistanceKm.toFixed(1)} km)
                    </span>
                    <span className="tabular-nums font-mono">{formatRupiah(deliveryFee)}</span>
                  </div>
                )}
                {voucherDiscount > 0 && (
                  <div className="flex justify-between text-emerald-700">
                    <span>Diskon Voucher ({matchedVoucher?.code})</span>
                    <span className="tabular-nums font-mono">
                      -{formatRupiah(voucherDiscount)}
                    </span>
                  </div>
                )}
                {pointsDiscount > 0 && (
                  <div className="flex justify-between text-emerald-700">
                    <span>Potongan Braga Poin ({pointsUsed} pts)</span>
                    <span className="tabular-nums font-mono">
                      -{formatRupiah(pointsDiscount)}
                    </span>
                  </div>
                )}
                <div className="pt-2.5 border-t border-[#4A2E1B]/10 flex justify-between font-bold text-[#4A2E1B] text-base">
                  <span>Total Bayar</span>
                  <span className="tabular-nums font-mono text-[#9E5329]">
                    {formatRupiah(totalAmount)}
                  </span>
                </div>
                <p className="text-xs text-[#4A2E1B]/65">
                  Estimasi perolehan: +{pointsEarned} Braga Poin setelah pesanan selesai.
                </p>
              </div>
            </>
          )}
        </div>

        {/* Footer CTA */}
        {cart.length > 0 && (
          <div className="bg-white border-t border-[#4A2E1B]/12 p-5 shrink-0 space-y-2">
            {errorMsg && (
              <p className="text-xs text-red-700 font-medium">{errorMsg}</p>
            )}
            <button
              type="button"
              disabled={submitting}
              onClick={handleCheckout}
              className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-[#9E5329] hover:bg-[#864521] disabled:opacity-60 text-white text-sm font-semibold transition-colors flex items-center justify-between"
            >
              <span>
                {!userProfile
                  ? 'Masuk Google untuk Pesan'
                  : submitting
                    ? 'Memproses Pesanan...'
                    : `Bayar dengan ${paymentMethod}`}
              </span>
              <span className="tabular-nums font-mono">{formatRupiah(totalAmount)}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
