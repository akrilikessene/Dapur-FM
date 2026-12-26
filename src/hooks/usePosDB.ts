import {useCallback, useEffect, useState} from 'react';
import {createDefaultDatabase} from '../data/defaultData';
import type {
  CartItem,
  CashMovementType,
  Category,
  DiscountType,
  Member,
  OrderType,
  PaymentMethod,
  PosDatabase,
  Product,
  ProductRecipe,
  RawMaterial,
  ShiftRecord,
  StoreSettings,
  TransactionRecord,
  UserAccount,
  UserRole,
} from '../types/pos';
import {calcShiftSummary, getCartTotals, todayStr, uid} from '../utils/format';

const STORAGE_KEY = 'dapur_fm_pos_v2';

function loadDatabase(): PosDatabase {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PosDatabase>;
      if (parsed && Array.isArray(parsed.products) && parsed.settings && Array.isArray(parsed.users)) {
        const def = createDefaultDatabase();
        const savedBanners = parsed.settings.banners;
        const normalizedBanners =
          Array.isArray(savedBanners) && savedBanners.length > 0
            ? def.settings.banners.map((fallback, idx) => ({
                ...fallback,
                ...(savedBanners[idx] || {}),
              }))
            : def.settings.banners;
        return {
          ...def,
          ...parsed,
          settings: {...def.settings, ...parsed.settings, banners: normalizedBanners},
          categories: Array.isArray(parsed.categories) ? parsed.categories : def.categories,
          shifts: Array.isArray(parsed.shifts) ? parsed.shifts : [],
          cashMovements: Array.isArray(parsed.cashMovements) ? parsed.cashMovements : [],
          transactions: Array.isArray(parsed.transactions) ? parsed.transactions : [],
          stockMovements: Array.isArray(parsed.stockMovements) ? parsed.stockMovements : [],
          auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : [],
          rawMaterials: Array.isArray(parsed.rawMaterials) ? parsed.rawMaterials : def.rawMaterials,
          supplierPurchases: Array.isArray(parsed.supplierPurchases) ? parsed.supplierPurchases : [],
          recipes: Array.isArray(parsed.recipes) ? parsed.recipes : def.recipes,
          productionLogs: Array.isArray(parsed.productionLogs) ? parsed.productionLogs : [],
          members: Array.isArray(parsed.members) ? parsed.members : def.members,
        };
      }
    }
  } catch {
    // Fallback to clean seed database if corrupted.
  }
  return createDefaultDatabase();
}

export function usePosDB(onNotify: (msg: string, tone?: 'default' | 'error' | 'success') => void) {
  const [db, setDb] = useState<PosDatabase>(() => loadDatabase());

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
    } catch {
      onNotify(
        'Penyimpanan lokal hampir penuh. Kurangi ukuran foto menu atau unduh backup JSON.',
        'error',
      );
    }
  }, [db, onNotify]);

  const openShift = db.shifts.find((s) => s.status === 'OPEN') || null;

  const appendAudit = (prev: PosDatabase, userName: string, action: string, detail: string) => [
    {
      id: uid('log'),
      userName,
      action,
      detail,
      createdAt: new Date().toISOString(),
    },
    ...prev.auditLogs,
  ];

  const openNewShift = useCallback((user: UserAccount, openingCash: number) => {
    const cleanCash = Math.max(0, Math.round(openingCash) || 0);
    const now = new Date().toISOString();
    const newShift: ShiftRecord = {
      id: uid('sh'),
      userId: user.id,
      cashierName: user.name,
      openedAt: now,
      closedAt: null,
      openingCash: cleanCash,
      expectedCash: cleanCash,
      actualCash: 0,
      difference: 0,
      totalSales: 0,
      cashSales: 0,
      qrisSales: 0,
      transferSales: 0,
      cashRefunds: 0,
      trxCount: 0,
      status: 'OPEN',
    };
    setDb((prev) => ({
      ...prev,
      shifts: [newShift, ...prev.shifts],
      auditLogs: appendAudit(
        prev,
        user.name,
        'BUKA_SHIFT',
        `Saldo awal laci Rp ${cleanCash.toLocaleString('id-ID')}`,
      ),
    }));
    return newShift;
  }, []);

  const recordCashMovement = useCallback(
    (user: UserAccount, type: CashMovementType, amount: number, reason: string) => {
      const cleanAmt = Math.max(0, Math.round(amount) || 0);
      if (cleanAmt <= 0 || !reason.trim()) return false;
      setDb((prev) => {
        const currentShift = prev.shifts.find((s) => s.status === 'OPEN');
        if (!currentShift) return prev;
        return {
          ...prev,
          cashMovements: [
            {
              id: uid('cm'),
              shiftId: currentShift.id,
              type,
              amount: cleanAmt,
              reason: reason.trim(),
              userName: user.name,
              createdAt: new Date().toISOString(),
            },
            ...prev.cashMovements,
          ],
          auditLogs: appendAudit(
            prev,
            user.name,
            type === 'IN' ? 'KAS_MASUK' : 'KAS_KELUAR',
            `Rp ${cleanAmt.toLocaleString('id-ID')} — ${reason.trim()}`,
          ),
        };
      });
      return true;
    },
    [],
  );

  const closeActiveShift = useCallback(
    (user: UserAccount, actualCash: number): {shift: ShiftRecord; summary: ReturnType<typeof calcShiftSummary>} | null => {
      let result: {shift: ShiftRecord; summary: ReturnType<typeof calcShiftSummary>} | null = null;
      const cleanActual = Math.max(0, Math.round(actualCash) || 0);

      setDb((prev) => {
        const active = prev.shifts.find((s) => s.status === 'OPEN');
        if (!active) return prev;
        const summary = calcShiftSummary(active, prev.transactions, prev.cashMovements);
        const closedAt = new Date().toISOString();
        const updatedShift: ShiftRecord = {
          ...active,
          closedAt,
          expectedCash: summary.expectedCash,
          actualCash: cleanActual,
          difference: cleanActual - summary.expectedCash,
          totalSales: summary.totalSales,
          cashSales: summary.cashSales,
          qrisSales: summary.qrisSales,
          transferSales: summary.transferSales,
          cashRefunds: summary.cashRefunds,
          trxCount: summary.trxCount,
          status: 'CLOSED',
        };
        result = {shift: updatedShift, summary};

        return {
          ...prev,
          shifts: prev.shifts.map((s) => (s.id === active.id ? updatedShift : s)),
          auditLogs: appendAudit(
            prev,
            user.name,
            'TUTUP_SHIFT',
            `Omzet Rp ${summary.totalSales.toLocaleString('id-ID')} · Selisih Rp ${updatedShift.difference.toLocaleString('id-ID')}`,
          ),
        };
      });

      return result;
    },
    [],
  );

  const createTransaction = useCallback(
    (params: {
      user: UserAccount;
      cart: CartItem[];
      orderType: OrderType;
      discountType: DiscountType;
      discountValue: number;
      paymentMethod: PaymentMethod;
      cashReceived: number;
      memberId?: string | null;
      redeemPoints?: number;
    }): TransactionRecord | null => {
      let created: TransactionRecord | null = null;
      setDb((prev) => {
        const active = prev.shifts.find((s) => s.status === 'OPEN');
        if (!active || params.cart.length === 0) return prev;

        const {subtotal, discountAmount, total: totalAfterDiscount} = getCartTotals(
          params.cart,
          params.discountType,
          params.discountValue,
        );

        const member = params.memberId
          ? prev.members.find((m) => m.id === params.memberId) || null
          : null;
        const pointValue = Math.max(0, Number(prev.settings.memberPointValue) || 0);
        const earnPer = Math.max(0, Number(prev.settings.memberEarnPerAmount) || 0);
        const requestedRedeem = Math.max(0, Math.floor(Number(params.redeemPoints) || 0));
        const maxRedeemByBill =
          pointValue > 0 ? Math.ceil(totalAfterDiscount / pointValue) : 0;
        const pointsRedeemed =
          member && pointValue > 0
            ? Math.min(member.points, requestedRedeem, maxRedeemByBill)
            : 0;
        const pointsDiscountAmount = Math.min(
          totalAfterDiscount,
          pointsRedeemed * pointValue,
        );
        const total = Math.max(0, totalAfterDiscount - pointsDiscountAmount);
        const pointsEarned = member && earnPer > 0 ? Math.floor(total / earnPer) : 0;

        const paidCash =
          params.paymentMethod === 'CASH' ? Math.round(params.cashReceived) || 0 : total;
        if (params.paymentMethod === 'CASH' && paidCash < total) return prev;

        const nowIso = new Date().toISOString();
        const seq = prev.transactions.length + 1;
        const invoiceNo = `DFM-${todayStr().replace(/-/g, '').slice(2)}-${String(seq).padStart(3, '0')}`;
        const qrisFeeAmount =
          params.paymentMethod === 'QRIS'
            ? Math.round((total * Math.max(0, prev.settings.qrisMdrPercent || 0)) / 100)
            : 0;

        const trx: TransactionRecord = {
          id: uid('trx'),
          invoiceNo,
          shiftId: active.id,
          userId: params.user.id,
          cashierName: params.user.name,
          orderType: params.orderType,
          subtotal,
          discountType: params.discountType,
          discountValue: params.discountValue,
          discountAmount,
          total,
          paymentMethod: params.paymentMethod,
          cashReceived: paidCash,
          changeAmount: params.paymentMethod === 'CASH' ? paidCash - total : 0,
          qrisFeeAmount,
          status: 'PAID',
          voidReason: '',
          memberId: member?.id,
          memberName: member?.name,
          pointsEarned: member ? pointsEarned : undefined,
          pointsRedeemed: member && pointsRedeemed > 0 ? pointsRedeemed : undefined,
          pointsDiscountAmount:
            member && pointsDiscountAmount > 0 ? pointsDiscountAmount : undefined,
          createdAt: nowIso,
          items: params.cart.map((c) => ({...c})),
        };
        created = trx;

        // Deduct base stock or bundle components atomically.
        const updatedProducts = prev.products.map((p) => ({...p}));
        const newMovements = [...prev.stockMovements];

        for (const item of trx.items) {
          const prod = updatedProducts.find((p) => p.id === item.productId);
          if (!prod) continue;
          if (!prod.isBundle) {
            const deduct = item.qty * (item.stockMultiplier || 1);
            prod.stockQty = Math.max(0, prod.stockQty - deduct);
            newMovements.unshift({
              id: uid('sm'),
              productId: prod.id,
              productName: prod.name,
              type: 'SALE',
              qtyChange: -deduct,
              notes: `${invoiceNo} (${item.variantName})`,
              userName: params.user.name,
              createdAt: nowIso,
            });
          } else if (prod.bundleComponents) {
            for (const comp of prod.bundleComponents) {
              const bp = updatedProducts.find((p) => p.id === comp.productId);
              if (!bp) continue;
              const deduct = item.qty * comp.qty;
              bp.stockQty = Math.max(0, bp.stockQty - deduct);
              newMovements.unshift({
                id: uid('sm'),
                productId: bp.id,
                productName: bp.name,
                type: 'SALE',
                qtyChange: -deduct,
                notes: `${invoiceNo} (${prod.name})`,
                userName: params.user.name,
                createdAt: nowIso,
              });
            }
          }
        }

        const nextMembers = member
          ? prev.members.map((m) =>
              m.id === member.id
                ? {
                    ...m,
                    points: Math.max(0, m.points - pointsRedeemed + pointsEarned),
                    totalSpent: m.totalSpent + total,
                    visitCount: m.visitCount + 1,
                  }
                : m,
            )
          : prev.members;

        return {
          ...prev,
          products: updatedProducts,
          transactions: [trx, ...prev.transactions],
          stockMovements: newMovements,
          members: nextMembers,
        };
      });
      return created;
    },
    [],
  );

  const voidTransaction = useCallback((user: UserAccount, trxId: string, reason: string) => {
    const cleanReason = reason.trim();
    if (!cleanReason) return false;

    setDb((prev) => {
      const target = prev.transactions.find((t) => t.id === trxId);
      if (!target || target.status === 'VOID') return prev;
      const nowIso = new Date().toISOString();

      const updatedProducts = prev.products.map((p) => ({...p}));
      const newMovements = [...prev.stockMovements];

      for (const item of target.items) {
        const prod = updatedProducts.find((p) => p.id === item.productId);
        if (!prod) continue;
        if (!prod.isBundle) {
          const ret = item.qty * (item.stockMultiplier || 1);
          prod.stockQty += ret;
          newMovements.unshift({
            id: uid('sm'),
            productId: prod.id,
            productName: prod.name,
            type: 'VOID_RETURN',
            qtyChange: ret,
            notes: `Void ${target.invoiceNo}`,
            userName: user.name,
            createdAt: nowIso,
          });
        } else if (prod.bundleComponents) {
          for (const comp of prod.bundleComponents) {
            const bp = updatedProducts.find((p) => p.id === comp.productId);
            if (!bp) continue;
            const ret = item.qty * comp.qty;
            bp.stockQty += ret;
            newMovements.unshift({
              id: uid('sm'),
              productId: bp.id,
              productName: bp.name,
              type: 'VOID_RETURN',
              qtyChange: ret,
              notes: `Void ${target.invoiceNo}`,
              userName: user.name,
              createdAt: nowIso,
            });
          }
        }
      }

      const nextMembers = target.memberId
        ? prev.members.map((m) =>
            m.id === target.memberId
              ? {
                  ...m,
                  points: Math.max(
                    0,
                    m.points - (target.pointsEarned || 0) + (target.pointsRedeemed || 0),
                  ),
                  totalSpent: Math.max(0, m.totalSpent - target.total),
                  visitCount: Math.max(0, m.visitCount - 1),
                }
              : m,
          )
        : prev.members;

      return {
        ...prev,
        products: updatedProducts,
        stockMovements: newMovements,
        members: nextMembers,
        transactions: prev.transactions.map((t) =>
          t.id === trxId
            ? {
                ...t,
                status: 'VOID',
                voidReason: cleanReason,
                voidedAt: nowIso,
                voidedBy: user.name,
              }
            : t,
        ),
        auditLogs: appendAudit(
          prev,
          user.name,
          'VOID_TRANSAKSI',
          `${target.invoiceNo} (Rp ${target.total.toLocaleString('id-ID')}) — ${cleanReason}`,
        ),
      };
    });

    return true;
  }, []);

  const toggleProductAvailable = useCallback((user: UserAccount, productId: string) => {
    setDb((prev) => {
      const target = prev.products.find((p) => p.id === productId);
      if (!target) return prev;
      const nextState = !target.isAvailable;
      return {
        ...prev,
        products: prev.products.map((p) =>
          p.id === productId ? {...p, isAvailable: nextState} : p,
        ),
        auditLogs: appendAudit(
          prev,
          user.name,
          'UBAH_STATUS_MENU',
          `${target.name} → ${nextState ? 'Tersedia' : 'Habis'}`,
        ),
      };
    });
  }, []);

  const saveProduct = useCallback((user: UserAccount, product: Product, isEdit: boolean) => {
    setDb((prev) => ({
      ...prev,
      products: isEdit
        ? prev.products.map((p) => (p.id === product.id ? product : p))
        : [...prev.products, product],
      auditLogs: appendAudit(
        prev,
        user.name,
        isEdit ? 'EDIT_MENU' : 'TAMBAH_MENU',
        `${product.name} (${product.variants.length} varian)`,
      ),
    }));
  }, []);

  const deleteProduct = useCallback((user: UserAccount, productId: string) => {
    setDb((prev) => {
      const target = prev.products.find((p) => p.id === productId);
      if (!target) return prev;
      return {
        ...prev,
        products: prev.products.filter((p) => p.id !== productId),
        auditLogs: appendAudit(prev, user.name, 'HAPUS_MENU', `Hapus menu ${target.name}`),
      };
    });
  }, []);

  const addCategory = useCallback((user: UserAccount, name: string) => {
    const clean = name.trim();
    if (!clean) return;
    setDb((prev) => {
      const cat: Category = {
        id: uid('cat'),
        name: clean,
        sortOrder: prev.categories.length + 1,
      };
      return {
        ...prev,
        categories: [...prev.categories, cat],
        auditLogs: appendAudit(prev, user.name, 'TAMBAH_KATEGORI', clean),
      };
    });
  }, []);

  const deleteCategory = useCallback((user: UserAccount, categoryId: string) => {
    setDb((prev) => {
      const used = prev.products.some((p) => p.categoryId === categoryId);
      if (used) return prev;
      const cat = prev.categories.find((c) => c.id === categoryId);
      return {
        ...prev,
        categories: prev.categories.filter((c) => c.id !== categoryId),
        auditLogs: appendAudit(
          prev,
          user.name,
          'HAPUS_KATEGORI',
          cat ? cat.name : categoryId,
        ),
      };
    });
  }, []);

  const adjustStock = useCallback(
    (
      user: UserAccount,
      productId: string,
      mode: 'ADD' | 'SET',
      qty: number,
      notes: string,
    ) => {
      const cleanQty = Math.max(0, Math.round(qty) || 0);
      setDb((prev) => {
        const target = prev.products.find((p) => p.id === productId);
        if (!target || target.isBundle) return prev;
        const previousQty = target.stockQty;
        const nextQty = mode === 'ADD' ? previousQty + cleanQty : cleanQty;
        const diff = nextQty - previousQty;
        const cleanNote = notes.trim() || (mode === 'ADD' ? 'Restock produksi' : 'Stok opname');
        return {
          ...prev,
          products: prev.products.map((p) =>
            p.id === productId ? {...p, stockQty: nextQty} : p,
          ),
          stockMovements: [
            {
              id: uid('sm'),
              productId: target.id,
              productName: target.name,
              type: mode === 'ADD' ? 'RESTOCK' : 'OPNAME',
              qtyChange: diff,
              notes: cleanNote,
              userName: user.name,
              createdAt: new Date().toISOString(),
            },
            ...prev.stockMovements,
          ],
          auditLogs: appendAudit(
            prev,
            user.name,
            mode === 'ADD' ? 'RESTOCK' : 'STOK_OPNAME',
            `${target.name}: ${previousQty} → ${nextQty} (${cleanNote})`,
          ),
        };
      });
    },
    [],
  );

  const updateSettings = useCallback((user: UserAccount, next: Partial<StoreSettings>) => {
    setDb((prev) => ({
      ...prev,
      settings: {...prev.settings, ...next},
      auditLogs: appendAudit(prev, user.name, 'UBAH_PENGATURAN', 'Memperbarui profil toko & struk'),
    }));
  }, []);

  const markBackupDone = useCallback(() => {
    setDb((prev) => ({
      ...prev,
      settings: {...prev.settings, lastBackupAt: new Date().toISOString()},
    }));
  }, []);

  const addUserAccount = useCallback(
    (actor: UserAccount, name: string, pin: string, role: UserRole) => {
      setDb((prev) => ({
        ...prev,
        users: [
          ...prev.users,
          {id: uid('u'), name: name.trim(), pin, role, isActive: true},
        ],
        auditLogs: appendAudit(prev, actor.name, 'TAMBAH_USER', `${name.trim()} (${role})`),
      }));
    },
    [],
  );

  const updateUserPin = useCallback((actor: UserAccount, userId: string, newPin: string) => {
    setDb((prev) => {
      const target = prev.users.find((u) => u.id === userId);
      if (!target) return prev;
      return {
        ...prev,
        users: prev.users.map((u) => (u.id === userId ? {...u, pin: newPin} : u)),
        auditLogs: appendAudit(prev, actor.name, 'UBAH_PIN', `PIN ${target.name} diperbarui`),
      };
    });
  }, []);

  const toggleUserActive = useCallback((actor: UserAccount, userId: string) => {
    setDb((prev) => {
      const target = prev.users.find((u) => u.id === userId);
      if (!target) return prev;
      return {
        ...prev,
        users: prev.users.map((u) =>
          u.id === userId ? {...u, isActive: !u.isActive} : u,
        ),
        auditLogs: appendAudit(
          prev,
          actor.name,
          'STATUS_USER',
          `${target.name} → ${!target.isActive ? 'Aktif' : 'Nonaktif'}`,
        ),
      };
    });
  }, []);

  const saveRawMaterial = useCallback(
    (user: UserAccount, mat: RawMaterial, isEdit: boolean) => {
      setDb((prev) => ({
        ...prev,
        rawMaterials: isEdit
          ? prev.rawMaterials.map((r) => (r.id === mat.id ? mat : r))
          : [...prev.rawMaterials, mat],
        auditLogs: appendAudit(
          prev,
          user.name,
          isEdit ? 'EDIT_BAHAN' : 'TAMBAH_BAHAN',
          `${mat.name} (${mat.stockQty} ${mat.unit})`,
        ),
      }));
    },
    [],
  );

  const deleteRawMaterial = useCallback((user: UserAccount, materialId: string) => {
    setDb((prev) => {
      const target = prev.rawMaterials.find((r) => r.id === materialId);
      if (!target) return prev;
      return {
        ...prev,
        rawMaterials: prev.rawMaterials.filter((r) => r.id !== materialId),
        recipes: prev.recipes.map((rec) => ({
          ...rec,
          items: rec.items.filter((it) => it.materialId !== materialId),
        })),
        auditLogs: appendAudit(prev, user.name, 'HAPUS_BAHAN', `Hapus bahan ${target.name}`),
      };
    });
  }, []);

  const adjustRawMaterial = useCallback(
    (
      user: UserAccount,
      materialId: string,
      mode: 'ADD' | 'SET',
      qty: number,
      notes: string,
    ) => {
      const cleanQty = Math.max(0, Math.round(qty) || 0);
      setDb((prev) => {
        const target = prev.rawMaterials.find((r) => r.id === materialId);
        if (!target) return prev;
        const nextQty = mode === 'ADD' ? target.stockQty + cleanQty : cleanQty;
        const cleanNote = notes.trim() || (mode === 'ADD' ? 'Penambahan bahan' : 'Opname bahan');
        return {
          ...prev,
          rawMaterials: prev.rawMaterials.map((r) =>
            r.id === materialId ? {...r, stockQty: nextQty} : r,
          ),
          auditLogs: appendAudit(
            prev,
            user.name,
            'OPNAME_BAHAN',
            `${target.name}: ${target.stockQty} → ${nextQty} ${target.unit} (${cleanNote})`,
          ),
        };
      });
    },
    [],
  );

  const recordSupplierPurchase = useCallback(
    (
      user: UserAccount,
      params: {
        materialId: string;
        qty: number;
        totalCost: number;
        supplierName: string;
        paidFromDrawer: boolean;
        notes: string;
      },
    ): {ok: boolean; error?: string} => {
      const cleanQty = Math.max(0, Number(params.qty) || 0);
      const cleanTotal = Math.max(0, Math.round(params.totalCost) || 0);
      if (cleanQty <= 0) return {ok: false, error: 'Jumlah pembelian harus lebih dari 0.'};
      if (cleanTotal <= 0) return {ok: false, error: 'Total biaya pembelian wajib diisi.'};

      let result: {ok: boolean; error?: string} = {ok: true};
      setDb((prev) => {
        const target = prev.rawMaterials.find((r) => r.id === params.materialId);
        if (!target) {
          result = {ok: false, error: 'Bahan baku tidak ditemukan.'};
          return prev;
        }
        const activeShift = prev.shifts.find((s) => s.status === 'OPEN');
        const deductDrawer = params.paidFromDrawer && Boolean(activeShift);
        const nowIso = new Date().toISOString();
        const unitCost = Math.round((cleanTotal / cleanQty) * 100) / 100;
        const prevValue = Math.max(0, target.stockQty) * Math.max(0, target.costPerUnit);
        const newStock = target.stockQty + cleanQty;
        const weightedCost =
          newStock > 0 ? Math.round(((prevValue + cleanTotal) / newStock) * 100) / 100 : unitCost;
        const supplierLabel = params.supplierName.trim() || target.supplierName || 'Supplier Umum';

        const purchase = {
          id: uid('sup'),
          materialId: target.id,
          materialName: target.name,
          unit: target.unit,
          qty: cleanQty,
          totalCost: cleanTotal,
          unitCost,
          supplierName: supplierLabel,
          paidFromDrawer: deductDrawer,
          notes: params.notes.trim(),
          userName: user.name,
          createdAt: nowIso,
        };

        const nextCashMoves =
          deductDrawer && activeShift
            ? [
                {
                  id: uid('cm'),
                  shiftId: activeShift.id,
                  type: 'OUT' as const,
                  amount: cleanTotal,
                  reason: `Beli ${target.name} (${cleanQty} ${target.unit}) — ${supplierLabel}`,
                  userName: user.name,
                  createdAt: nowIso,
                },
                ...prev.cashMovements,
              ]
            : prev.cashMovements;

        return {
          ...prev,
          rawMaterials: prev.rawMaterials.map((r) =>
            r.id === target.id
              ? {
                  ...r,
                  stockQty: newStock,
                  costPerUnit: weightedCost,
                  supplierName: supplierLabel,
                }
              : r,
          ),
          supplierPurchases: [purchase, ...prev.supplierPurchases],
          cashMovements: nextCashMoves,
          auditLogs: appendAudit(
            prev,
            user.name,
            'BELI_SUPPLIER',
            `${target.name} +${cleanQty} ${target.unit} · Rp ${cleanTotal.toLocaleString('id-ID')} (${supplierLabel})${deductDrawer ? ' [Kas Laci]' : ''}`,
          ),
        };
      });

      return result;
    },
    [],
  );

  const saveRecipe = useCallback((user: UserAccount, recipe: ProductRecipe) => {
    setDb((prev) => {
      const prod = prev.products.find((p) => p.id === recipe.productId);
      const exists = prev.recipes.some((r) => r.productId === recipe.productId);
      return {
        ...prev,
        recipes: exists
          ? prev.recipes.map((r) => (r.productId === recipe.productId ? recipe : r))
          : [...prev.recipes, recipe],
        auditLogs: appendAudit(
          prev,
          user.name,
          'SIMPAN_RESEP',
          `Resep ${prod ? prod.name : recipe.productId} (${recipe.yieldQty} hasil)`,
        ),
      };
    });
  }, []);

  const recordProduction = useCallback(
    (
      user: UserAccount,
      productId: string,
      batches: number,
    ): {ok: boolean; error?: string; producedQty?: number; estimatedCostPerUnit?: number} => {
      const cleanBatches = Math.max(0, Math.round(batches) || 0);
      if (cleanBatches <= 0) return {ok: false, error: 'Jumlah batch minimal 1.'};

      let outcome: {ok: boolean; error?: string; producedQty?: number; estimatedCostPerUnit?: number} = {
        ok: true,
      };

      setDb((prev) => {
        const prod = prev.products.find((p) => p.id === productId);
        const rec = prev.recipes.find((r) => r.productId === productId);
        if (!prod || prod.isBundle) {
          outcome = {ok: false, error: 'Produk tidak valid untuk produksi.'};
          return prev;
        }
        if (!rec || rec.items.length === 0 || rec.yieldQty <= 0) {
          outcome = {ok: false, error: 'Resep belum diatur untuk produk ini.'};
          return prev;
        }

        // Validate raw material availability before atomic deduction.
        for (const item of rec.items) {
          const mat = prev.rawMaterials.find((r) => r.id === item.materialId);
          const need = item.qty * cleanBatches;
          if (!mat) {
            outcome = {ok: false, error: 'Ada bahan baku pada resep yang sudah dihapus.'};
            return prev;
          }
          if (mat.stockQty < need) {
            outcome = {
              ok: false,
              error: `Stok ${mat.name} kurang (butuh ${need} ${mat.unit}, tersedia ${mat.stockQty} ${mat.unit}).`,
            };
            return prev;
          }
        }

        const nowIso = new Date().toISOString();
        const producedQty = rec.yieldQty * cleanBatches;
        let totalCost = 0;

        const nextMaterials = prev.rawMaterials.map((mat) => {
          const recItem = rec.items.find((it) => it.materialId === mat.id);
          if (!recItem) return mat;
          const used = recItem.qty * cleanBatches;
          totalCost += used * (mat.costPerUnit || 0);
          return {...mat, stockQty: Math.max(0, Math.round((mat.stockQty - used) * 100) / 100)};
        });

        const estimatedTotalCost = Math.round(totalCost);
        const estimatedCostPerUnit = producedQty > 0 ? Math.round(estimatedTotalCost / producedQty) : 0;
        outcome = {ok: true, producedQty, estimatedCostPerUnit};

        return {
          ...prev,
          rawMaterials: nextMaterials,
          products: prev.products.map((p) =>
            p.id === prod.id ? {...p, stockQty: p.stockQty + producedQty} : p,
          ),
          stockMovements: [
            {
              id: uid('sm'),
              productId: prod.id,
              productName: prod.name,
              type: 'RESTOCK',
              qtyChange: producedQty,
              notes: `Produksi ${cleanBatches} batch (resep)`,
              userName: user.name,
              createdAt: nowIso,
            },
            ...prev.stockMovements,
          ],
          productionLogs: [
            {
              id: uid('prd'),
              productId: prod.id,
              productName: prod.name,
              batches: cleanBatches,
              producedQty,
              unitLabel: prod.unitLabel,
              estimatedTotalCost,
              estimatedCostPerUnit,
              userName: user.name,
              createdAt: nowIso,
            },
            ...prev.productionLogs,
          ],
          auditLogs: appendAudit(
            prev,
            user.name,
            'PRODUKSI_BATCH',
            `${prod.name} +${producedQty} ${prod.unitLabel} (${cleanBatches} batch · HPP ~Rp ${estimatedCostPerUnit.toLocaleString('id-ID')}/${prod.unitLabel})`,
          ),
        };
      });

      return outcome;
    },
    [],
  );

  const saveMember = useCallback((user: UserAccount, member: Member, isEdit: boolean) => {
    setDb((prev) => ({
      ...prev,
      members: isEdit
        ? prev.members.map((m) => (m.id === member.id ? member : m))
        : [member, ...prev.members],
      auditLogs: appendAudit(
        prev,
        user.name,
        isEdit ? 'EDIT_MEMBER' : 'TAMBAH_MEMBER',
        `${member.name} (${member.phone || '-'})`,
      ),
    }));
  }, []);

  const deleteMember = useCallback((user: UserAccount, memberId: string) => {
    setDb((prev) => {
      const target = prev.members.find((m) => m.id === memberId);
      if (!target) return prev;
      return {
        ...prev,
        members: prev.members.filter((m) => m.id !== memberId),
        auditLogs: appendAudit(prev, user.name, 'HAPUS_MEMBER', `Hapus member ${target.name}`),
      };
    });
  }, []);

  const adjustMemberPoints = useCallback(
    (user: UserAccount, memberId: string, delta: number, reason: string) => {
      const cleanDelta = Math.round(delta) || 0;
      if (cleanDelta === 0) return;
      setDb((prev) => {
        const target = prev.members.find((m) => m.id === memberId);
        if (!target) return prev;
        const nextPoints = Math.max(0, target.points + cleanDelta);
        return {
          ...prev,
          members: prev.members.map((m) =>
            m.id === memberId ? {...m, points: nextPoints} : m,
          ),
          auditLogs: appendAudit(
            prev,
            user.name,
            'KOREKSI_POIN',
            `${target.name}: ${target.points} → ${nextPoints} poin (${reason.trim() || 'Penyesuaian manual'})`,
          ),
        };
      });
    },
    [],
  );

  const restoreDatabase = useCallback((nextDb: PosDatabase) => {
    const def = createDefaultDatabase();
    const savedBanners = nextDb.settings?.banners;
    const normalizedBanners =
      Array.isArray(savedBanners) && savedBanners.length > 0
        ? def.settings.banners.map((fallback, idx) => ({
            ...fallback,
            ...(savedBanners[idx] || {}),
          }))
        : def.settings.banners;
    setDb({
      ...def,
      ...nextDb,
      settings: {...def.settings, ...nextDb.settings, banners: normalizedBanners},
      rawMaterials: Array.isArray(nextDb.rawMaterials) ? nextDb.rawMaterials : def.rawMaterials,
      supplierPurchases: Array.isArray(nextDb.supplierPurchases) ? nextDb.supplierPurchases : [],
      recipes: Array.isArray(nextDb.recipes) ? nextDb.recipes : def.recipes,
      productionLogs: Array.isArray(nextDb.productionLogs) ? nextDb.productionLogs : [],
      members: Array.isArray(nextDb.members) ? nextDb.members : def.members,
    });
  }, []);

  const resetToDemo = useCallback(() => {
    const def = createDefaultDatabase();
    setDb(def);
  }, []);

  return {
    db,
    openShift,
    openNewShift,
    recordCashMovement,
    closeActiveShift,
    createTransaction,
    voidTransaction,
    toggleProductAvailable,
    saveProduct,
    deleteProduct,
    addCategory,
    deleteCategory,
    adjustStock,
    saveRawMaterial,
    deleteRawMaterial,
    adjustRawMaterial,
    recordSupplierPurchase,
    saveRecipe,
    recordProduction,
    saveMember,
    deleteMember,
    adjustMemberPoints,
    updateSettings,
    markBackupDone,
    addUserAccount,
    updateUserPin,
    toggleUserActive,
    restoreDatabase,
    resetToDemo,
  };
}
