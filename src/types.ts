export type ProductCategory =
  | 'Best Seller Braga'
  | 'Kopi Susu Gula Aren'
  | 'Espresso Based'
  | 'Non-Coffee & Mocktail'
  | 'Cemilan & Pastry'
  | 'Makanan Berat';

export type OptionGroup = 'size' | 'temperature' | 'sugar' | 'ice' | 'addon';

export type OrderMethod = 'pickup' | 'delivery' | 'dine_in';

export type OrderStatus =
  | 'awaiting_payment'
  | 'received'
  | 'preparing'
  | 'ready'
  | 'completed'
  | 'cancelled';

export type PaymentMethod =
  | 'IDC'
  | 'QRIS'
  | 'OVO'
  | 'GoPay'
  | 'DANA'
  | 'GrabPay'
  | 'ShopeePay'
  | 'BCA VA'
  | 'Mandiri VA'
  | 'BNI VA'
  | 'BRI VA'
  | 'Permata VA'
  | 'CIMB Niaga VA'
  | 'BSI VA'
  | 'Danamon VA';

export type PaymentStatus = 'pending' | 'paid';

export type PaymentDeviceChannelKey =
  | 'IDC'
  | 'Virtual Account'
  | 'GrabPay'
  | 'GoPay'
  | 'OVO'
  | 'DANA';

export type PaymentDeviceConnectionType =
  | 'USB Serial'
  | 'Bluetooth POS'
  | 'LAN TCP/IP'
  | 'Cloud Webhook';

export type PaymentDeviceStatus = 'connected' | 'standby' | 'disconnected';

export interface PaymentDevice {
  id: string;
  channelKey: PaymentDeviceChannelKey;
  deviceName: string;
  terminalId: string;
  merchantId: string;
  connectionType: PaymentDeviceConnectionType;
  portLabel: string;
  status: PaymentDeviceStatus;
  isEnabled: boolean;
  autoReconcile: boolean;
  lastLatencyMs: number;
  lastPingAt: string;
  updatedAt?: unknown;
}

export type ThermalPrinterRole = 'cashier' | 'kitchen';

export type ThermalPrinterConnectionType =
  | 'USB / WebUSB'
  | 'Serial (COM/Baud)'
  | 'Bluetooth ESC/POS'
  | 'LAN TCP/IP (9100)'
  | 'Browser Print';

export type ThermalPrinterPaperWidth = '58mm' | '80mm';

export interface ThermalPrinterDevice {
  id: string;
  role: ThermalPrinterRole;
  printerName: string;
  connectionType: ThermalPrinterConnectionType;
  interfaceAddress: string;
  paperWidth: ThermalPrinterPaperWidth;
  baudRate: number;
  copies: number;
  autoPrintOnPaid: boolean;
  autoCut: boolean;
  openCashDrawer: boolean;
  printLogoHeader: boolean;
  footerNote: string;
  status: PaymentDeviceStatus;
  lastTestAt: string;
  updatedAt?: unknown;
}

export type LoyaltyTier = 'Reguler' | 'Penikmat Braga' | 'Sultan Braga';

export interface UserProfile {
  uid: string;
  name: string;
  email: string;
  phone: string;
  address: string;
  points: number;
  tier: LoyaltyTier;
  totalOrders: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Product {
  id: string;
  name: string;
  category: ProductCategory;
  description: string;
  price: number;
  imageKey: string;
  imageUrl: string;
  isAvailable: boolean;
  isBestSeller: boolean;
  isCustomizable: boolean;
  prepMinutes: number;
  salesCount: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ProductOption {
  id: string;
  group: OptionGroup;
  label: string;
  extraPrice: number;
  isAvailable: boolean;
  sortOrder: number;
  updatedAt?: unknown;
}

export interface CartItem {
  cartItemId: string;
  product: Product;
  quantity: number;
  size: string;
  temperature: string;
  sugarLevel: string;
  iceLevel: string;
  addons: string[];
  notes: string;
  unitPrice: number;
}

export interface OrderItem {
  id: string;
  orderId: string;
  productId: string;
  productName: string;
  quantity: number;
  basePrice: number;
  unitPrice: number;
  totalPrice: number;
  size: string;
  temperature: string;
  sugarLevel: string;
  iceLevel: string;
  addons: string[];
  notes: string;
}

export type DeliveryProvider = '' | 'Gojek' | 'Grab' | 'inDriver';

export type DeliveryTrackingStatus =
  | ''
  | 'searching_driver'
  | 'driver_assigned'
  | 'picked_up'
  | 'on_the_way'
  | 'arrived';

export interface Order {
  id: string;
  orderNumber: string;
  userId: string;
  customerName: string;
  customerPhone: string;
  orderMethod: OrderMethod;
  tableNumber: string;
  deliveryAddress: string;
  deliveryFee: number;
  deliveryProvider: DeliveryProvider;
  deliveryDistanceKm: number;
  deliveryDurationText: string;
  customerLat: number;
  customerLng: number;
  driverLat: number;
  driverLng: number;
  driverName: string;
  driverPhone: string;
  driverPlate: string;
  deliveryTrackingStatus: DeliveryTrackingStatus;
  subtotal: number;
  voucherCode: string;
  voucherDiscount: number;
  pointsUsed: number;
  pointsDiscount: number;
  pointsEarned: number;
  totalAmount: number;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  paymentReference?: string;
  paymentCode?: string;
  paymentExpiresAt?: string;
  paidAt?: string;
  status: OrderStatus;
  itemCount: number;
  itemsSummary: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Voucher {
  id: string;
  code: string;
  title: string;
  discountType: 'fixed' | 'percent';
  discountValue: number;
  minPurchase: number;
  maxDiscount: number;
  validUntil: string;
  isActive: boolean;
  usageCount: number;
  updatedAt?: unknown;
}

export interface LoyaltyLog {
  id: string;
  userId: string;
  orderId: string;
  type: 'earn' | 'redeem' | 'bonus';
  pointsDelta: number;
  description: string;
  createdAt?: unknown;
}

export interface LoyaltyReward {
  id: string;
  title: string;
  description: string;
  pointsCost: number;
  voucherCode: string;
  discountValue: number;
  isActive: boolean;
  updatedAt?: unknown;
}

export interface StoreSettings {
  id: string;
  outletName: string;
  address: string;
  isOpen: boolean;
  openHours: string;
  prepEstimate: string;
  pointsPerTenThousand: number;
  updatedAt?: unknown;
}

export interface PromoBanner {
  id: string;
  kicker: string;
  title: string;
  subtitle: string;
  voucherCode: string;
  ctaLabel: string;
  imageUrl: string;
}
