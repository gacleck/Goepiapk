import { formatRupiah } from '../data/seedCatalog';
import type {
  Order,
  OrderItem,
  ThermalPrinterDevice,
  ThermalPrinterPaperWidth,
} from '../types';

export const SEED_THERMAL_PRINTERS: Omit<ThermalPrinterDevice, 'updatedAt'>[] = [
  {
    id: 'printer_cashier',
    role: 'cashier',
    printerName: 'Epson TM-T82X Kasir Braga',
    connectionType: 'LAN TCP/IP (9100)',
    interfaceAddress: '192.168.17.91:9100',
    paperWidth: '80mm',
    baudRate: 115200,
    copies: 1,
    autoPrintOnPaid: true,
    autoCut: true,
    openCashDrawer: true,
    printLogoHeader: true,
    footerNote: 'Terima kasih telah ngopi di Goedang Kopi Braga!',
    status: 'connected',
    lastTestAt: '',
  },
  {
    id: 'printer_kitchen',
    role: 'kitchen',
    printerName: 'Xprinter XP-58IIH Barista & Dapur',
    connectionType: 'USB / WebUSB',
    interfaceAddress: 'USB001 / ESC-POS 58mm',
    paperWidth: '58mm',
    baudRate: 9600,
    copies: 1,
    autoPrintOnPaid: true,
    autoCut: true,
    openCashDrawer: false,
    printLogoHeader: false,
    footerNote: 'Racik sesuai level gula, es, & topping.',
    status: 'connected',
    lastTestAt: '',
  },
];

// Active in-browser hardware handles keyed by printer ID
interface ActiveHardwareSession {
  mode: 'serial' | 'usb' | 'bluetooth';
  label: string;
  writeBytes: (bytes: Uint8Array) => Promise<void>;
}

const activeHardwareSessions = new Map<string, ActiveHardwareSession>();

export function hasActiveHardwareSession(printerId: string): boolean {
  return activeHardwareSessions.has(printerId);
}

export async function pairThermalPrinterHardware(
  printer: ThermalPrinterDevice,
): Promise<{ ok: boolean; label?: string; message: string }> {
  const nav = navigator as Navigator & {
    serial?: {
      requestPort: () => Promise<{
        open: (opts: { baudRate: number }) => Promise<void>;
        writable?: WritableStream<Uint8Array> | null;
        getInfo: () => { usbVendorId?: number; usbProductId?: number };
      }>;
    };
    usb?: {
      requestDevice: (opts: { filters: unknown[] }) => Promise<{
        productName?: string;
        vendorId: number;
        productId: number;
        open: () => Promise<void>;
        selectConfiguration: (cfg: number) => Promise<void>;
        claimInterface: (iface: number) => Promise<void>;
        configuration?: {
          interfaces: Array<{
            interfaceNumber: number;
            alternates: Array<{
              endpoints: Array<{ direction: string; endpointNumber: number }>;
            }>;
          }>;
        };
        transferOut: (endpointNumber: number, data: BufferSource) => Promise<unknown>;
      }>;
    };
    bluetooth?: {
      requestDevice: (opts: {
        acceptAllDevices: boolean;
        optionalServices?: string[];
      }) => Promise<{
        id: string;
        name?: string;
        gatt?: {
          connect: () => Promise<{
            getPrimaryServices: () => Promise<
              Array<{
                getCharacteristics: () => Promise<
                  Array<{
                    properties: { write?: boolean; writeWithoutResponse?: boolean };
                    writeValue: (val: BufferSource) => Promise<void>;
                  }>
                >;
              }>
            >;
          }>;
        };
      }>;
    };
  };

  if (printer.connectionType === 'Serial (COM/Baud)') {
    if (!nav.serial) {
      return {
        ok: false,
        message: 'Web Serial API tidak didukung browser ini. Gunakan LAN TCP/IP atau Browser Print.',
      };
    }
    try {
      const port = await nav.serial.requestPort();
      await port.open({ baudRate: printer.baudRate || 9600 });
      const info = port.getInfo();
      const vid = info.usbVendorId ? info.usbVendorId.toString(16).toUpperCase() : 'SER';
      const pid = info.usbProductId ? info.usbProductId.toString(16).toUpperCase() : 'POS';
      const label = `COM/USB VID:${vid} PID:${pid} (${printer.baudRate}bps)`;
      activeHardwareSessions.set(printer.id, {
        mode: 'serial',
        label,
        writeBytes: async (bytes) => {
          if (!port.writable) throw new Error('Port serial tidak siap menulis.');
          const writer = port.writable.getWriter();
          try {
            await writer.write(bytes);
          } finally {
            writer.releaseLock();
          }
        },
      });
      return {
        ok: true,
        label,
        message: `Printer serial ${label} terhubung dan siap cetak ESC/POS.`,
      };
    } catch (err) {
      return {
        ok: false,
        message:
          err instanceof Error && err.name === 'NotFoundError'
            ? 'Pemilihan port serial printer dibatalkan.'
            : 'Gagal membuka port serial; pastikan tidak dipakai aplikasi kasir lain.',
      };
    }
  }

  if (printer.connectionType === 'USB / WebUSB') {
    if (!nav.usb) {
      return {
        ok: false,
        message: 'WebUSB tidak tersedia di browser ini. Gunakan mode Serial, LAN, atau Browser Print.',
      };
    }
    try {
      const device = await nav.usb.requestDevice({ filters: [] });
      await device.open();
      if (!device.configuration) {
        await device.selectConfiguration(1);
      }
      const iface = device.configuration?.interfaces?.[0];
      const ifaceNum = iface?.interfaceNumber ?? 0;
      await device.claimInterface(ifaceNum);
      const outEndpoint = iface?.alternates?.[0]?.endpoints?.find(
        (ep) => ep.direction === 'out',
      );
      const endpointNum = outEndpoint?.endpointNumber ?? 1;
      const vid = device.vendorId.toString(16).toUpperCase();
      const pid = device.productId.toString(16).toUpperCase();
      const label = `${device.productName || 'USB Printer'} (${vid}:${pid})`;
      activeHardwareSessions.set(printer.id, {
        mode: 'usb',
        label,
        writeBytes: async (bytes) => {
          await device.transferOut(endpointNum, bytes as unknown as BufferSource);
        },
      });
      return {
        ok: true,
        label,
        message: `Printer USB ${label} siap menerima perintah ESC/POS.`,
      };
    } catch (err) {
      return {
        ok: false,
        message:
          err instanceof Error && err.name === 'NotFoundError'
            ? 'Pemilihan perangkat USB dibatalkan.'
            : 'Driver OS / kebijakan browser membatasi klaim WebUSB; gunakan Browser Print atau LAN.',
      };
    }
  }

  if (printer.connectionType === 'Bluetooth ESC/POS') {
    if (!nav.bluetooth) {
      return {
        ok: false,
        message: 'Web Bluetooth tidak tersedia di browser ini. Gunakan mode Serial atau Browser Print.',
      };
    }
    try {
      const dev = await nav.bluetooth.requestDevice({
        acceptAllDevices: true,
        optionalServices: ['000018f0-0000-1000-8000-00805f9b34fb'],
      });
      const label = `BT:${dev.name || dev.id.slice(0, 8)}`;
      const server = await dev.gatt?.connect();
      let writableChar: { writeValue: (val: BufferSource) => Promise<void> } | null = null;
      if (server) {
        const services = await server.getPrimaryServices();
        for (const svc of services) {
          const chars = await svc.getCharacteristics();
          const found = chars.find(
            (c) => c.properties.write || c.properties.writeWithoutResponse,
          );
          if (found) {
            writableChar = found;
            break;
          }
        }
      }
      if (writableChar) {
        const targetChar = writableChar;
        activeHardwareSessions.set(printer.id, {
          mode: 'bluetooth',
          label,
          writeBytes: async (bytes) => {
            const chunkSize = 180;
            for (let i = 0; i < bytes.length; i += chunkSize) {
              const chunk = bytes.slice(i, i + chunkSize);
              await targetChar.writeValue(chunk);
            }
          },
        });
      }
      return {
        ok: true,
        label,
        message: writableChar
          ? `Printer Bluetooth ${label} terhubung (GATT Write aktif).`
          : `Perangkat Bluetooth ${label} terdeteksi; gunakan Browser Print jika GATT serial tidak terbuka.`,
      };
    } catch (err) {
      return {
        ok: false,
        message:
          err instanceof Error && err.name === 'NotFoundError'
            ? 'Pemilihan printer Bluetooth dibatalkan.'
            : 'Koneksi Bluetooth tidak diizinkan atau dibatalkan.',
      };
    }
  }

  return {
    ok: true,
    label: printer.interfaceAddress,
    message: `Endpoint ${printer.connectionType} (${printer.interfaceAddress}) siap digunakan.`,
  };
}

function getColumnCount(width: ThermalPrinterPaperWidth): number {
  return width === '80mm' ? 42 : 32;
}

function padLine(left: string, right: string, cols: number): string {
  const cleanLeft = left.trim();
  const cleanRight = right.trim();
  const space = Math.max(1, cols - cleanLeft.length - cleanRight.length);
  if (cleanLeft.length + cleanRight.length + 1 > cols) {
    const maxL = Math.max(4, cols - cleanRight.length - 1);
    return `${cleanLeft.slice(0, maxL)} ${cleanRight}`;
  }
  return `${cleanLeft}${' '.repeat(space)}${cleanRight}`;
}

export function buildThermalReceiptLines(params: {
  printer: ThermalPrinterDevice;
  order?: Order | null;
  items?: OrderItem[];
}): string[] {
  const { printer, order, items = [] } = params;
  const cols = getColumnCount(printer.paperWidth);
  const sep = '-'.repeat(cols);
  const lines: string[] = [];

  if (printer.printLogoHeader || printer.role === 'cashier') {
    lines.push('GOEDANG KOPI BRAGA');
    lines.push('Jl. Braga No. 17, Bandung');
    lines.push(sep);
  } else {
    lines.push('TIKET BARISTA / DAPUR');
    lines.push('Goedang Kopi Braga - Jl. Braga 17');
    lines.push(sep);
  }

  if (!order) {
    lines.push(`TES CETAK ${printer.paperWidth.toUpperCase()}`);
    lines.push(`Printer : ${printer.printerName}`);
    lines.push(`Koneksi : ${printer.connectionType}`);
    lines.push(`Port/IP : ${printer.interfaceAddress}`);
    lines.push(`Waktu   : ${new Date().toLocaleString('id-ID')}`);
    lines.push(sep);
    lines.push(padLine('1x Es Kopi Susu Gula Aren', 'Rp 22.000', cols));
    lines.push('   Large · Iced · Less Sugar');
    lines.push(sep);
    lines.push(padLine('TOTAL', 'Rp 22.000', cols));
    lines.push(sep);
    lines.push(printer.footerNote || 'Koneksi printer thermal berfungsi normal.');
    return lines;
  }

  lines.push(`No. Order : ${order.orderNumber}`);
  lines.push(`Pelanggan : ${order.customerName}`);
  lines.push(
    `Tipe      : ${
      order.orderMethod === 'pickup'
        ? 'Pick Up Outlet'
        : order.orderMethod === 'dine_in'
          ? `Dine-In (${order.tableNumber || '-'})`
          : `Delivery ${order.deliveryProvider || 'Bandung'}`
    }`,
  );
  if (order.orderMethod === 'delivery' && order.deliveryAddress) {
    lines.push(`Alamat    : ${order.deliveryAddress.slice(0, cols + 10)}`);
  }
  lines.push(sep);

  if (items.length > 0) {
    items.forEach((it) => {
      if (printer.role === 'cashier') {
        lines.push(
          padLine(`${it.quantity}x ${it.productName}`, formatRupiah(it.totalPrice), cols),
        );
      } else {
        lines.push(`${it.quantity}x ${it.productName}`);
      }
      if (it.size !== 'Standar') {
        lines.push(
          `   ${it.size} · ${it.temperature} · ${it.sugarLevel}${
            it.iceLevel !== 'Tanpa Es' ? ` · ${it.iceLevel}` : ''
          }`,
        );
      }
      if (it.addons.length > 0) {
        lines.push(`   + ${it.addons.join(', ')}`);
      }
      if (it.notes) {
        lines.push(`   Catatan: ${it.notes}`);
      }
    });
  } else {
    lines.push(order.itemsSummary);
  }

  lines.push(sep);
  if (printer.role === 'cashier') {
    lines.push(padLine('Subtotal', formatRupiah(order.subtotal), cols));
    if (order.deliveryFee > 0) {
      lines.push(padLine('Ongkir', formatRupiah(order.deliveryFee), cols));
    }
    if (order.voucherDiscount > 0) {
      lines.push(padLine(`Voucher ${order.voucherCode}`, `-${formatRupiah(order.voucherDiscount)}`, cols));
    }
    if (order.pointsDiscount > 0) {
      lines.push(padLine('Braga Poin', `-${formatRupiah(order.pointsDiscount)}`, cols));
    }
    lines.push(padLine('TOTAL BAYAR', formatRupiah(order.totalAmount), cols));
    lines.push(sep);
    lines.push(
      `Bayar: ${order.paymentMethod} (${
        order.paymentStatus === 'paid' ? 'LUNAS' : 'BELUM BAYAR'
      })`,
    );
    if (order.paymentCode) {
      lines.push(`Ref/VA: ${order.paymentCode}`);
    }
  }
  if (printer.footerNote) {
    lines.push(sep);
    lines.push(printer.footerNote);
  }
  return lines;
}

export function buildEscPosBytes(params: {
  lines: string[];
  autoCut: boolean;
  openCashDrawer: boolean;
}): Uint8Array {
  const encoder = new TextEncoder();
  const chunks: number[] = [];

  // ESC @ (Initialize printer)
  chunks.push(0x1b, 0x40);

  params.lines.forEach((line, idx) => {
    if (idx === 0) {
      // ESC a 1 (Center), ESC E 1 (Bold on)
      chunks.push(0x1b, 0x61, 0x01, 0x1b, 0x45, 0x01);
    } else if (idx === 2) {
      // ESC E 0 (Bold off), ESC a 0 (Left)
      chunks.push(0x1b, 0x45, 0x00, 0x1b, 0x61, 0x00);
    }
    const encoded = encoder.encode(`${line}\n`);
    encoded.forEach((b) => chunks.push(b));
  });

  // Feed 4 lines
  chunks.push(0x0a, 0x0a, 0x0a, 0x0a);

  if (params.openCashDrawer) {
    // ESC p 0 25 250 (Open cash drawer pin 2)
    chunks.push(0x1b, 0x70, 0x00, 0x19, 0xfa);
  }

  if (params.autoCut) {
    // GS V 66 0 (Partial cut)
    chunks.push(0x1d, 0x56, 0x42, 0x00);
  }

  return new Uint8Array(chunks);
}

export async function dispatchThermalPrint(params: {
  printer: ThermalPrinterDevice;
  order?: Order | null;
  items?: OrderItem[];
}): Promise<{ dispatchedToHardware: boolean; message: string; bytesLength: number }> {
  const lines = buildThermalReceiptLines(params);
  const bytes = buildEscPosBytes({
    lines,
    autoCut: params.printer.autoCut,
    openCashDrawer: params.printer.role === 'cashier' && params.printer.openCashDrawer,
  });

  const session = activeHardwareSessions.get(params.printer.id);
  if (session) {
    for (let copy = 0; copy < Math.max(1, params.printer.copies || 1); copy += 1) {
      await session.writeBytes(bytes);
    }
    return {
      dispatchedToHardware: true,
      bytesLength: bytes.length,
      message: `ESC/POS (${bytes.length} bytes) dikirim ke ${session.label}.`,
    };
  }

  return {
    dispatchedToHardware: false,
    bytesLength: bytes.length,
    message: `Payload ESC/POS (${bytes.length} bytes, ${params.printer.paperWidth}) siap dicetak via Browser Print / pratinjau thermal.`,
  };
}

export async function triggerCashDrawerPulse(
  printer: ThermalPrinterDevice,
): Promise<{ sentHardware: boolean; message: string }> {
  const kickBytes = new Uint8Array([0x1b, 0x40, 0x1b, 0x70, 0x00, 0x19, 0xfa]);
  const session = activeHardwareSessions.get(printer.id);
  if (session) {
    await session.writeBytes(kickBytes);
    return {
      sentHardware: true,
      message: `Sinyal buka laci kasir (ESC p) dikirim ke ${session.label}.`,
    };
  }
  return {
    sentHardware: false,
    message: `Sinyal laci kasir (ESC p, 7 bytes) disiapkan untuk ${printer.printerName}. Hubungkan port USB/Serial untuk eksekusi fisik.`,
  };
}
