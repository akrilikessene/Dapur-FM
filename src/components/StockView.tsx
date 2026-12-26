import React, {useMemo, useState} from 'react';
import {AlertTriangle, ChefHat, PackagePlus, Plus, ShoppingCart, Trash2} from 'lucide-react';
import type {
  Product,
  ProductRecipe,
  ProductionLog,
  RawMaterial,
  RecipeItem,
  ShiftRecord,
  StockMovement,
  SupplierPurchase,
} from '../types/pos';
import {formatDateTime, rp, uid} from '../utils/format';
import {Modal} from './Modal';

type StockSubTab = 'products' | 'materials' | 'recipes';

interface StockViewProps {
  products: Product[];
  stockMovements: StockMovement[];
  rawMaterials: RawMaterial[];
  supplierPurchases: SupplierPurchase[];
  recipes: ProductRecipe[];
  productionLogs: ProductionLog[];
  openShift: ShiftRecord | null;
  onAdjustStock: (productId: string, mode: 'ADD' | 'SET', qty: number, notes: string) => void;
  onSaveRawMaterial: (mat: RawMaterial, isEdit: boolean) => void;
  onDeleteRawMaterial: (materialId: string) => void;
  onAdjustRawMaterial: (
    materialId: string,
    mode: 'ADD' | 'SET',
    qty: number,
    notes: string,
  ) => void;
  onRecordSupplierPurchase: (params: {
    materialId: string;
    qty: number;
    totalCost: number;
    supplierName: string;
    paidFromDrawer: boolean;
    notes: string;
  }) => {ok: boolean; error?: string};
  onSaveRecipe: (recipe: ProductRecipe) => void;
  onRecordProduction: (
    productId: string,
    batches: number,
  ) => {ok: boolean; error?: string; producedQty?: number; estimatedCostPerUnit?: number};
  onNotify: (msg: string, tone?: 'default' | 'error' | 'success') => void;
}

export const StockView: React.FC<StockViewProps> = ({
  products,
  stockMovements,
  rawMaterials,
  supplierPurchases,
  recipes,
  productionLogs,
  openShift,
  onAdjustStock,
  onSaveRawMaterial,
  onDeleteRawMaterial,
  onAdjustRawMaterial,
  onRecordSupplierPurchase,
  onSaveRecipe,
  onRecordProduction,
  onNotify,
}) => {
  const [subTab, setSubTab] = useState<StockSubTab>('products');

  // Finished product adjustment modal
  const [target, setTarget] = useState<Product | null>(null);
  const [mode, setMode] = useState<'ADD' | 'SET'>('ADD');
  const [qty, setQty] = useState('20');
  const [notes, setNotes] = useState('');

  // Raw material create/edit modal
  const [editingMat, setEditingMat] = useState<RawMaterial | null>(null);
  const [isNewMat, setIsNewMat] = useState(false);
  const [matName, setMatName] = useState('');
  const [matUnit, setMatUnit] = useState('gram');
  const [matStock, setMatStock] = useState('0');
  const [matLow, setMatLow] = useState('500');
  const [matCost, setMatCost] = useState('50');
  const [matSupplier, setMatSupplier] = useState('');

  // Raw material opname modal
  const [opnameMat, setOpnameMat] = useState<RawMaterial | null>(null);
  const [opMatMode, setOpMatMode] = useState<'ADD' | 'SET'>('SET');
  const [opMatQty, setOpMatQty] = useState('0');
  const [opMatNotes, setOpMatNotes] = useState('');

  // Supplier purchase modal
  const [buyMat, setBuyMat] = useState<RawMaterial | null>(null);
  const [buyQty, setBuyQty] = useState('1000');
  const [buyTotalCost, setBuyTotalCost] = useState('55000');
  const [buySupplier, setBuySupplier] = useState('');
  const [buyFromDrawer, setBuyFromDrawer] = useState(false);
  const [buyNotes, setBuyNotes] = useState('');

  // Recipe editor modal
  const [editingRecipeProd, setEditingRecipeProd] = useState<Product | null>(null);
  const [recYield, setRecYield] = useState('20');
  const [recItems, setRecItems] = useState<RecipeItem[]>([]);

  // Record production modal
  const [produceProd, setProduceProd] = useState<Product | null>(null);
  const [produceBatches, setProduceBatches] = useState('1');

  const baseProducts = useMemo(() => products.filter((p) => !p.isBundle), [products]);
  const lowProductCount = baseProducts.filter((p) => p.stockQty <= p.lowStockThreshold).length;
  const lowMatCount = rawMaterials.filter((r) => r.stockQty <= r.lowStockThreshold).length;

  const handleSaveProductStock = () => {
    if (!target) return;
    onAdjustStock(target.id, mode, Number(qty) || 0, notes);
    onNotify(`Stok ${target.name} berhasil diperbarui.`, 'success');
    setTarget(null);
  };

  const openMaterialEditor = (mat?: RawMaterial) => {
    if (mat) {
      setIsNewMat(false);
      setEditingMat(mat);
      setMatName(mat.name);
      setMatUnit(mat.unit);
      setMatStock(String(mat.stockQty));
      setMatLow(String(mat.lowStockThreshold));
      setMatCost(String(mat.costPerUnit));
      setMatSupplier(mat.supplierName);
    } else {
      setIsNewMat(true);
      setEditingMat({
        id: uid('rm'),
        name: '',
        unit: 'gram',
        stockQty: 0,
        lowStockThreshold: 500,
        costPerUnit: 0,
        supplierName: '',
      });
      setMatName('');
      setMatUnit('gram');
      setMatStock('0');
      setMatLow('500');
      setMatCost('0');
      setMatSupplier('');
    }
  };

  const handleSaveMaterial = () => {
    if (!editingMat) return;
    if (!matName.trim()) {
      onNotify('Nama bahan baku wajib diisi.', 'error');
      return;
    }
    onSaveRawMaterial(
      {
        ...editingMat,
        name: matName.trim(),
        unit: matUnit.trim() || 'gram',
        stockQty: Math.max(0, Number(matStock) || 0),
        lowStockThreshold: Math.max(0, Number(matLow) || 0),
        costPerUnit: Math.max(0, Number(matCost) || 0),
        supplierName: matSupplier.trim(),
      },
      !isNewMat,
    );
    onNotify(isNewMat ? 'Bahan baku baru ditambahkan.' : 'Bahan baku diperbarui.', 'success');
    setEditingMat(null);
  };

  const openPurchaseModal = (mat: RawMaterial) => {
    const defaultQty = mat.unit === 'gram' || mat.unit === 'ml' ? 1000 : 100;
    setBuyMat(mat);
    setBuyQty(String(defaultQty));
    setBuyTotalCost(String(Math.round(defaultQty * (mat.costPerUnit || 0))));
    setBuySupplier(mat.supplierName || '');
    setBuyFromDrawer(false);
    setBuyNotes('');
  };

  const handleSavePurchase = () => {
    if (!buyMat) return;
    const res = onRecordSupplierPurchase({
      materialId: buyMat.id,
      qty: Number(buyQty) || 0,
      totalCost: Number(buyTotalCost) || 0,
      supplierName: buySupplier,
      paidFromDrawer: buyFromDrawer,
      notes: buyNotes,
    });
    if (!res.ok) {
      onNotify(res.error || 'Gagal mencatat pembelian supplier.', 'error');
      return;
    }
    onNotify(
      `Pembelian ${buyMat.name} berhasil dicatat${buyFromDrawer && openShift ? ' & dipotong dari Kas Laci' : ''}.`,
      'success',
    );
    setBuyMat(null);
  };

  const openRecipeEditor = (prod: Product) => {
    const existing = recipes.find((r) => r.productId === prod.id);
    setEditingRecipeProd(prod);
    setRecYield(String(existing?.yieldQty || 20));
    setRecItems(
      existing
        ? existing.items.map((it) => ({...it}))
        : rawMaterials[0]
          ? [{materialId: rawMaterials[0].id, qty: 100}]
          : [],
    );
  };

  const handleSaveRecipeModal = () => {
    if (!editingRecipeProd) return;
    const cleanYield = Math.max(1, Math.round(Number(recYield) || 1));
    const cleanItems = recItems.filter((it) => it.materialId && it.qty > 0);
    if (cleanItems.length === 0) {
      onNotify('Tambahkan minimal satu bahan baku pada resep.', 'error');
      return;
    }
    onSaveRecipe({
      productId: editingRecipeProd.id,
      yieldQty: cleanYield,
      items: cleanItems,
    });
    onNotify(`Resep ${editingRecipeProd.name} berhasil disimpan.`, 'success');
    setEditingRecipeProd(null);
  };

  const handleConfirmProduction = () => {
    if (!produceProd) return;
    const batches = Math.max(1, Math.round(Number(produceBatches) || 1));
    const res = onRecordProduction(produceProd.id, batches);
    if (!res.ok) {
      onNotify(res.error || 'Gagal mencatat produksi.', 'error');
      return;
    }
    onNotify(
      `Produksi ${produceProd.name} +${res.producedQty} ${produceProd.unitLabel} dicatat (HPP ~${rp(res.estimatedCostPerUnit || 0)}/${produceProd.unitLabel}).`,
      'success',
    );
    setProduceProd(null);
  };

  const calcRecipeMetrics = (rec?: ProductRecipe) => {
    if (!rec || rec.items.length === 0 || rec.yieldQty <= 0) {
      return {batchCost: 0, unitCost: 0, maxBatches: 0};
    }
    let batchCost = 0;
    let maxBatches = Infinity;
    for (const item of rec.items) {
      const mat = rawMaterials.find((r) => r.id === item.materialId);
      if (!mat || item.qty <= 0) {
        maxBatches = 0;
        continue;
      }
      batchCost += item.qty * (mat.costPerUnit || 0);
      maxBatches = Math.min(maxBatches, Math.floor(mat.stockQty / item.qty));
    }
    const cleanMax = maxBatches === Infinity ? 0 : maxBatches;
    return {
      batchCost: Math.round(batchCost),
      unitCost: Math.round(batchCost / rec.yieldQty),
      maxBatches: cleanMax,
    };
  };

  return (
    <div className="space-y-6">
      {/* Sub-navigation Segmented Tabs */}
      <div className="flex flex-wrap items-center gap-1 rounded-2xl border border-stone-200/80 bg-white p-1.5 shadow-[0_2px_10px_-6px_rgba(28,25,23,0.12)] sm:w-fit">
        {(
          [
            {
              id: 'products' as const,
              label: 'Stok Produk',
              badge: lowProductCount > 0 ? lowProductCount : 0,
            },
            {
              id: 'materials' as const,
              label: 'Bahan Baku & Supplier',
              badge: lowMatCount > 0 ? lowMatCount : 0,
            },
            {id: 'recipes' as const, label: 'Resep & Produksi', badge: 0},
          ] as const
        ).map((tab) => {
          const active = subTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id)}
              className={`min-h-[40px] whitespace-nowrap rounded-xl px-4 text-xs font-semibold transition-all ${
                active
                  ? 'bg-stone-900 text-white shadow-sm'
                  : 'text-stone-600 hover:bg-stone-100 hover:text-stone-900'
              }`}
            >
              <span>{tab.label}</span>
              {tab.badge > 0 ? (
                <span
                  className={`ml-1.5 font-mono tabular-nums ${
                    active ? 'text-amber-300' : 'text-amber-700'
                  }`}
                >
                  ({tab.badge})
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      {/* TAB 1: FINISHED PRODUCTS */}
      {subTab === 'products' ? (
        <>
          <section className="surface-card rounded-2xl p-6">
            <div className="flex flex-col gap-1 border-b border-stone-100 pb-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="font-display text-xl font-semibold text-stone-900">
                  Kontrol Stok Produk (Butiran / Cup)
                </h2>
                <p className="text-xs text-stone-500">
                  Varian isi 4 / 6 / 10 dan Paket Mix memotong stok induk secara otomatis
                </p>
              </div>
              {lowProductCount > 0 ? (
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 tabular-nums">
                  <AlertTriangle className="h-4 w-4" />
                  {lowProductCount} produk menipis / kosong
                </div>
              ) : null}
            </div>

            <div className="mt-2 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-stone-200 text-xs text-stone-500">
                    <th className="py-2.5 pr-4 font-semibold">Produk</th>
                    <th className="py-2.5 pr-4 text-right font-semibold">Stok Sistem</th>
                    <th className="py-2.5 pr-4 text-right font-semibold">Batas Tipis</th>
                    <th className="py-2.5 pr-4 font-semibold">Kondisi</th>
                    <th className="py-2.5 text-right font-semibold">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {baseProducts.map((p) => {
                    const isEmpty = p.stockQty <= 0;
                    const isLow = !isEmpty && p.stockQty <= p.lowStockThreshold;
                    return (
                      <tr key={p.id} className="hover:bg-stone-50/70">
                        <td className="py-3 pr-4 font-semibold text-stone-900">{p.name}</td>
                        <td className="py-3 pr-4 text-right font-mono font-bold text-stone-900 tabular-nums">
                          {p.stockQty} {p.unitLabel}
                        </td>
                        <td className="py-3 pr-4 text-right font-mono text-xs text-stone-500 tabular-nums">
                          {p.lowStockThreshold} {p.unitLabel}
                        </td>
                        <td
                          className={`py-3 pr-4 text-xs font-semibold ${
                            isEmpty
                              ? 'text-rose-800'
                              : isLow
                                ? 'text-amber-700'
                                : 'text-teal-800'
                          }`}
                        >
                          {isEmpty ? 'Kosong' : isLow ? 'Menipis' : 'Aman'}
                        </td>
                        <td className="py-3 text-right">
                          <button
                            type="button"
                            onClick={() => {
                              setTarget(p);
                              setMode('ADD');
                              setQty('20');
                              setNotes('');
                            }}
                            className="min-h-[36px] whitespace-nowrap rounded-xl bg-stone-900 px-3 text-xs font-semibold text-white hover:bg-stone-800"
                          >
                            Restock / Opname
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          <section className="surface-card rounded-2xl p-6">
            <h2 className="font-display text-lg font-semibold text-stone-900">
              Riwayat Pergerakan Stok
            </h2>
            {stockMovements.length === 0 ? (
              <p className="mt-2 text-xs text-stone-500">Belum ada pergerakan stok tercatat.</p>
            ) : (
              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-stone-200 text-stone-500">
                      <th className="py-2 pr-4 font-semibold">Waktu</th>
                      <th className="py-2 pr-4 font-semibold">Produk</th>
                      <th className="py-2 pr-4 font-semibold">Tipe</th>
                      <th className="py-2 pr-4 text-right font-semibold">Perubahan</th>
                      <th className="py-2 pr-4 font-semibold">Catatan</th>
                      <th className="py-2 font-semibold">Oleh</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {stockMovements.slice(0, 40).map((m) => (
                      <tr key={m.id}>
                        <td className="py-2.5 pr-4 font-mono text-stone-500 tabular-nums">
                          {formatDateTime(m.createdAt)}
                        </td>
                        <td className="py-2.5 pr-4 font-medium text-stone-800">{m.productName}</td>
                        <td className="py-2.5 pr-4 text-stone-600">{m.type}</td>
                        <td
                          className={`py-2.5 pr-4 text-right font-mono font-bold tabular-nums ${
                            m.qtyChange >= 0 ? 'text-teal-800' : 'text-rose-800'
                          }`}
                        >
                          {m.qtyChange >= 0 ? '+' : ''}
                          {m.qtyChange}
                        </td>
                        <td className="py-2.5 pr-4 text-stone-600">{m.notes}</td>
                        <td className="py-2.5 text-stone-500">{m.userName}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      ) : null}

      {/* TAB 2: RAW MATERIALS & SUPPLIER PURCHASES */}
      {subTab === 'materials' ? (
        <>
          <section className="surface-card rounded-2xl p-6">
            <div className="flex flex-col gap-3 border-b border-stone-100 pb-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="font-display text-xl font-semibold text-stone-900">
                  Stok Bahan Baku &amp; Supplier
                </h2>
                <p className="text-xs text-stone-500">
                  Catat belanja daging ayam, udang, kulit, dan tepung untuk menghitung HPP nyata
                  secara otomatis
                </p>
              </div>
              <button
                type="button"
                onClick={() => openMaterialEditor()}
                className="btn-lacquer inline-flex min-h-[42px] items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-4 text-xs font-semibold"
              >
                <Plus className="h-4 w-4" />
                Tambah Bahan
              </button>
            </div>

            {rawMaterials.length === 0 ? (
              <p className="mt-4 text-sm text-stone-500">
                Belum ada bahan baku. Klik <strong>Tambah Bahan</strong> untuk memulai.
              </p>
            ) : (
              <div className="mt-2 overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-stone-200 text-xs text-stone-500">
                      <th className="py-2.5 pr-4 font-semibold">Bahan Baku</th>
                      <th className="py-2.5 pr-4 text-right font-semibold">Sisa Stok</th>
                      <th className="py-2.5 pr-4 text-right font-semibold">Harga Modal / Unit</th>
                      <th className="py-2.5 pr-4 font-semibold">Supplier Utama</th>
                      <th className="py-2.5 pr-4 font-semibold">Kondisi</th>
                      <th className="py-2.5 text-right font-semibold">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {rawMaterials.map((mat) => {
                      const isEmpty = mat.stockQty <= 0;
                      const isLow = !isEmpty && mat.stockQty <= mat.lowStockThreshold;
                      return (
                        <tr key={mat.id} className="hover:bg-stone-50/70">
                          <td className="py-3 pr-4 font-semibold text-stone-900">{mat.name}</td>
                          <td className="py-3 pr-4 text-right font-mono font-bold text-stone-900 tabular-nums">
                            {mat.stockQty.toLocaleString('id-ID')} {mat.unit}
                          </td>
                          <td className="py-3 pr-4 text-right font-mono text-xs text-stone-700 tabular-nums">
                            {rp(mat.costPerUnit)} / {mat.unit}
                          </td>
                          <td className="py-3 pr-4 text-xs text-stone-600">
                            {mat.supplierName || '-'}
                          </td>
                          <td
                            className={`py-3 pr-4 text-xs font-semibold ${
                              isEmpty
                                ? 'text-rose-800'
                                : isLow
                                  ? 'text-amber-700'
                                  : 'text-teal-800'
                            }`}
                          >
                            {isEmpty ? 'Kosong' : isLow ? 'Menipis' : 'Aman'}
                          </td>
                          <td className="py-3 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => openPurchaseModal(mat)}
                                className="inline-flex min-h-[34px] items-center gap-1 whitespace-nowrap rounded-xl bg-teal-800 px-3 text-xs font-semibold text-white hover:bg-teal-900"
                              >
                                <ShoppingCart className="h-3.5 w-3.5" />
                                Beli
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setOpnameMat(mat);
                                  setOpMatMode('SET');
                                  setOpMatQty(String(mat.stockQty));
                                  setOpMatNotes('');
                                }}
                                className="min-h-[34px] whitespace-nowrap rounded-xl border border-stone-200 bg-white px-2.5 text-xs font-medium text-stone-700 hover:bg-stone-50"
                              >
                                Opname
                              </button>
                              <button
                                type="button"
                                onClick={() => openMaterialEditor(mat)}
                                className="min-h-[34px] whitespace-nowrap rounded-xl border border-stone-200 bg-white px-2.5 text-xs font-medium text-stone-700 hover:bg-stone-50"
                              >
                                Edit
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="surface-card rounded-2xl p-6">
            <h2 className="font-display text-lg font-semibold text-stone-900">
              Riwayat Pembelian Supplier
            </h2>
            {supplierPurchases.length === 0 ? (
              <p className="mt-2 text-xs text-stone-500">
                Belum ada catatan belanja supplier. Klik tombol <strong>Beli</strong> pada salah
                satu bahan baku.
              </p>
            ) : (
              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-stone-200 text-stone-500">
                      <th className="py-2 pr-4 font-semibold">Waktu</th>
                      <th className="py-2 pr-4 font-semibold">Bahan</th>
                      <th className="py-2 pr-4 text-right font-semibold">Jumlah</th>
                      <th className="py-2 pr-4 text-right font-semibold">Total Biaya</th>
                      <th className="py-2 pr-4 font-semibold">Supplier</th>
                      <th className="py-2 font-semibold">Sumber Dana</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {supplierPurchases.slice(0, 40).map((sp) => (
                      <tr key={sp.id}>
                        <td className="py-2.5 pr-4 font-mono text-stone-500 tabular-nums">
                          {formatDateTime(sp.createdAt)}
                        </td>
                        <td className="py-2.5 pr-4 font-semibold text-stone-900">
                          {sp.materialName}
                        </td>
                        <td className="py-2.5 pr-4 text-right font-mono text-stone-800 tabular-nums">
                          +{sp.qty.toLocaleString('id-ID')} {sp.unit}
                        </td>
                        <td className="py-2.5 pr-4 text-right font-mono font-bold text-rose-800 tabular-nums">
                          {rp(sp.totalCost)}
                        </td>
                        <td className="py-2.5 pr-4 text-stone-600">{sp.supplierName}</td>
                        <td className="py-2.5 text-stone-600">
                          {sp.paidFromDrawer ? 'Kas Laci Shift' : 'Kas Luar / Owner'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      ) : null}

      {/* TAB 3: RECIPES & BATCH PRODUCTION */}
      {subTab === 'recipes' ? (
        <>
          <section className="surface-card rounded-2xl p-6">
            <div className="border-b border-stone-100 pb-4">
              <h2 className="font-display text-xl font-semibold text-stone-900">
                Resep &amp; Catat Produksi Dimsum
              </h2>
              <p className="mt-0.5 text-xs text-stone-500">
                Sekali klik <strong>Catat Produksi</strong>, bahan baku langsung terpotong sesuai
                resep dan stok dimsum siap jual langsung bertambah beserta estimasi HPP per pcs.
              </p>
            </div>

            <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
              {baseProducts.map((prod) => {
                const rec = recipes.find((r) => r.productId === prod.id);
                const stats = calcRecipeMetrics(rec);
                return (
                  <div
                    key={prod.id}
                    className="flex flex-col justify-between rounded-2xl border border-stone-200/80 bg-stone-50/70 p-4"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h3 className="text-sm font-bold text-stone-900">{prod.name}</h3>
                          <p className="text-xs text-stone-500 tabular-nums">
                            Stok siap jual: {prod.stockQty} {prod.unitLabel}
                          </p>
                        </div>
                        {rec ? (
                          <span className="font-mono text-xs font-semibold text-teal-800 tabular-nums">
                            HPP ~{rp(stats.unitCost)}/{prod.unitLabel}
                          </span>
                        ) : (
                          <span className="text-xs font-medium text-stone-400">Belum ada resep</span>
                        )}
                      </div>

                      {rec && rec.items.length > 0 ? (
                        <div className="mt-3 space-y-1 border-t border-dashed border-stone-200 pt-3 text-xs text-stone-600">
                          <div className="font-semibold text-stone-700 tabular-nums">
                            1 batch = {rec.yieldQty} {prod.unitLabel} · Maks. {stats.maxBatches}{' '}
                            batch saat ini
                          </div>
                          <ul className="space-y-0.5">
                            {rec.items.map((it) => {
                              const mat = rawMaterials.find((r) => r.id === it.materialId);
                              return (
                                <li
                                  key={it.materialId}
                                  className="flex items-center justify-between tabular-nums"
                                >
                                  <span>{mat ? mat.name : 'Bahan terhapus'}</span>
                                  <span className="font-mono text-stone-700">
                                    {it.qty} {mat?.unit || ''}
                                  </span>
                                </li>
                              );
                            })}
                          </ul>
                        </div>
                      ) : (
                        <p className="mt-3 border-t border-dashed border-stone-200 pt-3 text-xs text-stone-500">
                          Atur takaran bahan per batch untuk mengaktifkan potong bahan otomatis.
                        </p>
                      )}
                    </div>

                    <div className="mt-4 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openRecipeEditor(prod)}
                        className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-stone-200 bg-white px-3 text-xs font-semibold text-stone-800 hover:bg-stone-100"
                      >
                        <ChefHat className="h-3.5 w-3.5" />
                        {rec ? 'Ubah Resep' : 'Buat Resep'}
                      </button>
                      <button
                        type="button"
                        disabled={!rec || rec.items.length === 0 || stats.maxBatches <= 0}
                        onClick={() => {
                          setProduceProd(prod);
                          setProduceBatches('1');
                        }}
                        className="btn-lacquer inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-3 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        <PackagePlus className="h-3.5 w-3.5" />
                        Catat Produksi
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="surface-card rounded-2xl p-6">
            <h2 className="font-display text-lg font-semibold text-stone-900">
              Riwayat Produksi Batch
            </h2>
            {productionLogs.length === 0 ? (
              <p className="mt-2 text-xs text-stone-500">Belum ada produksi batch tercatat.</p>
            ) : (
              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-stone-200 text-stone-500">
                      <th className="py-2 pr-4 font-semibold">Waktu</th>
                      <th className="py-2 pr-4 font-semibold">Produk</th>
                      <th className="py-2 pr-4 text-right font-semibold">Hasil</th>
                      <th className="py-2 pr-4 text-right font-semibold">Biaya Bahan</th>
                      <th className="py-2 pr-4 text-right font-semibold">HPP / Unit</th>
                      <th className="py-2 font-semibold">Oleh</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {productionLogs.slice(0, 40).map((pl) => (
                      <tr key={pl.id}>
                        <td className="py-2.5 pr-4 font-mono text-stone-500 tabular-nums">
                          {formatDateTime(pl.createdAt)}
                        </td>
                        <td className="py-2.5 pr-4 font-semibold text-stone-900">
                          {pl.productName} ({pl.batches} batch)
                        </td>
                        <td className="py-2.5 pr-4 text-right font-mono font-bold text-teal-800 tabular-nums">
                          +{pl.producedQty} {pl.unitLabel}
                        </td>
                        <td className="py-2.5 pr-4 text-right font-mono text-stone-700 tabular-nums">
                          {rp(pl.estimatedTotalCost)}
                        </td>
                        <td className="py-2.5 pr-4 text-right font-mono font-semibold text-stone-900 tabular-nums">
                          {rp(pl.estimatedCostPerUnit)}
                        </td>
                        <td className="py-2.5 text-stone-500">{pl.userName}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      ) : null}

      {/* Modal: Finished Product Restock/Opname */}
      {target ? (
        <Modal
          title={`Stok: ${target.name}`}
          subtitle={`Stok sistem saat ini: ${target.stockQty} ${target.unitLabel}`}
          onClose={() => setTarget(null)}
          maxWidthClass="max-w-sm"
        >
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-1 rounded-xl bg-stone-100 p-1">
              <button
                type="button"
                onClick={() => setMode('ADD')}
                className={`min-h-[38px] rounded-lg text-xs font-semibold ${
                  mode === 'ADD' ? 'bg-white text-stone-900 shadow-sm' : 'text-stone-600'
                }`}
              >
                Tambah Stok
              </button>
              <button
                type="button"
                onClick={() => setMode('SET')}
                className={`min-h-[38px] rounded-lg text-xs font-semibold ${
                  mode === 'SET' ? 'bg-white text-stone-900 shadow-sm' : 'text-stone-600'
                }`}
              >
                Opname (Set Fisik)
              </button>
            </div>
            <div>
              <label htmlFor="op-qty" className="block text-xs font-semibold text-stone-600">
                Jumlah ({target.unitLabel})
              </label>
              <input
                id="op-qty"
                type="number"
                min={0}
                value={qty}
                onChange={(e) => setQty(e.target.value)}
                className="mt-1.5 min-h-[44px] w-full rounded-xl border border-stone-200 px-3 font-mono text-sm tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="op-note" className="block text-xs font-semibold text-stone-600">
                Catatan
              </label>
              <input
                id="op-note"
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder={
                  mode === 'ADD' ? 'Contoh: Kukusan batch siang' : 'Contoh: Hitung ulang malam'
                }
                className="mt-1.5 min-h-[44px] w-full rounded-xl border border-stone-200 px-3 text-sm"
              />
            </div>
            <button
              type="button"
              onClick={handleSaveProductStock}
              className="btn-lacquer flex min-h-[46px] w-full items-center justify-center rounded-xl text-sm font-bold"
            >
              Simpan Perubahan Stok
            </button>
          </div>
        </Modal>
      ) : null}

      {/* Modal: Raw Material Add/Edit */}
      {editingMat ? (
        <Modal
          title={isNewMat ? 'Tambah Bahan Baku' : `Edit Bahan: ${editingMat.name}`}
          onClose={() => setEditingMat(null)}
          maxWidthClass="max-w-md"
        >
          <div className="space-y-3.5">
            <div>
              <label htmlFor="rm-name" className="block text-xs font-semibold text-stone-600">
                Nama Bahan
              </label>
              <input
                id="rm-name"
                type="text"
                value={matName}
                onChange={(e) => setMatName(e.target.value)}
                placeholder="Contoh: Daging Ayam Giling"
                className="mt-1 min-h-[42px] w-full rounded-xl border border-stone-200 px-3 text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="rm-unit" className="block text-xs font-semibold text-stone-600">
                  Satuan
                </label>
                <input
                  id="rm-unit"
                  type="text"
                  value={matUnit}
                  onChange={(e) => setMatUnit(e.target.value)}
                  placeholder="gram / lembar / ml"
                  className="mt-1 min-h-[42px] w-full rounded-xl border border-stone-200 px-3 text-sm"
                />
              </div>
              <div>
                <label htmlFor="rm-stock" className="block text-xs font-semibold text-stone-600">
                  Stok Awal / Saat Ini
                </label>
                <input
                  id="rm-stock"
                  type="number"
                  min={0}
                  value={matStock}
                  onChange={(e) => setMatStock(e.target.value)}
                  className="mt-1 min-h-[42px] w-full rounded-xl border border-stone-200 px-3 font-mono text-sm tabular-nums"
                />
              </div>
              <div>
                <label htmlFor="rm-low" className="block text-xs font-semibold text-stone-600">
                  Batas Menipis
                </label>
                <input
                  id="rm-low"
                  type="number"
                  min={0}
                  value={matLow}
                  onChange={(e) => setMatLow(e.target.value)}
                  className="mt-1 min-h-[42px] w-full rounded-xl border border-stone-200 px-3 font-mono text-sm tabular-nums"
                />
              </div>
              <div>
                <label htmlFor="rm-cost" className="block text-xs font-semibold text-stone-600">
                  Modal / Unit (Rp)
                </label>
                <input
                  id="rm-cost"
                  type="number"
                  min={0}
                  value={matCost}
                  onChange={(e) => setMatCost(e.target.value)}
                  className="mt-1 min-h-[42px] w-full rounded-xl border border-stone-200 px-3 font-mono text-sm tabular-nums"
                />
              </div>
            </div>
            <div>
              <label htmlFor="rm-sup" className="block text-xs font-semibold text-stone-600">
                Supplier Utama
              </label>
              <input
                id="rm-sup"
                type="text"
                value={matSupplier}
                onChange={(e) => setMatSupplier(e.target.value)}
                placeholder="Nama toko / pemasok"
                className="mt-1 min-h-[42px] w-full rounded-xl border border-stone-200 px-3 text-sm"
              />
            </div>
            <div className="flex items-center gap-2 pt-2">
              {!isNewMat ? (
                <button
                  type="button"
                  onClick={() => {
                    onDeleteRawMaterial(editingMat.id);
                    onNotify(`${editingMat.name} dihapus.`);
                    setEditingMat(null);
                  }}
                  className="min-h-[44px] rounded-xl border border-rose-200 bg-white px-4 text-xs font-semibold text-rose-800 hover:bg-rose-50"
                >
                  Hapus
                </button>
              ) : null}
              <button
                type="button"
                onClick={handleSaveMaterial}
                className="btn-lacquer min-h-[44px] flex-1 rounded-xl text-sm font-bold"
              >
                Simpan Bahan
              </button>
            </div>
          </div>
        </Modal>
      ) : null}

      {/* Modal: Raw Material Opname */}
      {opnameMat ? (
        <Modal
          title={`Opname: ${opnameMat.name}`}
          subtitle={`Sisa saat ini: ${opnameMat.stockQty.toLocaleString('id-ID')} ${opnameMat.unit}`}
          onClose={() => setOpnameMat(null)}
          maxWidthClass="max-w-sm"
        >
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-1 rounded-xl bg-stone-100 p-1">
              <button
                type="button"
                onClick={() => setOpMatMode('SET')}
                className={`min-h-[38px] rounded-lg text-xs font-semibold ${
                  opMatMode === 'SET' ? 'bg-white text-stone-900 shadow-sm' : 'text-stone-600'
                }`}
              >
                Set Fisik
              </button>
              <button
                type="button"
                onClick={() => setOpMatMode('ADD')}
                className={`min-h-[38px] rounded-lg text-xs font-semibold ${
                  opMatMode === 'ADD' ? 'bg-white text-stone-900 shadow-sm' : 'text-stone-600'
                }`}
              >
                Tambah Stok
              </button>
            </div>
            <div>
              <label htmlFor="opm-qty" className="block text-xs font-semibold text-stone-600">
                Jumlah ({opnameMat.unit})
              </label>
              <input
                id="opm-qty"
                type="number"
                min={0}
                value={opMatQty}
                onChange={(e) => setOpMatQty(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-stone-200 px-3 font-mono text-sm tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="opm-note" className="block text-xs font-semibold text-stone-600">
                Catatan
              </label>
              <input
                id="opm-note"
                type="text"
                value={opMatNotes}
                onChange={(e) => setOpMatNotes(e.target.value)}
                placeholder="Contoh: Timbang ulang akhir hari"
                className="mt-1 min-h-[44px] w-full rounded-xl border border-stone-200 px-3 text-sm"
              />
            </div>
            <button
              type="button"
              onClick={() => {
                onAdjustRawMaterial(opnameMat.id, opMatMode, Number(opMatQty) || 0, opMatNotes);
                onNotify(`Stok ${opnameMat.name} diperbarui.`, 'success');
                setOpnameMat(null);
              }}
              className="btn-lacquer min-h-[46px] w-full rounded-xl text-sm font-bold"
            >
              Simpan Opname
            </button>
          </div>
        </Modal>
      ) : null}

      {/* Modal: Supplier Purchase */}
      {buyMat ? (
        <Modal
          title={`Beli Bahan: ${buyMat.name}`}
          subtitle={`Stok saat ini: ${buyMat.stockQty.toLocaleString('id-ID')} ${buyMat.unit}`}
          onClose={() => setBuyMat(null)}
          maxWidthClass="max-w-sm"
        >
          <div className="space-y-3.5">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="buy-qty" className="block text-xs font-semibold text-stone-600">
                  Jumlah Beli ({buyMat.unit})
                </label>
                <input
                  id="buy-qty"
                  type="number"
                  min={1}
                  value={buyQty}
                  onChange={(e) => setBuyQty(e.target.value)}
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-stone-200 px-3 font-mono text-sm tabular-nums"
                />
              </div>
              <div>
                <label htmlFor="buy-cost" className="block text-xs font-semibold text-stone-600">
                  Total Harga (Rp)
                </label>
                <input
                  id="buy-cost"
                  type="number"
                  min={0}
                  value={buyTotalCost}
                  onChange={(e) => setBuyTotalCost(e.target.value)}
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-stone-200 px-3 font-mono text-sm tabular-nums"
                />
              </div>
            </div>
            {(Number(buyQty) || 0) > 0 && (Number(buyTotalCost) || 0) > 0 ? (
              <div className="rounded-xl bg-stone-100 px-3.5 py-2 text-xs text-stone-700 tabular-nums">
                Harga satuan baru:{' '}
                <strong className="font-mono text-stone-900">
                  {rp(Math.round((Number(buyTotalCost) || 0) / (Number(buyQty) || 1)))} /{' '}
                  {buyMat.unit}
                </strong>
              </div>
            ) : null}
            <div>
              <label htmlFor="buy-sup" className="block text-xs font-semibold text-stone-600">
                Nama Supplier
              </label>
              <input
                id="buy-sup"
                type="text"
                value={buySupplier}
                onChange={(e) => setBuySupplier(e.target.value)}
                placeholder="Contoh: Poultry Pasar Induk"
                className="mt-1 min-h-[42px] w-full rounded-xl border border-stone-200 px-3 text-sm"
              />
            </div>
            <div>
              <label htmlFor="buy-note" className="block text-xs font-semibold text-stone-600">
                Catatan (opsional)
              </label>
              <input
                id="buy-note"
                type="text"
                value={buyNotes}
                onChange={(e) => setBuyNotes(e.target.value)}
                placeholder="Nomor nota / keterangan"
                className="mt-1 min-h-[42px] w-full rounded-xl border border-stone-200 px-3 text-sm"
              />
            </div>
            <label className="flex items-start gap-2.5 rounded-xl border border-stone-200 bg-stone-50/70 p-3 text-xs text-stone-700">
              <input
                type="checkbox"
                disabled={!openShift}
                checked={buyFromDrawer && Boolean(openShift)}
                onChange={(e) => setBuyFromDrawer(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-rose-800"
              />
              <span>
                <strong>Potong dari Kas Laci shift aktif</strong>
                <span className="mt-0.5 block text-[11px] text-stone-500">
                  {openShift
                    ? 'Otomatis tercatat sebagai kas keluar laci.'
                    : 'Shift belum dibuka — tidak bisa memotong laci.'}
                </span>
              </span>
            </label>
            <button
              type="button"
              onClick={handleSavePurchase}
              className="flex min-h-[46px] w-full items-center justify-center rounded-xl bg-teal-800 text-sm font-bold text-white hover:bg-teal-900"
            >
              Simpan Pembelian Supplier
            </button>
          </div>
        </Modal>
      ) : null}

      {/* Modal: Recipe Editor */}
      {editingRecipeProd ? (
        <Modal
          title={`Resep: ${editingRecipeProd.name}`}
          subtitle="Tentukan hasil porsi per batch dan takaran bahan bakunya"
          onClose={() => setEditingRecipeProd(null)}
          maxWidthClass="max-w-md"
        >
          <div className="space-y-4">
            <div>
              <label htmlFor="rec-yield" className="block text-xs font-semibold text-stone-600">
                Hasil per 1 Batch ({editingRecipeProd.unitLabel})
              </label>
              <input
                id="rec-yield"
                type="number"
                min={1}
                value={recYield}
                onChange={(e) => setRecYield(e.target.value)}
                className="mt-1 min-h-[42px] w-full rounded-xl border border-stone-200 px-3 font-mono text-sm tabular-nums"
              />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-stone-700">Takaran Bahan Baku</span>
                <button
                  type="button"
                  onClick={() => {
                    if (rawMaterials.length === 0) return;
                    setRecItems((prev) => [
                      ...prev,
                      {materialId: rawMaterials[0].id, qty: 100},
                    ]);
                  }}
                  className="text-xs font-semibold text-rose-800 hover:underline"
                >
                  + Tambah Bahan
                </button>
              </div>
              {recItems.map((item, idx) => {
                const mat = rawMaterials.find((r) => r.id === item.materialId);
                return (
                  <div key={idx} className="flex items-center gap-2">
                    <select
                      value={item.materialId}
                      onChange={(e) =>
                        setRecItems((prev) =>
                          prev.map((it, i) =>
                            i === idx ? {...it, materialId: e.target.value} : it,
                          ),
                        )
                      }
                      className="min-h-[38px] flex-1 rounded-xl border border-stone-200 bg-white px-2.5 text-xs"
                    >
                      {rawMaterials.map((rm) => (
                        <option key={rm.id} value={rm.id}>
                          {rm.name} ({rm.unit})
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      min={1}
                      value={item.qty}
                      onChange={(e) =>
                        setRecItems((prev) =>
                          prev.map((it, i) =>
                            i === idx ? {...it, qty: Math.max(0, Number(e.target.value) || 0)} : it,
                          ),
                        )
                      }
                      placeholder={mat?.unit || 'qty'}
                      className="min-h-[38px] w-24 rounded-xl border border-stone-200 px-2.5 font-mono text-xs tabular-nums"
                    />
                    <button
                      type="button"
                      onClick={() => setRecItems((prev) => prev.filter((_, i) => i !== idx))}
                      className="flex h-9 w-9 items-center justify-center rounded-xl text-stone-400 hover:bg-rose-50 hover:text-rose-800"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>

            <button
              type="button"
              onClick={handleSaveRecipeModal}
              className="btn-lacquer min-h-[46px] w-full rounded-xl text-sm font-bold"
            >
              Simpan Resep
            </button>
          </div>
        </Modal>
      ) : null}

      {/* Modal: Record Production Batch */}
      {produceProd ? (
        (() => {
          const rec = recipes.find((r) => r.productId === produceProd.id);
          const batches = Math.max(1, Math.round(Number(produceBatches) || 1));
          const stats = calcRecipeMetrics(rec);
          return (
            <Modal
              title={`Produksi: ${produceProd.name}`}
              subtitle={rec ? `1 batch = ${rec.yieldQty} ${produceProd.unitLabel}` : ''}
              onClose={() => setProduceProd(null)}
              maxWidthClass="max-w-sm"
            >
              <div className="space-y-4">
                <div>
                  <label htmlFor="prod-batch" className="block text-xs font-semibold text-stone-600">
                    Jumlah Batch (Maks. {stats.maxBatches})
                  </label>
                  <input
                    id="prod-batch"
                    type="number"
                    min={1}
                    max={Math.max(1, stats.maxBatches)}
                    value={produceBatches}
                    onChange={(e) => setProduceBatches(e.target.value)}
                    className="mt-1 min-h-[46px] w-full rounded-xl border border-stone-200 px-3 font-mono text-base font-bold tabular-nums"
                  />
                </div>
                {rec ? (
                  <div className="space-y-1.5 rounded-xl border border-stone-200 bg-stone-50/70 p-3.5 text-xs">
                    <div className="font-semibold text-stone-800 tabular-nums">
                      Hasil: +{rec.yieldQty * batches} {produceProd.unitLabel} · Estimasi biaya{' '}
                      {rp(stats.batchCost * batches)}
                    </div>
                    <div className="border-t border-dashed border-stone-200 pt-2 text-stone-600">
                      Bahan terpotong:
                      <ul className="mt-1 space-y-0.5 tabular-nums">
                        {rec.items.map((it) => {
                          const mat = rawMaterials.find((r) => r.id === it.materialId);
                          return (
                            <li key={it.materialId} className="flex justify-between">
                              <span>{mat?.name || 'Bahan'}</span>
                              <span className="font-mono font-semibold text-rose-800">
                                -{(it.qty * batches).toLocaleString('id-ID')} {mat?.unit || ''}
                              </span>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  </div>
                ) : null}
                <button
                  type="button"
                  onClick={handleConfirmProduction}
                  className="btn-lacquer min-h-[46px] w-full rounded-xl text-sm font-bold"
                >
                  Konfirmasi Produksi
                </button>
              </div>
            </Modal>
          );
        })()
      ) : null}
    </div>
  );
};
