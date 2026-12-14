import type {
  PaymentDevice,
  PaymentDeviceChannelKey,
  PaymentMethod,
} from '../types';

export const SEED_PAYMENT_DEVICES: Omit<PaymentDevice, 'updatedAt'>[] = [
  {
    id: 'dev_idc',
    channelKey: 'IDC',
    deviceName: 'EDC Terminal IDC Pay Braga-17',
    terminalId: 'TID-GKB17-IDC01',
    merchantId: 'MID-BRAGA-IDC17',
    connectionType: 'USB Serial',
    portLabel: 'USB-CDC / 115200 bps',
    status: 'connected',
    isEnabled: true,
    autoReconcile: true,
    lastLatencyMs: 28,
    lastPingAt: '',
  },
  {
    id: 'dev_va',
    channelKey: 'Virtual Account',
    deviceName: 'VA Host-to-Host Gateway All Bank',
    terminalId: 'TID-GKB17-VA01',
    merchantId: 'MID-BRAGA-VA08',
    connectionType: 'Cloud Webhook',
    portLabel: 'SNAP OpenAPI / TLS 1.3',
    status: 'connected',
    isEnabled: true,
    autoReconcile: true,
    lastLatencyMs: 36,
    lastPingAt: '',
  },
  {
    id: 'dev_grabpay',
    channelKey: 'GrabPay',
    deviceName: 'Terminal QR & POS GrabPay',
    terminalId: 'TID-GKB17-GRP01',
    merchantId: 'MID-BRAGA-GRAB',
    connectionType: 'Cloud Webhook',
    portLabel: 'GrabPay Partner API / QR',
    status: 'connected',
    isEnabled: true,
    autoReconcile: true,
    lastLatencyMs: 34,
    lastPingAt: '',
  },
  {
    id: 'dev_gopay',
    channelKey: 'GoPay',
    deviceName: 'GoBiz Soundbox & QR Terminal',
    terminalId: 'TID-GKB17-GPY01',
    merchantId: 'MID-BRAGA-GOPAY',
    connectionType: 'LAN TCP/IP',
    portLabel: '192.168.17.88:9100 (QR Display)',
    status: 'connected',
    isEnabled: true,
    autoReconcile: true,
    lastLatencyMs: 24,
    lastPingAt: '',
  },
  {
    id: 'dev_ovo',
    channelKey: 'OVO',
    deviceName: 'OVO Merchant EDC & Push Node',
    terminalId: 'TID-GKB17-OVO01',
    merchantId: 'MID-BRAGA-OVO17',
    connectionType: 'Bluetooth POS',
    portLabel: 'BLE-POS-OVO-17',
    status: 'connected',
    isEnabled: true,
    autoReconcile: true,
    lastLatencyMs: 31,
    lastPingAt: '',
  },
  {
    id: 'dev_dana',
    channelKey: 'DANA',
    deviceName: 'DANA Bisnis Scanner & Gateway',
    terminalId: 'TID-GKB17-DAN01',
    merchantId: 'MID-BRAGA-DANA',
    connectionType: 'USB Serial',
    portLabel: 'HID-Scanner / USB-02',
    status: 'connected',
    isEnabled: true,
    autoReconcile: true,
    lastLatencyMs: 26,
    lastPingAt: '',
  },
];

export function mapPaymentMethodToDeviceChannel(
  method: PaymentMethod,
): PaymentDeviceChannelKey | null {
  if (method === 'IDC') return 'IDC';
  if (method === 'GrabPay') return 'GrabPay';
  if (method === 'GoPay') return 'GoPay';
  if (method === 'OVO') return 'OVO';
  if (method === 'DANA') return 'DANA';
  if (method.endsWith(' VA')) return 'Virtual Account';
  return null;
}

export function isPaymentChannelEnabled(
  method: PaymentMethod,
  devices: PaymentDevice[],
): boolean {
  const channel = mapPaymentMethodToDeviceChannel(method);
  if (!channel) return true;
  const matched = devices.find((d) => d.channelKey === channel);
  if (!matched) return true;
  return matched.isEnabled && matched.status !== 'disconnected';
}

export interface BrowserHardwareProbeResult {
  supported: boolean;
  label: string;
  detail: string;
}

export async function probeWebSerialDevice(): Promise<BrowserHardwareProbeResult> {
  const nav = navigator as Navigator & {
    serial?: {
      requestPort: () => Promise<{ getInfo: () => { usbVendorId?: number; usbProductId?: number } }>;
    };
  };
  if (!nav.serial) {
    return {
      supported: false,
      label: '',
      detail: 'Web Serial API tidak tersedia di browser ini; gunakan koneksi Cloud Webhook / LAN TCP/IP.',
    };
  }
  try {
    const port = await nav.serial.requestPort();
    const info = port.getInfo();
    const vid = info.usbVendorId ? info.usbVendorId.toString(16).toUpperCase() : 'POS';
    const pid = info.usbProductId ? info.usbProductId.toString(16).toUpperCase() : 'EDC';
    const label = `USB-Serial VID:${vid} PID:${pid}`;
    return {
      supported: true,
      label,
      detail: `Perangkat serial ${label} terdeteksi dan siap menerima payload tagihan POS.`,
    };
  } catch (err) {
    return {
      supported: true,
      label: '',
      detail:
        err instanceof Error && err.name === 'NotFoundError'
          ? 'Pemilihan port USB Serial dibatalkan.'
          : 'Akses port serial dibatasi browser; gunakan mode Cloud Webhook / LAN.',
    };
  }
}

export async function probeBluetoothPosDevice(): Promise<BrowserHardwareProbeResult> {
  const nav = navigator as Navigator & {
    bluetooth?: {
      requestDevice: (opts: { acceptAllDevices: boolean }) => Promise<{ name?: string; id: string }>;
    };
  };
  if (!nav.bluetooth) {
    return {
      supported: false,
      label: '',
      detail: 'Web Bluetooth tidak tersedia di perangkat/browser ini; gunakan koneksi Cloud Webhook.',
    };
  }
  try {
    const dev = await nav.bluetooth.requestDevice({ acceptAllDevices: true });
    const label = `BT:${dev.name || dev.id.slice(0, 8)}`;
    return {
      supported: true,
      label,
      detail: `Perangkat Bluetooth ${label} terhubung ke AdminPOS.`,
    };
  } catch (err) {
    return {
      supported: true,
      label: '',
      detail:
        err instanceof Error && err.name === 'NotFoundError'
          ? 'Pemilihan perangkat Bluetooth dibatalkan.'
          : 'Akses Bluetooth tidak diizinkan; gunakan mode Cloud Webhook / LAN.',
    };
  }
}
