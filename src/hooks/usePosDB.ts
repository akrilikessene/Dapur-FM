import {useCallback, useEffect, useRef, useState} from 'react';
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

export type SyncStatus = 'idle' | 'syncing' | 'synced' | 'offline' | 'error';

export interface BootstrapBranding {
  storeName: string;
  address: string;
  phone: string;
  logoUrl: string | null;
  whatsappNumber: string;
  instagramHandle: string;
  tiktokHandle: string;
  rev: number;
  updatedAt: string;
}

function normalizeIncomingDb(raw: Partial<PosDatabase>): PosDatabase {
  const def = createDefaultDatabase();
  const savedBanners = raw.settings?.banners;
  const normalizedBanners =
    Array.isArray(savedBanners) && savedBanners.length > 0
      ? def.settings.banners.map((fallback, idx) => ({
          ...fallback,
          ...(savedBanners[idx] || {}),
        }))
      : def.settings.banners;
  return {
    ...def,
    ...raw,
    settings: {...def.settings, ...(raw.settings || {}), banners: normalizedBanners},
    users: Array.isArray(raw.users)
      ? raw.users.map(({id, name, role, isActive}) => ({id, name, role, isActive}))
      : def.users.map(({id, name, role, isActive}) => ({id, name, role, isActive})),
    categories: Array.isArray(raw.categories) ? raw.categories : def.categories,
    products: Array.isArray(raw.products) ? raw.products : def.products,
    shifts: Array.isArray(raw.shifts) ? raw.shifts : [],
    cashMovements: Array.isArray(raw.cashMovements) ? raw.cashMovements : [],
    transactions: Array.isArray(raw.transactions) ? raw.transactions : [],
    stockMovements: Array.isArray(raw.stockMovements) ? raw.stockMovements : [],
    auditLogs: Array.isArray(raw.auditLogs) ? raw.auditLogs : [],
    rawMaterials: Array.isArray(raw.rawMaterials) ? raw.rawMaterials : def.rawMaterials,
    supplierPurchases: Array.isArray(raw.supplierPurchases) ? raw.supplierPurchases : [],
    recipes: Array.isArray(raw.recipes) ? raw.recipes : def.recipes,
    productionLogs: Array.isArray(raw.productionLogs) ? raw.productionLogs : [],
    members: Array.isArray(raw.members) ? raw.members : def.members,
  };
}

function loadDatabase(): PosDatabase {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PosDatabase>;
      if (parsed && Array.isArray(parsed.products) && parsed.settings && Array.isArray(parsed.users)) {
        return normalizeIncomingDb(parsed);
      }
    }
  } catch {
    // Fallback to clean seed database if corrupted.
  }
  return normalizeIncomingDb(createDefaultDatabase());
}

export function usePosDB(
  onNotify: (msg: string, tone?: 'default' | 'error' | 'success') => void,
  onSessionExpired?: () => void,
) {
  const [db, setDb] = useState<PosDatabase>(() => loadDatabase());
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('idle');
  const [lastSyncAt, setLastSyncAt] = useState<string | null>(null);
  const [remoteVersion, setRemoteVersion] = useState(0);
  const [bootstrap, setBootstrap] = useState<BootstrapBranding | null>(null);

  const clientIdRef = useRef<string>(uid('cli'));
  const authTokenRef = useRef<string | null>(null);
  const revRef = useRef<number>(0);
  const latestDbRef = useRef<PosDatabase>(db);
  const isRemoteApplyRef = useRef<boolean>(false);
  const pendingDirtyRef = useRef<boolean>(false);
  const isPushingRef = useRef<boolean>(false);
  const pushQueuedRef = useRef<boolean>(false);
  const pushTimerRef = useRef<number | null>(null);
  const onSessionExpiredRef = useRef(onSessionExpired);

  useEffect(() => {
    onSessionExpiredRef.current = onSessionExpired;
  }, [onSessionExpired]);

  useEffect(() => {
    authTokenRef.current = authToken;
  }, [authToken]);

  useEffect(() => {
    latestDbRef.current = db;
  }, [db]);

  // Persist offline cache to localStorage (never stores PINs or session tokens).
  useEffect(() => {
    try {
      const sanitized: PosDatabase = {
        ...db,
        users: db.users.map(({id, name, role, isActive}) => ({id, name, role, isActive})),
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(sanitized));
    } catch {
      onNotify(
        'Penyimpanan lokal hampir penuh. Kurangi ukuran foto menu atau unduh backup JSON.',
        'error',
      );
    }
  }, [db, onNotify]);

  const applyServerSnapshot = useCallback((nextRaw: Partial<PosDatabase>, rev: number, updatedAt?: string) => {
    const normalized = normalizeIncomingDb(nextRaw);
    revRef.current = rev;
    isRemoteApplyRef.current = true;
    latestDbRef.current = normalized;
    setDb(normalized);
    setBootstrap({
      storeName: normalized.settings.storeName,
      address: normalized.settings.address,
      phone: normalized.settings.phone,
      logoUrl: normalized.settings.logoUrl,
      whatsappNumber: normalized.settings.whatsappNumber || '',
      instagramHandle: normalized.settings.instagramHandle || '',
      tiktokHandle: normalized.settings.tiktokHandle || '',
      rev,
      updatedAt: updatedAt || new Date().toISOString(),
    });
    setLastSyncAt(updatedAt || new Date().toISOString());
    setRemoteVersion((v) => v + 1);
    setSyncStatus('synced');
  }, []);

  const handleUnauthorized = useCallback(() => {
    authTokenRef.current = null;
    setAuthToken(null);
    pendingDirtyRef.current = false;
    setSyncStatus('idle');
    onSessionExpiredRef.current?.();
  }, []);

  const fetchBootstrap = useCallback(async () => {
    try {
      const res = await fetch('/api/sync/bootstrap', {cache: 'no-store'});
      if (!res.ok) return;
      const data = (await res.json()) as Partial<BootstrapBranding>;
      if (data && typeof data.storeName === 'string') {
        setBootstrap({
          storeName: data.storeName,
          address: typeof data.address === 'string' ? data.address : '',
          phone: typeof data.phone === 'string' ? data.phone : '',
          logoUrl: typeof data.logoUrl === 'string' ? data.logoUrl : null,
          whatsappNumber: typeof data.whatsappNumber === 'string' ? data.whatsappNumber : '',
          instagramHandle: typeof data.instagramHandle === 'string' ? data.instagramHandle : '',
          tiktokHandle: typeof data.tiktokHandle === 'string' ? data.tiktokHandle : '',
          rev: typeof data.rev === 'number' ? data.rev : 0,
          updatedAt: typeof data.updatedAt === 'string' ? data.updatedAt : '',
        });
      }
    } catch {
      // Offline on login screen — keep cached branding.
    }
  }, []);

  useEffect(() => {
    void fetchBootstrap();
    const id = window.setInterval(() => {
      if (!authTokenRef.current && document.visibilityState === 'visible') {
        void fetchBootstrap();
      }
    }, 30_000);
    return () => window.clearInterval(id);
  }, [fetchBootstrap]);

  const flushPushToServer = useCallback(async () => {
    const token = authTokenRef.current;
    if (!token) return;
    if (isPushingRef.current) {
      pushQueuedRef.current = true;
      return;
    }

    isPushingRef.current = true;
    setSyncStatus('syncing');

    try {
      const snapshot = latestDbRef.current;
      const res = await fetch('/api/sync/state', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          clientId: clientIdRef.current,
          baseRev: revRef.current,
          db: snapshot,
        }),
      });

      if (res.status === 401) {
        handleUnauthorized();
        return;
      }

      if (!res.ok) {
        setSyncStatus('error');
        return;
      }

      const data = (await res.json()) as {
        rev: number;
        updatedAt: string;
        merged?: boolean;
        db: PosDatabase;
      };
      pendingDirtyRef.current = false;
      revRef.current = data.rev;
      setLastSyncAt(data.updatedAt);

      // Reconcile local state if server merged concurrent edits from another device.
      if (data.merged && !pushQueuedRef.current) {
        applyServerSnapshot(data.db, data.rev, data.updatedAt);
      } else {
        setBootstrap({
          storeName: data.db.settings.storeName,
          address: data.db.settings.address,
          phone: data.db.settings.phone,
          logoUrl: data.db.settings.logoUrl,
          whatsappNumber: data.db.settings.whatsappNumber || '',
          instagramHandle: data.db.settings.instagramHandle || '',
          tiktokHandle: data.db.settings.tiktokHandle || '',
          rev: data.rev,
          updatedAt: data.updatedAt,
        });
        setSyncStatus('synced');
      }
    } catch {
      setSyncStatus('offline');
    } finally {
      isPushingRef.current = false;
      if (pushQueuedRef.current && pendingDirtyRef.current && authTokenRef.current) {
        pushQueuedRef.current = false;
        void flushPushToServer();
      }
    }
  }, [applyServerSnapshot, handleUnauthorized]);

  const schedulePush = useCallback(() => {
    if (!authTokenRef.current) return;
    pendingDirtyRef.current = true;
    if (pushTimerRef.current) window.clearTimeout(pushTimerRef.current);
    pushTimerRef.current = window.setTimeout(() => {
      pushTimerRef.current = null;
      void flushPushToServer();
    }, 180);
  }, [flushPushToServer]);

  // Whenever db changes locally (not from remote SSE/fetch), schedule server push.
  const hasMountedRef = useRef(false);
  useEffect(() => {
    if (!hasMountedRef.current) {
      hasMountedRef.current = true;
      return;
    }
    if (isRemoteApplyRef.current) {
      isRemoteApplyRef.current = false;
      return;
    }
    if (!authTokenRef.current) return;
    schedulePush();
  }, [db, schedulePush]);

  const syncNow = useCallback(async (silent = false): Promise<boolean> => {
    const token = authTokenRef.current;
    if (!token) return false;
    if (pendingDirtyRef.current) {
      await flushPushToServer();
      if (pendingDirtyRef.current) return false;
    }
    setSyncStatus('syncing');
    try {
      const res = await fetch('/api/sync/state', {
        headers: {Authorization: `Bearer ${token}`},
        cache: 'no-store',
      });
      if (res.status === 401) {
        handleUnauthorized();
        return false;
      }
      if (!res.ok) {
        setSyncStatus('error');
        if (!silent) onNotify('Gagal menyinkronkan data dari server.', 'error');
        return false;
      }
      const data = (await res.json()) as {rev: number; updatedAt: string; db: PosDatabase};
      if (data.rev !== revRef.current || !silent) {
        applyServerSnapshot(data.db, data.rev, data.updatedAt);
      } else {
        setLastSyncAt(data.updatedAt);
        setSyncStatus('synced');
      }
      return true;
    } catch {
      setSyncStatus('offline');
      if (!silent) onNotify('Server tidak terjangkau. Data tetap tersimpan lokal sementara.', 'error');
      return false;
    }
  }, [applyServerSnapshot, flushPushToServer, handleUnauthorized, onNotify]);

  // Live SSE streaming using fetch() so Bearer token stays in headers (never in URL).
  useEffect(() => {
    if (!authToken) return;
    let cancelled = false;
    let retryTimer: number | null = null;
    let abortCtrl: AbortController | null = null;

    const connect = async () => {
      if (cancelled) return;
      abortCtrl = new AbortController();
      try {
        const res = await fetch('/api/sync/events', {
          headers: {
            Authorization: `Bearer ${authToken}`,
            Accept: 'text/event-stream',
          },
          signal: abortCtrl.signal,
          cache: 'no-store',
        });

        if (res.status === 401) {
          handleUnauthorized();
          return;
        }
        if (!res.ok || !res.body) {
          throw new Error('SSE unavailable');
        }

        // Catch up on reconnect or push pending offline changes immediately.
        if (pendingDirtyRef.current) {
          void flushPushToServer();
        } else {
          void syncNow(true);
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (!cancelled) {
          const {value, done} = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, {stream: true});

          let sepIdx = buffer.indexOf('\n\n');
          while (sepIdx !== -1) {
            const rawBlock = buffer.slice(0, sepIdx);
            buffer = buffer.slice(sepIdx + 2);
            sepIdx = buffer.indexOf('\n\n');

            if (!rawBlock || rawBlock.startsWith(':')) continue;
            let eventName = 'message';
            let dataLine = '';
            for (const line of rawBlock.split('\n')) {
              if (line.startsWith('event:')) eventName = line.slice(6).trim();
              else if (line.startsWith('data:')) dataLine += line.slice(5).trim();
            }
            if (!dataLine) continue;
            try {
              const payload = JSON.parse(dataLine) as {
                rev?: number;
                updatedAt?: string;
                originClientId?: string | null;
                db?: PosDatabase;
              };
              if (eventName === 'state' && payload.db && typeof payload.rev === 'number') {
                if (payload.originClientId === clientIdRef.current) continue;
                if (payload.rev <= revRef.current) continue;
                if (pendingDirtyRef.current) {
                  void flushPushToServer();
                } else {
                  applyServerSnapshot(payload.db, payload.rev, payload.updatedAt);
                }
              }
            } catch {
              // Ignore malformed SSE chunk.
            }
          }
        }
      } catch {
        if (!cancelled) {
          setSyncStatus((prev) => (prev === 'error' ? 'error' : 'offline'));
        }
      } finally {
        if (!cancelled) {
          retryTimer = window.setTimeout(() => {
            void connect();
          }, 3000);
        }
      }
    };

    void connect();

    const onOnline = () => {
      if (pendingDirtyRef.current) {
        void flushPushToServer();
      } else {
        void syncNow(true);
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        if (pendingDirtyRef.current) {
          void flushPushToServer();
        } else {
          void syncNow(true);
        }
      }
    };
    const fallbackPoll = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        if (pendingDirtyRef.current) {
          void flushPushToServer();
        } else {
          void syncNow(true);
        }
      }
    }, 20_000);

    window.addEventListener('online', onOnline);
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      cancelled = true;
      abortCtrl?.abort();
      if (retryTimer) window.clearTimeout(retryTimer);
      window.clearInterval(fallbackPoll);
      window.removeEventListener('online', onOnline);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [applyServerSnapshot, authToken, flushPushToServer, handleUnauthorized, syncNow]);

  // Clear pending debounce timer on unmount.
  useEffect(() => {
    return () => {
      if (pushTimerRef.current) window.clearTimeout(pushTimerRef.current);
    };
  }, []);

  const loginWithPin = useCallback(
    async (
      pin: string,
    ): Promise<{
      ok: boolean;
      user?: UserAccount;
      error?: string;
      remainingSec?: number;
    }> => {
      try {
        const res = await fetch('/api/auth/login', {
          method: 'POST',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({pin}),
        });
        const data = (await res.json()) as {
          token?: string;
          user?: UserAccount;
          rev?: number;
          updatedAt?: string;
          db?: PosDatabase;
          error?: string;
          remainingSec?: number;
        };
        if (!res.ok || !data.token || !data.user || !data.db) {
          return {
            ok: false,
            error: data.error || 'PIN tidak sesuai.',
            remainingSec: data.remainingSec,
          };
        }
        pendingDirtyRef.current = false;
        authTokenRef.current = data.token;
        setAuthToken(data.token);
        applyServerSnapshot(data.db, data.rev ?? 1, data.updatedAt);
        return {ok: true, user: data.user};
      } catch {
        return {
          ok: false,
          error: 'Tidak dapat terhubung ke server. Periksa koneksi internet Anda.',
        };
      }
    },
    [applyServerSnapshot],
  );

  const logoutSession = useCallback(async () => {
    const token = authTokenRef.current;
    if (token && pendingDirtyRef.current) {
      await flushPushToServer();
    }
    authTokenRef.current = null;
    setAuthToken(null);
    pendingDirtyRef.current = false;
    setSyncStatus('idle');
    if (token) {
      fetch('/api/auth/logout', {
        method: 'POST',
        headers: {Authorization: `Bearer ${token}`},
      }).catch(() => {});
    }
  }, [flushPushToServer]);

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

  // Server-backed user & PIN management (Owner only).
  const addUserAccount = useCallback(
    async (
      name: string,
      pin: string,
      role: UserRole,
    ): Promise<{ok: boolean; error?: string}> => {
      const token = authTokenRef.current;
      if (!token) return {ok: false, error: 'Sesi login tidak aktif.'};
      try {
        const res = await fetch('/api/auth/users', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({name, pin, role, clientId: clientIdRef.current}),
        });
        const data = (await res.json()) as {
          ok?: boolean;
          rev?: number;
          updatedAt?: string;
          db?: PosDatabase;
          error?: string;
        };
        if (res.status === 401) {
          handleUnauthorized();
          return {ok: false, error: 'Sesi login berakhir.'};
        }
        if (!res.ok || !data.db || typeof data.rev !== 'number') {
          return {ok: false, error: data.error || 'Gagal menambahkan pengguna.'};
        }
        applyServerSnapshot(data.db, data.rev, data.updatedAt);
        return {ok: true};
      } catch {
        return {ok: false, error: 'Tidak dapat terhubung ke server.'};
      }
    },
    [applyServerSnapshot, handleUnauthorized],
  );

  const updateUserPin = useCallback(
    async (userId: string, newPin: string): Promise<{ok: boolean; error?: string}> => {
      const token = authTokenRef.current;
      if (!token) return {ok: false, error: 'Sesi login tidak aktif.'};
      try {
        const res = await fetch(`/api/auth/users/${encodeURIComponent(userId)}/pin`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({pin: newPin, clientId: clientIdRef.current}),
        });
        const data = (await res.json()) as {
          ok?: boolean;
          rev?: number;
          updatedAt?: string;
          db?: PosDatabase;
          error?: string;
        };
        if (res.status === 401) {
          handleUnauthorized();
          return {ok: false, error: 'Sesi login berakhir.'};
        }
        if (!res.ok || !data.db || typeof data.rev !== 'number') {
          return {ok: false, error: data.error || 'Gagal memperbarui PIN.'};
        }
        applyServerSnapshot(data.db, data.rev, data.updatedAt);
        return {ok: true};
      } catch {
        return {ok: false, error: 'Tidak dapat terhubung ke server.'};
      }
    },
    [applyServerSnapshot, handleUnauthorized],
  );

  const toggleUserActive = useCallback(
    async (userId: string): Promise<{ok: boolean; error?: string}> => {
      const token = authTokenRef.current;
      if (!token) return {ok: false, error: 'Sesi login tidak aktif.'};
      try {
        const res = await fetch(`/api/auth/users/${encodeURIComponent(userId)}/active`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({clientId: clientIdRef.current}),
        });
        const data = (await res.json()) as {
          ok?: boolean;
          rev?: number;
          updatedAt?: string;
          db?: PosDatabase;
          error?: string;
        };
        if (res.status === 401) {
          handleUnauthorized();
          return {ok: false, error: 'Sesi login berakhir.'};
        }
        if (!res.ok || !data.db || typeof data.rev !== 'number') {
          return {ok: false, error: data.error || 'Gagal mengubah status akun.'};
        }
        applyServerSnapshot(data.db, data.rev, data.updatedAt);
        return {ok: true};
      } catch {
        return {ok: false, error: 'Tidak dapat terhubung ke server.'};
      }
    },
    [applyServerSnapshot, handleUnauthorized],
  );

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

  const restoreDatabase = useCallback(
    async (nextDb: PosDatabase): Promise<{ok: boolean; error?: string}> => {
      const token = authTokenRef.current;
      if (!token) return {ok: false, error: 'Sesi login tidak aktif.'};
      setSyncStatus('syncing');
      try {
        const res = await fetch('/api/sync/restore', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({db: nextDb, clientId: clientIdRef.current}),
        });
        const data = (await res.json()) as {
          rev?: number;
          updatedAt?: string;
          db?: PosDatabase;
          error?: string;
        };
        if (res.status === 401) {
          handleUnauthorized();
          return {ok: false, error: 'Sesi login berakhir.'};
        }
        if (!res.ok || !data.db || typeof data.rev !== 'number') {
          setSyncStatus('error');
          return {ok: false, error: data.error || 'Gagal restore database ke server.'};
        }
        pendingDirtyRef.current = false;
        applyServerSnapshot(data.db, data.rev, data.updatedAt);
        return {ok: true};
      } catch {
        setSyncStatus('offline');
        return {ok: false, error: 'Server tidak terjangkau.'};
      }
    },
    [applyServerSnapshot, handleUnauthorized],
  );

  const resetToDemo = useCallback(async (): Promise<{ok: boolean; error?: string}> => {
    const token = authTokenRef.current;
    if (!token) return {ok: false, error: 'Sesi login tidak aktif.'};
    setSyncStatus('syncing');
    try {
      const res = await fetch('/api/sync/reset', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({clientId: clientIdRef.current}),
      });
      const data = (await res.json()) as {
        rev?: number;
        updatedAt?: string;
        db?: PosDatabase;
        error?: string;
      };
      if (res.status === 401) {
        handleUnauthorized();
        return {ok: false, error: 'Sesi login berakhir.'};
      }
      if (!res.ok || !data.db || typeof data.rev !== 'number') {
        setSyncStatus('error');
        return {ok: false, error: data.error || 'Gagal mereset database di server.'};
      }
      pendingDirtyRef.current = false;
      applyServerSnapshot(data.db, data.rev, data.updatedAt);
      return {ok: true};
    } catch {
      setSyncStatus('offline');
      return {ok: false, error: 'Server tidak terjangkau.'};
    }
  }, [applyServerSnapshot, handleUnauthorized]);

  return {
    db,
    bootstrap,
    authToken,
    syncStatus,
    lastSyncAt,
    remoteVersion,
    loginWithPin,
    logoutSession,
    syncNow,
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
