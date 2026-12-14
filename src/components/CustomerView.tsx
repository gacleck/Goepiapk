import { useMemo, useState } from 'react';
import {
  Award,
  Bike,
  ChevronLeft,
  ChevronRight,
  Clock,
  Coffee,
  MapPin,
  Plus,
  Search,
  Store,
  UtensilsCrossed,
} from 'lucide-react';
import {
  formatRupiah,
  MENU_CATEGORIES,
  PROMO_BANNERS,
  resolveProductImage,
} from '../data/seedCatalog';
import type {
  Order,
  OrderMethod,
  Product,
  ProductCategory,
  StoreSettings,
  UserProfile,
} from '../types';

interface CustomerViewProps {
  products: Product[];
  storeSettings: StoreSettings;
  userProfile: UserProfile | null;
  activeOrders: Order[];
  orderMethod: OrderMethod;
  onChangeOrderMethod: (m: OrderMethod) => void;
  tableNumber: string;
  onChangeTableNumber: (t: string) => void;
  onSelectProduct: (p: Product) => void;
  onOpenOrderTracker: (o: Order) => void;
  onGoToLoyalty: () => void;
  onApplyPromoCode: (code: string) => void;
  onSignIn: () => void;
}

export function CustomerView({
  products,
  storeSettings,
  userProfile,
  activeOrders,
  orderMethod,
  onChangeOrderMethod,
  tableNumber,
  onChangeTableNumber,
  onSelectProduct,
  onOpenOrderTracker,
  onGoToLoyalty,
  onApplyPromoCode,
  onSignIn,
}: CustomerViewProps) {
  const [bannerIndex, setBannerIndex] = useState(0);
  const [activeCategory, setActiveCategory] = useState<'Semua' | ProductCategory>('Semua');
  const [searchQuery, setSearchQuery] = useState('');
  const [imgErrors, setImgErrors] = useState<Record<string, boolean>>({});

  const currentBanner = PROMO_BANNERS[bannerIndex];

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products.filter((p) => {
      const matchCat =
        activeCategory === 'Semua'
          ? true
          : activeCategory === 'Best Seller Braga'
            ? p.isBestSeller || p.category === 'Best Seller Braga'
            : p.category === activeCategory;
      const matchQuery =
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q);
      return matchCat && matchQuery;
    });
  }, [products, activeCategory, searchQuery]);

  const ongoingOrders = useMemo(
    () =>
      activeOrders.filter((o) =>
        ['awaiting_payment', 'received', 'preparing', 'ready'].includes(o.status),
      ),
    [activeOrders],
  );

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-5 sm:py-7 space-y-8">
      {/* Outlet Info Strip */}
      <section
        aria-label="Informasi Outlet Aktif"
        className="bg-white rounded-2xl border border-[#4A2E1B]/12 px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2"
      >
        <div className="flex items-start sm:items-center gap-2.5 text-sm text-[#4A2E1B]">
          <MapPin className="w-4 h-4 text-[#9E5329] shrink-0 mt-0.5 sm:mt-0" />
          <span className="font-medium">
            Outlet: {storeSettings.outletName} — {storeSettings.address}
          </span>
        </div>
        <div className="flex items-center gap-2 text-xs text-[#4A2E1B]/75 pl-6 sm:pl-0">
          <Clock className="w-3.5 h-3.5 text-[#9E5329] shrink-0" />
          <span>{storeSettings.isOpen ? 'Buka' : 'Tutup'}</span>
          <span aria-hidden="true">·</span>
          <span className="tabular-nums">{storeSettings.openHours}</span>
          <span aria-hidden="true">·</span>
          <span>{storeSettings.prepEstimate}</span>
        </div>
      </section>

      {/* Hero Split: Promo Carousel + Braga Poin Card */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Promo Banner Carousel */}
        <div className="lg:col-span-8 relative rounded-2xl overflow-hidden bg-[#4A2E1B] min-h-[260px] sm:min-h-[300px] flex flex-col justify-end">
          <img
            src={currentBanner.imageUrl}
            alt={currentBanner.title}
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#2A190E]/90 via-[#2A190E]/55 to-[#2A190E]/20" />

          <div className="relative z-10 p-6 sm:p-8 flex flex-col justify-between h-full">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#FAF6F2]/85 tracking-wide">
                {currentBanner.kicker}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    setBannerIndex((i) => (i - 1 + PROMO_BANNERS.length) % PROMO_BANNERS.length)
                  }
                  aria-label="Promo sebelumnya"
                  className="w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center backdrop-blur-xs transition-colors"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setBannerIndex((i) => (i + 1) % PROMO_BANNERS.length)}
                  aria-label="Promo berikutnya"
                  className="w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center backdrop-blur-xs transition-colors"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="mt-8 max-w-xl">
              <h1 className="font-[var(--font-display)] text-2xl sm:text-3xl font-bold text-white leading-tight text-balance">
                {currentBanner.title}
              </h1>
              <p className="mt-2 text-xs sm:text-sm text-[#FAF6F2]/85 leading-relaxed">
                {currentBanner.subtitle}
              </p>
              <div className="mt-4 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => onApplyPromoCode(currentBanner.voucherCode)}
                  className="min-h-[42px] px-4 py-2 rounded-xl bg-[#9E5329] hover:bg-[#864521] text-white text-xs font-semibold transition-colors whitespace-nowrap"
                >
                  {currentBanner.ctaLabel}
                </button>
                <div className="flex items-center gap-1.5 pl-1">
                  {PROMO_BANNERS.map((b, idx) => (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => setBannerIndex(idx)}
                      aria-label={`Lihat promo ${idx + 1}`}
                      className={`h-1.5 rounded-full transition-all ${
                        idx === bannerIndex ? 'w-6 bg-white' : 'w-2 bg-white/40'
                      }`}
                    />
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Greeting & Braga Poin Card */}
        <div className="lg:col-span-4 bg-white rounded-2xl border border-[#4A2E1B]/12 p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#9E5329]">
                Member Braga Poin
              </span>
              <Award className="w-5 h-5 text-[#9E5329]" />
            </div>
            <h2 className="mt-1.5 font-[var(--font-display)] text-xl font-bold text-[#4A2E1B]">
              {userProfile ? `Halo, ${userProfile.name.split(' ')[0]}` : 'Wilujeng Sumping'}
            </h2>
            <p className="mt-1 text-xs text-[#4A2E1B]/70 leading-relaxed">
              {userProfile
                ? `Level ${userProfile.tier} · Kumpulkan poin setiap transaksi di Jl. Braga No. 17.`
                : 'Masuk dengan Google untuk kumpulkan Braga Poin dan nikmati potongan harga.'}
            </p>
          </div>

          <div className="my-5 py-4 border-y border-[#4A2E1B]/10 flex items-baseline justify-between">
            <div>
              <p className="text-xs text-[#4A2E1B]/65">Saldo Poin Aktif</p>
              <p className="text-3xl font-bold font-mono tabular-nums text-[#4A2E1B] mt-0.5">
                {userProfile ? userProfile.points : 0}
              </p>
            </div>
            <span className="text-xs font-medium text-[#4A2E1B]/75">
              {userProfile ? userProfile.tier : 'Tamu'}
            </span>
          </div>

          {userProfile ? (
            <button
              type="button"
              onClick={onGoToLoyalty}
              className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#4A2E1B] hover:bg-[#3A2314] text-white text-xs font-semibold transition-colors"
            >
              Tukar Braga Poin & Profil
            </button>
          ) : (
            <button
              type="button"
              onClick={onSignIn}
              className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#4A2E1B] hover:bg-[#3A2314] text-white text-xs font-semibold transition-colors"
            >
              Masuk / Daftar Member
            </button>
          )}
        </div>
      </section>

      {/* Active Order Tracking Banner */}
      {ongoingOrders.length > 0 && (
        <section className="space-y-2.5" aria-label="Pesanan Berjalan">
          {ongoingOrders.map((ord) => (
            <button
              key={ord.id}
              type="button"
              onClick={() => onOpenOrderTracker(ord)}
              className="w-full bg-[#4A2E1B] text-[#FAF6F2] rounded-2xl px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-left hover:bg-[#3D2516] transition-colors"
            >
              <div>
                <p className="text-xs font-mono text-[#E5A97C] tabular-nums">
                  {ord.orderNumber} ·{' '}
                  {ord.status === 'awaiting_payment'
                    ? 'Menunggu Pembayaran'
                    : ord.status === 'received'
                      ? 'Pesanan Diterima'
                      : ord.status === 'preparing'
                        ? 'Sedang Diramu Barista'
                        : 'Siap Diambil / Diantar'}
                </p>
                <p className="text-sm font-semibold mt-0.5 truncate">
                  {ord.itemsSummary}
                </p>
              </div>
              <span className="text-xs font-semibold underline underline-offset-4 whitespace-nowrap shrink-0">
                Lacak & Lihat Struk →
              </span>
            </button>
          ))}
        </section>
      )}

      {/* Pilihan Metode Pesan */}
      <section className="space-y-3" aria-label="Pilihan Metode Pesan">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <h2 className="text-lg font-bold text-[#4A2E1B]">Pilih Metode Pesan</h2>
          <p className="text-xs text-[#4A2E1B]/70">
            Sesuaikan cara menikmati kopi racikan barista Braga
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
          <button
            type="button"
            onClick={() => onChangeOrderMethod('pickup')}
            className={`p-4 rounded-2xl border text-left transition-colors flex items-start gap-3.5 ${
              orderMethod === 'pickup'
                ? 'bg-[#4A2E1B] text-white border-[#4A2E1B]'
                : 'bg-white text-[#4A2E1B] border-[#4A2E1B]/12 hover:border-[#9E5329]'
            }`}
          >
            <div
              className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
                orderMethod === 'pickup'
                  ? 'bg-[#9E5329] text-white'
                  : 'bg-[#FAF6F2] text-[#9E5329]'
              }`}
            >
              <Store className="w-5 h-5" />
            </div>
            <div>
              <p className="text-sm font-bold">Pick Up</p>
              <p
                className={`text-xs mt-1 leading-relaxed ${
                  orderMethod === 'pickup' ? 'text-white/80' : 'text-[#4A2E1B]/70'
                }`}
              >
                Ambil sendiri di Jl. Braga No. 17, bebas antre kasir.
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onChangeOrderMethod('delivery')}
            className={`p-4 rounded-2xl border text-left transition-colors flex items-start gap-3.5 ${
              orderMethod === 'delivery'
                ? 'bg-[#4A2E1B] text-white border-[#4A2E1B]'
                : 'bg-white text-[#4A2E1B] border-[#4A2E1B]/12 hover:border-[#9E5329]'
            }`}
          >
            <div
              className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
                orderMethod === 'delivery'
                  ? 'bg-[#9E5329] text-white'
                  : 'bg-[#FAF6F2] text-[#9E5329]'
              }`}
            >
              <Bike className="w-5 h-5" />
            </div>
            <div>
              <p className="text-sm font-bold">Delivery</p>
              <p
                className={`text-xs mt-1 leading-relaxed ${
                  orderMethod === 'delivery' ? 'text-white/80' : 'text-[#4A2E1B]/70'
                }`}
              >
                Diantar kurir Gojek, Grab, atau inDriver real-time sesuai jarak rute.
              </p>
            </div>
          </button>

          <div
            className={`p-4 rounded-2xl border transition-colors ${
              orderMethod === 'dine_in'
                ? 'bg-[#4A2E1B] text-white border-[#4A2E1B]'
                : 'bg-white text-[#4A2E1B] border-[#4A2E1B]/12'
            }`}
          >
            <button
              type="button"
              onClick={() => onChangeOrderMethod('dine_in')}
              className="w-full text-left flex items-start gap-3.5"
            >
              <div
                className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
                  orderMethod === 'dine_in'
                    ? 'bg-[#9E5329] text-white'
                    : 'bg-[#FAF6F2] text-[#9E5329]'
                }`}
              >
                <UtensilsCrossed className="w-5 h-5" />
              </div>
              <div className="flex-1">
                <p className="text-sm font-bold">Dine-In</p>
                <p
                  className={`text-xs mt-1 leading-relaxed ${
                    orderMethod === 'dine_in' ? 'text-white/80' : 'text-[#4A2E1B]/70'
                  }`}
                >
                  Pesan langsung dari meja outlet Braga.
                </p>
              </div>
            </button>

            {orderMethod === 'dine_in' && (
              <div className="mt-3 pt-3 border-t border-white/15">
                <label htmlFor="home-table-input" className="sr-only">
                  Nomor Meja
                </label>
                <input
                  id="home-table-input"
                  type="text"
                  value={tableNumber}
                  onChange={(e) => onChangeTableNumber(e.target.value)}
                  placeholder="Masukkan nomor meja (mis. Meja 05)"
                  className="w-full min-h-[38px] px-3 py-1.5 rounded-xl bg-white text-[#4A2E1B] text-xs font-medium placeholder:text-[#4A2E1B]/50 focus:outline-none"
                />
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Katalog Menu */}
      <section id="menu-katalog" className="space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h2 className="font-[var(--font-display)] text-2xl font-bold text-[#4A2E1B]">
              Menu Pilihan Braga
            </h2>
            <p className="text-xs text-[#4A2E1B]/70 mt-0.5">
              Klik menu untuk kustomisasi ukuran cup, suhu, gula, es, dan topping.
            </p>
          </div>

          <div className="relative w-full md:w-72">
            <Search className="w-4 h-4 text-[#4A2E1B]/45 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari kopi, matcha, pastry..."
              className="w-full min-h-[44px] pl-10 pr-4 py-2 rounded-xl bg-white border border-[#4A2E1B]/15 text-sm text-[#4A2E1B] placeholder:text-[#4A2E1B]/45 focus:outline-none focus:ring-2 focus:ring-[#9E5329]"
            />
          </div>
        </div>

        {/* Category Tabs */}
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
          {(['Semua', ...MENU_CATEGORIES] as const).map((cat) => {
            const active = activeCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setActiveCategory(cat)}
                className={`min-h-[40px] px-4 py-2 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                  active
                    ? 'bg-[#4A2E1B] text-white'
                    : 'bg-white text-[#4A2E1B] border border-[#4A2E1B]/12 hover:border-[#9E5329]'
                }`}
              >
                {cat}
              </button>
            );
          })}
        </div>

        {/* Product Grid */}
        {filteredProducts.length === 0 ? (
          <div className="bg-white rounded-2xl border border-[#4A2E1B]/12 p-10 text-center">
            <Coffee className="w-10 h-10 mx-auto text-[#4A2E1B]/30" />
            <p className="mt-3 text-sm font-semibold text-[#4A2E1B]">
              Menu tidak ditemukan
            </p>
            <p className="mt-1 text-xs text-[#4A2E1B]/65">
              Coba kata kunci atau kategori lain.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredProducts.map((product) => {
              const imgUrl = resolveProductImage(product);
              const failed = imgErrors[product.id];
              return (
                <article
                  key={product.id}
                  className={`bg-white rounded-2xl border border-[#4A2E1B]/10 overflow-hidden flex flex-col transition-transform duration-150 ${
                    product.isAvailable
                      ? 'hover:-translate-y-0.5 hover:shadow-md'
                      : 'opacity-70'
                  }`}
                >
                  <button
                    type="button"
                    disabled={!product.isAvailable}
                    onClick={() => onSelectProduct(product)}
                    className="text-left flex-1 flex flex-col focus:outline-none"
                  >
                    <div className="relative aspect-[4/3] w-full bg-[#EFE7DF] overflow-hidden">
                      {!failed ? (
                        <img
                          src={imgUrl}
                          alt={product.name}
                          referrerPolicy="no-referrer"
                          onError={() =>
                            setImgErrors((prev) => ({ ...prev, [product.id]: true }))
                          }
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-[#4A2E1B]/40">
                          <Coffee className="w-10 h-10" />
                        </div>
                      )}
                      {!product.isAvailable && (
                        <div className="absolute inset-0 bg-black/55 flex items-center justify-center">
                          <span className="px-3 py-1 rounded-lg bg-white text-[#4A2E1B] text-xs font-bold">
                            Stok Habis
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="p-4 flex-1 flex flex-col justify-between w-full">
                      <div>
                        <p className="text-xs text-[#9E5329] font-medium">
                          {product.category}
                          {product.isBestSeller ? ' · Best Seller' : ''}
                        </p>
                        <h3 className="mt-1 text-base font-bold text-[#4A2E1B] leading-snug">
                          {product.name}
                        </h3>
                        <p className="mt-1.5 text-xs text-[#4A2E1B]/70 line-clamp-2 leading-relaxed">
                          {product.description}
                        </p>
                      </div>

                      <div className="mt-4 pt-3 border-t border-[#4A2E1B]/8 flex items-center justify-between">
                        <span className="text-[15px] font-bold font-mono tabular-nums text-[#4A2E1B]">
                          {formatRupiah(product.price)}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-semibold ${
                            product.isAvailable
                              ? 'bg-[#9E5329] text-white'
                              : 'bg-neutral-200 text-neutral-500'
                          }`}
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>{product.isAvailable ? 'Racik' : 'Habis'}</span>
                        </span>
                      </div>
                    </div>
                  </button>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
