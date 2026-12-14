import { useEffect, useMemo, useState } from 'react';
import {
  Bluetooth,
  CheckCircle2,
  ChefHat,
  CreditCard,
  FolderOpen,
  Plug,
  Power,
  Printer,
  RefreshCw,
  Save,
  Usb,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  buildThermalReceiptLines,
  dispatchThermalPrint,
  hasActiveHardwareSession,
  pairThermalPrinterHardware,
  SEED_THERMAL_PRINTERS,
  triggerCashDrawerPulse,
} from '../lib/thermalPrinter';
import type {
  Order,
  OrderItem,
  PaymentDeviceStatus,
  ThermalPrinterConnectionType,
  ThermalPrinterDevice,
  ThermalPrinterPaperWidth,
} from '../types';

interface ThermalPrinterPanelProps {
  printers: ThermalPrinterDevice[];
  orders: Order[];
  orderItemsMap: Record<string, OrderItem[]>;
  onToast: (message: string) => void;
}

const CONNECTION_OPTIONS: ThermalPrinterConnectionType[] = [
  'USB / WebUSB',
  'Serial (COM/Baud)',
  'Bluetooth ESC/POS',
  'LAN TCP/IP (9100)',
  'Browser Print',
];

const BAUD_RATES = [9600, 19200, 38400, 115200];

export function ThermalReceiptPreviewModal({
  printer,
  order,
  items,
  onClose,
}: {
  printer: ThermalPrinterDevice;
  order: Order | null;
  items: OrderItem[];
  onClose: () => void;
}) {
  const lines = useMemo(
    () => buildThermalReceiptLines({ printer, order, items }),
    [printer, order, items],
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Pratinjau Struk Thermal"
    >
      <div className="bg-[#FAF6F2] w-full max-w-md rounded-2xl border border-[#4A2E1B]/15 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        <div className="bg-white px-5 py-3.5 border-b border-[#4A2E1B]/10 flex items-center justify-between">
          <div>
            <p className="text-[11px] font-semibold text-[#9E5329]">
              {printer.printerName} · {printer.paperWidth}
            </p>
            <h3 className="text-sm font-bold text-[#4A2E1B]">
              {order ? `Struk ${order.orderNumber}` : 'Pratinjau Tes Cetak Thermal'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pratinjau cetak"
            className="min-h-[36px] min-w-[36px] rounded-xl flex items-center justify-center text-[#4A2E1B] hover:bg-[#FAF6F2]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto flex-1 flex justify-center">
          <div
            className={`bg-white border border-dashed border-[#4A2E1B]/25 rounded-lg p-4 shadow-xs text-[#1E140E] font-mono text-[11px] leading-relaxed whitespace-pre-wrap ${
              printer.paperWidth === '58mm' ? 'w-[250px]' : 'w-[330px]'
            }`}
          >
            {lines.join('\n')}
          </div>
        </div>

        <div className="bg-white px-5 py-3.5 border-t border-[#4A2E1B]/10 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] px-4 py-2 rounded-xl border border-[#4A2E1B]/15 text-xs font-semibold text-[#4A2E1B]"
          >
            Tutup
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="min-h-[40px] px-4 py-2 rounded-xl bg-[#4A2E1B] hover:bg-[#3A2314] text-white text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Cetak Struk ({printer.paperWidth})</span>
          </button>
        </div>
      </div>
    </div>
  );
}

export function ThermalPrinterPanel({
  printers,
  orders,
  orderItemsMap,
  onToast,
}: ThermalPrinterPanelProps) {
  const mergedPrinters = useMemo(() => {
    const byId = new Map(printers.map((p) => [p.id, p]));
    return SEED_THERMAL_PRINTERS.map((seed) => {
      const existing = byId.get(seed.id);
      return existing ? existing : { ...seed };
    });
  }, [printers]);

  const [drafts, setDrafts] = useState<Record<string, ThermalPrinterDevice>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [syncingAll, setSyncingAll] = useState(false);
  const [previewState, setPreviewState] = useState<{
    printer: ThermalPrinterDevice;
    order: Order | null;
  } | null>(null);
  const [selectedOrderId, setSelectedOrderId] = useState<string>('');
  const [hardwareTick, setHardwareTick] = useState(0);

  useEffect(() => {
    setDrafts((prev) => {
      const next: Record<string, ThermalPrinterDevice> = {};
      mergedPrinters.forEach((p) => {
        next[p.id] = prev[p.id]
          ? {
              ...prev[p.id],
              status: p.status,
              lastTestAt: p.lastTestAt,
            }
          : { ...p };
      });
      return next;
    });
  }, [mergedPrinters]);

  const updateDraft = (id: string, patch: Partial<ThermalPrinterDevice>) => {
    setDrafts((prev) => {
      const base = prev[id] || mergedPrinters.find((p) => p.id === id);
      if (!base) return prev;
      return {
        ...prev,
        [id]: { ...base, ...patch },
      };
    });
  };

  const buildSanitizedPayload = (p: ThermalPrinterDevice) => ({
    id: p.id,
    role: p.role,
    printerName: (p.printerName.trim() || 'Thermal Printer Braga').slice(0, 80),
    connectionType: p.connectionType,
    interfaceAddress: p.interfaceAddress.trim().slice(0, 80),
    paperWidth: p.paperWidth,
    baudRate: BAUD_RATES.includes(p.baudRate) ? p.baudRate : 9600,
    copies: Math.max(1, Math.min(5, Math.round(p.copies || 1))),
    autoPrintOnPaid: Boolean(p.autoPrintOnPaid),
    autoCut: Boolean(p.autoCut),
    openCashDrawer: Boolean(p.openCashDrawer),
    printLogoHeader: Boolean(p.printLogoHeader),
    footerNote: p.footerNote.trim().slice(0, 160),
    status: p.status,
    lastTestAt: (p.lastTestAt || '').slice(0, 40),
    updatedAt: serverTimestamp(),
  });

  const upsertPrinter = async (p: ThermalPrinterDevice) => {
    const ref = doc(db, 'printer_devices', p.id);
    const snap = await getDoc(ref);
    const payload = buildSanitizedPayload(p);
    if (snap.exists()) {
      await updateDoc(ref, payload);
    } else {
      await setDoc(ref, payload);
    }
  };

  const handleSyncPrinters = async () => {
    setSyncingAll(true);
    try {
      const existingSnap = await getDocs(collection(db, 'printer_devices'));
      const existingIds = new Set(existingSnap.docs.map((d) => d.id));
      const batch = writeBatch(db);
      mergedPrinters.forEach((p) => {
        const draft = drafts[p.id] || p;
        const ref = doc(db, 'printer_devices', p.id);
        const payload = buildSanitizedPayload(draft);
        if (existingIds.has(p.id)) {
          batch.update(ref, payload);
        } else {
          batch.set(ref, payload);
        }
      });
      await batch.commit();
      onToast('Pengaturan printer thermal Kasir & Barista berhasil disinkronkan ke Cloud.');
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'printer_devices');
    } finally {
      setSyncingAll(false);
    }
  };

  const handleSavePrinter = async (id: string) => {
    const draft = drafts[id];
    if (!draft) return;
    setBusyId(id);
    try {
      await upsertPrinter(draft);
      onToast(`Pengaturan ${draft.printerName} disimpan.`);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `printer_devices/${id}`);
    } finally {
      setBusyId(null);
    }
  };

  const handlePairHardware = async (id: string) => {
    const draft = drafts[id];
    if (!draft) return;
    setBusyId(id);
    try {
      const result = await pairThermalPrinterHardware(draft);
      setHardwareTick((t) => t + 1);
      if (result.ok) {
        const updated: ThermalPrinterDevice = {
          ...draft,
          interfaceAddress: result.label || draft.interfaceAddress,
          status: 'connected',
          lastTestAt: new Date().toISOString(),
        };
        await upsertPrinter(updated);
        updateDraft(id, updated);
      }
      onToast(result.message);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `printer_devices/${id}`);
    } finally {
      setBusyId(null);
    }
  };

  const handleTestPrint = async (id: string) => {
    const draft = drafts[id];
    if (!draft) return;
    setBusyId(id);
    try {
      const selectedOrder =
        orders.find((o) => o.id === selectedOrderId) || null;
      const items = selectedOrder ? orderItemsMap[selectedOrder.id] || [] : [];
      const res = await dispatchThermalPrint({
        printer: draft,
        order: selectedOrder,
        items,
      });
      const nowIso = new Date().toISOString();
      await upsertPrinter({ ...draft, status: 'connected', lastTestAt: nowIso });
      updateDraft(id, { status: 'connected', lastTestAt: nowIso });
      onToast(res.message);
      if (!res.dispatchedToHardware) {
        setPreviewState({ printer: draft, order: selectedOrder });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `printer_devices/${id}`);
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleStatus = async (id: string) => {
    const draft = drafts[id];
    if (!draft) return;
    setBusyId(id);
    const nextStatus: PaymentDeviceStatus =
      draft.status === 'disconnected' ? 'connected' : 'disconnected';
    try {
      await upsertPrinter({ ...draft, status: nextStatus });
      updateDraft(id, { status: nextStatus });
      onToast(
        `${draft.printerName} ${nextStatus === 'connected' ? 'terhubung' : 'dinonaktifkan sementara'}.`,
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `printer_devices/${id}`);
    } finally {
      setBusyId(null);
    }
  };

  const handleOpenDrawer = async (id: string) => {
    const draft = drafts[id];
    if (!draft) return;
    setBusyId(id);
    try {
      const res = await triggerCashDrawerPulse(draft);
      onToast(res.message);
    } finally {
      setBusyId(null);
    }
  };

  const activeOrderForPreview = useMemo(
    () => orders.find((o) => o.id === selectedOrderId) || null,
    [orders, selectedOrderId],
  );

  return (
    <section className="space-y-6" data-hw-tick={hardwareTick}>
      {/* Top Toolbar */}
      <div className="bg-white rounded-2xl border border-[#4A2E1B]/12 p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#9E5329]">
            <Printer className="w-4 h-4" />
            <span>Konfigurasi Hardware ESC/POS AdminPOS</span>
          </div>
          <h2 className="font-[var(--font-display)] text-xl font-bold text-[#4A2E1B]">
            Koneksi Perangkat Printer Thermal (Kasir & Barista)
          </h2>
          <p className="text-xs text-[#4A2E1B]/75">
            Hubungkan printer thermal 58mm/80mm via USB/WebUSB, Serial COM, Bluetooth ESC/POS, LAN Port 9100, atau Browser Print.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={selectedOrderId}
            onChange={(e) => setSelectedOrderId(e.target.value)}
            aria-label="Pilih pesanan untuk tes cetak"
            className="min-h-[40px] px-3 py-2 rounded-xl border border-[#4A2E1B]/15 bg-[#FAF6F2] text-xs text-[#4A2E1B]"
          >
            <option value="">Slip Tes Cetak Default</option>
            {orders.slice(0, 15).map((ord) => (
              <option key={ord.id} value={ord.id}>
                {ord.orderNumber} · {ord.customerName}
              </option>
            ))}
          </select>

          <button
            type="button"
            disabled={syncingAll}
            onClick={handleSyncPrinters}
            className="min-h-[40px] px-4 py-2 rounded-xl bg-[#4A2E1B] hover:bg-[#3A2314] text-white text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncingAll ? 'animate-spin' : ''}`} />
            <span>{syncingAll ? 'Menyinkronkan...' : 'Sinkronkan Printer ke Cloud'}</span>
          </button>
        </div>
      </div>

      {/* Printer Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {mergedPrinters.map((p) => {
          const draft = drafts[p.id] || p;
          const isBusy = busyId === p.id;
          const isHardwarePaired = hasActiveHardwareSession(p.id);
          const previewLines = buildThermalReceiptLines({
            printer: draft,
            order: activeOrderForPreview,
            items: activeOrderForPreview
              ? orderItemsMap[activeOrderForPreview.id] || []
              : [],
          });

          return (
            <div
              key={p.id}
              className="bg-white rounded-2xl border border-[#4A2E1B]/12 p-5 space-y-4"
            >
              {/* Header */}
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={`w-10 h-10 rounded-xl flex items-center justify-center text-white shrink-0 ${
                      draft.role === 'cashier' ? 'bg-[#4A2E1B]' : 'bg-[#9E5329]'
                    }`}
                  >
                    {draft.role === 'cashier' ? (
                      <CreditCard className="w-5 h-5" />
                    ) : (
                      <ChefHat className="w-5 h-5" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-[#9E5329]">
                      {draft.role === 'cashier'
                        ? 'Printer Struk Kasir'
                        : 'Printer Tiket Barista & Dapur'}
                    </p>
                    <h3 className="text-base font-bold text-[#4A2E1B] truncate">
                      {draft.printerName}
                    </h3>
                  </div>
                </div>

                <div className="flex flex-col items-end gap-1 shrink-0">
                  <span
                    className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-1 rounded-lg border ${
                      p.status === 'connected'
                        ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                        : p.status === 'standby'
                          ? 'bg-amber-50 text-amber-800 border-amber-200'
                          : 'bg-red-50 text-red-700 border-red-200'
                    }`}
                  >
                    {p.status === 'connected' ? (
                      <Wifi className="w-3 h-3" />
                    ) : (
                      <WifiOff className="w-3 h-3" />
                    )}
                    <span>
                      {p.status === 'connected'
                        ? 'Terhubung'
                        : p.status === 'standby'
                          ? 'Standby'
                          : 'Terputus'}
                    </span>
                  </span>
                  {isHardwarePaired && (
                    <span className="text-[10px] font-mono text-emerald-700 font-semibold">
                      Hardware Port Aktif
                    </span>
                  )}
                </div>
              </div>

              {/* Config Fields */}
              <div className="space-y-3 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] text-[#4A2E1B]/70 mb-1">
                      Nama Perangkat Printer
                    </label>
                    <input
                      type="text"
                      value={draft.printerName}
                      onChange={(e) =>
                        updateDraft(p.id, { printerName: e.target.value })
                      }
                      className="w-full min-h-[38px] px-3 py-1.5 rounded-xl border border-[#4A2E1B]/15 bg-[#FAF6F2] text-xs text-[#4A2E1B]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-[#4A2E1B]/70 mb-1">
                      Antarmuka Koneksi
                    </label>
                    <select
                      value={draft.connectionType}
                      onChange={(e) =>
                        updateDraft(p.id, {
                          connectionType: e.target.value as ThermalPrinterConnectionType,
                        })
                      }
                      className="w-full min-h-[38px] px-3 py-1.5 rounded-xl border border-[#4A2E1B]/15 bg-[#FAF6F2] text-xs text-[#4A2E1B]"
                    >
                      {CONNECTION_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] text-[#4A2E1B]/70 mb-1">
                      Port / IP Address / Device ID
                    </label>
                    <input
                      type="text"
                      value={draft.interfaceAddress}
                      onChange={(e) =>
                        updateDraft(p.id, { interfaceAddress: e.target.value })
                      }
                      placeholder="192.168.17.91:9100 / USB001 / COM4"
                      className="w-full min-h-[38px] px-3 py-1.5 rounded-xl border border-[#4A2E1B]/15 bg-[#FAF6F2] font-mono text-xs text-[#4A2E1B]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-[#4A2E1B]/70 mb-1">
                      Ukuran Kertas
                    </label>
                    <select
                      value={draft.paperWidth}
                      onChange={(e) =>
                        updateDraft(p.id, {
                          paperWidth: e.target.value as ThermalPrinterPaperWidth,
                        })
                      }
                      className="w-full min-h-[38px] px-3 py-1.5 rounded-xl border border-[#4A2E1B]/15 bg-[#FAF6F2] text-xs text-[#4A2E1B]"
                    >
                      <option value="58mm">58mm (32 col)</option>
                      <option value="80mm">80mm (42 col)</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] text-[#4A2E1B]/70 mb-1">
                      Baud Rate Serial
                    </label>
                    <select
                      value={draft.baudRate}
                      onChange={(e) =>
                        updateDraft(p.id, { baudRate: Number(e.target.value) })
                      }
                      className="w-full min-h-[38px] px-3 py-1.5 rounded-xl border border-[#4A2E1B]/15 bg-[#FAF6F2] font-mono text-xs text-[#4A2E1B]"
                    >
                      {BAUD_RATES.map((br) => (
                        <option key={br} value={br}>
                          {br} bps
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] text-[#4A2E1B]/70 mb-1">
                      Jumlah Salinan Cetak
                    </label>
                    <select
                      value={draft.copies}
                      onChange={(e) =>
                        updateDraft(p.id, { copies: Number(e.target.value) })
                      }
                      className="w-full min-h-[38px] px-3 py-1.5 rounded-xl border border-[#4A2E1B]/15 bg-[#FAF6F2] font-mono text-xs text-[#4A2E1B]"
                    >
                      {[1, 2, 3].map((c) => (
                        <option key={c} value={c}>
                          {c}x Salinan
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] text-[#4A2E1B]/70 mb-1">
                    Catatan Footer Struk
                  </label>
                  <input
                    type="text"
                    value={draft.footerNote}
                    onChange={(e) =>
                      updateDraft(p.id, { footerNote: e.target.value })
                    }
                    className="w-full min-h-[38px] px-3 py-1.5 rounded-xl border border-[#4A2E1B]/15 bg-[#FAF6F2] text-xs text-[#4A2E1B]"
                  />
                </div>

                {/* Checkboxes */}
                <div className="grid grid-cols-2 gap-2 pt-1 text-[11px] text-[#4A2E1B]">
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={draft.autoPrintOnPaid}
                      onChange={(e) =>
                        updateDraft(p.id, { autoPrintOnPaid: e.target.checked })
                      }
                      className="accent-[#9E5329]"
                    />
                    <span>Auto-cetak saat Lunas</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={draft.autoCut}
                      onChange={(e) =>
                        updateDraft(p.id, { autoCut: e.target.checked })
                      }
                      className="accent-[#9E5329]"
                    />
                    <span>Auto-Cut Kertas (ESC/POS)</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={draft.printLogoHeader}
                      onChange={(e) =>
                        updateDraft(p.id, { printLogoHeader: e.target.checked })
                      }
                      className="accent-[#9E5329]"
                    />
                    <span>Header Outlet Braga 17</span>
                  </label>
                  {draft.role === 'cashier' && (
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={draft.openCashDrawer}
                        onChange={(e) =>
                          updateDraft(p.id, { openCashDrawer: e.target.checked })
                        }
                        className="accent-[#9E5329]"
                      />
                      <span>Buka Laci Kasir (RJ-11)</span>
                    </label>
                  )}
                </div>
              </div>

              {/* Compact Thermal Slip Preview */}
              <div className="rounded-xl bg-[#FAF6F2] border border-[#4A2E1B]/12 p-3">
                <div className="flex items-center justify-between text-[11px] font-semibold text-[#4A2E1B]/75 mb-2">
                  <span>Pratinjau Layout {draft.paperWidth}</span>
                  <button
                    type="button"
                    onClick={() =>
                      setPreviewState({
                        printer: draft,
                        order: activeOrderForPreview,
                      })
                    }
                    className="text-[#9E5329] underline underline-offset-2"
                  >
                    Buka Pratinjau Penuh
                  </button>
                </div>
                <pre className="bg-white border border-dashed border-[#4A2E1B]/20 rounded-lg p-2.5 text-[10px] font-mono text-[#1E140E] overflow-x-auto max-h-40 leading-snug">
                  {previewLines.join('\n')}
                </pre>
              </div>

              {/* Hardware & Save Actions */}
              <div className="pt-2 border-t border-[#4A2E1B]/10 space-y-2">
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => handlePairHardware(p.id)}
                    className="min-h-[38px] px-2.5 py-1.5 rounded-xl bg-[#FAF6F2] border border-[#4A2E1B]/15 hover:border-[#9E5329] text-[11px] font-semibold text-[#4A2E1B] inline-flex items-center justify-center gap-1"
                  >
                    {draft.connectionType === 'Bluetooth ESC/POS' ? (
                      <Bluetooth className="w-3.5 h-3.5 text-[#9E5329]" />
                    ) : draft.connectionType === 'USB / WebUSB' ||
                      draft.connectionType === 'Serial (COM/Baud)' ? (
                      <Usb className="w-3.5 h-3.5 text-[#9E5329]" />
                    ) : (
                      <Plug className="w-3.5 h-3.5 text-[#9E5329]" />
                    )}
                    <span>Pair Perangkat</span>
                  </button>

                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => handleTestPrint(p.id)}
                    className="min-h-[38px] px-2.5 py-1.5 rounded-xl bg-[#9E5329] hover:bg-[#864521] text-white text-[11px] font-semibold inline-flex items-center justify-center gap-1"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>Tes Cetak</span>
                  </button>

                  {draft.role === 'cashier' ? (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleOpenDrawer(p.id)}
                      className="min-h-[38px] px-2.5 py-1.5 rounded-xl bg-[#FAF6F2] border border-[#4A2E1B]/15 hover:border-[#9E5329] text-[11px] font-semibold text-[#4A2E1B] inline-flex items-center justify-center gap-1"
                    >
                      <FolderOpen className="w-3.5 h-3.5 text-[#9E5329]" />
                      <span>Buka Laci</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleToggleStatus(p.id)}
                      className={`min-h-[38px] px-2.5 py-1.5 rounded-xl text-[11px] font-semibold inline-flex items-center justify-center gap-1 border ${
                        p.status === 'disconnected'
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                          : 'bg-red-50 border-red-200 text-red-700'
                      }`}
                    >
                      <Power className="w-3.5 h-3.5" />
                      <span>{p.status === 'disconnected' ? 'Hubungkan' : 'Putuskan'}</span>
                    </button>
                  )}
                </div>

                <div className="flex gap-2">
                  {draft.role === 'cashier' && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleToggleStatus(p.id)}
                      className={`min-h-[38px] px-3 py-2 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1 border ${
                        p.status === 'disconnected'
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                          : 'bg-red-50 border-red-200 text-red-700'
                      }`}
                    >
                      <Power className="w-3.5 h-3.5" />
                      <span>{p.status === 'disconnected' ? 'Hubungkan' : 'Putuskan'}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => handleSavePrinter(p.id)}
                    className="flex-1 min-h-[38px] px-3 py-2 rounded-xl bg-[#4A2E1B] hover:bg-[#3A2314] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>{isBusy ? 'Menyimpan...' : 'Simpan Pengaturan Printer'}</span>
                  </button>
                </div>

                {p.lastTestAt && (
                  <p className="text-[11px] text-[#4A2E1B]/65 flex items-center gap-1">
                    <CheckCircle2 className="w-3 h-3 text-emerald-700" />
                    <span>
                      Tes cetak terakhir:{' '}
                      {new Date(p.lastTestAt).toLocaleString('id-ID')}
                    </span>
                  </p>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {previewState && (
        <ThermalReceiptPreviewModal
          printer={previewState.printer}
          order={previewState.order}
          items={previewState.order ? orderItemsMap[previewState.order.id] || [] : []}
          onClose={() => setPreviewState(null)}
        />
      )}
    </section>
  );
}
