import type { DeliveryProvider, DeliveryTrackingStatus } from '../types';

export interface LatLngPoint {
  lat: number;
  lng: number;
}

export interface CourierProviderConfig {
  id: Exclude<DeliveryProvider, ''>;
  serviceName: string;
  tagline: string;
  baseFare: number;
  perKmFare: number;
  pickupMinutesOffset: number;
  accentBg: string;
  accentText: string;
  accentBorder: string;
  badgeColor: string;
}

export const COURIER_PROVIDERS: CourierProviderConfig[] = [
  {
    id: 'Gojek',
    serviceName: 'GoSend Instant',
    tagline: 'Kurir Gojek prioritas langsung dari Jl. Braga No. 17',
    baseFare: 8000,
    perKmFare: 2500,
    pickupMinutesOffset: 5,
    accentBg: 'bg-[#00AA13]',
    accentText: 'text-[#00880F]',
    accentBorder: 'border-[#00AA13]',
    badgeColor: '#00AA13',
  },
  {
    id: 'Grab',
    serviceName: 'GrabExpress Instant',
    tagline: 'Pengantaran cepat Grab dengan pelacakan langsung',
    baseFare: 8500,
    perKmFare: 2400,
    pickupMinutesOffset: 4,
    accentBg: 'bg-[#00B14F]',
    accentText: 'text-[#008F40]',
    accentBorder: 'border-[#00B14F]',
    badgeColor: '#00B14F',
  },
  {
    id: 'inDriver',
    serviceName: 'inDriver Kurir',
    tagline: 'Tarif hemat langsung kurir Bandung area sekitar',
    baseFare: 7000,
    perKmFare: 2200,
    pickupMinutesOffset: 6,
    accentBg: 'bg-[#65B300]',
    accentText: 'text-[#4D8800]',
    accentBorder: 'border-[#65B300]',
    badgeColor: '#65B300',
  },
];

export const TRACKING_STEPS: {
  key: Exclude<DeliveryTrackingStatus, ''>;
  label: string;
  desc: string;
}[] = [
  {
    key: 'searching_driver',
    label: 'Mencari Driver Terdekat',
    desc: 'Sistem menghubungkan pesanan dengan mitra kurir terdekat di area Braga.',
  },
  {
    key: 'driver_assigned',
    label: 'Driver Menuju Outlet',
    desc: 'Kurir sudah dikonfirmasi dan sedang menuju Goedang Kopi Braga, Jl. Braga No. 17.',
  },
  {
    key: 'picked_up',
    label: 'Pesanan Diambil Kurir',
    desc: 'Pesanan kopi telah diserahkan ke tas termal kurir.',
  },
  {
    key: 'on_the_way',
    label: 'Dalam Perjalanan ke Lokasi',
    desc: 'Kurir sedang menuju titik pengantaran sesuai rute GPS aktif.',
  },
  {
    key: 'arrived',
    label: 'Kurir Tiba di Tujuan',
    desc: 'Pesanan kopi sudah sampai di lokasi pengantaran.',
  },
];

export function getCourierConfig(
  provider: DeliveryProvider,
): CourierProviderConfig {
  return (
    COURIER_PROVIDERS.find((p) => p.id === provider) || COURIER_PROVIDERS[0]
  );
}

export function calculateCourierFare(
  provider: Exclude<DeliveryProvider, ''>,
  distanceKm: number,
): number {
  const cfg = getCourierConfig(provider);
  const effectiveKm = Math.max(0.5, distanceKm);
  const extraKm = Math.max(0, effectiveKm - 1.5);
  const raw = cfg.baseFare + extraKm * cfg.perKmFare;
  return Math.max(cfg.baseFare, Math.round(raw / 500) * 500);
}

export function formatCourierEta(
  provider: Exclude<DeliveryProvider, ''>,
  routeDurationMinutes: number,
): string {
  const cfg = getCourierConfig(provider);
  const minEta = Math.max(8, Math.round(routeDurationMinutes + cfg.pickupMinutesOffset));
  const maxEta = minEta + 7;
  return `${minEta}–${maxEta} mnt`;
}

export function computeHaversineKm(a: LatLngPoint, b: LatLngPoint): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLng * sinLng;
  const straightKm = 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
  return Number((straightKm * 1.28).toFixed(2));
}

const DRIVER_POOL: Record<
  Exclude<DeliveryProvider, ''>,
  Array<{ name: string; phone: string; plate: string }>
> = {
  Gojek: [
    { name: 'Kang Asep Supriatna', phone: '0812-2190-4412', plate: 'D 4812 ZBR' },
    { name: 'Rizky Ramadhan', phone: '0813-2204-8831', plate: 'D 5109 UBY' },
    { name: 'Dedi Kurniawan', phone: '0812-1449-7720', plate: 'D 3920 AAC' },
  ],
  Grab: [
    { name: 'Hendra Wijaya', phone: '0813-9480-1129', plate: 'D 6621 VBD' },
    { name: 'Fajar Nugraha', phone: '0812-2381-9940', plate: 'D 4498 SBY' },
    { name: 'Agus Setiawan', phone: '0811-2240-3182', plate: 'D 2911 EBR' },
  ],
  inDriver: [
    { name: 'Budi Santoso', phone: '0852-2291-5534', plate: 'D 5820 KBD' },
    { name: 'Taufik Hidayat', phone: '0812-2091-6642', plate: 'D 3371 MBY' },
    { name: 'Ilham Pratama', phone: '0813-2110-7823', plate: 'D 6104 PBD' },
  ],
};

export function generateCourierDriver(
  provider: Exclude<DeliveryProvider, ''>,
  seed: string,
): { driverName: string; driverPhone: string; driverPlate: string } {
  const pool = DRIVER_POOL[provider] || DRIVER_POOL.Gojek;
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  const picked = pool[hash % pool.length];
  return {
    driverName: picked.name,
    driverPhone: picked.phone,
    driverPlate: picked.plate,
  };
}

export function interpolateAlongPath(
  path: LatLngPoint[],
  origin: LatLngPoint,
  destination: LatLngPoint,
  progress01: number,
): LatLngPoint {
  const clamped = Math.max(0, Math.min(1, progress01));
  const points = path.length >= 2 ? path : [origin, destination];
  if (clamped <= 0) return points[0];
  if (clamped >= 1) return points[points.length - 1];

  const exactIdx = clamped * (points.length - 1);
  const low = Math.floor(exactIdx);
  const high = Math.min(points.length - 1, low + 1);
  const frac = exactIdx - low;
  return {
    lat: Number((points[low].lat + (points[high].lat - points[low].lat) * frac).toFixed(6)),
    lng: Number((points[low].lng + (points[high].lng - points[low].lng) * frac).toFixed(6)),
  };
}

export function checkAndNotifyMapsQuotaError(err: unknown): boolean {
  const raw =
    err && typeof err === 'object'
      ? JSON.stringify(err) + ' ' + String((err as { message?: string }).message || '')
      : String(err || '');
  const upper = raw.toUpperCase();
  if (
    upper.includes('RESOURCE_EXHAUSTED') ||
    upper.includes('OVER_QUERY_LIMIT') ||
    upper.includes('429')
  ) {
    window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
    return true;
  }
  return false;
}
