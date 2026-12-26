import React, {useState} from 'react';
import {Plus, Trash2, Upload} from 'lucide-react';
import {MENU_FALLBACK_PLACEHOLDER} from '../data/defaultData';
import type {BundleComponent, Category, Product, ProductVariant} from '../types/pos';
import {compressImageFile, rp, uid} from '../utils/format';
import {Modal} from './Modal';

interface MenuViewProps {
  categories: Category[];
  products: Product[];
  onToggleAvailable: (productId: string) => void;
  onSaveProduct: (product: Product, isEdit: boolean) => void;
  onDeleteProduct: (productId: string) => void;
  onAddCategory: (name: string) => void;
  onDeleteCategory: (categoryId: string) => void;
  onNotify: (msg: string, tone?: 'default' | 'error' | 'success') => void;
}

export const MenuView: React.FC<MenuViewProps> = ({
  categories,
  products,
  onToggleAvailable,
  onSaveProduct,
  onDeleteProduct,
  onAddCategory,
  onDeleteCategory,
  onNotify,
}) => {
  const [editing, setEditing] = useState<Product | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [newCatName, setNewCatName] = useState('');

  const [name, setName] = useState('');
  const [categoryId, setCategoryId] = useState(categories[0]?.id || '');
  const [unitLabel, setUnitLabel] = useState('pcs');
  const [stockQty, setStockQty] = useState('50');
  const [lowThreshold, setLowThreshold] = useState('10');
  const [image, setImage] = useState(MENU_FALLBACK_PLACEHOLDER);
  const [isBundle, setIsBundle] = useState(false);
  const [bundleComponents, setBundleComponents] = useState<BundleComponent[]>([]);
  const [variants, setVariants] = useState<ProductVariant[]>([]);

  const baseProducts = products.filter((p) => !p.isBundle);

  const openEditor = (prod?: Product) => {
    if (prod) {
      setIsNew(false);
      setEditing(prod);
      setName(prod.name);
      setCategoryId(prod.categoryId);
      setUnitLabel(prod.unitLabel);
      setStockQty(String(prod.stockQty));
      setLowThreshold(String(prod.lowStockThreshold));
      setImage(prod.image || MENU_FALLBACK_PLACEHOLDER);
      setIsBundle(prod.isBundle);
      setBundleComponents(prod.bundleComponents ? [...prod.bundleComponents] : []);
      setVariants(prod.variants.map((v) => ({...v})));
    } else {
      setIsNew(true);
      setEditing({
        id: uid('p'),
        categoryId: categories[0]?.id || '',
        name: '',
        image: MENU_FALLBACK_PLACEHOLDER,
        stockQty: 50,
        lowStockThreshold: 10,
        unitLabel: 'pcs',
        isAvailable: true,
        isBundle: false,
        variants: [],
      });
      setName('');
      setCategoryId(categories[0]?.id || '');
      setUnitLabel('pcs');
      setStockQty('50');
      setLowThreshold('10');
      setImage(MENU_FALLBACK_PLACEHOLDER);
      setIsBundle(false);
      setBundleComponents([]);
      setVariants([{id: uid('v'), name: 'Isi 4', price: 15000, hpp: 8000, stockMultiplier: 4}]);
    }
  };

  const handleImageChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageFile(file, 320, 0.78);
      setImage(compressed);
      onNotify('Foto menu berhasil diunggah & dikompres.', 'success');
    } catch {
      onNotify('Gagal memproses file gambar.', 'error');
    }
  };

  const handleSave = () => {
    if (!editing) return;
    if (!name.trim()) {
      onNotify('Nama produk wajib diisi.', 'error');
      return;
    }
    if (variants.length === 0) {
      onNotify('Tambahkan minimal satu varian harga.', 'error');
      return;
    }
    if (isBundle && bundleComponents.length === 0) {
      onNotify('Produk paket wajib memiliki minimal satu komponen item.', 'error');
      return;
    }

    const updated: Product = {
      ...editing,
      name: name.trim(),
      categoryId,
      unitLabel: unitLabel.trim() || (isBundle ? 'paket' : 'pcs'),
      stockQty: isBundle ? 0 : Math.max(0, Number(stockQty) || 0),
      lowStockThreshold: isBundle ? 0 : Math.max(0, Number(lowThreshold) || 0),
      image,
      isBundle,
      bundleComponents: isBundle ? bundleComponents.filter((c) => c.productId && c.qty > 0) : undefined,
      variants: variants.map((v) => ({
        ...v,
        name: v.name.trim() || 'Regular',
        price: Math.max(0, Number(v.price) || 0),
        hpp: Math.max(0, Number(v.hpp) || 0),
        stockMultiplier: Math.max(1, Number(v.stockMultiplier) || 1),
      })),
    };

    onSaveProduct(updated, !isNew);
    onNotify(isNew ? 'Menu baru berhasil ditambahkan.' : 'Perubahan menu disimpan.', 'success');
    setEditing(null);
  };

  return (
    <div className="space-y-6">
      <section className="surface-card rounded-2xl p-6">
        <div className="flex flex-col gap-3 border-b border-stone-100 pb-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-display text-xl font-semibold text-stone-900">
              Menu, Harga &amp; Foto
            </h2>
            <p className="text-xs text-stone-500 tabular-nums">
              {products.length} produk · Unggah foto langsung dari galeri HP atau laptop
            </p>
          </div>
          <button
            type="button"
            onClick={() => openEditor()}
            className="btn-lacquer inline-flex min-h-[42px] items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-4 text-xs font-semibold"
          >
            <Plus className="h-4 w-4" />
            Tambah Menu
          </button>
        </div>

        <div className="mt-2 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs text-slate-500">
                <th className="py-2.5 pr-4 font-semibold">Menu</th>
                <th className="py-2.5 pr-4 font-semibold">Kategori</th>
                <th className="py-2.5 pr-4 font-semibold">Varian, Harga &amp; HPP</th>
                <th className="py-2.5 pr-4 font-semibold">Status</th>
                <th className="py-2.5 text-right font-semibold">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {products.map((p) => {
                const cat = categories.find((c) => c.id === p.categoryId);
                return (
                  <tr key={p.id} className="hover:bg-slate-50/70">
                    <td className="py-3 pr-4">
                      <div className="flex items-center gap-3">
                        <img
                          src={p.image || MENU_FALLBACK_PLACEHOLDER}
                          alt={p.name}
                          referrerPolicy="no-referrer"
                          onError={(e) => {
                            e.currentTarget.src = MENU_FALLBACK_PLACEHOLDER;
                          }}
                          className="h-11 w-14 shrink-0 rounded-lg object-cover bg-slate-100"
                        />
                        <div>
                          <div className="font-semibold text-slate-900">{p.name}</div>
                          <div className="text-[11px] text-slate-500 tabular-nums">
                            {p.isBundle
                              ? 'Paket mix komponen'
                              : `Stok ${p.stockQty} ${p.unitLabel}`}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 pr-4 text-xs text-slate-600">{cat ? cat.name : '-'}</td>
                    <td className="py-3 pr-4">
                      <div className="space-y-0.5 text-xs tabular-nums">
                        {p.variants.map((v) => (
                          <div key={v.id}>
                            <span className="font-medium text-slate-800">{v.name}</span>
                            <span className="text-slate-400"> · </span>
                            <span className="font-mono font-semibold text-slate-900">
                              {rp(v.price)}
                            </span>
                            <span className="text-slate-400"> · HPP {rp(v.hpp)}</span>
                          </div>
                        ))}
                      </div>
                    </td>
                    <td className="py-3 pr-4">
                      <button
                        type="button"
                        onClick={() => onToggleAvailable(p.id)}
                        className={`min-h-[32px] whitespace-nowrap rounded-md px-2.5 text-xs font-semibold transition-colors ${
                          p.isAvailable
                            ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                            : 'bg-red-50 text-red-700 hover:bg-red-100'
                        }`}
                      >
                        {p.isAvailable ? 'Tersedia' : 'Habis'}
                      </button>
                    </td>
                    <td className="py-3 text-right">
                      <button
                        type="button"
                        onClick={() => openEditor(p)}
                        className="min-h-[34px] whitespace-nowrap rounded-md border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        Edit
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Categories Management */}
      <section className="surface-card rounded-2xl p-6">
        <h2 className="font-display text-lg font-semibold text-stone-900">Kategori Menu</h2>
        <div className="mt-3 flex flex-wrap gap-2">
          {categories.map((cat) => {
            const count = products.filter((p) => p.categoryId === cat.id).length;
            return (
              <div
                key={cat.id}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-800"
              >
                <span>{cat.name}</span>
                <span className="text-slate-400 tabular-nums">({count})</span>
                {count === 0 ? (
                  <button
                    type="button"
                    aria-label={`Hapus kategori ${cat.name}`}
                    onClick={() => onDeleteCategory(cat.id)}
                    className="text-slate-400 hover:text-red-700"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                ) : null}
              </div>
            );
          })}
        </div>
        <div className="mt-4 flex max-w-sm gap-2">
          <input
            type="text"
            value={newCatName}
            onChange={(e) => setNewCatName(e.target.value)}
            placeholder="Tambah kategori baru..."
            className="min-h-[40px] flex-1 rounded-lg border border-slate-200 px-3 text-sm focus:border-red-700 focus:outline-none"
          />
          <button
            type="button"
            onClick={() => {
              if (!newCatName.trim()) return;
              onAddCategory(newCatName);
              setNewCatName('');
              onNotify('Kategori ditambahkan.', 'success');
            }}
            className="min-h-[40px] whitespace-nowrap rounded-lg bg-slate-900 px-4 text-xs font-semibold text-white hover:bg-slate-800"
          >
            Tambah
          </button>
        </div>
      </section>

      {editing ? (
        <Modal
          title={isNew ? 'Tambah Menu Baru' : `Edit Menu: ${editing.name}`}
          onClose={() => setEditing(null)}
          maxWidthClass="max-w-lg"
        >
          <div className="space-y-4">
            {/* Photo Upload */}
            <div className="flex items-center gap-4">
              <img
                src={image || MENU_FALLBACK_PLACEHOLDER}
                alt="Pratinjau foto menu"
                referrerPolicy="no-referrer"
                className="h-18 w-24 shrink-0 rounded-lg border border-slate-200 object-cover bg-slate-100"
              />
              <div className="flex-1">
                <div className="text-xs font-semibold text-slate-700">Foto Produk</div>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  Otomatis dikompres agar ringan di penyimpanan offline.
                </p>
                <label className="mt-2 inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                  <Upload className="h-3.5 w-3.5" />
                  Pilih Gambar
                  <input type="file" accept="image/*" className="hidden" onChange={handleImageChange} />
                </label>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label htmlFor="prod-name" className="block text-xs font-semibold text-slate-600">
                  Nama Produk
                </label>
                <input
                  id="prod-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Contoh: Siomay Mentai"
                  className="mt-1 min-h-[42px] w-full rounded-lg border border-slate-200 px-3 text-sm focus:border-red-700 focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="prod-cat" className="block text-xs font-semibold text-slate-600">
                  Kategori
                </label>
                <select
                  id="prod-cat"
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                  className="mt-1 min-h-[42px] w-full rounded-lg border border-slate-200 bg-white px-3 text-sm focus:border-red-700 focus:outline-none"
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="prod-unit" className="block text-xs font-semibold text-slate-600">
                  Satuan Stok
                </label>
                <input
                  id="prod-unit"
                  type="text"
                  value={unitLabel}
                  onChange={(e) => setUnitLabel(e.target.value)}
                  placeholder="pcs / cup / paket"
                  className="mt-1 min-h-[42px] w-full rounded-lg border border-slate-200 px-3 text-sm focus:border-red-700 focus:outline-none"
                />
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
              <input
                type="checkbox"
                checked={isBundle}
                onChange={(e) => setIsBundle(e.target.checked)}
                className="h-4 w-4 accent-red-700"
              />
              Jadikan produk Paket Mix (stok otomatis memotong komponen item)
            </label>

            {isBundle ? (
              <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-700">Komposisi Paket</span>
                  <button
                    type="button"
                    onClick={() =>
                      setBundleComponents((prev) => [
                        ...prev,
                        {productId: baseProducts[0]?.id || '', qty: 2},
                      ])
                    }
                    className="text-xs font-semibold text-red-700 hover:underline"
                  >
                    + Tambah Item
                  </button>
                </div>
                {bundleComponents.map((comp, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <select
                      value={comp.productId}
                      onChange={(e) =>
                        setBundleComponents((prev) =>
                          prev.map((c, i) => (i === idx ? {...c, productId: e.target.value} : c)),
                        )
                      }
                      className="min-h-[38px] flex-1 rounded-lg border border-slate-200 bg-white px-2 text-xs"
                    >
                      {baseProducts.map((bp) => (
                        <option key={bp.id} value={bp.id}>
                          {bp.name} ({bp.unitLabel})
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      min={1}
                      value={comp.qty}
                      onChange={(e) =>
                        setBundleComponents((prev) =>
                          prev.map((c, i) =>
                            i === idx ? {...c, qty: Math.max(1, Number(e.target.value) || 1)} : c,
                          ),
                        )
                      }
                      className="min-h-[38px] w-20 rounded-lg border border-slate-200 bg-white px-2 font-mono text-xs tabular-nums"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setBundleComponents((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-700"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="prod-stock" className="block text-xs font-semibold text-slate-600">
                    Stok Saat Ini ({unitLabel})
                  </label>
                  <input
                    id="prod-stock"
                    type="number"
                    min={0}
                    value={stockQty}
                    onChange={(e) => setStockQty(e.target.value)}
                    className="mt-1 min-h-[42px] w-full rounded-lg border border-slate-200 px-3 font-mono text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label htmlFor="prod-low" className="block text-xs font-semibold text-slate-600">
                    Batas Peringatan Menipis
                  </label>
                  <input
                    id="prod-low"
                    type="number"
                    min={0}
                    value={lowThreshold}
                    onChange={(e) => setLowThreshold(e.target.value)}
                    className="mt-1 min-h-[42px] w-full rounded-lg border border-slate-200 px-3 font-mono text-sm tabular-nums"
                  />
                </div>
              </div>
            )}

            {/* Variants */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-700">Varian Porsi &amp; Harga</span>
                <button
                  type="button"
                  onClick={() =>
                    setVariants((prev) => [
                      ...prev,
                      {
                        id: uid('v'),
                        name: 'Isi 6',
                        price: 20000,
                        hpp: 11000,
                        stockMultiplier: isBundle ? 1 : 6,
                      },
                    ])
                  }
                  className="text-xs font-semibold text-red-700 hover:underline"
                >
                  + Tambah Varian
                </button>
              </div>
              {variants.map((v, idx) => (
                <div
                  key={v.id}
                  className="grid grid-cols-1 gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 sm:grid-cols-[1.2fr_1fr_1fr_0.7fr_auto]"
                >
                  <input
                    type="text"
                    value={v.name}
                    onChange={(e) =>
                      setVariants((prev) =>
                        prev.map((x, i) => (i === idx ? {...x, name: e.target.value} : x)),
                      )
                    }
                    placeholder="Nama (Isi 4)"
                    className="min-h-[38px] rounded-lg border border-slate-200 bg-white px-2.5 text-xs"
                  />
                  <input
                    type="number"
                    value={v.price}
                    onChange={(e) =>
                      setVariants((prev) =>
                        prev.map((x, i) =>
                          i === idx ? {...x, price: Number(e.target.value) || 0} : x,
                        ),
                      )
                    }
                    placeholder="Harga jual"
                    title="Harga jual (Rp)"
                    className="min-h-[38px] rounded-lg border border-slate-200 bg-white px-2.5 font-mono text-xs tabular-nums"
                  />
                  <input
                    type="number"
                    value={v.hpp}
                    onChange={(e) =>
                      setVariants((prev) =>
                        prev.map((x, i) =>
                          i === idx ? {...x, hpp: Number(e.target.value) || 0} : x,
                        ),
                      )
                    }
                    placeholder="HPP modal"
                    title="HPP / harga modal (Rp)"
                    className="min-h-[38px] rounded-lg border border-slate-200 bg-white px-2.5 font-mono text-xs tabular-nums"
                  />
                  <input
                    type="number"
                    min={1}
                    disabled={isBundle}
                    value={isBundle ? 1 : v.stockMultiplier}
                    onChange={(e) =>
                      setVariants((prev) =>
                        prev.map((x, i) =>
                          i === idx
                            ? {...x, stockMultiplier: Math.max(1, Number(e.target.value) || 1)}
                            : x,
                        ),
                      )
                    }
                    placeholder="Isi"
                    title="Pengali pengurangan stok (pcs)"
                    className="min-h-[38px] rounded-lg border border-slate-200 bg-white px-2.5 font-mono text-xs tabular-nums disabled:opacity-50"
                  />
                  <button
                    type="button"
                    disabled={variants.length <= 1}
                    onClick={() => setVariants((prev) => prev.filter((_, i) => i !== idx))}
                    className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-700 disabled:opacity-30"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
              <p className="text-[11px] text-slate-400">
                Kolom: Nama varian · Harga jual · HPP modal · Jumlah {unitLabel} yang terpotong
              </p>
            </div>

            <div className="flex items-center gap-2.5 pt-2">
              {!isNew ? (
                <button
                  type="button"
                  onClick={() => {
                    onDeleteProduct(editing.id);
                    onNotify(`${editing.name} dihapus.`);
                    setEditing(null);
                  }}
                  className="min-h-[44px] rounded-lg border border-red-200 bg-white px-4 text-sm font-semibold text-red-700 hover:bg-red-50"
                >
                  Hapus
                </button>
              ) : null}
              <button
                type="button"
                onClick={handleSave}
                className="min-h-[44px] flex-1 rounded-lg bg-red-700 text-sm font-bold text-white hover:bg-red-800"
              >
                Simpan Menu
              </button>
            </div>
          </div>
        </Modal>
      ) : null}
    </div>
  );
};
