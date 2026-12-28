import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {AlertCircle, LogOut, WifiOff} from 'lucide-react';
import {BackupView} from './components/BackupView';
import {BannerCarousel} from './components/BannerCarousel';
import {HistoryView} from './components/HistoryView';
import {MembersView} from './components/MembersView';
import {MenuView} from './components/MenuView';
import {Modal} from './components/Modal';
import {PinLogin} from './components/PinLogin';
import {PosView} from './components/PosView';
import {PWAInstallButton} from './components/PWAInstallButton';
import {ReceiptModal} from './components/ReceiptView';
import {ReportsView} from './components/ReportsView';
import {ShiftView} from './components/ShiftView';
import {SocialLinks} from './components/SocialLinks';
import {StockView} from './components/StockView';
import {StorefrontView} from './components/StorefrontView';
import {useBluetoothPrinter} from './hooks/useBluetoothPrinter';
import {usePosDB} from './hooks/usePosDB';
import {useOnlineStatus} from './hooks/usePWAInstall';
import type {
  AppTab,
  CartItem,
  DiscountType,
  OrderType,
  PaymentMethod,
  PublicCatalog,
  TransactionRecord,
  UserAccount,
} from './types/pos';
import {calcShiftSummary, getEffectiveStock, rp, uid} from './utils/format';

interface ToastState {
  msg: string;
  tone: 'default' | 'error' | 'success';
}

const ALL_TABS: Array<{id: AppTab; label: string; ownerOnly?: boolean}> = [
  {id: 'pos', label: 'Kasir'},
  {id: 'shift', label: 'Shift & Kas'},
  {id: 'history', label: 'Riwayat'},
  {id: 'members', label: 'Member'},
  {id: 'menu', label: 'Menu', ownerOnly: true},
  {id: 'stock', label: 'Stok', ownerOnly: true},
  {id: 'reports', label: 'Laporan', ownerOnly: true},
  {id: 'backup', label: 'Pengaturan', ownerOnly: true},
];

const TAB_TITLES: Record<AppTab, string> = {
  pos: 'Kasir Penjualan',
  shift: 'Shift & Arus Kas Laci',
  history: 'Riwayat Transaksi & Log',
  members: 'Member & Poin Pelanggan',
  menu: 'Menu, Harga & Foto',
  stock: 'Kontrol Stok Produk',
  reports: 'Laporan Keuangan',
  backup: 'Pengaturan & Backup',
};

export default function App() {
  const [toast, setToast] = useState<ToastState | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const notify = useCallback((msg: string, tone: 'default' | 'error' | 'success' = 'default') => {
    setToast({msg, tone});
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2800);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  const handleSessionExpired = useCallback(() => {
    setCurrentUser(null);
    setActiveTab('pos');
    notify('Sesi berakhir. Silakan masukkan PIN kembali.', 'error');
  }, [notify]);

  const isOnline = useOnlineStatus();
  const pos = usePosDB(notify, handleSessionExpired);
  const btPrinter = useBluetoothPrinter();

  // Sync browser tab favicon with custom logo when updated (including login screen).
  useEffect(() => {
    const link = document.querySelector<HTMLLinkElement>("link[rel='icon']");
    if (link) {
      link.href = pos.bootstrap?.logoUrl || pos.db.settings.logoUrl || '/icon.svg';
    }
  }, [pos.bootstrap?.logoUrl, pos.db.settings.logoUrl]);

  const [currentUser, setCurrentUser] = useState<UserAccount | null>(null);
  const [showStaffLogin, setShowStaffLogin] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.location.hash === '#kasir' || window.location.pathname === '/kasir';
  });
  const [activeTab, setActiveTab] = useState<AppTab>('pos');

  const openStaffLogin = useCallback(() => {
    setShowStaffLogin(true);
    if (typeof window !== 'undefined' && window.location.hash !== '#kasir') {
      window.history.replaceState(null, '', '#kasir');
    }
  }, []);

  const openStorefront = useCallback(() => {
    setShowStaffLogin(false);
    if (typeof window !== 'undefined' && window.location.hash === '#kasir') {
      window.history.replaceState(null, '', window.location.pathname === '/kasir' ? '/' : window.location.pathname + window.location.search);
    }
  }, []);

  const fallbackCatalog: PublicCatalog = useMemo(() => {
    const storeSource = pos.bootstrap || pos.db.settings;
    return {
      rev: pos.bootstrap?.rev || 0,
      updatedAt: pos.bootstrap?.updatedAt || '',
      store: {
        storeName: storeSource.storeName,
        address: storeSource.address,
        phone: storeSource.phone,
        logoUrl: storeSource.logoUrl,
        banners: pos.db.settings.banners,
        whatsappNumber: storeSource.whatsappNumber || '',
        instagramHandle: storeSource.instagramHandle || '',
        tiktokHandle: storeSource.tiktokHandle || '',
      },
      categories: [...pos.db.categories].sort((a, b) => a.sortOrder - b.sortOrder),
      products: pos.db.products.map((p) => ({
        id: p.id,
        categoryId: p.categoryId,
        name: p.name,
        image: p.image,
        unitLabel: p.unitLabel,
        isAvailable: p.isAvailable,
        isBundle: p.isBundle,
        availableStock: getEffectiveStock(p, pos.db.products, []),
        variants: p.variants.map((v) => ({
          id: v.id,
          name: v.name,
          price: v.price,
          stockMultiplier: v.stockMultiplier,
        })),
      })),
    };
  }, [pos.bootstrap, pos.db.categories, pos.db.products, pos.db.settings]);

  const [cart, setCart] = useState<CartItem[]>([]);
  const [orderType, setOrderType] = useState<OrderType>('TAKEAWAY');
  const [discountType, setDiscountType] = useState<DiscountType>('NONE');
  const [discountValue, setDiscountValue] = useState(0);
  const [selectedMemberId, setSelectedMemberId] = useState<string | null>(null);
  const [redeemPoints, setRedeemPoints] = useState(0);

  const [showOpenShiftModal, setShowOpenShiftModal] = useState(false);
  const [openingCashInput, setOpeningCashInput] = useState('200000');
  const [receiptTrx, setReceiptTrx] = useState<TransactionRecord | null>(null);

  const allowedTabs = useMemo(
    () => ALL_TABS.filter((t) => !t.ownerOnly || currentUser?.role === 'OWNER'),
    [currentUser],
  );

  const activeUser = useMemo(() => {
    if (!currentUser) return null;
    return pos.db.users.find((u) => u.id === currentUser.id && u.isActive) || null;
  }, [currentUser, pos.db.users]);

  const activeShiftSummary = useMemo(
    () =>
      pos.openShift
        ? calcShiftSummary(pos.openShift, pos.db.transactions, pos.db.cashMovements)
        : null,
    [pos.db.cashMovements, pos.db.transactions, pos.openShift],
  );

  const handleLogin = (user: UserAccount) => {
    setCurrentUser(user);
    setActiveTab('pos');
    notify(`Selamat bertugas, ${user.name}.`, 'success');
  };

  const handleLogout = () => {
    void pos.logoutSession();
    setCurrentUser(null);
    setActiveTab('pos');
  };

  const handleConfirmOpenShift = () => {
    if (!activeUser) return;
    const cash = Math.max(0, Number(openingCashInput) || 0);
    pos.openNewShift(activeUser, cash);
    setShowOpenShiftModal(false);
    notify('Shift kasir berhasil dibuka.', 'success');
  };

  const handleCheckout = (method: PaymentMethod, cashReceived: number) => {
    if (!activeUser) return;
    const trx = pos.createTransaction({
      user: activeUser,
      cart,
      orderType,
      discountType,
      discountValue,
      paymentMethod: method,
      cashReceived,
      memberId: selectedMemberId,
      redeemPoints,
    });
    if (!trx) {
      notify('Gagal memproses pembayaran. Periksa status shift atau nominal tunai.', 'error');
      return;
    }
    setCart([]);
    setDiscountType('NONE');
    setDiscountValue(0);
    setSelectedMemberId(null);
    setRedeemPoints(0);
    setReceiptTrx(trx);
    notify(`Transaksi ${trx.invoiceNo} berhasil.`, 'success');
    if (pos.db.settings.autoPrintBluetooth && btPrinter.connected) {
      btPrinter.printReceipt(trx, pos.db.settings).then((res) => {
        if (!res.ok) {
          notify(res.error || 'Gagal mencetak struk Bluetooth otomatis.', 'error');
        }
      });
    }
  };

  if (!activeUser || !pos.authToken) {
    return (
      <>
        {showStaffLogin ? (
          <PinLogin
            storeName={pos.bootstrap?.storeName || pos.db.settings.storeName}
            address={pos.bootstrap?.address || pos.db.settings.address}
            phone={pos.bootstrap?.phone || pos.db.settings.phone}
            logoUrl={pos.bootstrap?.logoUrl ?? pos.db.settings.logoUrl}
            whatsappNumber={pos.bootstrap?.whatsappNumber ?? pos.db.settings.whatsappNumber}
            instagramHandle={pos.bootstrap?.instagramHandle ?? pos.db.settings.instagramHandle}
            tiktokHandle={pos.bootstrap?.tiktokHandle ?? pos.db.settings.tiktokHandle}
            onVerifyPin={pos.loginWithPin}
            onLogin={handleLogin}
            onBackToStorefront={openStorefront}
          />
        ) : (
          <StorefrontView
            fallbackCatalog={fallbackCatalog}
            onOpenStaffLogin={openStaffLogin}
            onNotify={notify}
          />
        )}
        <div id="print-area" />
        {toast ? (
          <div
            className={`fixed top-4 right-4 z-[60] max-w-sm rounded-2xl px-4 py-3 text-sm font-medium text-white shadow-xl ${
              toast.tone === 'error'
                ? 'bg-rose-900'
                : toast.tone === 'success'
                  ? 'bg-teal-900'
                  : 'bg-stone-900'
            }`}
          >
            {toast.msg}
          </div>
        ) : null}
      </>
    );
  }

  const todayFormatted = new Date().toLocaleDateString('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  return (
    <div className="min-h-screen bg-[#f4f3ef] text-stone-900">
      {/* Elegant 3-Zone Top Bar */}
      <header className="sticky top-0 z-30 border-b border-stone-200/80 bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between gap-8 px-4 lg:px-8">
          {/* Zone 1: Editorial Wordmark with Logo */}
          <button
            type="button"
            onClick={() => setActiveTab('pos')}
            className="flex shrink-0 items-center gap-2.5 whitespace-nowrap font-display text-[21px] font-semibold tracking-tight text-stone-900 transition-colors hover:text-rose-800"
          >
            <img
              src={pos.db.settings.logoUrl || '/icon.svg'}
              alt={`Logo ${pos.db.settings.storeName}`}
              referrerPolicy="no-referrer"
              className="h-8 w-8 rounded-lg object-contain"
            />
            <span>{pos.db.settings.storeName}</span>
          </button>

          {/* Zone 2: Clean Single-Line Nav */}
          <nav
            aria-label="Navigasi utama"
            className="hidden items-center gap-6 overflow-x-auto md:flex"
          >
            {allowedTabs.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`relative shrink-0 whitespace-nowrap py-5 text-[13.5px] transition-colors ${
                    active
                      ? 'font-semibold text-stone-950'
                      : 'font-medium text-stone-500 hover:text-stone-900'
                  }`}
                >
                  {tab.label}
                  {active ? (
                    <span className="absolute right-0 bottom-0 left-0 h-[2px] rounded-full bg-rose-800" />
                  ) : null}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Single Account Action + Optional Install */}
          <div className="flex shrink-0 items-center gap-2.5">
            <PWAInstallButton />
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-stone-200 bg-white px-3.5 text-xs font-semibold text-stone-800 transition-colors hover:border-stone-900 hover:bg-stone-900 hover:text-white"
            >
              <LogOut className="h-3.5 w-3.5" />
              Ganti Akun
            </button>
          </div>
        </div>

        {/* Mobile navigation row */}
        <nav
          aria-label="Navigasi mobile"
          className="scrollbar-thin flex items-center gap-1 overflow-x-auto border-t border-stone-100 bg-white/95 px-3 py-1.5 md:hidden"
        >
          {allowedTabs.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`min-h-[36px] shrink-0 whitespace-nowrap rounded-full px-3.5 text-xs font-semibold transition-colors ${
                  active ? 'bg-stone-900 text-white' : 'text-stone-600 hover:bg-stone-100'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </nav>
      </header>

      {/* Main Content */}
      <main
        className={`mx-auto max-w-[1440px] px-4 py-5 lg:px-8 lg:py-7 ${
          activeTab === 'pos' ? 'pb-24 lg:pb-10' : 'pb-10'
        }`}
      >
        {/* Editorial Page Header + Quiet Metadata Line */}
        <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="font-display text-2xl font-semibold tracking-tight text-stone-900 sm:text-[28px]">
              {TAB_TITLES[activeTab]}
            </h1>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-stone-500">
              <span>{todayFormatted}</span>
              <span aria-hidden="true">·</span>
              <span className="font-medium text-stone-700">{activeUser.name}</span>
              <span aria-hidden="true">·</span>
              <span
                className={`font-semibold ${
                  pos.openShift ? 'text-teal-800' : 'text-amber-700'
                }`}
              >
                {pos.openShift ? 'Shift aktif' : 'Shift belum dibuka'}
              </span>
              {!isOnline || pos.syncStatus === 'offline' ? (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1 font-semibold text-amber-700">
                    <WifiOff className="h-3.5 w-3.5" />
                    Offline lokal
                  </span>
                </>
              ) : pos.syncStatus === 'error' ? (
                <>
                  <span aria-hidden="true">·</span>
                  <button
                    type="button"
                    onClick={() => void pos.syncNow(false)}
                    className="font-semibold text-rose-800 underline underline-offset-2"
                  >
                    Coba sinkron lagi
                  </button>
                </>
              ) : null}
            </div>
          </div>

          {/* Live compact shift summary on Kasir screen */}
          {activeTab === 'pos' && pos.openShift && activeShiftSummary ? (
            <div className="surface-obsidian hidden items-center gap-6 rounded-2xl px-5 py-3 sm:flex">
              <div>
                <div className="text-[11px] text-stone-400">Omzet Shift Ini</div>
                <div className="font-mono text-sm font-bold text-white tabular-nums">
                  {rp(activeShiftSummary.totalSales)}
                </div>
              </div>
              <div className="h-7 w-px bg-stone-700/80" />
              <div>
                <div className="text-[11px] text-stone-400">Transaksi</div>
                <div className="font-mono text-sm font-bold text-white tabular-nums">
                  {activeShiftSummary.trxCount}
                </div>
              </div>
              <div className="h-7 w-px bg-stone-700/80" />
              <div>
                <div className="text-[11px] text-stone-400">Tunai di Laci</div>
                <div className="font-mono text-sm font-bold text-emerald-300 tabular-nums">
                  {rp(activeShiftSummary.expectedCash)}
                </div>
              </div>
            </div>
          ) : null}
        </div>

        {/* Custom Swipeable Promo Banner Carousel */}
        {activeTab === 'pos' ? <BannerCarousel banners={pos.db.settings.banners} /> : null}

        {/* Shift Closed Prompt */}
        {!pos.openShift && activeTab === 'pos' ? (
          <div className="mb-5 flex flex-col items-start justify-between gap-3 rounded-2xl border border-amber-300/70 bg-amber-50/90 px-5 py-3.5 sm:flex-row sm:items-center">
            <div className="flex items-start gap-2.5 text-sm text-amber-950">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
              <span>
                <strong>Shift kasir belum dibuka.</strong> Catat saldo awal laci sebelum memproses
                pembayaran pelanggan.
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                setOpeningCashInput('200000');
                setShowOpenShiftModal(true);
              }}
              className="min-h-[40px] shrink-0 whitespace-nowrap rounded-xl bg-stone-900 px-4 text-xs font-semibold text-white transition-colors hover:bg-stone-800"
            >
              Buka Kasir Sekarang
            </button>
          </div>
        ) : null}

        {activeTab === 'pos' ? (
          <PosView
            categories={pos.db.categories}
            products={pos.db.products}
            members={pos.db.members}
            settings={pos.db.settings}
            openShift={pos.openShift}
            cart={cart}
            setCart={setCart}
            orderType={orderType}
            setOrderType={setOrderType}
            discountType={discountType}
            setDiscountType={setDiscountType}
            discountValue={discountValue}
            setDiscountValue={setDiscountValue}
            selectedMemberId={selectedMemberId}
            setSelectedMemberId={setSelectedMemberId}
            redeemPoints={redeemPoints}
            setRedeemPoints={setRedeemPoints}
            onQuickAddMember={(name, phone) => {
              const newMem = {
                id: uid('mem'),
                name,
                phone,
                points: 0,
                totalSpent: 0,
                visitCount: 0,
                notes: '',
                createdAt: new Date().toISOString(),
              };
              pos.saveMember(activeUser, newMem, false);
              return newMem;
            }}
            onRequireShift={() => {
              setOpeningCashInput('200000');
              setShowOpenShiftModal(true);
            }}
            onCheckout={handleCheckout}
            onNotify={notify}
          />
        ) : null}

        {activeTab === 'shift' ? (
          <ShiftView
            openShift={pos.openShift}
            shifts={pos.db.shifts}
            transactions={pos.db.transactions}
            cashMovements={pos.db.cashMovements}
            settings={pos.db.settings}
            onRequestOpenShift={() => {
              setOpeningCashInput('200000');
              setShowOpenShiftModal(true);
            }}
            onRecordCashMovement={(type, amount, reason) =>
              pos.recordCashMovement(activeUser, type, amount, reason)
            }
            onCloseShift={(actualCash) => pos.closeActiveShift(activeUser, actualCash)}
            onNotify={notify}
          />
        ) : null}

        {activeTab === 'history' ? (
          <HistoryView
            transactions={pos.db.transactions}
            auditLogs={pos.db.auditLogs}
            onReprint={(trx) => setReceiptTrx(trx)}
            onVoid={(trxId, reason) => pos.voidTransaction(activeUser, trxId, reason)}
            onNotify={notify}
          />
        ) : null}

        {activeTab === 'members' ? (
          <MembersView
            members={pos.db.members}
            settings={pos.db.settings}
            userRole={activeUser.role}
            onSaveMember={(member, isEdit) => pos.saveMember(activeUser, member, isEdit)}
            onDeleteMember={(mid) => pos.deleteMember(activeUser, mid)}
            onAdjustPoints={(mid, delta, reason) =>
              pos.adjustMemberPoints(activeUser, mid, delta, reason)
            }
            onUpdatePointRules={(earnPer, pointVal) =>
              pos.updateSettings(activeUser, {
                memberEarnPerAmount: earnPer,
                memberPointValue: pointVal,
              })
            }
            onNotify={notify}
          />
        ) : null}

        {activeTab === 'menu' && activeUser.role === 'OWNER' ? (
          <MenuView
            categories={pos.db.categories}
            products={pos.db.products}
            onToggleAvailable={(pid) => pos.toggleProductAvailable(activeUser, pid)}
            onSaveProduct={(prod, isEdit) => pos.saveProduct(activeUser, prod, isEdit)}
            onDeleteProduct={(pid) => pos.deleteProduct(activeUser, pid)}
            onAddCategory={(name) => pos.addCategory(activeUser, name)}
            onDeleteCategory={(cid) => pos.deleteCategory(activeUser, cid)}
            onNotify={notify}
          />
        ) : null}

        {activeTab === 'stock' && activeUser.role === 'OWNER' ? (
          <StockView
            products={pos.db.products}
            stockMovements={pos.db.stockMovements}
            rawMaterials={pos.db.rawMaterials}
            supplierPurchases={pos.db.supplierPurchases}
            recipes={pos.db.recipes}
            productionLogs={pos.db.productionLogs}
            openShift={pos.openShift}
            onAdjustStock={(pid, mode, qty, notes) =>
              pos.adjustStock(activeUser, pid, mode, qty, notes)
            }
            onSaveRawMaterial={(mat, isEdit) => pos.saveRawMaterial(activeUser, mat, isEdit)}
            onDeleteRawMaterial={(mid) => pos.deleteRawMaterial(activeUser, mid)}
            onAdjustRawMaterial={(mid, mode, qty, notes) =>
              pos.adjustRawMaterial(activeUser, mid, mode, qty, notes)
            }
            onRecordSupplierPurchase={(params) =>
              pos.recordSupplierPurchase(activeUser, params)
            }
            onSaveRecipe={(recipe) => pos.saveRecipe(activeUser, recipe)}
            onRecordProduction={(pid, batches) =>
              pos.recordProduction(activeUser, pid, batches)
            }
            onNotify={notify}
          />
        ) : null}

        {activeTab === 'reports' && activeUser.role === 'OWNER' ? (
          <ReportsView
            transactions={pos.db.transactions}
            cashMovements={pos.db.cashMovements}
            shifts={pos.db.shifts}
            products={pos.db.products}
            settings={pos.db.settings}
            isOnline={isOnline}
            authToken={pos.authToken}
            onNotify={notify}
          />
        ) : null}

        {activeTab === 'backup' && activeUser.role === 'OWNER' ? (
          <BackupView
            db={pos.db}
            currentUser={activeUser}
            syncStatus={pos.syncStatus}
            lastSyncAt={pos.lastSyncAt}
            remoteVersion={pos.remoteVersion}
            btPrinter={btPrinter}
            onSyncNow={() => pos.syncNow(false)}
            onUpdateSettings={(next) => pos.updateSettings(activeUser, next)}
            onMarkBackupDone={pos.markBackupDone}
            onAddUser={(name, pin, role) => pos.addUserAccount(name, pin, role)}
            onUpdateUserPin={(uid, newPin) => pos.updateUserPin(uid, newPin)}
            onToggleUserActive={(uid) => pos.toggleUserActive(uid)}
            onRestoreDB={pos.restoreDatabase}
            onResetDemo={async () => {
              const res = await pos.resetToDemo();
              if (res.ok) {
                setCart([]);
                setDiscountType('NONE');
                setDiscountValue(0);
                setSelectedMemberId(null);
                setRedeemPoints(0);
              }
              return res;
            }}
            onNotify={notify}
          />
        ) : null}

        {pos.db.settings.whatsappNumber?.trim() ||
        pos.db.settings.instagramHandle?.trim() ||
        pos.db.settings.tiktokHandle?.trim() ? (
          <footer className="mt-8 border-t border-stone-200/80 pt-5">
            <div className="flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-center">
              <span className="text-xs font-medium text-stone-500">
                Ikuti &amp; hubungi {pos.db.settings.storeName}
              </span>
              <SocialLinks
                whatsappNumber={pos.db.settings.whatsappNumber}
                instagramHandle={pos.db.settings.instagramHandle}
                tiktokHandle={pos.db.settings.tiktokHandle}
                variant="light"
                compact
              />
            </div>
          </footer>
        ) : null}
      </main>

      {/* Open Shift Modal */}
      {showOpenShiftModal ? (
        <Modal
          title="Buka Shift Kasir"
          subtitle={`Kasir bertugas: ${activeUser.name}`}
          onClose={() => setShowOpenShiftModal(false)}
          maxWidthClass="max-w-sm"
        >
          <div className="space-y-4">
            <div>
              <label htmlFor="open-cash" className="block text-xs font-semibold text-stone-600">
                Saldo Awal Laci / Modal Kembalian (Rp)
              </label>
              <input
                id="open-cash"
                type="number"
                min={0}
                value={openingCashInput}
                onChange={(e) => setOpeningCashInput(e.target.value)}
                className="mt-1.5 min-h-[48px] w-full rounded-xl border border-stone-200 px-3.5 font-mono text-base font-semibold tabular-nums focus:border-rose-800 focus:outline-none focus:ring-2 focus:ring-rose-100"
              />
            </div>
            <div className="grid grid-cols-3 gap-2">
              {[100000, 200000, 300000].map((val) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setOpeningCashInput(String(val))}
                  className="min-h-[40px] rounded-xl border border-stone-200 bg-stone-50 font-mono text-xs font-semibold text-stone-700 transition-colors hover:bg-stone-100"
                >
                  {val / 1000} rb
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={handleConfirmOpenShift}
              className="btn-lacquer flex min-h-[48px] w-full items-center justify-center rounded-xl text-sm font-bold"
            >
              Mulai Shift Kasir
            </button>
          </div>
        </Modal>
      ) : null}

      {receiptTrx ? (
        <ReceiptModal
          transaction={receiptTrx}
          settings={pos.db.settings}
          btPrinter={btPrinter}
          onClose={() => setReceiptTrx(null)}
          onNotify={notify}
        />
      ) : null}

      <div id="print-area" />

      {toast ? (
        <div
          role="status"
          aria-live="polite"
          className={`fixed top-20 right-4 z-[60] max-w-sm rounded-2xl px-4 py-3 text-sm font-medium text-white shadow-xl ${
            toast.tone === 'error'
              ? 'bg-rose-900'
              : toast.tone === 'success'
                ? 'bg-teal-900'
                : 'bg-stone-900'
          }`}
        >
          {toast.msg}
        </div>
      ) : null}
    </div>
  );
}
