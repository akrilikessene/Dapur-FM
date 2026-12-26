import React, {useMemo, useState} from 'react';
import {
  AlertTriangle,
  Copy,
  Minus,
  Plus,
  Search,
  ShoppingBag,
  Trash2,
  UserCheck,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import {MENU_FALLBACK_PLACEHOLDER} from '../data/defaultData';
import type {
  CartItem,
  Category,
  DiscountType,
  Member,
  OrderType,
  PaymentMethod,
  Product,
  ShiftRecord,
  StoreSettings,
} from '../types/pos';
import {copyToClipboard, getCartTotals, getEffectiveStock, rp, uid} from '../utils/format';
import {Modal} from './Modal';

interface PosViewProps {
  categories: Category[];
  products: Product[];
  members: Member[];
  settings: StoreSettings;
  openShift: ShiftRecord | null;
  cart: CartItem[];
  setCart: React.Dispatch<React.SetStateAction<CartItem[]>>;
  orderType: OrderType;
  setOrderType: (t: OrderType) => void;
  discountType: DiscountType;
  setDiscountType: (t: DiscountType) => void;
  discountValue: number;
  setDiscountValue: (v: number) => void;
  selectedMemberId: string | null;
  setSelectedMemberId: (id: string | null) => void;
  redeemPoints: number;
  setRedeemPoints: (pts: number) => void;
  onQuickAddMember: (name: string, phone: string) => Member;
  onRequireShift: () => void;
  onCheckout: (method: PaymentMethod, cashReceived: number) => void;
  onNotify: (msg: string, tone?: 'default' | 'error' | 'success') => void;
}

const QUICK_NOTES = ['Tanpa saus', 'Saus pisah', 'Chili oil ekstra', 'Kurang manis'];

export const PosView: React.FC<PosViewProps> = ({
  categories,
  products,
  members,
  settings,
  openShift,
  cart,
  setCart,
  orderType,
  setOrderType,
  discountType,
  setDiscountType,
  discountValue,
  setDiscountValue,
  selectedMemberId,
  setSelectedMemberId,
  redeemPoints,
  setRedeemPoints,
  onQuickAddMember,
  onRequireShift,
  onCheckout,
  onNotify,
}) => {
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [search, setSearch] = useState('');
  const [activeProduct, setActiveProduct] = useState<Product | null>(null);
  const [selectedVariantId, setSelectedVariantId] = useState('');
  const [modalQty, setModalQty] = useState(1);
  const [modalNotes, setModalNotes] = useState('');
  const [showMobileCart, setShowMobileCart] = useState(false);
  const [showDiscountModal, setShowDiscountModal] = useState(false);
  const [draftDiscType, setDraftDiscType] = useState<DiscountType>('NOMINAL');
  const [draftDiscVal, setDraftDiscVal] = useState('');
  const [showCheckoutModal, setShowCheckoutModal] = useState(false);
  const [payMethod, setPayMethod] = useState<PaymentMethod>('CASH');
  const [cashInput, setCashInput] = useState('');
  const [showMemberModal, setShowMemberModal] = useState(false);
  const [memberSearch, setMemberSearch] = useState('');
  const [quickMemName, setQuickMemName] = useState('');
  const [quickMemPhone, setQuickMemPhone] = useState('');

  const sortedCategories = useMemo(
    () => [...categories].sort((a, b) => a.sortOrder - b.sortOrder),
    [categories],
  );

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      const matchCat = selectedCategory === 'ALL' || p.categoryId === selectedCategory;
      const matchQ = !q || p.name.toLowerCase().includes(q);
      return matchCat && matchQ;
    });
  }, [products, search, selectedCategory]);

  const {subtotal, discountAmount, total: totalAfterDiscount, totalQty} = useMemo(
    () => getCartTotals(cart, discountType, discountValue),
    [cart, discountType, discountValue],
  );

  const selectedMember = useMemo(
    () => (selectedMemberId ? members.find((m) => m.id === selectedMemberId) || null : null),
    [members, selectedMemberId],
  );

  const pointValue = Math.max(0, Number(settings.memberPointValue) || 0);
  const earnPer = Math.max(0, Number(settings.memberEarnPerAmount) || 0);
  const maxRedeemable =
    selectedMember && pointValue > 0
      ? Math.min(selectedMember.points, Math.ceil(totalAfterDiscount / pointValue))
      : 0;
  const effectiveRedeem = selectedMember ? Math.min(redeemPoints, maxRedeemable) : 0;
  const pointsDiscountAmount = Math.min(totalAfterDiscount, effectiveRedeem * pointValue);
  const total = Math.max(0, totalAfterDiscount - pointsDiscountAmount);
  const estPointsEarned = selectedMember && earnPer > 0 ? Math.floor(total / earnPer) : 0;

  const filteredMembers = useMemo(() => {
    const q = memberSearch.trim().toLowerCase();
    if (!q) return members;
    return members.filter(
      (m) => m.name.toLowerCase().includes(q) || m.phone.toLowerCase().includes(q),
    );
  }, [memberSearch, members]);

  const handleOpenProduct = (product: Product) => {
    if (!product.isAvailable) {
      onNotify(`${product.name} sedang ditandai habis.`, 'error');
      return;
    }
    const effStock = getEffectiveStock(product, products, cart);
    const minNeed = product.isBundle
      ? 1
      : Math.min(...product.variants.map((v) => v.stockMultiplier || 1));
    if (effStock < minNeed) {
      onNotify(`Stok ${product.name} tidak mencukupi.`, 'error');
      return;
    }
    const firstValid =
      product.variants.find((v) => effStock >= (product.isBundle ? 1 : v.stockMultiplier || 1)) ||
      product.variants[0];
    setActiveProduct(product);
    setSelectedVariantId(firstValid.id);
    setModalQty(1);
    setModalNotes('');
  };

  const handleConfirmAdd = () => {
    if (!activeProduct) return;
    const variant = activeProduct.variants.find((v) => v.id === selectedVariantId);
    if (!variant) return;
    const effStock = getEffectiveStock(activeProduct, products, cart);
    const unitNeed = activeProduct.isBundle ? 1 : variant.stockMultiplier || 1;
    const maxPortions = Math.floor(effStock / unitNeed);
    if (modalQty > maxPortions) {
      onNotify(`Stok tersisa hanya cukup untuk ${maxPortions} porsi.`, 'error');
      return;
    }
    const cleanNote = modalNotes.trim();
    setCart((prev) => {
      const existing = prev.find(
        (c) =>
          c.productId === activeProduct.id &&
          c.variantId === variant.id &&
          c.notes === cleanNote,
      );
      if (existing) {
        return prev.map((c) =>
          c.cartId === existing.cartId ? {...c, qty: c.qty + modalQty} : c,
        );
      }
      return [
        ...prev,
        {
          cartId: uid('ci'),
          productId: activeProduct.id,
          variantId: variant.id,
          name: activeProduct.name,
          variantName: variant.name,
          price: variant.price,
          hpp: variant.hpp || 0,
          stockMultiplier: variant.stockMultiplier || 1,
          qty: modalQty,
          notes: cleanNote,
        },
      ];
    });
    setActiveProduct(null);
    onNotify(`${activeProduct.name} (${variant.name}) ditambahkan.`);
  };

  const handleAdjustCartQty = (cartId: string, delta: number) => {
    const item = cart.find((c) => c.cartId === cartId);
    if (!item) return;
    if (delta > 0) {
      const prod = products.find((p) => p.id === item.productId);
      if (!prod) return;
      const effStock = getEffectiveStock(prod, products, cart);
      const need = prod.isBundle ? 1 : item.stockMultiplier || 1;
      if (effStock < need) {
        onNotify(`Stok ${prod.name} tidak cukup untuk menambah porsi.`, 'error');
        return;
      }
      setCart((prev) => prev.map((c) => (c.cartId === cartId ? {...c, qty: c.qty + 1} : c)));
    } else {
      setCart((prev) =>
        prev
          .map((c) => (c.cartId === cartId ? {...c, qty: c.qty - 1} : c))
          .filter((c) => c.qty > 0),
      );
    }
  };

  const handleClearCart = () => {
    setCart([]);
    setDiscountType('NONE');
    setDiscountValue(0);
    setSelectedMemberId(null);
    setRedeemPoints(0);
  };

  const handleOpenCheckout = () => {
    if (!openShift) {
      onNotify('Buka shift kasir terlebih dahulu sebelum memproses pembayaran.', 'error');
      onRequireShift();
      return;
    }
    if (cart.length === 0) return;
    setPayMethod('CASH');
    setCashInput(String(total));
    setShowMobileCart(false);
    setShowCheckoutModal(true);
  };

  const handleOpenDiscount = () => {
    setDraftDiscType(discountType === 'NONE' ? 'NOMINAL' : discountType);
    setDraftDiscVal(discountValue > 0 ? String(discountValue) : '');
    setShowDiscountModal(true);
  };

  const handleApplyDiscount = () => {
    const num = Number(draftDiscVal) || 0;
    if (num <= 0) {
      setDiscountType('NONE');
      setDiscountValue(0);
    } else {
      setDiscountType(draftDiscType);
      setDiscountValue(num);
    }
    setShowDiscountModal(false);
  };

  const cashReceivedNum = Number(cashInput) || 0;
  const changeAmount = cashReceivedNum - total;
  const estimatedQrisFee = Math.round((total * Math.max(0, settings.qrisMdrPercent || 0)) / 100);

  const renderCartBody = (insideModal = false) => (
    <div className="flex h-full flex-col">
      {/* Sleek obsidian header when rendered in desktop rail */}
      {!insideModal ? (
        <div className="surface-obsidian rounded-t-2xl px-5 py-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-lg font-semibold tracking-tight text-white">
                Pesanan Aktif
              </h3>
              <p className="text-xs text-stone-400 tabular-nums">{totalQty} porsi dipilih</p>
            </div>
            {cart.length > 0 ? (
              <button
                type="button"
                onClick={handleClearCart}
                className="flex min-h-[34px] items-center gap-1 whitespace-nowrap rounded-lg bg-white/10 px-2.5 text-xs font-medium text-stone-200 transition-colors hover:bg-rose-800 hover:text-white"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Kosongkan
              </button>
            ) : null}
          </div>

          <div className="mt-3.5 grid grid-cols-2 gap-1 rounded-xl bg-white/10 p-1">
            <button
              type="button"
              onClick={() => setOrderType('TAKEAWAY')}
              className={`flex min-h-[36px] items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-3 text-xs font-semibold transition-all ${
                orderType === 'TAKEAWAY'
                  ? 'bg-white text-stone-900 shadow-sm'
                  : 'text-stone-300 hover:text-white'
              }`}
            >
              <ShoppingBag className="h-3.5 w-3.5" />
              Takeaway
            </button>
            <button
              type="button"
              onClick={() => setOrderType('DINE_IN')}
              className={`flex min-h-[36px] items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-3 text-xs font-semibold transition-all ${
                orderType === 'DINE_IN'
                  ? 'bg-white text-stone-900 shadow-sm'
                  : 'text-stone-300 hover:text-white'
              }`}
            >
              <UtensilsCrossed className="h-3.5 w-3.5" />
              Dine-In
            </button>
          </div>
        </div>
      ) : (
        <div className="mb-3 space-y-3">
          <div className="grid grid-cols-2 gap-1 rounded-xl bg-stone-100 p-1">
            <button
              type="button"
              onClick={() => setOrderType('TAKEAWAY')}
              className={`flex min-h-[40px] items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-3 text-xs font-semibold transition-colors ${
                orderType === 'TAKEAWAY'
                  ? 'bg-white text-stone-900 shadow-sm'
                  : 'text-stone-500 hover:text-stone-900'
              }`}
            >
              <ShoppingBag className="h-3.5 w-3.5" />
              Takeaway
            </button>
            <button
              type="button"
              onClick={() => setOrderType('DINE_IN')}
              className={`flex min-h-[40px] items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-3 text-xs font-semibold transition-colors ${
                orderType === 'DINE_IN'
                  ? 'bg-white text-stone-900 shadow-sm'
                  : 'text-stone-500 hover:text-stone-900'
              }`}
            >
              <UtensilsCrossed className="h-3.5 w-3.5" />
              Dine-In
            </button>
          </div>
          {cart.length > 0 ? (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleClearCart}
                className="inline-flex items-center gap-1 text-xs font-medium text-stone-500 hover:text-rose-800"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Kosongkan keranjang
              </button>
            </div>
          ) : null}
        </div>
      )}

      {/* Cart Item List */}
      <div className={`${!insideModal ? 'p-5' : ''} flex flex-1 flex-col`}>
        <div className="scrollbar-thin max-h-[340px] flex-1 overflow-y-auto">
          {cart.length === 0 ? (
            <div className="flex flex-col items-center justify-center px-4 py-12 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-stone-100 text-stone-400">
                <ShoppingBag className="h-5 w-5" />
              </div>
              <p className="mt-3 text-sm font-semibold text-stone-700">Keranjang masih kosong</p>
              <p className="mt-1 max-w-[210px] text-xs leading-relaxed text-stone-400">
                Pilih sajian dimsum atau minuman dari daftar menu untuk mulai mencatat transaksi.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-dashed divide-stone-200">
              {cart.map((item) => (
                <li key={item.cartId} className="flex items-start justify-between gap-3 py-3.5">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-semibold text-stone-900">{item.name}</div>
                    <div className="mt-0.5 text-xs text-stone-500">
                      <span>{item.variantName}</span>
                      <span aria-hidden="true"> · </span>
                      <span className="font-mono tabular-nums">{rp(item.price)}</span>
                    </div>
                    {item.notes ? (
                      <div className="mt-1 text-xs font-medium text-amber-800">
                        Catatan: {item.notes}
                      </div>
                    ) : null}
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1.5">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleAdjustCartQty(item.cartId, -1)}
                        aria-label={`Kurangi ${item.name}`}
                        className="flex h-7 w-7 items-center justify-center rounded-full border border-stone-200 bg-white text-stone-700 transition-colors hover:border-stone-900 hover:bg-stone-900 hover:text-white"
                      >
                        <Minus className="h-3 w-3" />
                      </button>
                      <span className="w-6 text-center font-mono text-sm font-bold text-stone-900 tabular-nums">
                        {item.qty}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleAdjustCartQty(item.cartId, 1)}
                        aria-label={`Tambah ${item.name}`}
                        className="flex h-7 w-7 items-center justify-center rounded-full border border-stone-200 bg-white text-stone-700 transition-colors hover:border-stone-900 hover:bg-stone-900 hover:text-white"
                      >
                        <Plus className="h-3 w-3" />
                      </button>
                    </div>
                    <div className="font-mono text-xs font-semibold text-stone-900 tabular-nums">
                      {rp(item.qty * item.price)}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Summary & CTA */}
        <div className="mt-3 space-y-2 border-t border-stone-200 pt-4">
          <div className="flex items-center justify-between text-sm text-stone-600">
            <span>Subtotal</span>
            <span className="font-mono font-medium text-stone-800 tabular-nums">
              {rp(subtotal)}
            </span>
          </div>
          <div className="flex items-center justify-between text-sm text-stone-600">
            <span>
              Diskon
              {discountAmount > 0 && discountType === 'PERCENT' ? ` (${discountValue}%)` : ''}
            </span>
            <button
              type="button"
              onClick={handleOpenDiscount}
              className="min-h-[30px] whitespace-nowrap rounded-lg px-2 font-mono text-xs font-semibold text-rose-800 transition-colors hover:bg-rose-50 tabular-nums"
            >
              {discountAmount > 0 ? `-${rp(discountAmount)}` : '+ Atur diskon'}
            </button>
          </div>
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-sm text-stone-600">
              <span className="inline-flex items-center gap-1">
                <UserCheck className="h-3.5 w-3.5 text-stone-400" />
                Member
              </span>
              {selectedMember ? (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setShowMemberModal(true)}
                    className="max-w-[160px] truncate text-xs font-semibold text-teal-800 hover:underline"
                  >
                    {selectedMember.name} · {selectedMember.points} pt
                  </button>
                  <button
                    type="button"
                    aria-label="Hapus member dari pesanan"
                    onClick={() => {
                      setSelectedMemberId(null);
                      setRedeemPoints(0);
                    }}
                    className="rounded-md p-0.5 text-stone-400 hover:bg-stone-100 hover:text-stone-700"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowMemberModal(true)}
                  className="min-h-[30px] whitespace-nowrap rounded-lg px-2 text-xs font-semibold text-teal-800 transition-colors hover:bg-teal-50"
                >
                  + Pilih member
                </button>
              )}
            </div>
            {selectedMember && cart.length > 0 ? (
              <div className="flex items-center justify-between rounded-xl bg-stone-50 px-3 py-1.5 text-[11px] text-stone-600">
                <span className="tabular-nums">
                  {pointsDiscountAmount > 0
                    ? `Tukar ${effectiveRedeem} pt (-${rp(pointsDiscountAmount)})`
                    : estPointsEarned > 0
                      ? `Dapat +${estPointsEarned} poin`
                      : 'Poin aktif'}
                </span>
                {maxRedeemable > 0 ? (
                  <button
                    type="button"
                    onClick={() => setRedeemPoints(effectiveRedeem > 0 ? 0 : maxRedeemable)}
                    className="whitespace-nowrap font-semibold text-rose-800 hover:underline"
                  >
                    {effectiveRedeem > 0 ? 'Batal tukar' : `Tukar ${maxRedeemable} pt`}
                  </button>
                ) : null}
              </div>
            ) : null}
          </div>
          <div className="flex items-baseline justify-between border-t border-dashed border-stone-300 pt-3">
            <span className="text-sm font-semibold text-stone-900">Total Tagihan</span>
            <span className="font-mono text-xl font-bold text-stone-950 tabular-nums">
              {rp(total)}
            </span>
          </div>
          <button
            type="button"
            onClick={handleOpenCheckout}
            disabled={cart.length === 0}
            className="btn-lacquer mt-2 flex min-h-[50px] w-full items-center justify-center rounded-xl px-4 text-sm font-bold disabled:cursor-not-allowed disabled:opacity-40"
          >
            Bayar Sekarang
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[1fr_380px]">
        {/* Left: Filters & Modern Product Grid */}
        <section>
          <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="scrollbar-thin flex items-center gap-1 overflow-x-auto rounded-full border border-stone-200/80 bg-white p-1 shadow-[0_2px_10px_-6px_rgba(28,25,23,0.12)]">
              <button
                type="button"
                onClick={() => setSelectedCategory('ALL')}
                className={`min-h-[38px] shrink-0 whitespace-nowrap rounded-full px-4 text-xs font-semibold transition-all ${
                  selectedCategory === 'ALL'
                    ? 'bg-stone-900 text-white shadow-sm'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                Semua
              </button>
              {sortedCategories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setSelectedCategory(cat.id)}
                  className={`min-h-[38px] shrink-0 whitespace-nowrap rounded-full px-4 text-xs font-semibold transition-all ${
                    selectedCategory === cat.id
                      ? 'bg-stone-900 text-white shadow-sm'
                      : 'text-stone-600 hover:text-stone-900'
                  }`}
                >
                  {cat.name}
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-stone-400" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari menu dimsum..."
                className="min-h-[44px] w-full rounded-full border border-stone-200/80 bg-white pr-4 pl-10 text-sm text-stone-900 shadow-[0_2px_10px_-6px_rgba(28,25,23,0.1)] placeholder:text-stone-400 focus:border-rose-800 focus:outline-none focus:ring-2 focus:ring-rose-100"
              />
            </div>
          </div>

          {filteredProducts.length === 0 ? (
            <div className="surface-card rounded-2xl px-6 py-14 text-center">
              <p className="font-display text-lg font-semibold text-stone-800">
                Menu tidak ditemukan
              </p>
              <p className="mt-1 text-xs text-stone-500">
                Coba ubah kata kunci pencarian atau pilih kategori lain.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 sm:gap-4 xl:grid-cols-4">
              {filteredProducts.map((product) => {
                const effStock = getEffectiveStock(product, products, cart);
                const minPrice = Math.min(...product.variants.map((v) => v.price));
                const maxPrice = Math.max(...product.variants.map((v) => v.price));
                const minNeed = product.isBundle
                  ? 1
                  : Math.min(...product.variants.map((v) => v.stockMultiplier || 1));
                const isOut = !product.isAvailable || effStock < minNeed;
                const isLow =
                  !isOut && !product.isBundle && product.stockQty <= product.lowStockThreshold;
                const catName =
                  categories.find((c) => c.id === product.categoryId)?.name || 'Menu';

                return (
                  <button
                    key={product.id}
                    type="button"
                    onClick={() => handleOpenProduct(product)}
                    className={`group flex flex-col overflow-hidden rounded-2xl border border-stone-200/80 bg-white text-left shadow-[0_1px_2px_rgba(28,25,23,0.04),0_8px_22px_-16px_rgba(28,25,23,0.16)] transition-all duration-200 active:scale-[0.985] ${
                      isOut
                        ? 'opacity-60 grayscale-[35%]'
                        : 'hover:-translate-y-0.5 hover:border-stone-300 hover:shadow-[0_16px_30px_-16px_rgba(28,25,23,0.22)]'
                    }`}
                  >
                    <div className="relative aspect-[4/3] w-full overflow-hidden bg-stone-100">
                      <img
                        src={product.image || MENU_FALLBACK_PLACEHOLDER}
                        alt={product.name}
                        referrerPolicy="no-referrer"
                        onError={(e) => {
                          e.currentTarget.src = MENU_FALLBACK_PLACEHOLDER;
                        }}
                        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.05]"
                      />
                    </div>
                    <div className="flex flex-1 flex-col justify-between p-3.5 sm:p-4">
                      <div>
                        <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-stone-400">
                          <span className="truncate">
                            {catName}
                            {product.variants.length > 1 ? ` · ${product.variants.length} opsi` : ''}
                          </span>
                          <span
                            className={`shrink-0 font-semibold tabular-nums ${
                              isOut
                                ? 'text-rose-800'
                                : isLow
                                  ? 'text-amber-700'
                                  : 'text-stone-400'
                            }`}
                          >
                            {isOut ? (
                              'Habis'
                            ) : isLow ? (
                              <span className="inline-flex items-center gap-0.5">
                                <AlertTriangle className="h-3 w-3" />
                                {effStock}
                              </span>
                            ) : (
                              `${effStock} ${product.isBundle ? 'pkt' : product.unitLabel}`
                            )}
                          </span>
                        </div>
                        <h3 className="mt-1 line-clamp-2 text-[14.5px] font-bold leading-snug text-stone-900">
                          {product.name}
                        </h3>
                      </div>

                      <div className="mt-3 flex items-center justify-between gap-2 pt-2 border-t border-stone-100">
                        <div className="min-w-0">
                          <div className="font-mono text-sm font-bold text-rose-800 tabular-nums">
                            {rp(minPrice)}
                          </div>
                          {maxPrice > minPrice ? (
                            <div className="font-mono text-[10.5px] text-stone-400 tabular-nums">
                              s/d {rp(maxPrice)}
                            </div>
                          ) : null}
                        </div>
                        <span
                          aria-hidden="true"
                          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-colors ${
                            isOut
                              ? 'bg-stone-100 text-stone-400'
                              : 'bg-stone-900 text-white group-hover:bg-rose-800'
                          }`}
                        >
                          <Plus className="h-4 w-4" />
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Right: Elevated Bistro Order Rail */}
        <aside className="surface-elevated sticky top-[84px] hidden overflow-hidden rounded-2xl lg:block">
          {renderCartBody(false)}
        </aside>
      </div>

      {/* Compact Mobile Sticky Cart Bar */}
      <div className="fixed right-0 bottom-0 left-0 z-30 border-t border-stone-200/80 bg-white/92 px-4 py-2.5 backdrop-blur-md lg:hidden">
        <button
          type="button"
          onClick={() => setShowMobileCart(true)}
          className="btn-lacquer flex min-h-[48px] w-full items-center justify-between rounded-2xl px-4"
        >
          <span className="flex items-center gap-2 text-xs font-semibold tabular-nums">
            <ShoppingBag className="h-4 w-4" />
            {totalQty} item · {orderType === 'TAKEAWAY' ? 'Takeaway' : 'Dine-In'}
          </span>
          <span className="font-mono text-sm font-bold tabular-nums">{rp(total)}</span>
        </button>
      </div>

      {/* Mobile Cart Sheet Modal */}
      {showMobileCart ? (
        <Modal
          title="Pesanan Aktif"
          subtitle={`${totalQty} porsi · ${orderType === 'TAKEAWAY' ? 'Takeaway' : 'Dine-In'}`}
          onClose={() => setShowMobileCart(false)}
        >
          {renderCartBody(true)}
        </Modal>
      ) : null}

      {/* Variant Picker Modal */}
      {activeProduct ? (
        <Modal
          title={activeProduct.name}
          subtitle={
            activeProduct.isBundle && activeProduct.bundleComponents
              ? `Paket mix: ${activeProduct.bundleComponents
                  .map((c) => {
                    const bp = products.find((p) => p.id === c.productId);
                    return `${c.qty} ${bp ? bp.name : 'item'}`;
                  })
                  .join(' · ')}`
              : `Tersedia ${getEffectiveStock(activeProduct, products, cart)} ${activeProduct.unitLabel}`
          }
          onClose={() => setActiveProduct(null)}
        >
          <div className="space-y-4">
            <div className="overflow-hidden rounded-xl border border-stone-200/70 bg-stone-100">
              <img
                src={activeProduct.image || MENU_FALLBACK_PLACEHOLDER}
                alt={activeProduct.name}
                referrerPolicy="no-referrer"
                onError={(e) => {
                  e.currentTarget.src = MENU_FALLBACK_PLACEHOLDER;
                }}
                className="h-36 w-full object-cover"
              />
            </div>

            <div className="space-y-2">
              <div className="text-xs font-semibold text-stone-600">Pilih Varian / Porsi</div>
              {activeProduct.variants.map((v) => {
                const eff = getEffectiveStock(activeProduct, products, cart);
                const need = activeProduct.isBundle ? 1 : v.stockMultiplier || 1;
                const enough = eff >= need;
                const selected = selectedVariantId === v.id;
                return (
                  <button
                    key={v.id}
                    type="button"
                    disabled={!enough}
                    onClick={() => setSelectedVariantId(v.id)}
                    className={`flex min-h-[56px] w-full items-center justify-between rounded-xl border px-4 py-2.5 text-left transition-all ${
                      selected
                        ? 'border-stone-900 bg-stone-900 text-white shadow-sm'
                        : 'border-stone-200 bg-white text-stone-900 hover:border-stone-300 hover:bg-stone-50'
                    } ${!enough ? 'cursor-not-allowed opacity-45' : ''}`}
                  >
                    <div>
                      <div className="text-sm font-semibold">{v.name}</div>
                      <div className={`text-xs ${selected ? 'text-stone-300' : 'text-stone-500'}`}>
                        {!enough
                          ? 'Stok tidak mencukupi'
                          : activeProduct.isBundle
                            ? 'Memotong stok masing-masing komponen'
                            : `Pakai ${v.stockMultiplier} ${activeProduct.unitLabel} stok`}
                      </div>
                    </div>
                    <div
                      className={`font-mono text-sm font-bold tabular-nums ${
                        selected ? 'text-amber-300' : 'text-rose-800'
                      }`}
                    >
                      {rp(v.price)}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center justify-between rounded-xl border border-stone-200 bg-stone-50/70 px-4 py-2.5">
              <span className="text-sm font-semibold text-stone-700">Jumlah Porsi</span>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setModalQty((q) => Math.max(1, q - 1))}
                  className="flex h-9 w-9 items-center justify-center rounded-full border border-stone-200 bg-white text-stone-800 hover:bg-stone-900 hover:text-white"
                >
                  <Minus className="h-4 w-4" />
                </button>
                <span className="w-8 text-center font-mono text-base font-bold text-stone-900 tabular-nums">
                  {modalQty}
                </span>
                <button
                  type="button"
                  onClick={() => setModalQty((q) => q + 1)}
                  className="flex h-9 w-9 items-center justify-center rounded-full border border-stone-200 bg-white text-stone-800 hover:bg-stone-900 hover:text-white"
                >
                  <Plus className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div>
              <label htmlFor="pos-item-notes" className="block text-xs font-semibold text-stone-600">
                Catatan Pesanan (opsional)
              </label>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {QUICK_NOTES.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() =>
                      setModalNotes((prev) => (prev ? `${prev}, ${preset}` : preset))
                    }
                    className="min-h-[32px] whitespace-nowrap rounded-full border border-stone-200 bg-white px-3 text-xs font-medium text-stone-700 transition-colors hover:border-stone-900 hover:bg-stone-50"
                  >
                    + {preset}
                  </button>
                ))}
              </div>
              <input
                id="pos-item-notes"
                type="text"
                value={modalNotes}
                onChange={(e) => setModalNotes(e.target.value)}
                placeholder="Tulis catatan tambahan..."
                className="mt-2 min-h-[44px] w-full rounded-xl border border-stone-200 bg-white px-3.5 text-sm focus:border-rose-800 focus:outline-none focus:ring-2 focus:ring-rose-100"
              />
            </div>

            <button
              type="button"
              onClick={handleConfirmAdd}
              className="btn-lacquer flex min-h-[50px] w-full items-center justify-center rounded-xl px-4 text-sm font-bold"
            >
              Tambah ke Keranjang
            </button>
          </div>
        </Modal>
      ) : null}

      {/* Discount Modal */}
      {showDiscountModal ? (
        <Modal
          title="Atur Diskon Transaksi"
          onClose={() => setShowDiscountModal(false)}
          maxWidthClass="max-w-sm"
        >
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-1 rounded-xl bg-stone-100 p-1">
              <button
                type="button"
                onClick={() => setDraftDiscType('NOMINAL')}
                className={`min-h-[40px] rounded-lg text-xs font-semibold ${
                  draftDiscType === 'NOMINAL'
                    ? 'bg-white text-stone-900 shadow-sm'
                    : 'text-stone-500'
                }`}
              >
                Nominal (Rp)
              </button>
              <button
                type="button"
                onClick={() => setDraftDiscType('PERCENT')}
                className={`min-h-[40px] rounded-lg text-xs font-semibold ${
                  draftDiscType === 'PERCENT'
                    ? 'bg-white text-stone-900 shadow-sm'
                    : 'text-stone-500'
                }`}
              >
                Persen (%)
              </button>
            </div>
            <div>
              <label htmlFor="disc-value" className="block text-xs font-semibold text-stone-600">
                Nilai Diskon ({draftDiscType === 'PERCENT' ? 'Persen %' : 'Rupiah'})
              </label>
              <input
                id="disc-value"
                type="number"
                min={0}
                value={draftDiscVal}
                onChange={(e) => setDraftDiscVal(e.target.value)}
                placeholder={draftDiscType === 'PERCENT' ? 'Contoh: 10' : 'Contoh: 5000'}
                className="mt-1.5 min-h-[46px] w-full rounded-xl border border-stone-200 px-3.5 font-mono text-sm tabular-nums focus:border-rose-800 focus:outline-none focus:ring-2 focus:ring-rose-100"
              />
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setDiscountType('NONE');
                  setDiscountValue(0);
                  setShowDiscountModal(false);
                }}
                className="min-h-[46px] rounded-xl border border-stone-200 bg-white text-sm font-semibold text-stone-700 hover:bg-stone-50"
              >
                Hapus Diskon
              </button>
              <button
                type="button"
                onClick={handleApplyDiscount}
                className="btn-lacquer min-h-[46px] rounded-xl text-sm font-semibold"
              >
                Terapkan
              </button>
            </div>
          </div>
        </Modal>
      ) : null}

      {/* Checkout Modal */}
      {showCheckoutModal ? (
        <Modal
          title="Pembayaran"
          subtitle={`${orderType === 'TAKEAWAY' ? 'Takeaway' : 'Dine-In'} · ${totalQty} porsi`}
          onClose={() => setShowCheckoutModal(false)}
        >
          <div className="space-y-4">
            <div className="surface-obsidian rounded-2xl p-5 text-center">
              <div className="text-xs font-medium text-stone-400">Total Tagihan</div>
              <div className="mt-1 font-mono text-3xl font-bold text-white tabular-nums">
                {rp(total)}
              </div>
            </div>

            <div>
              <div className="mb-1.5 text-xs font-semibold text-stone-600">Metode Pembayaran</div>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    {id: 'CASH', label: 'Tunai'},
                    {id: 'QRIS', label: 'QRIS'},
                    {id: 'TRANSFER', label: 'Transfer'},
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      setPayMethod(m.id);
                      if (m.id === 'CASH') setCashInput(String(total));
                    }}
                    className={`min-h-[46px] rounded-xl border text-sm font-semibold transition-all ${
                      payMethod === m.id
                        ? 'border-stone-900 bg-stone-900 text-white shadow-sm'
                        : 'border-stone-200 bg-white text-stone-700 hover:bg-stone-50'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            {payMethod === 'CASH' ? (
              <div className="space-y-3">
                <div>
                  <label
                    htmlFor="cash-received"
                    className="block text-xs font-semibold text-stone-600"
                  >
                    Uang Diterima (Rp)
                  </label>
                  <input
                    id="cash-received"
                    type="number"
                    min={0}
                    value={cashInput}
                    onChange={(e) => setCashInput(e.target.value)}
                    className="mt-1.5 min-h-[48px] w-full rounded-xl border border-stone-200 px-3.5 font-mono text-lg font-bold tabular-nums focus:border-rose-800 focus:outline-none focus:ring-2 focus:ring-rose-100"
                  />
                </div>
                <div className="grid grid-cols-4 gap-2">
                  {[
                    {label: 'Pas', val: total},
                    {label: '20 rb', val: 20000},
                    {label: '50 rb', val: 50000},
                    {label: '100 rb', val: 100000},
                  ].map((q) => (
                    <button
                      key={q.label}
                      type="button"
                      onClick={() => setCashInput(String(q.val))}
                      className="min-h-[42px] whitespace-nowrap rounded-xl border border-stone-200 bg-stone-50 font-mono text-xs font-semibold text-stone-800 transition-colors hover:bg-stone-200/70"
                    >
                      {q.label}
                    </button>
                  ))}
                </div>
                <div className="flex items-center justify-between rounded-xl border border-stone-200 bg-stone-50/70 px-4 py-3.5">
                  <span className="text-sm font-semibold text-stone-600">Kembalian</span>
                  <span
                    className={`font-mono text-xl font-bold tabular-nums ${
                      changeAmount < 0 ? 'text-rose-800' : 'text-teal-800'
                    }`}
                  >
                    {changeAmount < 0 ? `Kurang ${rp(Math.abs(changeAmount))}` : rp(changeAmount)}
                  </span>
                </div>
              </div>
            ) : payMethod === 'QRIS' ? (
              <div className="space-y-3 rounded-2xl border border-stone-200 bg-stone-50/70 p-4 text-center">
                {settings.qrisImageUrl ? (
                  <div className="mx-auto w-full max-w-[230px] overflow-hidden rounded-xl border border-stone-200 bg-white p-2.5 shadow-sm">
                    <img
                      src={settings.qrisImageUrl}
                      alt={`QRIS ${settings.storeName}`}
                      referrerPolicy="no-referrer"
                      className="h-auto w-full object-contain"
                    />
                  </div>
                ) : (
                  <p className="text-xs font-medium text-amber-800">
                    Gambar QRIS belum diunggah. Tambahkan di menu <strong>Pengaturan Toko</strong>.
                  </p>
                )}
                <div className="text-sm text-stone-700">
                  Total bayar:{' '}
                  <strong className="font-mono text-stone-900 tabular-nums">{rp(total)}</strong>
                </div>
                {settings.qrisMdrPercent > 0 ? (
                  <p className="text-xs text-stone-500 tabular-nums">
                    Estimasi MDR ({settings.qrisMdrPercent}%): {rp(estimatedQrisFee)} · Bersih{' '}
                    {rp(total - estimatedQrisFee)}
                  </p>
                ) : null}
              </div>
            ) : (
              <div className="space-y-3 rounded-2xl border border-stone-200 bg-stone-50/70 p-4 text-center">
                {settings.bankAccountNumber ? (
                  <div className="space-y-1.5">
                    <div className="text-xs font-medium text-stone-500">
                      Transfer ke {settings.bankName || 'Rekening Owner'}
                    </div>
                    <div className="font-mono text-xl font-bold tracking-wide text-stone-900 tabular-nums">
                      {settings.bankAccountNumber}
                    </div>
                    {settings.bankAccountHolder ? (
                      <div className="text-xs font-semibold text-stone-700">
                        a.n. {settings.bankAccountHolder}
                      </div>
                    ) : null}
                    <button
                      type="button"
                      onClick={async () => {
                        const ok = await copyToClipboard(settings.bankAccountNumber);
                        onNotify(
                          ok ? 'Nomor rekening berhasil disalin.' : 'Gagal menyalin nomor rekening.',
                          ok ? 'success' : 'error',
                        );
                      }}
                      className="mt-2 inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3.5 text-xs font-semibold text-stone-800 hover:bg-stone-100"
                    >
                      <Copy className="h-3.5 w-3.5" />
                      Salin Nomor Rekening
                    </button>
                  </div>
                ) : (
                  <p className="text-xs font-medium text-amber-800">
                    Nomor rekening belum diatur. Tambahkan di menu <strong>Pengaturan Toko</strong>.
                  </p>
                )}
                <div className="border-t border-stone-200 pt-2.5 text-xs text-stone-600">
                  Pastikan dana masuk sebesar{' '}
                  <strong className="font-mono text-stone-900 tabular-nums">{rp(total)}</strong>.
                </div>
              </div>
            )}

            <button
              type="button"
              disabled={payMethod === 'CASH' && changeAmount < 0}
              onClick={() => {
                setShowCheckoutModal(false);
                onCheckout(payMethod, payMethod === 'CASH' ? cashReceivedNum : total);
              }}
              className="flex min-h-[50px] w-full items-center justify-center rounded-xl bg-teal-800 px-4 text-sm font-bold text-white shadow-sm transition-colors hover:bg-teal-900 disabled:cursor-not-allowed disabled:opacity-45"
            >
              Selesaikan Pembayaran
            </button>
          </div>
        </Modal>
      ) : null}
      {/* Member Picker Modal */}
      {showMemberModal ? (
        <Modal
          title="Pilih Member"
          subtitle="Cari member terdaftar atau daftarkan pelanggan baru langsung"
          onClose={() => setShowMemberModal(false)}
          maxWidthClass="max-w-md"
        >
          <div className="space-y-4">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-stone-400" />
              <input
                type="search"
                value={memberSearch}
                onChange={(e) => setMemberSearch(e.target.value)}
                placeholder="Cari nama atau no. WhatsApp..."
                className="min-h-[42px] w-full rounded-xl border border-stone-200 pr-3 pl-10 text-sm focus:border-rose-800 focus:outline-none"
              />
            </div>

            <div className="scrollbar-thin max-h-52 space-y-1.5 overflow-y-auto">
              {filteredMembers.length === 0 ? (
                <p className="py-4 text-center text-xs text-stone-500">
                  Member belum ditemukan. Daftarkan di bawah.
                </p>
              ) : (
                filteredMembers.map((m) => {
                  const selected = selectedMemberId === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        setSelectedMemberId(m.id);
                        setRedeemPoints(0);
                        setShowMemberModal(false);
                        onNotify(`Member ${m.name} dipilih.`);
                      }}
                      className={`flex min-h-[48px] w-full items-center justify-between rounded-xl border px-3.5 py-2 text-left transition-colors ${
                        selected
                          ? 'border-stone-900 bg-stone-900 text-white'
                          : 'border-stone-200 bg-white text-stone-900 hover:bg-stone-50'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="truncate text-sm font-semibold">{m.name}</div>
                        <div
                          className={`font-mono text-[11px] tabular-nums ${
                            selected ? 'text-stone-300' : 'text-stone-500'
                          }`}
                        >
                          {m.phone || 'Tanpa nomor'}
                        </div>
                      </div>
                      <span
                        className={`shrink-0 font-mono text-xs font-bold tabular-nums ${
                          selected ? 'text-amber-300' : 'text-teal-800'
                        }`}
                      >
                        {m.points} pt
                      </span>
                    </button>
                  );
                })
              )}
            </div>

            <div className="border-t border-stone-200 pt-3.5">
              <div className="text-xs font-bold text-stone-800">Daftar Cepat Member Baru</div>
              <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                <input
                  type="text"
                  value={quickMemName}
                  onChange={(e) => setQuickMemName(e.target.value)}
                  placeholder="Nama pelanggan"
                  className="min-h-[40px] rounded-xl border border-stone-200 px-3 text-xs"
                />
                <input
                  type="tel"
                  value={quickMemPhone}
                  onChange={(e) => setQuickMemPhone(e.target.value)}
                  placeholder="No. WhatsApp"
                  className="min-h-[40px] rounded-xl border border-stone-200 px-3 font-mono text-xs tabular-nums"
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  if (!quickMemName.trim()) {
                    onNotify('Nama pelanggan wajib diisi.', 'error');
                    return;
                  }
                  const created = onQuickAddMember(quickMemName.trim(), quickMemPhone.trim());
                  setSelectedMemberId(created.id);
                  setRedeemPoints(0);
                  setQuickMemName('');
                  setQuickMemPhone('');
                  setShowMemberModal(false);
                  onNotify(`Member ${created.name} didaftarkan & dipilih.`, 'success');
                }}
                className="btn-lacquer mt-2.5 flex min-h-[42px] w-full items-center justify-center rounded-xl text-xs font-bold"
              >
                Simpan &amp; Pilih Member Baru
              </button>
            </div>
          </div>
        </Modal>
      ) : null}
    </>
  );
};
