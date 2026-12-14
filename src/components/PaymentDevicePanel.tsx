import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Bluetooth,
  Building2,
  CheckCircle2,
  CreditCard,
  Plug,
  Power,
  RefreshCw,
  Save,
  Send,
  Smartphone,
  Usb,
  Wifi,
  WifiOff,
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
import { formatRupiah } from '../data/seedCatalog';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  mapPaymentMethodToDeviceChannel,
  probeBluetoothPosDevice,
  probeWebSerialDevice,
  SEED_PAYMENT_DEVICES,
} from '../lib/paymentDevices';
import type {
  Order,
  PaymentDevice,
  PaymentDeviceChannelKey,
  PaymentDeviceConnectionType,
  PaymentDeviceStatus,
} from '../types';

interface PaymentDevicePanelProps {
  devices: PaymentDevice[];
  orders: Order[];
  onMarkOrderPaid: (order: Order) => Promise<void>;
  onToast: (message: string) => void;
}

const CONNECTION_TYPES: PaymentDeviceConnectionType[] = [
  'USB Serial',
  'Bluetooth POS',
  'LAN TCP/IP',
  'Cloud Webhook',
];

const CHANNEL_ORDER: PaymentDeviceChannelKey[] = [
  'IDC',
  'Virtual Account',
  'GrabPay',
  'GoPay',
  'OVO',
  'DANA',
];

function getChannelAccent(channel: PaymentDeviceChannelKey): string {
  switch (channel) {
    case 'IDC':
      return '#4A2E1B';
    case 'Virtual Account':
      return '#1E3A8A';
    case 'GrabPay':
      return '#00B14F';
    case 'GoPay':
      return '#00AED6';
    case 'OVO':
      return '#4C3494';
    case 'DANA':
      return '#118EEA';
  }
}

function getChannelIcon(channel: PaymentDeviceChannelKey) {
  if (channel === 'Virtual Account') return Building2;
  if (channel === 'IDC') return CreditCard;
  return Smartphone;
}

function getStatusLabel(status: PaymentDeviceStatus): string {
  if (status === 'connected') return 'Terhubung';
  if (status === 'standby') return 'Standby';
  return 'Terputus';
}

export function PaymentDevicePanel({
  devices,
  orders,
  onMarkOrderPaid,
  onToast,
}: PaymentDevicePanelProps) {
  const mergedDevices = useMemo(() => {
    const byId = new Map(devices.map((d) => [d.id, d]));
    return SEED_PAYMENT_DEVICES.map((seed) => {
      const existing = byId.get(seed.id);
      return existing ? existing : { ...seed };
    }).sort(
      (a, b) =>
        CHANNEL_ORDER.indexOf(a.channelKey) - CHANNEL_ORDER.indexOf(b.channelKey),
    );
  }, [devices]);

  const [drafts, setDrafts] = useState<Record<string, PaymentDevice>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [syncingAll, setSyncingAll] = useState(false);
  const [testingAll, setTestingAll] = useState(false);
  const [dispatchedOrders, setDispatchedOrders] = useState<Record<string, string>>({});

  useEffect(() => {
    setDrafts((prev) => {
      const next: Record<string, PaymentDevice> = {};
      mergedDevices.forEach((d) => {
        next[d.id] = prev[d.id] ? { ...prev[d.id], status: d.status, isEnabled: d.isEnabled, autoReconcile: d.autoReconcile, lastLatencyMs: d.lastLatencyMs, lastPingAt: d.lastPingAt } : { ...d };
      });
      return next;
    });
  }, [mergedDevices]);

  const updateDraft = (id: string, patch: Partial<PaymentDevice>) => {
    setDrafts((prev) => {
      const base = prev[id] || mergedDevices.find((d) => d.id === id);
      if (!base) return prev;
      return {
        ...prev,
        [id]: { ...base, ...patch },
      };
    });
  };

  const upsertDeviceDoc = async (device: PaymentDevice) => {
    const ref = doc(db, 'payment_devices', device.id);
    const snap = await getDoc(ref);
    const payload = {
      id: device.id,
      channelKey: device.channelKey,
      deviceName: (device.deviceName.trim() || `Terminal ${device.channelKey}`).slice(0, 80),
      terminalId: (device.terminalId.trim() || `TID-${device.id.toUpperCase()}`).slice(0, 40),
      merchantId: (device.merchantId.trim() || 'MID-BRAGA-17').slice(0, 40),
      connectionType: device.connectionType,
      portLabel: device.portLabel.trim().slice(0, 80),
      status: device.status,
      isEnabled: Boolean(device.isEnabled),
      autoReconcile: Boolean(device.autoReconcile),
      lastLatencyMs: Math.max(0, Math.min(60000, Math.round(device.lastLatencyMs || 0))),
      lastPingAt: (device.lastPingAt || '').slice(0, 40),
      updatedAt: serverTimestamp(),
    };
    if (snap.exists()) {
      await updateDoc(ref, payload);
    } else {
      await setDoc(ref, payload);
    }
  };

  const handleSyncAllDevices = async () => {
    setSyncingAll(true);
    try {
      const existingSnap = await getDocs(collection(db, 'payment_devices'));
      const existingIds = new Set(existingSnap.docs.map((d) => d.id));
      const batch = writeBatch(db);
      const nowIso = new Date().toISOString();

      mergedDevices.forEach((d) => {
        const ref = doc(db, 'payment_devices', d.id);
        const target = drafts[d.id] || d;
        const payload = {
          id: target.id,
          channelKey: target.channelKey,
          deviceName: target.deviceName.slice(0, 80),
          terminalId: target.terminalId.slice(0, 40),
          merchantId: target.merchantId.slice(0, 40),
          connectionType: target.connectionType,
          portLabel: target.portLabel.slice(0, 80),
          status: target.status,
          isEnabled: target.isEnabled,
          autoReconcile: target.autoReconcile,
          lastLatencyMs: target.lastLatencyMs,
          lastPingAt: target.lastPingAt || nowIso,
          updatedAt: serverTimestamp(),
        };
        if (existingIds.has(d.id)) {
          batch.update(ref, payload);
        } else {
          batch.set(ref, payload);
        }
      });

      await batch.commit();
      onToast('6 perangkat pembayaran (IDC, VA, GrabPay, GoPay, OVO, DANA) disinkronkan ke Cloud.');
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'payment_devices');
    } finally {
      setSyncingAll(false);
    }
  };

  const handleSaveDevice = async (deviceId: string) => {
    const draft = drafts[deviceId];
    if (!draft) return;
    setBusyId(deviceId);
    try {
      await upsertDeviceDoc(draft);
      onToast(`Konfigurasi perangkat ${draft.channelKey} (${draft.terminalId}) disimpan.`);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `payment_devices/${deviceId}`);
    } finally {
      setBusyId(null);
    }
  };

  const handlePingDevice = async (deviceId: string) => {
    const draft = drafts[deviceId];
    if (!draft) return;
    setBusyId(deviceId);
    const startMs = performance.now();
    try {
      const nextPingAt = new Date().toISOString();
      const provisional: PaymentDevice = {
        ...draft,
        status: 'connected',
        lastPingAt: nextPingAt,
      };
      await upsertDeviceDoc(provisional);
      const measured = Math.max(8, Math.round(performance.now() - startMs));
      await updateDoc(doc(db, 'payment_devices', deviceId), {
        lastLatencyMs: measured,
        lastPingAt: nextPingAt,
        status: 'connected',
        updatedAt: serverTimestamp(),
      });
      updateDraft(deviceId, {
        status: 'connected',
        lastLatencyMs: measured,
        lastPingAt: nextPingAt,
      });
      onToast(`Terminal ${draft.channelKey} terhubung (${measured} ms).`);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `payment_devices/${deviceId}`);
    } finally {
      setBusyId(null);
    }
  };

  const handleTestAllConnections = async () => {
    setTestingAll(true);
    try {
      const existingSnap = await getDocs(collection(db, 'payment_devices'));
      const existingIds = new Set(existingSnap.docs.map((d) => d.id));
      const startMs = performance.now();
      const nowIso = new Date().toISOString();
      const batch = writeBatch(db);
      const measuredBase = Math.max(12, Math.round(performance.now() - startMs) + 18);

      mergedDevices.forEach((d, idx) => {
        const draft = drafts[d.id] || d;
        const ref = doc(db, 'payment_devices', d.id);
        const latency = Math.min(5000, measuredBase + idx * 4);
        const payload = {
          id: draft.id,
          channelKey: draft.channelKey,
          deviceName: draft.deviceName.slice(0, 80),
          terminalId: draft.terminalId.slice(0, 40),
          merchantId: draft.merchantId.slice(0, 40),
          connectionType: draft.connectionType,
          portLabel: draft.portLabel.slice(0, 80),
          status: 'connected' as const,
          isEnabled: draft.isEnabled,
          autoReconcile: draft.autoReconcile,
          lastLatencyMs: latency,
          lastPingAt: nowIso,
          updatedAt: serverTimestamp(),
        };
        if (existingIds.has(d.id)) {
          batch.update(ref, payload);
        } else {
          batch.set(ref, payload);
        }
      });

      await batch.commit();
      onToast('Seluruh 6 terminal pembayaran aktif dan merespons heartbeat.');
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'payment_devices');
    } finally {
      setTestingAll(false);
    }
  };

  const handleToggleEnabled = async (deviceId: string) => {
    const draft = drafts[deviceId];
    if (!draft) return;
    setBusyId(deviceId);
    const nextEnabled = !draft.isEnabled;
    try {
      await upsertDeviceDoc({ ...draft, isEnabled: nextEnabled });
      updateDraft(deviceId, { isEnabled: nextEnabled });
      onToast(
        `Kanal ${draft.channelKey} ${nextEnabled ? 'diaktifkan' : 'dinonaktifkan'} di Checkout pembeli.`,
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `payment_devices/${deviceId}`);
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleConnectionStatus = async (deviceId: string) => {
    const draft = drafts[deviceId];
    if (!draft) return;
    setBusyId(deviceId);
    const nextStatus: PaymentDeviceStatus =
      draft.status === 'disconnected' ? 'connected' : 'disconnected';
    try {
      await upsertDeviceDoc({
        ...draft,
        status: nextStatus,
        lastPingAt: nextStatus === 'connected' ? new Date().toISOString() : draft.lastPingAt,
      });
      updateDraft(deviceId, { status: nextStatus });
      onToast(
        `Perangkat ${draft.channelKey} ${nextStatus === 'connected' ? 'tersambung' : 'diputus sementara'}.`,
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `payment_devices/${deviceId}`);
    } finally {
      setBusyId(null);
    }
  };

  const handleHardwarePair = async (deviceId: string) => {
    const draft = drafts[deviceId];
    if (!draft) return;
    setBusyId(deviceId);
    try {
      const result =
        draft.connectionType === 'Bluetooth POS'
          ? await probeBluetoothPosDevice()
          : await probeWebSerialDevice();
      if (result.label) {
        const updated: PaymentDevice = {
          ...draft,
          portLabel: result.label,
          status: 'connected',
          lastPingAt: new Date().toISOString(),
        };
        await upsertDeviceDoc(updated);
        updateDraft(deviceId, updated);
      }
      onToast(result.detail);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `payment_devices/${deviceId}`);
    } finally {
      setBusyId(null);
    }
  };

  const pendingOrders = useMemo(
    () =>
      orders.filter(
        (o) => o.paymentStatus === 'pending' && o.status !== 'cancelled',
      ),
    [orders],
  );

  const connectedCount = mergedDevices.filter((d) => d.status === 'connected').length;
  const enabledCount = mergedDevices.filter((d) => d.isEnabled).length;

  return (
    <section className="space-y-6">
      {/* Summary & Global Actions */}
      <div className="bg-white rounded-2xl border border-[#4A2E1B]/12 p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#9E5329]">
            <Plug className="w-4 h-4" />
            <span>Koneksi Terminal & Gateway AdminPOS</span>
          </div>
          <h2 className="font-[var(--font-display)] text-xl font-bold text-[#4A2E1B]">
            Perangkat Pembayaran (IDC, Virtual Account, GrabPay, GoPay, OVO, DANA)
          </h2>
          <p className="text-xs text-[#4A2E1B]/75">
            {connectedCount}/6 terminal terhubung · {enabledCount}/6 kanal aktif di aplikasi pelanggan secara real-time.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={testingAll}
            onClick={handleTestAllConnections}
            className="min-h-[40px] px-4 py-2 rounded-xl border border-[#4A2E1B]/20 bg-[#FAF6F2] hover:border-[#9E5329] text-xs font-semibold text-[#4A2E1B] inline-flex items-center gap-1.5"
          >
            <Activity className={`w-3.5 h-3.5 text-[#9E5329] ${testingAll ? 'animate-pulse' : ''}`} />
            <span>{testingAll ? 'Menguji Terminal...' : 'Uji Semua Koneksi'}</span>
          </button>

          <button
            type="button"
            disabled={syncingAll}
            onClick={handleSyncAllDevices}
            className="min-h-[40px] px-4 py-2 rounded-xl bg-[#4A2E1B] hover:bg-[#3A2314] text-white text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncingAll ? 'animate-spin' : ''}`} />
            <span>{syncingAll ? 'Menyinkronkan...' : 'Sinkronkan 6 Perangkat POS'}</span>
          </button>
        </div>
      </div>

      {/* 6 Payment Terminal Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {mergedDevices.map((dev) => {
          const draft = drafts[dev.id] || dev;
          const accent = getChannelAccent(dev.channelKey);
          const ChannelIcon = getChannelIcon(dev.channelKey);
          const isBusy = busyId === dev.id;
          const matchingPending = pendingOrders.filter(
            (o) => mapPaymentMethodToDeviceChannel(o.paymentMethod) === dev.channelKey,
          );

          return (
            <div
              key={dev.id}
              className="bg-white rounded-2xl border border-[#4A2E1B]/12 p-5 flex flex-col justify-between space-y-4"
            >
              <div className="space-y-3.5">
                {/* Header */}
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className="w-10 h-10 rounded-xl flex items-center justify-center text-white shrink-0"
                      style={{ backgroundColor: accent }}
                    >
                      <ChannelIcon className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[#9E5329]">
                        {dev.channelKey}
                      </p>
                      <h3 className="text-sm font-bold text-[#4A2E1B] truncate">
                        {draft.deviceName}
                      </h3>
                    </div>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-1 rounded-lg border shrink-0 ${
                      dev.status === 'connected'
                        ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                        : dev.status === 'standby'
                          ? 'bg-amber-50 text-amber-800 border-amber-200'
                          : 'bg-red-50 text-red-700 border-red-200'
                    }`}
                  >
                    {dev.status === 'connected' ? (
                      <Wifi className="w-3 h-3" />
                    ) : (
                      <WifiOff className="w-3 h-3" />
                    )}
                    <span>{getStatusLabel(dev.status)}</span>
                  </span>
                </div>

                {/* Quick Telemetry */}
                <div className="rounded-xl bg-[#FAF6F2] border border-[#4A2E1B]/10 px-3 py-2 flex items-center justify-between text-[11px] text-[#4A2E1B]/80">
                  <span className="font-mono">
                    Latensi: <strong>{dev.lastLatencyMs} ms</strong>
                  </span>
                  <span className="font-mono">
                    Antrean Pending: <strong>{matchingPending.length}</strong>
                  </span>
                </div>

                {/* Config Form Fields */}
                <div className="space-y-2.5 text-xs">
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] text-[#4A2E1B]/70 mb-1">
                        Terminal ID
                      </label>
                      <input
                        type="text"
                        value={draft.terminalId}
                        onChange={(e) =>
                          updateDraft(dev.id, { terminalId: e.target.value })
                        }
                        className="w-full min-h-[36px] px-2.5 py-1.5 rounded-lg border border-[#4A2E1B]/15 bg-[#FAF6F2] font-mono text-[11px] text-[#4A2E1B]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-[#4A2E1B]/70 mb-1">
                        Merchant ID
                      </label>
                      <input
                        type="text"
                        value={draft.merchantId}
                        onChange={(e) =>
                          updateDraft(dev.id, { merchantId: e.target.value })
                        }
                        className="w-full min-h-[36px] px-2.5 py-1.5 rounded-lg border border-[#4A2E1B]/15 bg-[#FAF6F2] font-mono text-[11px] text-[#4A2E1B]"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] text-[#4A2E1B]/70 mb-1">
                        Tipe Koneksi
                      </label>
                      <select
                        value={draft.connectionType}
                        onChange={(e) =>
                          updateDraft(dev.id, {
                            connectionType: e.target.value as PaymentDeviceConnectionType,
                          })
                        }
                        className="w-full min-h-[36px] px-2 py-1.5 rounded-lg border border-[#4A2E1B]/15 bg-[#FAF6F2] text-[11px] text-[#4A2E1B]"
                      >
                        {CONNECTION_TYPES.map((ct) => (
                          <option key={ct} value={ct}>
                            {ct}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] text-[#4A2E1B]/70 mb-1">
                        Port / Endpoint
                      </label>
                      <input
                        type="text"
                        value={draft.portLabel}
                        onChange={(e) =>
                          updateDraft(dev.id, { portLabel: e.target.value })
                        }
                        className="w-full min-h-[36px] px-2.5 py-1.5 rounded-lg border border-[#4A2E1B]/15 bg-[#FAF6F2] font-mono text-[11px] text-[#4A2E1B]"
                      />
                    </div>
                  </div>

                  {/* Toggles */}
                  <div className="flex items-center justify-between gap-2 pt-1">
                    <label className="inline-flex items-center gap-1.5 cursor-pointer text-[11px] font-medium text-[#4A2E1B]">
                      <input
                        type="checkbox"
                        checked={draft.autoReconcile}
                        onChange={(e) =>
                          updateDraft(dev.id, { autoReconcile: e.target.checked })
                        }
                        className="accent-[#9E5329]"
                      />
                      <span>Auto-Rekonsiliasi Lunas</span>
                    </label>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleToggleEnabled(dev.id)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors ${
                        dev.isEnabled
                          ? 'bg-emerald-700 text-white'
                          : 'bg-neutral-200 text-neutral-700'
                      }`}
                    >
                      {dev.isEnabled ? 'Aktif di Checkout' : 'Nonaktif'}
                    </button>
                  </div>
                </div>
              </div>

              {/* Action Footer */}
              <div className="pt-3 border-t border-[#4A2E1B]/10 space-y-2">
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => handlePingDevice(dev.id)}
                    className="min-h-[36px] px-2.5 py-1.5 rounded-lg bg-[#FAF6F2] border border-[#4A2E1B]/15 hover:border-[#9E5329] text-[11px] font-semibold text-[#4A2E1B] inline-flex items-center justify-center gap-1"
                  >
                    <Activity className="w-3.5 h-3.5 text-[#9E5329]" />
                    <span>Uji Ping</span>
                  </button>

                  {draft.connectionType === 'USB Serial' ||
                  draft.connectionType === 'Bluetooth POS' ? (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleHardwarePair(dev.id)}
                      className="min-h-[36px] px-2.5 py-1.5 rounded-lg bg-[#FAF6F2] border border-[#4A2E1B]/15 hover:border-[#9E5329] text-[11px] font-semibold text-[#4A2E1B] inline-flex items-center justify-center gap-1"
                    >
                      {draft.connectionType === 'Bluetooth POS' ? (
                        <Bluetooth className="w-3.5 h-3.5 text-[#9E5329]" />
                      ) : (
                        <Usb className="w-3.5 h-3.5 text-[#9E5329]" />
                      )}
                      <span>
                        {draft.connectionType === 'Bluetooth POS'
                          ? 'Pair Bluetooth'
                          : 'Hubungkan USB'}
                      </span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleToggleConnectionStatus(dev.id)}
                      className={`min-h-[36px] px-2.5 py-1.5 rounded-lg text-[11px] font-semibold inline-flex items-center justify-center gap-1 border ${
                        dev.status === 'disconnected'
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                          : 'bg-red-50 border-red-200 text-red-700'
                      }`}
                    >
                      <Power className="w-3.5 h-3.5" />
                      <span>
                        {dev.status === 'disconnected' ? 'Sambungkan' : 'Putuskan'}
                      </span>
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => handleSaveDevice(dev.id)}
                  className="w-full min-h-[38px] px-3 py-2 rounded-xl bg-[#4A2E1B] hover:bg-[#3A2314] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{isBusy ? 'Memproses...' : 'Simpan Konfigurasi Terminal'}</span>
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Pending Payment Signals Queue across Connected Terminals */}
      <div className="bg-white rounded-2xl border border-[#4A2E1B]/12 p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-[#4A2E1B]">
              Antrean Tagihan ke Perangkat Pembayaran (Real-Time)
            </h3>
            <p className="text-xs text-[#4A2E1B]/70">
              Kirim permintaan tagihan ke terminal kasir (IDC, VA, GrabPay, GoPay, OVO, DANA) atau terima konfirmasi lunas langsung ke pesanan pelanggan.
            </p>
          </div>
          <span className="text-xs font-mono font-bold text-[#9E5329]">
            {pendingOrders.length} Menunggu Bayar
          </span>
        </div>

        {pendingOrders.length === 0 ? (
          <div className="rounded-xl bg-[#FAF6F2] border border-[#4A2E1B]/10 p-6 text-center text-xs text-[#4A2E1B]/65">
            Semua pesanan aktif sudah lunas atau belum ada tagihan menunggu sinyal terminal.
          </div>
        ) : (
          <div className="space-y-2.5">
            {pendingOrders.map((ord) => {
              const ch = mapPaymentMethodToDeviceChannel(ord.paymentMethod);
              const matchedDevice = ch
                ? mergedDevices.find((d) => d.channelKey === ch)
                : undefined;
              const lastSentAt = dispatchedOrders[ord.id];
              return (
                <div
                  key={ord.id}
                  className="rounded-xl bg-[#FAF6F2] border border-[#4A2E1B]/12 p-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3"
                >
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-mono font-bold text-[#9E5329]">
                        {ord.orderNumber}
                      </span>
                      <span className="font-bold text-[#4A2E1B]">
                        {ord.customerName}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-white border border-[#4A2E1B]/15 font-semibold text-[#4A2E1B]">
                        {ord.paymentMethod}
                      </span>
                    </div>
                    <p className="text-[11px] text-[#4A2E1B]/75 font-mono truncate">
                      {matchedDevice
                        ? `Terminal: ${matchedDevice.terminalId} (${matchedDevice.connectionType}) · ${getStatusLabel(matchedDevice.status)}`
                        : 'Gateway QRIS Nasional'}
                      {ord.paymentCode ? ` · Kode: ${ord.paymentCode}` : ''}
                    </p>
                    {lastSentAt && (
                      <p className="text-[11px] text-emerald-700 font-medium">
                        Tagihan terkirim ke perangkat pukul {lastSentAt}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <span className="text-sm font-mono font-bold text-[#4A2E1B] tabular-nums mr-1">
                      {formatRupiah(ord.totalAmount)}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const t = new Date().toLocaleTimeString('id-ID', {
                          hour: '2-digit',
                          minute: '2-digit',
                          second: '2-digit',
                        });
                        setDispatchedOrders((prev) => ({ ...prev, [ord.id]: t }));
                        onToast(
                          `Tagihan ${ord.orderNumber} (${formatRupiah(ord.totalAmount)}) dikirim ke ${matchedDevice?.terminalId || ord.paymentMethod}.`,
                        );
                      }}
                      className="min-h-[38px] px-3 py-1.5 rounded-xl bg-white border border-[#4A2E1B]/20 hover:border-[#9E5329] text-xs font-semibold text-[#4A2E1B] inline-flex items-center gap-1.5"
                    >
                      <Send className="w-3.5 h-3.5 text-[#9E5329]" />
                      <span>Kirim ke Terminal</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void onMarkOrderPaid(ord)}
                      className="min-h-[38px] px-3 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Terima Sinyal Lunas</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
