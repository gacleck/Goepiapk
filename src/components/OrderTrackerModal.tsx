import { useEffect, useMemo, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  ChefHat,
  Clock,
  Copy,
  MapPin,
  PackageCheck,
  Printer,
  QrCode,
  Receipt,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Truck,
  X,
} from 'lucide-react';
import {
  collection,
  doc,
  getDocs,
  onSnapshot,
  serverTimestamp,
  updateDoc,
} from 'firebase/firestore';
import { formatRupiah } from '../data/seedCatalog';
import { TRACKING_STEPS } from '../lib/deliveryCourier';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  isQrCapableMethod,
  isVirtualAccountMethod,
} from '../lib/paymentGateway';
import { BANDUNG_CITY_VIEWPORT } from '../lib/useOutletLocation';
import type { Order, OrderItem, OrderStatus } from '../types';
import { BrandLogo } from './BrandLogo';
import {
  DeliveryLocationPicker,
  type DeliverySelectionResult,
} from './DeliveryLocationPicker';
import { LiveDeliveryMap } from './LiveDeliveryMap';

interface OrderTrackerModalProps {
  order: Order;
  onClose: () => void;
}

const STEPS: {
  key: OrderStatus;
  label: string;
  desc: string;
}[] = [
  {
    key: 'awaiting_payment',
    label: 'Menunggu Pembayaran',
    desc: 'Nomor VA / Kode QR dibuat otomatis. Selesaikan pembayaran agar barista segera meracik.',
  },
  {
    key: 'received',
    label: 'Pesanan Diterima',
    desc: 'Pembayaran lunas terverifikasi. Pesanan masuk ke antrean kasir Jl. Braga No. 17.',
  },
  {
    key: 'preparing',
    label: 'Sedang Diramu Barista',
    desc: 'Espresso sedang diekstraksi dan diracik sesuai kustomisasimu.',
  },
  {
    key: 'ready',
    label: 'Siap Diambil / Diantar',
    desc: 'Minuman sudah siap di meja pickup atau sedang menuju lokasimu.',
  },
  {
    key: 'completed',
    label: 'Selesai',
    desc: 'Terima kasih telah ngopi di Goedang Kopi Braga.',
  },
];

function DeterministicQrSvg({ seed }: { seed: string }) {
  const cells = useMemo(() => {
    const grid: boolean[] = [];
    let hash = 2166136261;
    for (let i = 0; i < seed.length; i += 1) {
      hash ^= seed.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    for (let r = 0; r < 15; r += 1) {
      for (let c = 0; c < 15; c += 1) {
        const isTopLeft = r < 4 && c < 4;
        const isTopRight = r < 4 && c >= 11;
        const isBottomLeft = r >= 11 && c < 4;
        if (isTopLeft || isTopRight || isBottomLeft) {
          const lr = r >= 11 ? r - 11 : r;
          const lc = c >= 11 ? c - 11 : c;
          grid.push(lr === 0 || lr === 3 || lc === 0 || lc === 3 || (lr === 1 && lc === 1));
        } else {
          hash ^= (r * 31 + c * 17) & 0xff;
          hash = Math.imul(hash, 16777619);
          grid.push((hash & 1) === 1);
        }
      }
    }
    return grid;
  }, [seed]);

  return (
    <svg
      viewBox="0 0 150 150"
      className="w-40 h-40 mx-auto rounded-lg bg-white p-2 border border-[#4A2E1B]/15"
      aria-label="Kode QR Pembayaran Dinamis"
    >
      {cells.map((filled, idx) => {
        if (!filled) return null;
        const x = (idx % 15) * 10;
        const y = Math.floor(idx / 15) * 10;
        return <rect key={idx} x={x} y={y} width="9" height="9" fill="#4A2E1B" rx="1" />;
      })}
    </svg>
  );
}

function formatCountdown(expiresAt?: string): string {
  if (!expiresAt) return '15:00';
  const diff = Math.max(0, Math.floor((new Date(expiresAt).getTime() - Date.now()) / 1000));
  const mins = String(Math.floor(diff / 60)).padStart(2, '0');
  const secs = String(diff % 60).padStart(2, '0');
  return `${mins}:${secs}`;
}

export function OrderTrackerModal({ order: initialOrder, onClose }: OrderTrackerModalProps) {
  const [liveOrder, setLiveOrder] = useState<Order>(initialOrder);
  const [items, setItems] = useState<OrderItem[]>([]);
  const [confirmingPayment, setConfirmingPayment] = useState(false);
  const [showReceipt, setShowReceipt] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [editingLocation, setEditingLocation] = useState(false);
  const [savingLocation, setSavingLocation] = useState(false);
  const [draftLocation, setDraftLocation] = useState<DeliverySelectionResult | null>(null);
  const [locationSavedMsg, setLocationSavedMsg] = useState('');
  const [countdown, setCountdown] = useState(() =>
    formatCountdown(initialOrder.paymentExpiresAt),
  );

  // Real-time Firestore listener for live paid/unpaid and barista status
  useEffect(() => {
    const orderRef = doc(db, 'orders', initialOrder.id);
    const unsub = onSnapshot(
      orderRef,
      (snap) => {
        if (snap.exists()) {
          setLiveOrder(snap.data() as Order);
        }
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, `orders/${initialOrder.id}`);
      },
    );
    return unsub;
  }, [initialOrder.id]);

  // Countdown tick while payment is pending
  useEffect(() => {
    if (liveOrder.paymentStatus === 'paid') return;
    const timer = window.setInterval(() => {
      setCountdown(formatCountdown(liveOrder.paymentExpiresAt));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [liveOrder.paymentStatus, liveOrder.paymentExpiresAt]);

  useEffect(() => {
    let active = true;
    const loadItems = async () => {
      try {
        const snap = await getDocs(collection(db, 'orders', initialOrder.id, 'items'));
        if (active) {
          setItems(snap.docs.map((d) => d.data() as OrderItem));
        }
      } catch (error) {
        handleFirestoreError(
          error,
          OperationType.LIST,
          `orders/${initialOrder.id}/items`,
        );
      }
    };
    loadItems();
    return () => {
      active = false;
    };
  }, [initialOrder.id]);

  const currentStepIndex = useMemo(() => {
    if (liveOrder.status === 'cancelled') return -1;
    return STEPS.findIndex((s) => s.key === liveOrder.status);
  }, [liveOrder.status]);

  const displayPaymentCode = useMemo(() => {
    if (liveOrder.paymentCode) return liveOrder.paymentCode;
    const tail = liveOrder.orderNumber.replace(/\D/g, '').slice(-8).padStart(8, '0');
    return `390140812${tail}`;
  }, [liveOrder.paymentCode, liveOrder.orderNumber]);

  const isVa = isVirtualAccountMethod(liveOrder.paymentMethod);
  const isQr = isQrCapableMethod(liveOrder.paymentMethod);

  const handleConfirmPayment = async () => {
    setConfirmingPayment(true);
    try {
      await updateDoc(doc(db, 'orders', liveOrder.id), {
        status: 'received',
        paymentStatus: 'paid',
        paidAt: new Date().toISOString(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `orders/${liveOrder.id}`);
    } finally {
      setConfirmingPayment(false);
    }
  };

  const handleCopyCode = () => {
    navigator.clipboard?.writeText(displayPaymentCode);
    setCopiedCode(true);
    window.setTimeout(() => setCopiedCode(false), 1800);
  };

  const handleSaveUpdatedLocation = async () => {
    if (!draftLocation) return;
    setSavingLocation(true);
    setLocationSavedMsg('');
    try {
      await updateDoc(doc(db, 'orders', liveOrder.id), {
        deliveryAddress: draftLocation.address.trim().slice(0, 245) || liveOrder.deliveryAddress,
        customerLat: draftLocation.lat,
        customerLng: draftLocation.lng,
        deliveryDistanceKm: draftLocation.distanceKm,
        deliveryDurationText: draftLocation.durationText,
        updatedAt: serverTimestamp(),
      });
      setEditingLocation(false);
      setLocationSavedMsg('Lokasi pengantaran & jarak rute berhasil diperbarui.');
      window.setTimeout(() => setLocationSavedMsg(''), 3000);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `orders/${liveOrder.id}`);
    } finally {
      setSavingLocation(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Pelacakan Pesanan dan Pembayaran Real-Time"
    >
      <div className="bg-[#FAF6F2] w-full sm:max-w-xl max-h-[92vh] rounded-t-3xl sm:rounded-2xl overflow-hidden flex flex-col border border-[#4A2E1B]/12 shadow-2xl">
        {/* Top bar */}
        <div className="bg-white px-5 py-4 border-b border-[#4A2E1B]/10 flex items-center justify-between shrink-0">
          <div>
            <p className="text-xs text-[#4A2E1B]/65 font-mono tabular-nums">
              {liveOrder.orderNumber}
            </p>
            <h2 className="text-base font-bold text-[#4A2E1B]">
              {showReceipt ? 'Struk Digital Goedang Kopi Braga' : 'Status Pesanan & Pembayaran'}
            </h2>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowReceipt((v) => !v)}
              className="min-h-[40px] px-3 py-1.5 rounded-xl bg-[#FAF6F2] border border-[#4A2E1B]/15 text-xs font-semibold text-[#4A2E1B] flex items-center gap-1.5 hover:border-[#9E5329]"
            >
              <Receipt className="w-3.5 h-3.5 text-[#9E5329]" />
              <span>{showReceipt ? 'Lihat Status' : 'Struk Digital'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup pelacakan pesanan"
              className="min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center text-[#4A2E1B] hover:bg-[#FAF6F2]"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="overflow-y-auto p-5 space-y-5 flex-1">
          {showReceipt ? (
            /* Digital Receipt View */
            <div className="bg-white rounded-2xl p-6 border border-[#4A2E1B]/15 shadow-xs space-y-4">
              <div className="flex flex-col items-center text-center pb-4 border-b border-dashed border-[#4A2E1B]/20">
                <BrandLogo size="lg" />
                <h3 className="mt-3 font-[var(--font-display)] text-lg font-bold text-[#4A2E1B]">
                  Goedang Kopi Braga
                </h3>
                <p className="text-xs text-[#4A2E1B]/70">Jl. Braga No. 17, Bandung</p>
                <p className="mt-2 text-xs font-mono text-[#4A2E1B] tabular-nums">
                  No. Order: {liveOrder.orderNumber}
                </p>
                {liveOrder.paymentReference && (
                  <p className="text-[11px] font-mono text-[#4A2E1B]/65 tabular-nums">
                    Ref: {liveOrder.paymentReference}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-2 gap-y-1.5 text-xs text-[#4A2E1B]/80">
                <span>Pelanggan</span>
                <span className="text-right font-medium text-[#4A2E1B]">
                  {liveOrder.customerName}
                </span>
                <span>Tipe Pesanan</span>
                <span className="text-right font-medium text-[#4A2E1B]">
                  {liveOrder.orderMethod === 'pickup'
                    ? 'Pick Up Outlet'
                    : liveOrder.orderMethod === 'delivery'
                      ? `Delivery ${liveOrder.deliveryProvider || 'Bandung'}${liveOrder.deliveryDistanceKm > 0 ? ` (${liveOrder.deliveryDistanceKm.toFixed(1)} km)` : ''}`
                      : `Dine-In (${liveOrder.tableNumber})`}
                </span>
                <span>Pembayaran</span>
                <span className="text-right font-medium text-[#4A2E1B]">
                  {liveOrder.paymentMethod} ·{' '}
                  {liveOrder.paymentStatus === 'paid' ? 'Sudah Dibayar (Lunas)' : 'Belum Dibayar'}
                </span>
              </div>

              <div className="pt-3 border-t border-dashed border-[#4A2E1B]/20 space-y-2.5">
                {items.map((item) => (
                  <div key={item.id} className="text-xs">
                    <div className="flex justify-between font-semibold text-[#4A2E1B]">
                      <span>
                        {item.quantity}x {item.productName}
                      </span>
                      <span className="font-mono tabular-nums">
                        {formatRupiah(item.totalPrice)}
                      </span>
                    </div>
                    {item.size !== 'Standar' && (
                      <p className="text-[11px] text-[#4A2E1B]/65 mt-0.5">
                        {item.size} · {item.temperature} · {item.sugarLevel}
                        {item.addons.length > 0 ? ` · +${item.addons.join(', ')}` : ''}
                      </p>
                    )}
                    {item.notes && (
                      <p className="text-[11px] text-[#9E5329] italic">
                        Catatan: {item.notes}
                      </p>
                    )}
                  </div>
                ))}
              </div>

              <div className="pt-3 border-t border-dashed border-[#4A2E1B]/20 space-y-1.5 text-xs">
                <div className="flex justify-between text-[#4A2E1B]/75">
                  <span>Subtotal</span>
                  <span className="font-mono tabular-nums">
                    {formatRupiah(liveOrder.subtotal)}
                  </span>
                </div>
                {liveOrder.deliveryFee > 0 && (
                  <div className="flex justify-between text-[#4A2E1B]/75">
                    <span>Ongkos Kirim</span>
                    <span className="font-mono tabular-nums">
                      {formatRupiah(liveOrder.deliveryFee)}
                    </span>
                  </div>
                )}
                {liveOrder.voucherDiscount > 0 && (
                  <div className="flex justify-between text-emerald-700">
                    <span>Voucher ({liveOrder.voucherCode})</span>
                    <span className="font-mono tabular-nums">
                      -{formatRupiah(liveOrder.voucherDiscount)}
                    </span>
                  </div>
                )}
                {liveOrder.pointsDiscount > 0 && (
                  <div className="flex justify-between text-emerald-700">
                    <span>Braga Poin ({liveOrder.pointsUsed} pts)</span>
                    <span className="font-mono tabular-nums">
                      -{formatRupiah(liveOrder.pointsDiscount)}
                    </span>
                  </div>
                )}
                <div className="pt-2 border-t border-[#4A2E1B]/15 flex justify-between text-sm font-bold text-[#4A2E1B]">
                  <span>Total Tagihan</span>
                  <span className="font-mono tabular-nums text-[#9E5329]">
                    {formatRupiah(liveOrder.totalAmount)}
                  </span>
                </div>
              </div>

              <div className="pt-3 border-t border-dashed border-[#4A2E1B]/20 text-center space-y-2">
                <p className="text-xs text-[#4A2E1B]/70">
                  Potensi perolehan poin: +{liveOrder.pointsEarned} Braga Poin
                </p>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#4A2E1B] text-white text-xs font-semibold hover:bg-[#3A2314]"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Cetak / Simpan Struk</span>
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Real-Time Payment Status Banner */}
              <div
                className={`rounded-2xl p-4 border flex items-center justify-between gap-3 ${
                  liveOrder.paymentStatus === 'paid'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : 'bg-amber-50 border-amber-200 text-amber-950'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  {liveOrder.paymentStatus === 'paid' ? (
                    <ShieldCheck className="w-6 h-6 text-emerald-700 shrink-0" />
                  ) : (
                    <RefreshCw className="w-5 h-5 text-amber-700 shrink-0" />
                  )}
                  <div className="min-w-0">
                    <p className="text-xs font-bold">
                      {liveOrder.paymentStatus === 'paid'
                        ? 'Status Pembayaran: Sudah Dibayar (Lunas)'
                        : 'Status Pembayaran: Belum Dibayar'}
                    </p>
                    <p className="text-[11px] opacity-80 truncate font-mono tabular-nums mt-0.5">
                      {liveOrder.paymentMethod}
                      {liveOrder.paymentReference ? ` · ${liveOrder.paymentReference}` : ''}
                    </p>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <p className="text-xs font-mono font-bold tabular-nums">
                    {formatRupiah(liveOrder.totalAmount)}
                  </p>
                  <p className="text-[11px] font-mono tabular-nums opacity-80">
                    {liveOrder.paymentStatus === 'paid'
                      ? liveOrder.paidAt
                        ? new Date(liveOrder.paidAt).toLocaleTimeString('id-ID', {
                            hour: '2-digit',
                            minute: '2-digit',
                          })
                        : 'Lunas'
                      : `Batas ${countdown}`}
                  </p>
                </div>
              </div>

              {/* Auto-Generated Payment Details Box when unpaid */}
              {liveOrder.paymentStatus === 'pending' && (
                <div className="bg-white rounded-2xl p-5 border border-[#9E5329]/30 space-y-4 text-center">
                  <div className="flex items-center justify-center gap-2 text-sm font-bold text-[#4A2E1B]">
                    {isVa ? (
                      <Building2 className="w-4 h-4 text-[#9E5329]" />
                    ) : liveOrder.paymentMethod === 'IDC' || liveOrder.paymentMethod === 'QRIS' ? (
                      <QrCode className="w-4 h-4 text-[#9E5329]" />
                    ) : (
                      <Smartphone className="w-4 h-4 text-[#9E5329]" />
                    )}
                    <span>Instruksi Otomatis · {liveOrder.paymentMethod}</span>
                  </div>

                  {isVa ? (
                    <div className="bg-[#FAF6F2] rounded-xl p-4 space-y-2 border border-[#4A2E1B]/10">
                      <p className="text-xs text-[#4A2E1B]/70">
                        Nomor {liveOrder.paymentMethod} (Otomatis untuk {liveOrder.customerName})
                      </p>
                      <div className="flex items-center justify-center gap-2">
                        <span className="font-mono text-lg font-bold text-[#4A2E1B] tabular-nums tracking-wide">
                          {displayPaymentCode}
                        </span>
                        <button
                          type="button"
                          onClick={handleCopyCode}
                          className="p-2 rounded-lg bg-white border border-[#4A2E1B]/15 text-[#4A2E1B] hover:border-[#9E5329]"
                          aria-label="Salin nomor Virtual Account"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <p className="text-[11px] text-[#4A2E1B]/65">
                        Transfer tepat sebesar{' '}
                        <strong className="font-mono">{formatRupiah(liveOrder.totalAmount)}</strong>{' '}
                        melalui mobile banking atau ATM. Status lunas diperbarui otomatis real-time.
                      </p>
                      {copiedCode && (
                        <p className="text-xs text-emerald-700 font-medium">
                          Nomor Virtual Account berhasil disalin
                        </p>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {isQr && (
                        <DeterministicQrSvg
                          seed={`${displayPaymentCode}_${liveOrder.totalAmount}`}
                        />
                      )}
                      <div className="bg-[#FAF6F2] rounded-xl p-3 border border-[#4A2E1B]/10 flex items-center justify-between gap-2 text-left">
                        <div className="min-w-0">
                          <p className="text-[11px] text-[#4A2E1B]/65">
                            Kode Pembayaran {liveOrder.paymentMethod}
                          </p>
                          <p className="font-mono text-xs font-semibold text-[#4A2E1B] truncate">
                            {displayPaymentCode}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={handleCopyCode}
                          className="p-2 rounded-lg bg-white border border-[#4A2E1B]/15 text-[#4A2E1B] shrink-0"
                          aria-label="Salin kode pembayaran"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <p className="text-xs text-[#4A2E1B]/75">
                        Pindai QR dinamis atau konfirmasi notifikasi pada aplikasi{' '}
                        <strong>{liveOrder.paymentMethod}</strong> senilai{' '}
                        <strong className="font-mono">{formatRupiah(liveOrder.totalAmount)}</strong>.
                      </p>
                      {copiedCode && (
                        <p className="text-xs text-emerald-700 font-medium">
                          Kode pembayaran disalin
                        </p>
                      )}
                    </div>
                  )}

                  <button
                    type="button"
                    disabled={confirmingPayment}
                    onClick={handleConfirmPayment}
                    className="w-full min-h-[46px] px-4 py-3 rounded-xl bg-[#9E5329] hover:bg-[#864521] text-white text-sm font-semibold transition-colors"
                  >
                    {confirmingPayment
                      ? 'Memverifikasi Pembayaran Real-Time...'
                      : 'Konfirmasi Saya Sudah Bayar'}
                  </button>
                </div>
              )}

              {/* Live Delivery Map & Real-Time Courier Tracking */}
              {liveOrder.orderMethod === 'delivery' && (
                <div className="bg-white rounded-2xl p-5 border border-[#4A2E1B]/10 space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <span className="text-sm font-semibold text-[#4A2E1B]">
                        Pelacakan Kurir Real-Time
                      </span>
                      <p className="text-xs text-[#4A2E1B]/70 mt-0.5 truncate max-w-[260px]">
                        {liveOrder.deliveryAddress}
                      </p>
                    </div>
                    {!['completed', 'cancelled'].includes(liveOrder.status) && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingLocation((v) => !v);
                          setDraftLocation(null);
                        }}
                        className="min-h-[36px] px-3 py-1.5 rounded-xl bg-[#FAF6F2] border border-[#4A2E1B]/15 text-xs font-semibold text-[#4A2E1B] inline-flex items-center gap-1.5 hover:border-[#9E5329] shrink-0"
                      >
                        <MapPin className="w-3.5 h-3.5 text-[#9E5329]" />
                        <span>{editingLocation ? 'Batal' : 'Perbarui Lokasi'}</span>
                      </button>
                    )}
                  </div>

                  {locationSavedMsg && (
                    <p className="text-xs text-emerald-700 font-medium">{locationSavedMsg}</p>
                  )}

                  {editingLocation ? (
                    <div className="space-y-3 pt-1">
                      <DeliveryLocationPicker
                        address={draftLocation?.address ?? liveOrder.deliveryAddress}
                        lat={
                          draftLocation?.lat ??
                          (liveOrder.customerLat || BANDUNG_CITY_VIEWPORT.lat)
                        }
                        lng={
                          draftLocation?.lng ??
                          (liveOrder.customerLng || BANDUNG_CITY_VIEWPORT.lng)
                        }
                        provider={liveOrder.deliveryProvider || 'Gojek'}
                        showProviderSelector={false}
                        onChangeSelection={setDraftLocation}
                      />
                      <button
                        type="button"
                        disabled={savingLocation || !draftLocation}
                        onClick={handleSaveUpdatedLocation}
                        className="w-full min-h-[42px] px-4 py-2 rounded-xl bg-[#9E5329] hover:bg-[#864521] disabled:opacity-50 text-white text-xs font-semibold"
                      >
                        {savingLocation
                          ? 'Menyimpan Lokasi Baru...'
                          : 'Simpan Lokasi & Hitung Ulang Jarak'}
                      </button>
                    </div>
                  ) : (
                    <>
                      <LiveDeliveryMap order={liveOrder} />

                      {/* Courier Milestones */}
                      <div className="pt-2 border-t border-[#4A2E1B]/10 space-y-2.5">
                        {TRACKING_STEPS.map((st, idx) => {
                          const currentCourierIdx = TRACKING_STEPS.findIndex(
                            (x) => x.key === liveOrder.deliveryTrackingStatus,
                          );
                          const reached = idx <= currentCourierIdx;
                          const active = idx === currentCourierIdx;
                          return (
                            <div key={st.key} className="flex items-start gap-2.5 text-xs">
                              <span
                                className={`w-2.5 h-2.5 rounded-full mt-1 shrink-0 ${
                                  active
                                    ? 'bg-[#9E5329] ring-4 ring-[#9E5329]/20'
                                    : reached
                                      ? 'bg-[#4A2E1B]'
                                      : 'bg-[#4A2E1B]/20'
                                }`}
                              />
                              <div>
                                <p
                                  className={`font-semibold ${
                                    reached ? 'text-[#4A2E1B]' : 'text-[#4A2E1B]/45'
                                  }`}
                                >
                                  {st.label}
                                </p>
                                {active && (
                                  <p className="text-[11px] text-[#4A2E1B]/70 mt-0.5">
                                    {st.desc}
                                  </p>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </>
                  )}
                </div>
              )}

              {/* Live Progress Timeline */}
              <div className="bg-white rounded-2xl p-5 border border-[#4A2E1B]/10 space-y-4">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold text-[#4A2E1B]">
                    Progres Pembuatan
                  </span>
                  <span className="text-xs text-[#9E5329] font-medium">
                    {liveOrder.orderMethod === 'pickup'
                      ? 'Pick Up · Jl. Braga No. 17'
                      : liveOrder.orderMethod === 'dine_in'
                        ? `Dine-In · ${liveOrder.tableNumber}`
                        : `Delivery · ${liveOrder.deliveryProvider || 'Bandung'}`}
                  </span>
                </div>

                {liveOrder.status === 'cancelled' ? (
                  <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-800">
                    Pesanan ini telah dibatalkan oleh outlet.
                  </div>
                ) : (
                  <div className="space-y-4">
                    {STEPS.map((step, index) => {
                      const reached = index <= currentStepIndex;
                      const isCurrent = index === currentStepIndex;
                      const Icon =
                        step.key === 'awaiting_payment'
                          ? Clock
                          : step.key === 'received'
                            ? CheckCircle2
                            : step.key === 'preparing'
                              ? ChefHat
                              : step.key === 'ready'
                                ? liveOrder.orderMethod === 'delivery'
                                  ? Truck
                                  : PackageCheck
                                : CheckCircle2;

                      return (
                        <div key={step.key} className="flex items-start gap-3.5">
                          <div
                            className={`w-9 h-9 rounded-full shrink-0 flex items-center justify-center border ${
                              isCurrent
                                ? 'bg-[#9E5329] text-white border-[#9E5329]'
                                : reached
                                  ? 'bg-[#4A2E1B] text-white border-[#4A2E1B]'
                                  : 'bg-[#FAF6F2] text-[#4A2E1B]/35 border-[#4A2E1B]/15'
                            }`}
                          >
                            <Icon className="w-4 h-4" />
                          </div>
                          <div className="min-w-0 pt-0.5">
                            <p
                              className={`text-sm font-semibold ${
                                reached ? 'text-[#4A2E1B]' : 'text-[#4A2E1B]/45'
                              }`}
                            >
                              {step.label}
                            </p>
                            <p
                              className={`text-xs mt-0.5 ${
                                reached ? 'text-[#4A2E1B]/75' : 'text-[#4A2E1B]/40'
                              }`}
                            >
                              {step.desc}
                            </p>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Items Summary */}
              <div className="bg-white rounded-2xl p-5 border border-[#4A2E1B]/10 space-y-3">
                <h3 className="text-sm font-semibold text-[#4A2E1B]">Rincian Item</h3>
                <div className="space-y-2.5">
                  {items.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-start justify-between gap-3 text-xs pb-2.5 border-b border-[#4A2E1B]/8 last:border-b-0 last:pb-0"
                    >
                      <div>
                        <p className="font-semibold text-[#4A2E1B]">
                          {item.quantity}x {item.productName}
                        </p>
                        {item.size !== 'Standar' && (
                          <p className="text-[#4A2E1B]/65 mt-0.5">
                            {item.size} · {item.temperature} · {item.sugarLevel}
                            {item.addons.length > 0 ? ` · ${item.addons.join(', ')}` : ''}
                          </p>
                        )}
                        {item.notes && (
                          <p className="text-[#9E5329] mt-0.5 italic">
                            Catatan: {item.notes}
                          </p>
                        )}
                      </div>
                      <span className="font-mono tabular-nums font-semibold text-[#4A2E1B]">
                        {formatRupiah(item.totalPrice)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
