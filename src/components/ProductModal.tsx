import { useMemo, useState } from 'react';
import { Coffee, Minus, Plus, X } from 'lucide-react';
import { formatRupiah, resolveProductImage } from '../data/seedCatalog';
import type { CartItem, Product, ProductOption } from '../types';

interface ProductModalProps {
  product: Product;
  options: ProductOption[];
  onClose: () => void;
  onAddToCart: (item: CartItem) => void;
}

export function ProductModal({
  product,
  options,
  onClose,
  onAddToCart,
}: ProductModalProps) {
  const sizes = useMemo(
    () => options.filter((o) => o.group === 'size').sort((a, b) => a.sortOrder - b.sortOrder),
    [options],
  );
  const temps = useMemo(
    () => options.filter((o) => o.group === 'temperature').sort((a, b) => a.sortOrder - b.sortOrder),
    [options],
  );
  const sugars = useMemo(
    () => options.filter((o) => o.group === 'sugar').sort((a, b) => a.sortOrder - b.sortOrder),
    [options],
  );
  const ices = useMemo(
    () => options.filter((o) => o.group === 'ice').sort((a, b) => a.sortOrder - b.sortOrder),
    [options],
  );
  const addons = useMemo(
    () => options.filter((o) => o.group === 'addon').sort((a, b) => a.sortOrder - b.sortOrder),
    [options],
  );

  const [selectedSize, setSelectedSize] = useState<string>(
    sizes.find((s) => s.isAvailable)?.label || 'Regular',
  );
  const [selectedTemp, setSelectedTemp] = useState<string>(
    temps.find((t) => t.isAvailable)?.label || 'Iced',
  );
  const [selectedSugar, setSelectedSugar] = useState<string>(
    sugars.find((s) => s.isAvailable)?.label || 'Normal Sugar',
  );
  const [selectedIce, setSelectedIce] = useState<string>(
    ices.find((i) => i.isAvailable)?.label || 'Normal Ice',
  );
  const [selectedAddons, setSelectedAddons] = useState<string[]>([]);
  const [notes, setNotes] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [imgFailed, setImgFailed] = useState(false);

  const toggleAddon = (label: string) => {
    setSelectedAddons((prev) =>
      prev.includes(label) ? prev.filter((item) => item !== label) : [...prev, label],
    );
  };

  const unitPrice = useMemo(() => {
    let total = product.price;
    if (product.isCustomizable) {
      const sizeOpt = sizes.find((s) => s.label === selectedSize);
      if (sizeOpt) total += sizeOpt.extraPrice;
      selectedAddons.forEach((addonLabel) => {
        const addonOpt = addons.find((a) => a.label === addonLabel);
        if (addonOpt) total += addonOpt.extraPrice;
      });
    }
    return total;
  }, [product, sizes, addons, selectedSize, selectedAddons]);

  const handleConfirm = () => {
    const cartItem: CartItem = {
      cartItemId: `${product.id}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      product,
      quantity,
      size: product.isCustomizable ? selectedSize : 'Standar',
      temperature: product.isCustomizable ? selectedTemp : '-',
      sugarLevel: product.isCustomizable ? selectedSugar : '-',
      iceLevel:
        product.isCustomizable && selectedTemp !== 'Hot' ? selectedIce : 'Tanpa Es',
      addons: product.isCustomizable ? selectedAddons : [],
      notes: notes.trim(),
      unitPrice,
    };
    onAddToCart(cartItem);
    onClose();
  };

  const imageSrc = resolveProductImage(product);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-product-title"
    >
      <div className="bg-[#FAF6F2] w-full sm:max-w-xl max-h-[92vh] rounded-t-3xl sm:rounded-2xl overflow-hidden flex flex-col border border-[#4A2E1B]/12 shadow-xl">
        {/* Media Header */}
        <div className="relative h-52 sm:h-56 bg-[#EFE7DF] shrink-0">
          {!imgFailed ? (
            <img
              src={imageSrc}
              alt={product.name}
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center text-[#4A2E1B]/50">
              <Coffee className="w-12 h-12" />
            </div>
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/15 to-transparent" />
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup detail menu"
            className="absolute top-4 right-4 min-h-[44px] min-w-[44px] rounded-full bg-white/90 text-[#4A2E1B] flex items-center justify-center hover:bg-white transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
          <div className="absolute bottom-4 left-5 right-5 text-white">
            <p className="text-xs text-white/85">
              {product.category} · Estimasi {product.prepMinutes} menit
            </p>
            <h2 id="modal-product-title" className="text-xl font-bold mt-0.5 leading-snug">
              {product.name}
            </h2>
          </div>
        </div>

        {/* Scrollable Customization Body */}
        <div className="overflow-y-auto p-5 space-y-6 flex-1">
          <div>
            <p className="text-sm text-[#4A2E1B]/80 leading-relaxed">{product.description}</p>
            <p className="mt-2 text-base font-semibold text-[#9E5329] tabular-nums">
              Harga dasar {formatRupiah(product.price)}
            </p>
          </div>

          {product.isCustomizable && (
            <>
              {/* Ukuran Cup */}
              <div>
                <div className="flex items-center justify-between mb-2.5">
                  <h3 className="text-sm font-semibold text-[#4A2E1B]">Ukuran Cup</h3>
                  <span className="text-xs text-[#4A2E1B]/60">Wajib pilih 1</span>
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  {sizes.map((opt) => {
                    const active = selectedSize === opt.label;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        disabled={!opt.isAvailable}
                        onClick={() => setSelectedSize(opt.label)}
                        className={`min-h-[44px] px-3.5 py-2.5 rounded-xl border text-left transition-colors flex items-center justify-between ${
                          !opt.isAvailable
                            ? 'bg-neutral-100 border-neutral-200 text-neutral-400 cursor-not-allowed'
                            : active
                              ? 'bg-[#4A2E1B] text-white border-[#4A2E1B]'
                              : 'bg-white text-[#4A2E1B] border-[#4A2E1B]/15 hover:border-[#9E5329]'
                        }`}
                      >
                        <span className="text-sm font-medium whitespace-nowrap">
                          {opt.label}
                        </span>
                        <span className="text-xs tabular-nums opacity-85 whitespace-nowrap">
                          {!opt.isAvailable
                            ? 'Habis'
                            : opt.extraPrice > 0
                              ? `+${formatRupiah(opt.extraPrice)}`
                              : 'Gratis'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Suhu */}
              <div>
                <div className="flex items-center justify-between mb-2.5">
                  <h3 className="text-sm font-semibold text-[#4A2E1B]">Suhu</h3>
                  <span className="text-xs text-[#4A2E1B]/60">Wajib pilih 1</span>
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  {temps.map((opt) => {
                    const active = selectedTemp === opt.label;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        disabled={!opt.isAvailable}
                        onClick={() => setSelectedTemp(opt.label)}
                        className={`min-h-[44px] px-3.5 py-2.5 rounded-xl border text-sm font-medium transition-colors ${
                          !opt.isAvailable
                            ? 'bg-neutral-100 border-neutral-200 text-neutral-400 cursor-not-allowed'
                            : active
                              ? 'bg-[#4A2E1B] text-white border-[#4A2E1B]'
                              : 'bg-white text-[#4A2E1B] border-[#4A2E1B]/15 hover:border-[#9E5329]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Level Gula */}
              <div>
                <div className="flex items-center justify-between mb-2.5">
                  <h3 className="text-sm font-semibold text-[#4A2E1B]">Level Gula (Sugar Level)</h3>
                  <span className="text-xs text-[#4A2E1B]/60">Wajib pilih 1</span>
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  {sugars.map((opt) => {
                    const active = selectedSugar === opt.label;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        disabled={!opt.isAvailable}
                        onClick={() => setSelectedSugar(opt.label)}
                        className={`min-h-[44px] px-3.5 py-2 rounded-xl border text-sm font-medium transition-colors ${
                          !opt.isAvailable
                            ? 'bg-neutral-100 border-neutral-200 text-neutral-400 cursor-not-allowed'
                            : active
                              ? 'bg-[#4A2E1B] text-white border-[#4A2E1B]'
                              : 'bg-white text-[#4A2E1B] border-[#4A2E1B]/15 hover:border-[#9E5329]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Level Es */}
              {selectedTemp !== 'Hot' && (
                <div>
                  <div className="flex items-center justify-between mb-2.5">
                    <h3 className="text-sm font-semibold text-[#4A2E1B]">Level Es (Ice Level)</h3>
                    <span className="text-xs text-[#4A2E1B]/60">Wajib pilih 1</span>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {ices.map((opt) => {
                      const active = selectedIce === opt.label;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          disabled={!opt.isAvailable}
                          onClick={() => setSelectedIce(opt.label)}
                          className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs sm:text-sm font-medium transition-colors ${
                            !opt.isAvailable
                              ? 'bg-neutral-100 border-neutral-200 text-neutral-400 cursor-not-allowed'
                              : active
                                ? 'bg-[#4A2E1B] text-white border-[#4A2E1B]'
                                : 'bg-white text-[#4A2E1B] border-[#4A2E1B]/15 hover:border-[#9E5329]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Add-ons / Topping */}
              <div>
                <div className="flex items-center justify-between mb-2.5">
                  <h3 className="text-sm font-semibold text-[#4A2E1B]">Add-ons & Topping</h3>
                  <span className="text-xs text-[#4A2E1B]/60">Opsional</span>
                </div>
                <div className="space-y-2">
                  {addons.map((opt) => {
                    const checked = selectedAddons.includes(opt.label);
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        disabled={!opt.isAvailable}
                        onClick={() => toggleAddon(opt.label)}
                        className={`w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border flex items-center justify-between transition-colors ${
                          !opt.isAvailable
                            ? 'bg-neutral-100 border-neutral-200 text-neutral-400 cursor-not-allowed'
                            : checked
                              ? 'bg-[#9E5329]/10 border-[#9E5329] text-[#4A2E1B]'
                              : 'bg-white border-[#4A2E1B]/15 text-[#4A2E1B] hover:border-[#9E5329]'
                        }`}
                      >
                        <span className="text-sm font-medium">{opt.label}</span>
                        <span className="text-xs font-medium tabular-nums text-[#9E5329]">
                          {!opt.isAvailable ? 'Habis' : `+${formatRupiah(opt.extraPrice)}`}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          )}

          {/* Catatan Khusus */}
          <div>
            <label
              htmlFor="barista-notes"
              className="block text-sm font-semibold text-[#4A2E1B] mb-2"
            >
              Catatan Khusus untuk Barista
            </label>
            <input
              id="barista-notes"
              type="text"
              maxLength={140}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Contoh: Es dipisah, tanpa sedotan plastik..."
              className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-white border border-[#4A2E1B]/15 text-sm text-[#4A2E1B] placeholder:text-[#4A2E1B]/45 focus:outline-none focus:ring-2 focus:ring-[#9E5329]"
            />
          </div>
        </div>

        {/* Sticky Bottom Add Bar */}
        <div className="bg-white border-t border-[#4A2E1B]/12 px-5 py-4 flex items-center gap-3 shrink-0">
          <div className="flex items-center border border-[#4A2E1B]/20 rounded-xl bg-[#FAF6F2]">
            <button
              type="button"
              onClick={() => setQuantity((q) => Math.max(1, q - 1))}
              aria-label="Kurangi jumlah"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center text-[#4A2E1B] hover:text-[#9E5329]"
            >
              <Minus className="w-4 h-4" />
            </button>
            <span className="w-8 text-center text-sm font-semibold tabular-nums">
              {quantity}
            </span>
            <button
              type="button"
              onClick={() => setQuantity((q) => Math.min(20, q + 1))}
              aria-label="Tambah jumlah"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center text-[#4A2E1B] hover:text-[#9E5329]"
            >
              <Plus className="w-4 h-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={handleConfirm}
            className="flex-1 min-h-[44px] px-5 py-3 rounded-xl bg-[#9E5329] hover:bg-[#864521] text-white text-sm font-semibold transition-colors flex items-center justify-between"
          >
            <span>Tambah ke Keranjang</span>
            <span className="tabular-nums font-mono">
              {formatRupiah(unitPrice * quantity)}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
