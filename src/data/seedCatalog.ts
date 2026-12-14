import type {
  LoyaltyReward,
  Product,
  ProductCategory,
  ProductOption,
  PromoBanner,
  StoreSettings,
  Voucher,
} from '../types';

export const BRAND_LOGO_URL = '/assets/aistudio/logo_goepi_244c20de.png';

export const PRODUCT_IMAGES: Record<string, string> = {
  hero_braga: '/src/assets/images/hero_braga_coffee_1797278566800.jpg',
  kopi_susu_aren: '/src/assets/images/menu_kopi_susu_aren_1797278567412.jpg',
  espresso_latte: '/src/assets/images/menu_espresso_latte_1797278567802.jpg',
  non_coffee_matcha: '/src/assets/images/menu_non_coffee_matcha_1797278568116.jpg',
  pastry_croissant: '/src/assets/images/menu_pastry_croissant_1797278568116.jpg',
};

export function resolveProductImage(product: Pick<Product, 'imageKey' | 'imageUrl'>): string {
  if (product.imageUrl && (product.imageUrl.startsWith('/') || product.imageUrl.startsWith('http'))) {
    return product.imageUrl;
  }
  return PRODUCT_IMAGES[product.imageKey] || PRODUCT_IMAGES.kopi_susu_aren;
}

export const MENU_CATEGORIES: ProductCategory[] = [
  'Best Seller Braga',
  'Kopi Susu Gula Aren',
  'Espresso Based',
  'Non-Coffee & Mocktail',
  'Cemilan & Pastry',
  'Makanan Berat',
];

export const DEFAULT_STORE_SETTINGS: StoreSettings = {
  id: 'braga_main',
  outletName: 'Goedang Kopi Braga',
  address: 'Jl. Braga No. 17, Bandung',
  isOpen: true,
  openHours: '07:00 – 23:00 WIB',
  prepEstimate: 'Siap dalam 10-15 menit',
  pointsPerTenThousand: 10,
};

export const PROMO_BANNERS: PromoBanner[] = [
  {
    id: 'promo_ngopi_braga',
    kicker: 'Promo Ngopi di Braga',
    title: 'Nikmati Kopi Susu Gula Aren Braga Lebih Hemat 20%',
    subtitle: 'Berlaku setiap pagi 07:00 – 11:00 WIB untuk Pick Up & Dine-In di Jl. Braga No. 17.',
    voucherCode: 'BRAGAPAGI',
    ctaLabel: 'Pakai Kode BRAGAPAGI',
    imageUrl: PRODUCT_IMAGES.hero_braga,
  },
  {
    id: 'promo_nobar_music',
    kicker: 'Paket Nobar & Live Music',
    title: 'Duo Es Kopi Susu + Butter Croissant Hanya Rp 58.000',
    subtitle: 'Temani malam akhir pekan dengan akustik heritage Bandung dan racikan espresso terbaik.',
    voucherCode: 'NOBARBRAGA',
    ctaLabel: 'Pakai Kode NOBARBRAGA',
    imageUrl: PRODUCT_IMAGES.espresso_latte,
  },
  {
    id: 'promo_new_user',
    kicker: 'Diskon Pengguna Baru',
    title: 'Potongan Langsung Rp 15.000 Pesanan Pertama',
    subtitle: 'Minimum transaksi Rp 40.000 untuk seluruh minuman dan pastry favoritmu.',
    voucherCode: 'HALOBRAGA',
    ctaLabel: 'Pakai Kode HALOBRAGA',
    imageUrl: PRODUCT_IMAGES.pastry_croissant,
  },
];

export const SEED_PRODUCTS: Omit<Product, 'createdAt' | 'updatedAt'>[] = [
  {
    id: 'prod_kopi_aren_braga',
    name: 'Es Kopi Susu Gula Aren Braga',
    category: 'Kopi Susu Gula Aren',
    description: 'Signature double ristretto house blend Priangan dengan susu segar creamy dan gula aren organik Ciwidey.',
    price: 22000,
    imageKey: 'kopi_susu_aren',
    imageUrl: PRODUCT_IMAGES.kopi_susu_aren,
    isAvailable: true,
    isBestSeller: true,
    isCustomizable: true,
    prepMinutes: 8,
    salesCount: 412,
  },
  {
    id: 'prod_kopi_kenangan_braga',
    name: 'Kopi Susu Braga Velvet Cream',
    category: 'Best Seller Braga',
    description: 'Perpaduan espresso klasik dan krim keju ringan dengan taburan gula aren karamel renyah.',
    price: 26000,
    imageKey: 'kopi_susu_aren',
    imageUrl: PRODUCT_IMAGES.kopi_susu_aren,
    isAvailable: true,
    isBestSeller: true,
    isCustomizable: true,
    prepMinutes: 10,
    salesCount: 348,
  },
  {
    id: 'prod_kopi_pandan_priangan',
    name: 'Kopi Susu Pandan Priangan',
    category: 'Kopi Susu Gula Aren',
    description: 'Aroma pandan wangi alami berpadu dengan espresso Arabika Puntang dan susu oat pilihan.',
    price: 25000,
    imageKey: 'kopi_susu_aren',
    imageUrl: PRODUCT_IMAGES.kopi_susu_aren,
    isAvailable: true,
    isBestSeller: false,
    isCustomizable: true,
    prepMinutes: 10,
    salesCount: 190,
  },
  {
    id: 'prod_kopi_salted_caramel',
    name: 'Kopi Susu Karamel Asin',
    category: 'Kopi Susu Gula Aren',
    description: 'Espresso seimbang dengan saus karamel panggang buatan dapur Braga dan sejumput sea salt.',
    price: 26000,
    imageKey: 'kopi_susu_aren',
    imageUrl: PRODUCT_IMAGES.kopi_susu_aren,
    isAvailable: true,
    isBestSeller: false,
    isCustomizable: true,
    prepMinutes: 10,
    salesCount: 175,
  },
  {
    id: 'prod_caffe_latte_braga',
    name: 'Artisan Caffè Latte 1926',
    category: 'Espresso Based',
    description: 'Single origin West Java dengan tekstur microfoam lembut, cocok dinikmati hangat maupun dingin.',
    price: 28000,
    imageKey: 'espresso_latte',
    imageUrl: PRODUCT_IMAGES.espresso_latte,
    isAvailable: true,
    isBestSeller: true,
    isCustomizable: true,
    prepMinutes: 9,
    salesCount: 264,
  },
  {
    id: 'prod_americano_braga',
    name: 'Braga Heritage Americano',
    category: 'Espresso Based',
    description: 'Double shot Arabika Malabar dengan profil rasa dark chocolate dan citrus bersih.',
    price: 20000,
    imageKey: 'espresso_latte',
    imageUrl: PRODUCT_IMAGES.espresso_latte,
    isAvailable: true,
    isBestSeller: false,
    isCustomizable: true,
    prepMinutes: 6,
    salesCount: 229,
  },
  {
    id: 'prod_matcha_kyoto',
    name: 'Ceremonial Matcha Latte',
    category: 'Non-Coffee & Mocktail',
    description: 'Bubuk matcha Uji Kyoto grade seremonial dikocok lembut bersama susu segar dingin.',
    price: 29000,
    imageKey: 'non_coffee_matcha',
    imageUrl: PRODUCT_IMAGES.non_coffee_matcha,
    isAvailable: true,
    isBestSeller: true,
    isCustomizable: true,
    prepMinutes: 10,
    salesCount: 286,
  },
  {
    id: 'prod_yuzu_cascara',
    name: 'Yuzu Cold Brew Fizz',
    category: 'Non-Coffee & Mocktail',
    description: 'Cold brew 16 jam dengan sari yuzu segar, soda ringan, dan aroma kulit jeruk.',
    price: 27000,
    imageKey: 'non_coffee_matcha',
    imageUrl: PRODUCT_IMAGES.non_coffee_matcha,
    isAvailable: true,
    isBestSeller: false,
    isCustomizable: true,
    prepMinutes: 8,
    salesCount: 145,
  },
  {
    id: 'prod_cokelat_braga',
    name: 'Cokelat Klasik Bandung',
    category: 'Non-Coffee & Mocktail',
    description: 'Cokelat hitam Belgia 70% kaya rasa, hangat menenangkan atau dingin menyegarkan.',
    price: 26000,
    imageKey: 'non_coffee_matcha',
    imageUrl: PRODUCT_IMAGES.non_coffee_matcha,
    isAvailable: true,
    isBestSeller: false,
    isCustomizable: true,
    prepMinutes: 9,
    salesCount: 168,
  },
  {
    id: 'prod_butter_croissant',
    name: 'French Butter Croissant',
    category: 'Cemilan & Pastry',
    description: 'Croissant lapis renyah dipanggang setiap pagi dengan mentega Prancis premium.',
    price: 24000,
    imageKey: 'pastry_croissant',
    imageUrl: PRODUCT_IMAGES.pastry_croissant,
    isAvailable: true,
    isBestSeller: true,
    isCustomizable: false,
    prepMinutes: 5,
    salesCount: 231,
  },
  {
    id: 'prod_roti_srikaya',
    name: 'Roti Brioche Srikaya Braga',
    category: 'Cemilan & Pastry',
    description: 'Roti panggang brioche lembut olesan selai srikaya pandan homemade dan mentega asin.',
    price: 22000,
    imageKey: 'pastry_croissant',
    imageUrl: PRODUCT_IMAGES.pastry_croissant,
    isAvailable: true,
    isBestSeller: false,
    isCustomizable: false,
    prepMinutes: 7,
    salesCount: 194,
  },
  {
    id: 'prod_rice_bowl_sei',
    name: 'Nasi Sei Sapi Sambal Braga',
    category: 'Makanan Berat',
    description: 'Nasi hangat dengan irisan daging sei sapi asap, telur setengah matang, dan sambal kecombrang.',
    price: 42000,
    imageKey: 'pastry_croissant',
    imageUrl: PRODUCT_IMAGES.pastry_croissant,
    isAvailable: true,
    isBestSeller: false,
    isCustomizable: false,
    prepMinutes: 15,
    salesCount: 132,
  },
];

export const SEED_PRODUCT_OPTIONS: Omit<ProductOption, 'updatedAt'>[] = [
  { id: 'opt_size_reg', group: 'size', label: 'Regular', extraPrice: 0, isAvailable: true, sortOrder: 1 },
  { id: 'opt_size_lrg', group: 'size', label: 'Large', extraPrice: 5000, isAvailable: true, sortOrder: 2 },
  { id: 'opt_temp_iced', group: 'temperature', label: 'Iced', extraPrice: 0, isAvailable: true, sortOrder: 1 },
  { id: 'opt_temp_hot', group: 'temperature', label: 'Hot', extraPrice: 0, isAvailable: true, sortOrder: 2 },
  { id: 'opt_sugar_normal', group: 'sugar', label: 'Normal Sugar', extraPrice: 0, isAvailable: true, sortOrder: 1 },
  { id: 'opt_sugar_less', group: 'sugar', label: 'Less Sugar', extraPrice: 0, isAvailable: true, sortOrder: 2 },
  { id: 'opt_sugar_half', group: 'sugar', label: 'Half Sugar', extraPrice: 0, isAvailable: true, sortOrder: 3 },
  { id: 'opt_sugar_no', group: 'sugar', label: 'No Sugar', extraPrice: 0, isAvailable: true, sortOrder: 4 },
  { id: 'opt_ice_normal', group: 'ice', label: 'Normal Ice', extraPrice: 0, isAvailable: true, sortOrder: 1 },
  { id: 'opt_ice_less', group: 'ice', label: 'Less Ice', extraPrice: 0, isAvailable: true, sortOrder: 2 },
  { id: 'opt_ice_no', group: 'ice', label: 'No Ice', extraPrice: 0, isAvailable: true, sortOrder: 3 },
  { id: 'opt_addon_shot', group: 'addon', label: 'Extra Espresso Shot', extraPrice: 6000, isAvailable: true, sortOrder: 1 },
  { id: 'opt_addon_oat', group: 'addon', label: 'Oat Milk', extraPrice: 8000, isAvailable: true, sortOrder: 2 },
  { id: 'opt_addon_boba', group: 'addon', label: 'Boba Brown Sugar', extraPrice: 5000, isAvailable: true, sortOrder: 3 },
  { id: 'opt_addon_jelly', group: 'addon', label: 'Coffee Jelly', extraPrice: 4000, isAvailable: true, sortOrder: 4 },
  { id: 'opt_addon_cream', group: 'addon', label: 'Whipped Cream', extraPrice: 4000, isAvailable: true, sortOrder: 5 },
];

export const SEED_VOUCHERS: Omit<Voucher, 'updatedAt'>[] = [
  {
    id: 'vch_bragapagi',
    code: 'BRAGAPAGI',
    title: 'Promo Ngopi di Braga 20%',
    discountType: 'percent',
    discountValue: 20,
    minPurchase: 25000,
    maxDiscount: 15000,
    validUntil: '2026-12-31',
    isActive: true,
    usageCount: 84,
  },
  {
    id: 'vch_halobraga',
    code: 'HALOBRAGA',
    title: 'Diskon Pengguna Baru Rp 15.000',
    discountType: 'fixed',
    discountValue: 15000,
    minPurchase: 40000,
    maxDiscount: 15000,
    validUntil: '2026-12-31',
    isActive: true,
    usageCount: 41,
  },
  {
    id: 'vch_nobarbraga',
    code: 'NOBARBRAGA',
    title: 'Paket Nobar & Live Music Rp 10.000',
    discountType: 'fixed',
    discountValue: 10000,
    minPurchase: 50000,
    maxDiscount: 10000,
    validUntil: '2026-12-31',
    isActive: true,
    usageCount: 29,
  },
];

export const SEED_LOYALTY_REWARDS: Omit<LoyaltyReward, 'updatedAt'>[] = [
  {
    id: 'rew_voucher_10k',
    title: 'Potongan Ngopi Rp 10.000',
    description: 'Tukar 100 Braga Poin untuk potongan langsung Rp 10.000 pada transaksi berikutnya.',
    pointsCost: 100,
    voucherCode: 'NOBARBRAGA',
    discountValue: 10000,
    isActive: true,
  },
  {
    id: 'rew_voucher_15k',
    title: 'Gratis 1 Cup Kopi Susu Regular',
    description: 'Tukar 200 Braga Poin senilai potongan Rp 22.000 untuk minuman favoritmu.',
    pointsCost: 200,
    voucherCode: 'HALOBRAGA',
    discountValue: 15000,
    isActive: true,
  },
];

export const DELIVERY_AREAS_BANDUNG = [
  { area: 'Braga / Asia Afrika / Alun-Alun (< 1.5 km)', fee: 6000 },
  { area: 'Dago / Riau / Merdeka (1.5 – 4 km)', fee: 10000 },
  { area: 'Cihampelas / Setiabudi / Pasteur (4 – 7 km)', fee: 14000 },
  { area: 'Buah Batu / Antapani / Arcamanik (> 7 km)', fee: 18000 },
];

export function formatRupiah(amount: number): string {
  return `Rp ${Math.round(amount).toLocaleString('id-ID')}`;
}

export function getTierForPoints(points: number): 'Reguler' | 'Penikmat Braga' | 'Sultan Braga' {
  if (points >= 500) return 'Sultan Braga';
  if (points >= 150) return 'Penikmat Braga';
  return 'Reguler';
}
