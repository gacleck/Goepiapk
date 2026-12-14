import type { PaymentMethod } from '../types';

export interface PaymentChannelInfo {
  id: PaymentMethod;
  label: string;
  category: 'Instan & Digital' | 'E-Wallet' | 'Virtual Account All Bank';
  description: string;
  bankCode?: string;
}

export const PAYMENT_CHANNELS: PaymentChannelInfo[] = [
  {
    id: 'IDC',
    label: 'IDC Pay / QR IDC',
    category: 'Instan & Digital',
    description: 'Pembayaran instan terintegrasi IDC dengan QR dinamis & verifikasi real-time',
  },
  {
    id: 'QRIS',
    label: 'QRIS Nasional',
    category: 'Instan & Digital',
    description: 'Scan QR dinamis dari semua aplikasi pembayaran & mobile banking',
  },
  {
    id: 'OVO',
    label: 'OVO',
    category: 'E-Wallet',
    description: 'Notifikasi push otomatis ke aplikasi OVO sesuai nomor HP pembeli',
  },
  {
    id: 'GoPay',
    label: 'GoPay',
    category: 'E-Wallet',
    description: 'Checkout langsung menggunakan saldo GoPay / Gojek',
  },
  {
    id: 'DANA',
    label: 'DANA',
    category: 'E-Wallet',
    description: 'Konfirmasi instan melalui dompet digital DANA',
  },
  {
    id: 'GrabPay',
    label: 'GrabPay',
    category: 'E-Wallet',
    description: 'Pembayaran instan menggunakan saldo GrabPay / aplikasi Grab',
  },
  {
    id: 'ShopeePay',
    label: 'ShopeePay',
    category: 'E-Wallet',
    description: 'Pembayaran cepat melalui aplikasi ShopeePay',
  },
  {
    id: 'BCA VA',
    label: 'BCA Virtual Account',
    category: 'Virtual Account All Bank',
    bankCode: '014',
    description: 'Nomor VA BCA otomatis via myBCA, BCA mobile, atau ATM BCA',
  },
  {
    id: 'Mandiri VA',
    label: 'Mandiri Virtual Account',
    category: 'Virtual Account All Bank',
    bankCode: '008',
    description: 'Nomor VA Mandiri otomatis via Livin’ by Mandiri atau ATM',
  },
  {
    id: 'BNI VA',
    label: 'BNI Virtual Account',
    category: 'Virtual Account All Bank',
    bankCode: '009',
    description: 'Nomor VA BNI otomatis via wondr / BNI Mobile Banking',
  },
  {
    id: 'BRI VA',
    label: 'BRI Virtual Account (BRIVA)',
    category: 'Virtual Account All Bank',
    bankCode: '002',
    description: 'Nomor BRIVA otomatis via BRImo atau ATM BRI',
  },
  {
    id: 'Permata VA',
    label: 'Permata Virtual Account',
    category: 'Virtual Account All Bank',
    bankCode: '013',
    description: 'Nomor VA PermataBank otomatis via PermataME',
  },
  {
    id: 'CIMB Niaga VA',
    label: 'CIMB Niaga Virtual Account',
    category: 'Virtual Account All Bank',
    bankCode: '022',
    description: 'Nomor VA CIMB Niaga otomatis via OCTO Mobile',
  },
  {
    id: 'BSI VA',
    label: 'BSI Virtual Account',
    category: 'Virtual Account All Bank',
    bankCode: '451',
    description: 'Nomor VA Bank Syariah Indonesia otomatis via BYOND / BSI Mobile',
  },
  {
    id: 'Danamon VA',
    label: 'Danamon Virtual Account',
    category: 'Virtual Account All Bank',
    bankCode: '011',
    description: 'Nomor VA Danamon otomatis via D-Bank PRO',
  },
];

const VA_PREFIX_MAP: Record<string, string> = {
  'BCA VA': '39014',
  'Mandiri VA': '89508',
  'BNI VA': '88089',
  'BRI VA': '77202',
  'Permata VA': '85130',
  'CIMB Niaga VA': '80590',
  'BSI VA': '90451',
  'Danamon VA': '79011',
};

export interface GeneratedPaymentDetails {
  paymentReference: string;
  paymentCode: string;
  paymentExpiresAt: string;
}

export function generateBuyerPaymentDetails(params: {
  method: PaymentMethod;
  orderNumber: string;
  buyerPhone: string;
  totalAmount: number;
}): GeneratedPaymentDetails {
  const { method, orderNumber, buyerPhone, totalAmount } = params;
  const numericOrder = orderNumber.replace(/\D/g, '').slice(-6).padStart(6, '0');
  const cleanPhone = buyerPhone.replace(/\D/g, '');
  const phoneTail = (cleanPhone.length >= 6 ? cleanPhone.slice(-8) : `812${numericOrder}`).slice(0, 10);

  const methodSlug = method.replace(/\s+/g, '').toUpperCase().slice(0, 8);
  const randCode = Math.floor(1000 + Math.random() * 9000);
  const paymentReference = `PAY-${methodSlug}-${numericOrder}-${randCode}`;

  const expiresDate = new Date(Date.now() + 15 * 60 * 1000);
  const paymentExpiresAt = expiresDate.toISOString();

  if (method in VA_PREFIX_MAP) {
    const prefix = VA_PREFIX_MAP[method];
    return {
      paymentReference,
      paymentCode: `${prefix}${phoneTail}`,
      paymentExpiresAt,
    };
  }

  if (method === 'IDC') {
    return {
      paymentReference,
      paymentCode: `IDC.BRAGA17.${orderNumber}.AMT${Math.round(totalAmount)}.${randCode}`,
      paymentExpiresAt,
    };
  }

  if (method === 'QRIS') {
    return {
      paymentReference,
      paymentCode: `ID.CO.GOEDANGKOPIBRAGA.QRIS.${orderNumber}.${Math.round(totalAmount)}`,
      paymentExpiresAt,
    };
  }

  // E-Wallets (OVO, GoPay, DANA, ShopeePay)
  const displayPhone = cleanPhone.length >= 8 ? cleanPhone : `0812${numericOrder}`;
  return {
    paymentReference,
    paymentCode: `${method.toUpperCase()}-${displayPhone}-${randCode}`,
    paymentExpiresAt,
  };
}

export function isVirtualAccountMethod(method: PaymentMethod): boolean {
  return method in VA_PREFIX_MAP;
}

export function isQrCapableMethod(method: PaymentMethod): boolean {
  return (
    method === 'IDC' ||
    method === 'QRIS' ||
    ['OVO', 'GoPay', 'DANA', 'GrabPay', 'ShopeePay'].includes(method)
  );
}
