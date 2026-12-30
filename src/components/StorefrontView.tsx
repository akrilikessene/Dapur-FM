import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  Loader2,
  MapPin,
  Minus,
  Plus,
  Search,
  ShoppingBag,
  Trash2,
  X,
} from 'lucide-react';
import {DEFAULT_BANNERS, MENU_FALLBACK_PLACEHOLDER} from '../data/defaultData';
import type {PublicCatalog, PublicProduct, PublicProductVariant} from '../types/pos';
import {buildWhatsAppLink, copyToClipboard, rp} from '../utils/format';
import {BannerCarousel} from './BannerCarousel';
import {Modal} from './Modal';
import {SocialLinks} from './SocialLinks';

interface StorefrontViewProps {
  fallbackCatalog: PublicCatalog;
  onOpenStaffLogin: () => void;
  onNotify: (msg: string, tone?: 'default' | 'error' | 'success') => void;
}

interface BagItem {
  key: string;
  productId: string;
  variantId: string;
  name: string;
  variantName: string;
  price: number;
  qty: number;
  notes: string;
}

interface SharedLocation {
  lat: number;
  lng: number;
  accuracy: number;
  mapsUrl: string;
}

export const StorefrontView: React.FC<StorefrontViewProps> = ({
  fallbackCatalog,
  onOpenStaffLogin,
  onNotify,
}) => {
  const [catalog, setCatalog] = useState<PublicCatalog>(fallbackCatalog);
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedVariants, setSelectedVariants] = useState<Record<string, string>>({});

  const [detailProduct, setDetailProduct] = useState<PublicProduct | null>(null);
  const [detailVariantId, setDetailVariantId] = useState<string>('');
  const [detailQty, setDetailQty] = useState(1);
  const [detailNotes, setDetailNotes] = useState('');

  const [bag, setBag] = useState<BagItem[]>([]);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [customerName, setCustomerName] = useState('');
  const [orderMode, setOrderMode] = useState<'TAKEAWAY' | 'DELIVERY'>('TAKEAWAY');
  const [orderNote, setOrderNote] = useState('');
  const [orderConfirmed, setOrderConfirmed] = useState(false);
  const [sharedLocation, setSharedLocation] = useState<SharedLocation | null>(null);
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState<string | null>(null);

  const fetchCatalog = useCallback(async () => {
    try {
      const res = await fetch('/api/public/catalog', {cache: 'no-store'});
      if (!res.ok) return;
      const data = (await res.json()) as PublicCatalog;
      if (data && data.store && Array.isArray(data.products) && Array.isArray(data.categories)) {
        setCatalog(data);
      }
    } catch {
      // Offline fallback keeps last known catalog visible.
    }
  }, []);

  useEffect(() => {
    void fetchCatalog();
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void fetchCatalog();
      }
    }, 30_000);
    const onOnline = () => void fetchCatalog();
    const onFocus = () => {
      if (document.visibilityState === 'visible') void fetchCatalog();
    };
    window.addEventListener('online', onOnline);
    document.addEventListener('visibilitychange', onFocus);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('online', onOnline);
      document.removeEventListener('visibilitychange', onFocus);
    };
  }, [fetchCatalog]);

  const {store, categories, products} = catalog;

  const categoryMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of categories) map.set(c.id, c.name);
    return map;
  }, [categories]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products.filter((p) => {
      if (selectedCategory !== 'ALL' && p.categoryId !== selectedCategory) return false;
      if (q) {
        const catName = (categoryMap.get(p.categoryId) || '').toLowerCase();
        const variantMatch = p.variants.some((v) => v.name.toLowerCase().includes(q));
        return p.name.toLowerCase().includes(q) || catName.includes(q) || variantMatch;
      }
      return true;
    });
  }, [categoryMap, products, searchQuery, selectedCategory]);

  const isProductInStock = (p: PublicProduct, variant: PublicProductVariant) => {
    if (!p.isAvailable) return false;
    const need = p.isBundle ? 1 : Math.max(1, variant.stockMultiplier || 1);
    return p.availableStock >= need;
  };

  const getActiveVariant = (p: PublicProduct): PublicProductVariant => {
    const chosenId = selectedVariants[p.id];
    return p.variants.find((v) => v.id === chosenId) || p.variants[0];
  };

  const bagCount = useMemo(() => bag.reduce((sum, item) => sum + item.qty, 0), [bag]);
  const bagSubtotal = useMemo(
    () => bag.reduce((sum, item) => sum + item.qty * item.price, 0),
    [bag],
  );

  const addToBag = (
    product: PublicProduct,
    variant: PublicProductVariant,
    qty = 1,
    notes = '',
  ) => {
    if (!isProductInStock(product, variant)) {
      onNotify(`${product.name} sedang habis.`, 'error');
      return;
    }
    const cleanNote = notes.trim();
    const key = `${product.id}__${variant.id}__${cleanNote.toLowerCase()}`;
    setOrderConfirmed(false);
    setBag((prev) => {
      const existing = prev.find((i) => i.key === key);
      if (existing) {
        return prev.map((i) => (i.key === key ? {...i, qty: i.qty + qty} : i));
      }
      return [
        ...prev,
        {
          key,
          productId: product.id,
          variantId: variant.id,
          name: product.name,
          variantName: variant.name,
          price: variant.price,
          qty,
          notes: cleanNote,
        },
      ];
    });
    onNotify(`${product.name} (${variant.name}) ditambahkan ke keranjang.`, 'success');
  };

  const updateBagQty = (key: string, delta: number) => {
    setBag((prev) =>
      prev
        .map((item) => (item.key === key ? {...item, qty: item.qty + delta} : item))
        .filter((item) => item.qty > 0),
    );
  };

  const removeBagItem = (key: string) => {
    setBag((prev) => prev.filter((item) => item.key !== key));
  };

  const openDetail = (product: PublicProduct) => {
    const active = getActiveVariant(product);
    setDetailProduct(product);
    setDetailVariantId(active?.id || '');
    setDetailQty(1);
    setDetailNotes('');
  };

  const handleShareLocation = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setLocationError('Perangkat atau browser ini tidak mendukung berbagi lokasi otomatis.');
      return;
    }
    setLocating(true);
    setLocationError(null);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const lat = Number(position.coords.latitude.toFixed(6));
        const lng = Number(position.coords.longitude.toFixed(6));
        const accuracy = Math.max(0, Math.round(position.coords.accuracy || 0));
        const mapsUrl = `https://www.google.com/maps?q=${lat},${lng}`;
        setSharedLocation({lat, lng, accuracy, mapsUrl});
        setLocating(false);
        setOrderConfirmed(false);
        onNotify('Lokasi berhasil diambil dan siap dikirim lewat WhatsApp.', 'success');
      },
      (err) => {
        setLocating(false);
        if (err.code === err.PERMISSION_DENIED) {
          setLocationError(
            'Izin lokasi ditolak. Aktifkan izin lokasi di browser agar bisa share location otomatis.',
          );
        } else if (err.code === err.TIMEOUT) {
          setLocationError(
            'Waktu pengambilan lokasi habis. Pastikan GPS aktif lalu coba lagi.',
          );
        } else {
          setLocationError(
            'Lokasi belum dapat ditemukan. Pastikan GPS perangkat aktif atau ketik alamat manual.',
          );
        }
      },
      {enableHighAccuracy: true, timeout: 12000, maximumAge: 15000},
    );
  };

  const buildOrderMessage = (): string => {
    const lines = [
      `Halo *${store.storeName}*, saya mau pesan:`,
      '',
      ...bag.map(
        (item, idx) =>
          `${idx + 1}. ${item.name} (${item.variantName}) x${item.qty} = ${rp(
            item.qty * item.price,
          )}${item.notes ? `\n   Catatan: ${item.notes}` : ''}`,
      ),
      '',
      `*Subtotal: ${rp(bagSubtotal)}*`,
      `Tipe: ${orderMode === 'TAKEAWAY' ? 'Ambil di Outlet' : 'Pesan Antar / Delivery'}`,
      customerName.trim() ? `Nama: ${customerName.trim()}` : '',
      orderMode === 'DELIVERY' && sharedLocation
        ? `Lokasi (Share Loc): ${sharedLocation.mapsUrl}`
        : '',
      orderNote.trim()
        ? `${
            orderMode === 'DELIVERY'
              ? sharedLocation
                ? 'Patokan / Catatan'
                : 'Alamat / Catatan'
              : 'Catatan'
          }: ${orderNote.trim()}`
        : '',
    ].filter(Boolean);
    return lines.join('\n');
  };

  const waBaseLink = buildWhatsAppLink(store.whatsappNumber || store.phone);
  const waOrderUrl =
    waBaseLink && bag.length > 0
      ? `${waBaseLink}?text=${encodeURIComponent(buildOrderMessage())}`
      : null;

  const handleCopyOrder = async () => {
    if (bag.length === 0) return;
    const ok = await copyToClipboard(buildOrderMessage());
    onNotify(
      ok
        ? 'Format pesanan berhasil disalin. Silakan tempel ke WhatsApp/DM toko.'
        : 'Gagal menyalin otomatis.',
      ok ? 'success' : 'error',
    );
    if (ok) setOrderConfirmed(true);
  };

  const scrollToSection = (id: string) => {
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({behavior: 'smooth', block: 'start'});
  };

  const hasSocial = Boolean(
    store.whatsappNumber?.trim() ||
      store.instagramHandle?.trim() ||
      store.tiktokHandle?.trim(),
  );

  const bannerSlides =
    Array.isArray(store.banners) && store.banners.length > 0
      ? store.banners
      : DEFAULT_BANNERS;

  const detailActiveVariant = detailProduct
    ? detailProduct.variants.find((v) => v.id === detailVariantId) || detailProduct.variants[0]
    : null;

  return (
    <div className="min-h-screen bg-[#f4f3ef] text-stone-900">
      {/* 3-Zone Top Bar */}
      <header className="sticky top-0 z-30 border-b border-stone-200/80 bg-white/92 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-[1280px] items-center justify-between gap-3 px-3 sm:h-16 sm:gap-8 sm:px-4 lg:px-8">
          {/* Zone 1: Brand wordmark */}
          <button
            type="button"
            onClick={() => window.scrollTo({top: 0, behavior: 'smooth'})}
            className="flex min-w-0 shrink-0 items-center gap-2 whitespace-nowrap font-display text-[16px] font-semibold tracking-tight text-stone-900 transition-colors hover:text-rose-800 sm:gap-2.5 sm:text-[21px]"
          >
            <img
              src={store.logoUrl || '/icon.svg'}
              alt={`Logo ${store.storeName}`}
              referrerPolicy="no-referrer"
              className="h-7 w-7 shrink-0 rounded-lg object-contain sm:h-8 sm:w-8"
            />
            <span className="max-w-[140px] truncate sm:max-w-none">{store.storeName}</span>
          </button>

          {/* Zone 2: Clean single-line text links */}
          <nav
            aria-label="Navigasi beranda"
            className="hidden items-center gap-7 text-sm font-medium text-stone-600 md:flex"
          >
            <button
              type="button"
              onClick={() => scrollToSection('menu')}
              className="shrink-0 whitespace-nowrap transition-colors hover:text-stone-950"
            >
              Menu
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('kontak')}
              className="shrink-0 whitespace-nowrap transition-colors hover:text-stone-950"
            >
              Kontak
            </button>
            <button
              type="button"
              onClick={onOpenStaffLogin}
              className="shrink-0 whitespace-nowrap transition-colors hover:text-stone-950"
            >
              Masuk Kasir
            </button>
          </nav>

          {/* Zone 3: 1 primary action (Keranjang) */}
          <div className="flex shrink-0 items-center gap-2.5 sm:gap-3">
            <button
              type="button"
              onClick={onOpenStaffLogin}
              className="shrink-0 whitespace-nowrap text-[11px] font-semibold text-stone-600 transition-colors hover:text-stone-950 md:hidden"
            >
              Kasir
            </button>
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="btn-lacquer inline-flex min-h-[34px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3 text-[11px] font-semibold sm:min-h-[40px] sm:gap-2 sm:rounded-xl sm:px-4 sm:text-sm"
            >
              <ShoppingBag className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
              <span>Keranjang</span>
              {bagCount > 0 ? (
                <span className="font-mono tabular-nums">({bagCount})</span>
              ) : null}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1280px] px-3 pt-3 pb-20 sm:px-4 sm:pt-8 lg:px-8 lg:pt-10">
        {/* Section 1: Editorial Hero Split */}
        <section
          aria-label="Beranda utama"
          className="grid grid-cols-1 items-stretch gap-3.5 sm:gap-6 lg:grid-cols-[1fr_1.22fr] lg:gap-10"
        >
          <div className="flex flex-col justify-center py-0.5 sm:py-2 lg:py-6">
            <p className="text-[10px] font-medium tracking-[0.1em] text-stone-500 sm:text-xs sm:tracking-[0.12em]">
              {store.address || 'Fresh Setiap Hari'}
            </p>
            <h1 className="mt-1.5 max-w-lg font-display text-[22px] font-semibold leading-[1.15] tracking-tight text-stone-950 sm:mt-3 sm:text-[32px] sm:leading-[1.08] lg:text-[clamp(2.3rem,3.4vw,3.1rem)]">
              Dimsum hangat, dibuat segar setiap hari.
            </h1>
            <p className="mt-2 max-w-md text-[12.5px] leading-relaxed text-stone-600 sm:mt-4 sm:text-[15px]">
              Pilih menu favorit langsung dari katalog {store.storeName}, atur jumlah porsi, lalu
              kirim pesanan praktis lewat WhatsApp tanpa perlu membuat akun.
            </p>
            <div className="mt-3.5 flex flex-wrap items-center gap-3 sm:mt-6 sm:gap-4">
              <button
                type="button"
                onClick={() => scrollToSection('menu')}
                className="btn-lacquer inline-flex min-h-[38px] items-center justify-center whitespace-nowrap rounded-lg px-4 text-xs font-semibold sm:min-h-[46px] sm:rounded-xl sm:px-6 sm:text-sm"
              >
                Lihat Menu
              </button>
              {waBaseLink ? (
                <a
                  href={waBaseLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[38px] items-center text-xs font-semibold text-stone-800 underline decoration-stone-300 underline-offset-4 transition-colors hover:text-teal-800 hover:decoration-teal-700 sm:min-h-[46px] sm:text-sm"
                >
                  Pesan via WhatsApp
                </a>
              ) : null}
            </div>
          </div>

          <div className="order-first flex flex-col justify-center lg:order-none">
            <div className="[&>section]:mb-0">
              <BannerCarousel banners={bannerSlides} />
            </div>
          </div>
        </section>

        {/* Section 2: Interactive Menu & Catalog */}
        <section id="menu" className="mt-6 scroll-mt-16 border-t border-stone-200/80 pt-5 sm:mt-12 sm:scroll-mt-20 sm:pt-10">
          <div className="flex flex-col gap-3 sm:gap-4 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <h2 className="font-display text-lg font-semibold tracking-tight text-stone-950 sm:text-3xl">
                Katalog Menu
              </h2>
              <p className="mt-0.5 text-[11px] text-stone-500 sm:mt-1 sm:text-sm">
                {products.length} pilihan menu · Ketuk foto untuk varian &amp; catatan
              </p>
            </div>

            <div className="relative w-full lg:w-72">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-stone-400 sm:left-3.5 sm:h-4 sm:w-4" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari siomay, hakau, paket..."
                aria-label="Cari menu"
                className="min-h-[36px] w-full rounded-lg border border-stone-200 bg-white pr-3 pl-9 text-xs text-stone-900 placeholder:text-stone-400 focus:border-rose-800 focus:outline-none focus:ring-2 focus:ring-rose-100 sm:min-h-[42px] sm:rounded-xl sm:pr-3.5 sm:pl-10 sm:text-sm"
              />
            </div>
          </div>

          {/* Category Filter Tabs */}
          <div
            role="tablist"
            aria-label="Filter kategori menu"
            className="scrollbar-thin mt-3 flex items-center gap-1.5 overflow-x-auto pb-1 sm:mt-5"
          >
            <button
              type="button"
              role="tab"
              aria-selected={selectedCategory === 'ALL'}
              onClick={() => setSelectedCategory('ALL')}
              className={`min-h-[32px] shrink-0 whitespace-nowrap rounded-lg px-3 text-[11px] font-semibold transition-colors sm:min-h-[40px] sm:px-4 sm:text-xs ${
                selectedCategory === 'ALL'
                  ? 'bg-stone-900 text-white'
                  : 'bg-white text-stone-600 hover:bg-stone-200/70 hover:text-stone-900'
              }`}
            >
              Semua Menu
            </button>
            {categories.map((cat) => {
              const active = selectedCategory === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setSelectedCategory(cat.id)}
                  className={`min-h-[32px] shrink-0 whitespace-nowrap rounded-lg px-3 text-[11px] font-semibold transition-colors sm:min-h-[40px] sm:px-4 sm:text-xs ${
                    active
                      ? 'bg-stone-900 text-white'
                      : 'bg-white text-stone-600 hover:bg-stone-200/70 hover:text-stone-900'
                  }`}
                >
                  {cat.name}
                </button>
              );
            })}
          </div>

          {/* Uniform 3-Column Product Grid */}
          {filteredProducts.length === 0 ? (
            <div className="mt-8 rounded-2xl border border-stone-200/80 bg-white px-6 py-14 text-center">
              <p className="text-sm font-medium text-stone-700">
                Menu yang dicari belum ditemukan.
              </p>
              <button
                type="button"
                onClick={() => {
                  setSelectedCategory('ALL');
                  setSearchQuery('');
                }}
                className="mt-3 text-xs font-semibold text-rose-800 underline underline-offset-4 hover:text-rose-900"
              >
                Tampilkan semua menu
              </button>
            </div>
          ) : (
            <div className="mt-4 grid grid-cols-3 gap-2 sm:mt-6 sm:gap-5 lg:gap-6">
              {filteredProducts.map((product) => {
                const activeVariant = getActiveVariant(product);
                if (!activeVariant) return null;
                const available = isProductInStock(product, activeVariant);
                const catName = categoryMap.get(product.categoryId) || 'Menu';
                const simpleKey = `${product.id}__${activeVariant.id}__`;
                const inBagQty = bag.find((i) => i.key === simpleKey)?.qty || 0;

                return (
                  <article
                    key={product.id}
                    className="surface-card group flex min-w-0 flex-col overflow-hidden rounded-xl transition-transform duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] hover:-translate-y-0.5 sm:rounded-2xl"
                  >
                    <button
                      type="button"
                      onClick={() => openDetail(product)}
                      className="relative aspect-square w-full overflow-hidden bg-stone-100 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-rose-800 sm:aspect-[4/3]"
                    >
                      <img
                        src={product.image || MENU_FALLBACK_PLACEHOLDER}
                        alt={product.name}
                        referrerPolicy="no-referrer"
                        onError={(e) => {
                          if (e.currentTarget.src !== MENU_FALLBACK_PLACEHOLDER) {
                            e.currentTarget.src = MENU_FALLBACK_PLACEHOLDER;
                          }
                        }}
                        className={`h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03] ${
                          available ? '' : 'opacity-55 grayscale-[35%]'
                        }`}
                      />
                    </button>

                    <div className="flex flex-1 flex-col p-2 sm:p-4">
                      <div className="flex items-center gap-1 text-[10px] leading-none text-stone-500 sm:gap-1.5 sm:text-xs sm:leading-normal">
                        <span className="hidden sm:inline">{catName}</span>
                        <span className="hidden sm:inline" aria-hidden="true">
                          ·
                        </span>
                        <span className={available ? 'text-teal-800' : 'text-rose-800'}>
                          {available ? 'Tersedia' : 'Habis'}
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() => openDetail(product)}
                        className="mt-1 line-clamp-2 text-left text-[11px] font-semibold leading-tight text-stone-900 transition-colors hover:text-rose-800 sm:text-[17px] sm:leading-snug"
                      >
                        {product.name}
                      </button>

                      {/* Compact variant hint on mobile; full selector on tablet/desktop */}
                      <button
                        type="button"
                        onClick={() => openDetail(product)}
                        className="mt-0.5 truncate text-left text-[10px] text-stone-500 sm:hidden"
                      >
                        {product.variants.length > 1
                          ? `${product.variants.length} varian`
                          : activeVariant.name}
                      </button>

                      {product.variants.length > 1 ? (
                        <div className="mt-3 hidden flex-wrap gap-1.5 sm:flex">
                          {product.variants.map((v) => {
                            const selected = v.id === activeVariant.id;
                            return (
                              <button
                                key={v.id}
                                type="button"
                                onClick={() =>
                                  setSelectedVariants((prev) => ({...prev, [product.id]: v.id}))
                                }
                                className={`min-h-[32px] whitespace-nowrap rounded-lg px-2.5 text-[11px] font-semibold transition-colors ${
                                  selected
                                    ? 'bg-stone-900 text-white'
                                    : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
                                }`}
                              >
                                {v.name}
                              </button>
                            );
                          })}
                        </div>
                      ) : (
                        <p className="mt-1 hidden text-xs text-stone-500 sm:block">
                          {activeVariant.name}
                        </p>
                      )}

                      <div className="mt-auto flex flex-col items-stretch gap-1.5 pt-2 sm:flex-row sm:items-center sm:justify-between sm:gap-3 sm:pt-4">
                        <span className="truncate font-mono text-[11px] font-bold text-stone-950 tabular-nums sm:text-[15px]">
                          {rp(activeVariant.price)}
                        </span>

                        {!available ? (
                          <span className="text-[10px] font-semibold text-stone-400 sm:text-xs">
                            Stok Habis
                          </span>
                        ) : inBagQty > 0 ? (
                          <div className="inline-flex items-center justify-between gap-0.5 rounded-lg border border-stone-200 bg-stone-50 p-0.5 sm:justify-start sm:gap-1 sm:rounded-xl sm:p-1">
                            <button
                              type="button"
                              aria-label={`Kurangi ${product.name}`}
                              onClick={() => updateBagQty(simpleKey, -1)}
                              className="flex h-6 w-6 items-center justify-center rounded-md bg-white text-stone-700 transition-colors hover:bg-stone-100 sm:h-8 sm:w-8 sm:rounded-lg"
                            >
                              <Minus className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
                            </button>
                            <span className="min-w-[18px] text-center font-mono text-[10px] font-bold tabular-nums sm:min-w-[24px] sm:text-xs">
                              {inBagQty}
                            </span>
                            <button
                              type="button"
                              aria-label={`Tambah ${product.name}`}
                              onClick={() => addToBag(product, activeVariant, 1)}
                              className="flex h-6 w-6 items-center justify-center rounded-md bg-stone-900 text-white transition-colors hover:bg-stone-800 sm:h-8 sm:w-8 sm:rounded-lg"
                            >
                              <Plus className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => addToBag(product, activeVariant, 1)}
                            className="inline-flex min-h-[28px] items-center justify-center gap-1 whitespace-nowrap rounded-lg bg-stone-900 px-2 text-[10px] font-semibold text-white transition-colors hover:bg-rose-800 sm:min-h-[38px] sm:gap-1.5 sm:rounded-xl sm:px-3.5 sm:text-xs"
                          >
                            <Plus className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
                            Pesan
                          </button>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* Section 3: Order Info & Contact */}
        <section id="kontak" className="mt-10 scroll-mt-16 border-t border-stone-200/80 pt-7 sm:mt-14 sm:scroll-mt-20 sm:pt-10">
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2 md:gap-8">
            <div>
              <h2 className="font-display text-lg font-semibold tracking-tight text-stone-950 sm:text-2xl">
                Pemesanan &amp; Lokasi
              </h2>
              <p className="mt-1.5 max-w-md text-xs leading-relaxed text-stone-600 sm:mt-2 sm:text-sm">
                Semua pesanan dibuat hangat sesuai urutan masuk. Pilih menu di atas lalu kirim
                ringkasan pesanan langsung ke WhatsApp kami untuk konfirmasi ketersediaan dan
                pengambilan.
              </p>
            </div>
            <div className="space-y-1.5 text-xs text-stone-700 sm:space-y-2.5 sm:text-sm md:justify-self-end md:text-right">
              <div className="font-semibold text-stone-950">{store.storeName}</div>
              {store.address ? <div>{store.address}</div> : null}
              {store.phone ? (
                <div className="font-mono text-stone-600 tabular-nums">{store.phone}</div>
              ) : null}
              {hasSocial ? (
                <div className="pt-2">
                  <SocialLinks
                    whatsappNumber={store.whatsappNumber}
                    instagramHandle={store.instagramHandle}
                    tiktokHandle={store.tiktokHandle}
                    variant="light"
                    compact
                    className="md:justify-end"
                  />
                </div>
              ) : null}
            </div>
          </div>
        </section>
      </main>

      {/* Section 4: Quiet Editorial Footer */}
      <footer className="border-t border-stone-200/80 bg-white/70">
        <div className="mx-auto flex max-w-[1280px] flex-col items-start justify-between gap-3 px-4 py-6 text-xs text-stone-500 sm:flex-row sm:items-center lg:px-8">
          <span>
            © {new Date().getFullYear()} {store.storeName}
            {store.address ? ` · ${store.address}` : ''}
          </span>
          <button
            type="button"
            onClick={onOpenStaffLogin}
            className="font-semibold text-stone-700 underline decoration-stone-300 underline-offset-4 transition-colors hover:text-stone-950"
          >
            Akses Kasir &amp; Owner
          </button>
        </div>
      </footer>

      {/* Slim Mobile Cart Bar (only when items exist, respects <=15% sticky height cap) */}
      {bagCount > 0 && !drawerOpen ? (
        <div className="fixed right-4 bottom-4 left-4 z-30 md:hidden">
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            className="btn-lacquer flex min-h-[50px] w-full items-center justify-between rounded-2xl px-4 text-sm font-semibold shadow-xl"
          >
            <span className="inline-flex items-center gap-2">
              <ShoppingBag className="h-4 w-4" />
              <span className="font-mono tabular-nums">{bagCount} item</span>
            </span>
            <span className="font-mono tabular-nums">{rp(bagSubtotal)} · Pesan</span>
          </button>
        </div>
      ) : null}

      {/* Product Detail Modal */}
      {detailProduct && detailActiveVariant ? (
        <Modal
          title={detailProduct.name}
          subtitle={categoryMap.get(detailProduct.categoryId) || 'Menu'}
          onClose={() => setDetailProduct(null)}
          maxWidthClass="max-w-md"
        >
          <div className="space-y-4">
            <div className="aspect-[4/3] w-full overflow-hidden rounded-2xl bg-stone-100">
              <img
                src={detailProduct.image || MENU_FALLBACK_PLACEHOLDER}
                alt={detailProduct.name}
                referrerPolicy="no-referrer"
                onError={(e) => {
                  if (e.currentTarget.src !== MENU_FALLBACK_PLACEHOLDER) {
                    e.currentTarget.src = MENU_FALLBACK_PLACEHOLDER;
                  }
                }}
                className="h-full w-full object-cover"
              />
            </div>

            <div>
              <div className="mb-1.5 text-xs font-semibold text-stone-600">Pilih Varian</div>
              <div className="flex flex-wrap gap-2">
                {detailProduct.variants.map((v) => {
                  const selected = v.id === detailActiveVariant.id;
                  return (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => setDetailVariantId(v.id)}
                      className={`min-h-[38px] rounded-xl px-3.5 text-xs font-semibold transition-colors ${
                        selected
                          ? 'bg-stone-900 text-white'
                          : 'border border-stone-200 bg-white text-stone-700 hover:bg-stone-50'
                      }`}
                    >
                      {v.name} · <span className="font-mono tabular-nums">{rp(v.price)}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label htmlFor="detail-note" className="block text-xs font-semibold text-stone-600">
                Catatan untuk dapur (opsional)
              </label>
              <input
                id="detail-note"
                type="text"
                value={detailNotes}
                onChange={(e) => setDetailNotes(e.target.value)}
                placeholder="Contoh: chili oil ekstra, tanpa daun bawang"
                className="mt-1 min-h-[42px] w-full rounded-xl border border-stone-200 px-3 text-sm focus:border-rose-800 focus:outline-none focus:ring-2 focus:ring-rose-100"
              />
            </div>

            <div className="flex items-center justify-between gap-3 border-t border-stone-100 pt-4">
              <div className="inline-flex items-center gap-2 rounded-xl border border-stone-200 bg-stone-50 p-1">
                <button
                  type="button"
                  aria-label="Kurangi jumlah"
                  onClick={() => setDetailQty((q) => Math.max(1, q - 1))}
                  className="flex h-9 w-9 items-center justify-center rounded-lg bg-white text-stone-700 hover:bg-stone-100"
                >
                  <Minus className="h-4 w-4" />
                </button>
                <span className="min-w-[28px] text-center font-mono text-sm font-bold tabular-nums">
                  {detailQty}
                </span>
                <button
                  type="button"
                  aria-label="Tambah jumlah"
                  onClick={() => setDetailQty((q) => q + 1)}
                  className="flex h-9 w-9 items-center justify-center rounded-lg bg-white text-stone-700 hover:bg-stone-100"
                >
                  <Plus className="h-4 w-4" />
                </button>
              </div>

              <button
                type="button"
                disabled={!isProductInStock(detailProduct, detailActiveVariant)}
                onClick={() => {
                  addToBag(detailProduct, detailActiveVariant, detailQty, detailNotes);
                  setDetailProduct(null);
                }}
                className="btn-lacquer flex min-h-[46px] flex-1 items-center justify-center whitespace-nowrap rounded-xl px-4 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-40"
              >
                {isProductInStock(detailProduct, detailActiveVariant)
                  ? `Tambah · ${rp(detailActiveVariant.price * detailQty)}`
                  : 'Stok Habis'}
              </button>
            </div>
          </div>
        </Modal>
      ) : null}

      {/* Slide-Over Cart Drawer */}
      {drawerOpen ? (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-stone-950/45 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-label="Keranjang pesanan"
          onClick={(e) => {
            if (e.target === e.currentTarget) setDrawerOpen(false);
          }}
        >
          <div className="animate-modal-in flex h-full w-full max-w-md flex-col bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-stone-200 px-5 py-4">
              <div>
                <h2 className="font-display text-xl font-semibold text-stone-950">
                  Keranjang Pesanan
                </h2>
                <p className="text-xs text-stone-500">
                  {bagCount > 0 ? `${bagCount} item dipilih` : 'Belum ada menu dipilih'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Tutup keranjang"
                className="flex h-10 w-10 items-center justify-center rounded-xl text-stone-500 transition-colors hover:bg-stone-100 hover:text-stone-900"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="scrollbar-thin flex-1 overflow-y-auto px-5 py-4">
              {bag.length === 0 ? (
                <div className="py-16 text-center">
                  <ShoppingBag className="mx-auto h-9 w-9 text-stone-300" />
                  <p className="mt-3 text-sm font-medium text-stone-700">
                    Keranjang masih kosong.
                  </p>
                  <p className="mt-1 text-xs text-stone-500">
                    Pilih menu favorit kamu dari katalog terlebih dahulu.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setDrawerOpen(false);
                      scrollToSection('menu');
                    }}
                    className="btn-lacquer mt-5 inline-flex min-h-[42px] items-center rounded-xl px-5 text-xs font-semibold"
                  >
                    Lihat Menu
                  </button>
                </div>
              ) : (
                <div className="space-y-5">
                  <div className="divide-y divide-stone-100">
                    {bag.map((item) => (
                      <div key={item.key} className="flex items-start justify-between gap-3 py-3.5 first:pt-0">
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-semibold text-stone-900">{item.name}</div>
                          <div className="text-xs text-stone-500">
                            {item.variantName} ·{' '}
                            <span className="font-mono tabular-nums">{rp(item.price)}</span>
                          </div>
                          {item.notes ? (
                            <div className="mt-0.5 text-xs text-stone-600">
                              Catatan: {item.notes}
                            </div>
                          ) : null}
                          <div className="mt-2.5 flex items-center gap-2">
                            <div className="inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-stone-50 p-0.5">
                              <button
                                type="button"
                                aria-label="Kurangi"
                                onClick={() => updateBagQty(item.key, -1)}
                                className="flex h-7 w-7 items-center justify-center rounded-md bg-white text-stone-700 hover:bg-stone-100"
                              >
                                <Minus className="h-3 w-3" />
                              </button>
                              <span className="min-w-[22px] text-center font-mono text-xs font-bold tabular-nums">
                                {item.qty}
                              </span>
                              <button
                                type="button"
                                aria-label="Tambah"
                                onClick={() => updateBagQty(item.key, 1)}
                                className="flex h-7 w-7 items-center justify-center rounded-md bg-white text-stone-700 hover:bg-stone-100"
                              >
                                <Plus className="h-3 w-3" />
                              </button>
                            </div>
                            <button
                              type="button"
                              aria-label={`Hapus ${item.name}`}
                              onClick={() => removeBagItem(item.key)}
                              className="flex h-7 w-7 items-center justify-center rounded-lg text-stone-400 transition-colors hover:bg-rose-50 hover:text-rose-700"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                        <div className="shrink-0 font-mono text-sm font-bold text-stone-900 tabular-nums">
                          {rp(item.qty * item.price)}
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Customer Order Details */}
                  <div className="space-y-3 border-t border-stone-200 pt-4">
                    <div>
                      <span className="block text-xs font-semibold text-stone-600">
                        Metode Pengambilan
                      </span>
                      <div className="mt-1.5 grid grid-cols-2 gap-1 rounded-xl bg-stone-100 p-1">
                        <button
                          type="button"
                          onClick={() => {
                            setOrderMode('TAKEAWAY');
                            setLocationError(null);
                          }}
                          className={`min-h-[38px] rounded-lg text-xs font-semibold transition-all ${
                            orderMode === 'TAKEAWAY'
                              ? 'bg-white text-stone-900 shadow-sm'
                              : 'text-stone-600 hover:text-stone-900'
                          }`}
                        >
                          Ambil di Outlet
                        </button>
                        <button
                          type="button"
                          onClick={() => setOrderMode('DELIVERY')}
                          className={`min-h-[38px] rounded-lg text-xs font-semibold transition-all ${
                            orderMode === 'DELIVERY'
                              ? 'bg-white text-stone-900 shadow-sm'
                              : 'text-stone-600 hover:text-stone-900'
                          }`}
                        >
                          Pesan Antar
                        </button>
                      </div>
                    </div>

                    <div>
                      <label htmlFor="cust-name" className="block text-xs font-semibold text-stone-600">
                        Nama Pemesan (opsional)
                      </label>
                      <input
                        id="cust-name"
                        type="text"
                        value={customerName}
                        onChange={(e) => setCustomerName(e.target.value)}
                        placeholder="Nama kamu"
                        className="mt-1 min-h-[42px] w-full rounded-xl border border-stone-200 px-3 text-sm focus:border-rose-800 focus:outline-none focus:ring-2 focus:ring-rose-100"
                      />
                    </div>

                    <div>
                      <label htmlFor="cust-note" className="block text-xs font-semibold text-stone-600">
                        {orderMode === 'DELIVERY'
                          ? sharedLocation
                            ? 'Patokan / Catatan Pengantaran (opsional)'
                            : 'Alamat & Catatan Pengantaran'
                          : 'Catatan Tambahan'}
                      </label>
                      <textarea
                        id="cust-note"
                        rows={2}
                        value={orderNote}
                        onChange={(e) => setOrderNote(e.target.value)}
                        placeholder={
                          orderMode === 'DELIVERY'
                            ? sharedLocation
                              ? 'Contoh: rumah pagar hitam, sebelah warung'
                              : 'Alamat lengkap atau gunakan tombol Bagikan Lokasi di bawah'
                            : 'Jam ambil atau permintaan khusus'
                        }
                        className="mt-1 w-full rounded-xl border border-stone-200 px-3 py-2 text-sm focus:border-rose-800 focus:outline-none focus:ring-2 focus:ring-rose-100"
                      />
                    </div>

                    {orderMode === 'DELIVERY' ? (
                      <div className="space-y-2">
                        <span className="block text-xs font-semibold text-stone-600">
                          Titik Lokasi Pengantaran (GPS)
                        </span>
                        {sharedLocation ? (
                          <div className="rounded-xl border border-teal-200 bg-teal-50/75 px-3 py-2.5">
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5 text-xs font-semibold text-teal-900">
                                  <MapPin className="h-3.5 w-3.5 shrink-0 text-teal-700" />
                                  <span>Lokasi terpasang</span>
                                  {sharedLocation.accuracy > 0 ? (
                                    <span className="font-mono text-[11px] font-medium text-teal-700 tabular-nums">
                                      (±{sharedLocation.accuracy} m)
                                    </span>
                                  ) : null}
                                </div>
                                <div className="mt-0.5 truncate font-mono text-[11px] text-teal-800 tabular-nums">
                                  {sharedLocation.lat}, {sharedLocation.lng}
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => {
                                  setSharedLocation(null);
                                  setLocationError(null);
                                }}
                                aria-label="Hapus lokasi"
                                className="rounded-lg p-1 text-teal-700 transition-colors hover:bg-teal-100 hover:text-teal-950"
                              >
                                <X className="h-3.5 w-3.5" />
                              </button>
                            </div>
                            <div className="mt-2 flex items-center gap-3 text-[11px] font-semibold">
                              <a
                                href={sharedLocation.mapsUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-teal-800 underline underline-offset-2 hover:text-teal-950"
                              >
                                <ExternalLink className="h-3 w-3" />
                                Cek di Peta
                              </a>
                              <button
                                type="button"
                                disabled={locating}
                                onClick={handleShareLocation}
                                className="text-stone-700 underline underline-offset-2 hover:text-stone-950 disabled:opacity-50"
                              >
                                {locating ? 'Memperbarui...' : 'Perbarui Titik'}
                              </button>
                            </div>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={locating}
                            onClick={handleShareLocation}
                            className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl border border-teal-700/25 bg-teal-50/60 px-3 text-xs font-semibold text-teal-900 transition-colors hover:bg-teal-100/70 disabled:cursor-not-allowed disabled:opacity-60"
                          >
                            {locating ? (
                              <>
                                <Loader2 className="h-4 w-4 animate-spin text-teal-700" />
                                <span>Mengambil lokasi perangkat...</span>
                              </>
                            ) : (
                              <>
                                <MapPin className="h-4 w-4 text-teal-700" />
                                <span>Bagikan Lokasi Saya Sekarang</span>
                              </>
                            )}
                          </button>
                        )}
                        {locationError ? (
                          <p className="text-[11px] leading-snug text-rose-700">{locationError}</p>
                        ) : !sharedLocation ? (
                          <p className="text-[11px] leading-snug text-stone-500">
                            Otomatis melampirkan link Google Maps ke pesan WhatsApp tanpa perlu
                            mengetik alamat.
                          </p>
                        ) : null}
                      </div>
                    ) : null}
                  </div>

                  {orderConfirmed ? (
                    <div className="flex items-start gap-2.5 rounded-xl border border-teal-200 bg-teal-50 px-3.5 py-3 text-xs text-teal-900">
                      <Check className="mt-0.5 h-4 w-4 shrink-0 text-teal-700" />
                      <div>
                        <div className="font-semibold">Ringkasan pesanan siap dikonfirmasi.</div>
                        <button
                          type="button"
                          onClick={() => {
                            setBag([]);
                            setCustomerName('');
                            setOrderNote('');
                            setSharedLocation(null);
                            setLocationError(null);
                            setOrderConfirmed(false);
                          }}
                          className="mt-1 font-semibold underline underline-offset-2"
                        >
                          Kosongkan &amp; mulai pesanan baru
                        </button>
                      </div>
                    </div>
                  ) : null}
                </div>
              )}
            </div>

            {bag.length > 0 ? (
              <div className="border-t border-stone-200 bg-stone-50/80 px-5 py-4">
                <div className="mb-3 flex items-center justify-between">
                  <span className="text-sm font-medium text-stone-600">Subtotal</span>
                  <span className="font-mono text-lg font-bold text-stone-950 tabular-nums">
                    {rp(bagSubtotal)}
                  </span>
                </div>
                <div className="flex gap-2">
                  {waOrderUrl ? (
                    <a
                      href={waOrderUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => setOrderConfirmed(true)}
                      className="btn-lacquer flex min-h-[48px] flex-1 items-center justify-center whitespace-nowrap rounded-xl px-4 text-sm font-semibold"
                    >
                      Pesan via WhatsApp
                    </a>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void handleCopyOrder()}
                      className="btn-lacquer flex min-h-[48px] flex-1 items-center justify-center whitespace-nowrap rounded-xl px-4 text-sm font-semibold"
                    >
                      Salin Pesanan
                    </button>
                  )}
                  {waOrderUrl ? (
                    <button
                      type="button"
                      onClick={() => void handleCopyOrder()}
                      aria-label="Salin teks pesanan"
                      className="flex min-h-[48px] w-12 shrink-0 items-center justify-center rounded-xl border border-stone-200 bg-white text-stone-700 transition-colors hover:bg-stone-100"
                    >
                      <Copy className="h-4 w-4" />
                    </button>
                  ) : null}
                </div>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
};
