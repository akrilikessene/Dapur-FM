import React, {useEffect, useState} from 'react';
import {Bluetooth, Download, Loader2, Printer, RefreshCw, RotateCcw, Trash2, Upload, UserPlus} from 'lucide-react';
import {DEFAULT_BANNERS, MENU_FALLBACK_PLACEHOLDER} from '../data/defaultData';
import type {SyncStatus} from '../hooks/usePosDB';
import type {BannerItem, PosDatabase, StoreSettings, UserAccount, UserRole} from '../types/pos';
import type {BluetoothPrinterState} from '../utils/bluetoothPrinter';
import {
  compressImageFile,
  compressLogoFile,
  downloadTextFile,
  formatDateTime,
  todayStr,
} from '../utils/format';

interface BackupViewProps {
  db: PosDatabase;
  currentUser: UserAccount;
  syncStatus: SyncStatus;
  lastSyncAt: string | null;
  remoteVersion: number;
  btPrinter: BluetoothPrinterState & {
    connect: () => Promise<{ok: boolean; deviceName?: string; error?: string}>;
    disconnect: () => void;
    printTest: (settings: StoreSettings) => Promise<{ok: boolean; error?: string}>;
  };
  onSyncNow: () => Promise<boolean>;
  onUpdateSettings: (next: Partial<StoreSettings>) => void;
  onMarkBackupDone: () => void;
  onAddUser: (name: string, pin: string, role: UserRole) => Promise<{ok: boolean; error?: string}>;
  onUpdateUserPin: (userId: string, newPin: string) => Promise<{ok: boolean; error?: string}>;
  onToggleUserActive: (userId: string) => Promise<{ok: boolean; error?: string}>;
  onRestoreDB: (next: PosDatabase) => Promise<{ok: boolean; error?: string}>;
  onResetDemo: () => Promise<{ok: boolean; error?: string}>;
  onNotify: (msg: string, tone?: 'default' | 'error' | 'success') => void;
}

export const BackupView: React.FC<BackupViewProps> = ({
  db,
  currentUser,
  syncStatus,
  lastSyncAt,
  remoteVersion,
  btPrinter,
  onSyncNow,
  onUpdateSettings,
  onMarkBackupDone,
  onAddUser,
  onUpdateUserPin,
  onToggleUserActive,
  onRestoreDB,
  onResetDemo,
  onNotify,
}) => {
  const [storeName, setStoreName] = useState(db.settings.storeName);
  const [address, setAddress] = useState(db.settings.address);
  const [phone, setPhone] = useState(db.settings.phone);
  const [footerNote, setFooterNote] = useState(db.settings.footerNote);
  const [qrisMdr, setQrisMdr] = useState(String(db.settings.qrisMdrPercent));
  const [bankName, setBankName] = useState(db.settings.bankName || '');
  const [bankAccountNumber, setBankAccountNumber] = useState(db.settings.bankAccountNumber || '');
  const [bankAccountHolder, setBankAccountHolder] = useState(db.settings.bankAccountHolder || '');
  const [whatsappNumber, setWhatsappNumber] = useState(db.settings.whatsappNumber || '');
  const [instagramHandle, setInstagramHandle] = useState(db.settings.instagramHandle || '');
  const [tiktokHandle, setTiktokHandle] = useState(db.settings.tiktokHandle || '');
  const [bannerDrafts, setBannerDrafts] = useState<BannerItem[]>(() =>
    DEFAULT_BANNERS.map((fallback, idx) => ({
      ...fallback,
      ...(db.settings.banners?.[idx] || {}),
    })),
  );

  // Keep form drafts aligned when another device updates store settings.
  useEffect(() => {
    setStoreName(db.settings.storeName);
    setAddress(db.settings.address);
    setPhone(db.settings.phone);
    setFooterNote(db.settings.footerNote);
    setQrisMdr(String(db.settings.qrisMdrPercent));
    setBankName(db.settings.bankName || '');
    setBankAccountNumber(db.settings.bankAccountNumber || '');
    setBankAccountHolder(db.settings.bankAccountHolder || '');
    setWhatsappNumber(db.settings.whatsappNumber || '');
    setInstagramHandle(db.settings.instagramHandle || '');
    setTiktokHandle(db.settings.tiktokHandle || '');
    setBannerDrafts(
      DEFAULT_BANNERS.map((fallback, idx) => ({
        ...fallback,
        ...(db.settings.banners?.[idx] || {}),
      })),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [remoteVersion]);

  const [newUserName, setNewUserName] = useState('');
  const [newUserPin, setNewUserPin] = useState('');
  const [newUserRole, setNewUserRole] = useState<UserRole>('KASIR');
  const [pinDrafts, setPinDrafts] = useState<Record<string, string>>({});
  const [confirmReset, setConfirmReset] = useState(false);

  const handleSaveSettings = () => {
    onUpdateSettings({
      storeName: storeName.trim() || 'Dapur FM',
      address: address.trim(),
      phone: phone.trim(),
      footerNote: footerNote.trim(),
      qrisMdrPercent: Math.max(0, Math.min(10, Number(qrisMdr) || 0)),
      bankName: bankName.trim(),
      bankAccountNumber: bankAccountNumber.trim(),
      bankAccountHolder: bankAccountHolder.trim(),
      whatsappNumber: whatsappNumber.trim(),
      instagramHandle: instagramHandle.trim(),
      tiktokHandle: tiktokHandle.trim(),
      banners: bannerDrafts.map((b, idx) => ({
        ...b,
        imageUrl: db.settings.banners?.[idx]?.imageUrl || b.imageUrl,
        title: b.title.trim(),
        subtitle: b.subtitle.trim(),
      })),
    });
    onNotify('Pengaturan toko berhasil disimpan.', 'success');
  };

  const handleUploadLogo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressLogoFile(file, 256);
      onUpdateSettings({logoUrl: dataUrl});
      onNotify('Logo toko berhasil diperbarui di header, login, dan struk.', 'success');
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Gagal memproses file logo.',
        'error',
      );
    }
    e.target.value = '';
  };

  const handleResetLogo = () => {
    onUpdateSettings({logoUrl: null});
    onNotify('Logo dikembalikan ke ikon bawaan.', 'success');
  };

  const handleUploadQris = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      // Lossless PNG at 520px keeps QR modules crisp and reliably scannable
      const dataUrl = await compressLogoFile(file, 520);
      onUpdateSettings({qrisImageUrl: dataUrl});
      onNotify('Gambar QRIS berhasil diperbarui.', 'success');
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Gagal memproses gambar QRIS.',
        'error',
      );
    }
    e.target.value = '';
  };

  const handleRemoveQris = () => {
    onUpdateSettings({qrisImageUrl: null});
    onNotify('Gambar QRIS dihapus.', 'success');
  };

  const handleUploadBanner = async (idx: number, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressImageFile(file, 1080, 0.8);
      const current = DEFAULT_BANNERS.map((fallback, i) => ({
        ...fallback,
        ...(db.settings.banners?.[i] || {}),
        title: bannerDrafts[i]?.title ?? fallback.title,
        subtitle: bannerDrafts[i]?.subtitle ?? fallback.subtitle,
      }));
      current[idx] = {...current[idx], imageUrl: dataUrl};
      setBannerDrafts(current);
      onUpdateSettings({banners: current});
      onNotify(`Gambar Banner ${idx + 1} berhasil diperbarui.`, 'success');
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Gagal memproses gambar banner.',
        'error',
      );
    }
    e.target.value = '';
  };

  const handleResetBanner = (idx: number) => {
    const fallback = DEFAULT_BANNERS[idx];
    const current = DEFAULT_BANNERS.map((def, i) => ({
      ...def,
      ...(db.settings.banners?.[i] || {}),
      title: bannerDrafts[i]?.title ?? def.title,
      subtitle: bannerDrafts[i]?.subtitle ?? def.subtitle,
    }));
    current[idx] = {...fallback};
    setBannerDrafts(current);
    onUpdateSettings({banners: current});
    onNotify(`Banner ${idx + 1} dikembalikan ke bawaan.`, 'success');
  };

  const handleDownloadBackup = () => {
    downloadTextFile(
      `backup-dapur-fm-${todayStr()}.json`,
      JSON.stringify(db, null, 2),
      'application/json',
    );
    onMarkBackupDone();
    onNotify('File backup JSON berhasil diunduh.', 'success');
  };

  const handleRestoreFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as PosDatabase;
        if (!parsed.products || !parsed.settings || !parsed.users) {
          throw new Error('Invalid format');
        }
        const res = await onRestoreDB(parsed);
        if (!res.ok) {
          onNotify(res.error || 'Gagal memulihkan data ke server.', 'error');
          return;
        }
        onNotify('Data berhasil dipulihkan & disinkronkan ke semua perangkat.', 'success');
      } catch {
        onNotify('File backup tidak valid atau rusak.', 'error');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleAddUserSubmit = async () => {
    if (!newUserName.trim()) {
      onNotify('Nama pengguna wajib diisi.', 'error');
      return;
    }
    if (!/^\d{4}$/.test(newUserPin)) {
      onNotify('PIN harus tepat 4 digit angka.', 'error');
      return;
    }
    const res = await onAddUser(newUserName, newUserPin, newUserRole);
    if (!res.ok) {
      onNotify(res.error || 'Gagal menambahkan akun.', 'error');
      return;
    }
    setNewUserName('');
    setNewUserPin('');
    onNotify('Akun pengguna baru ditambahkan & disinkronkan.', 'success');
  };

  const handleSaveNewPin = async (userId: string) => {
    const nextPin = pinDrafts[userId] || '';
    if (!/^\d{4}$/.test(nextPin)) {
      onNotify('PIN baru harus tepat 4 digit angka.', 'error');
      return;
    }
    const res = await onUpdateUserPin(userId, nextPin);
    if (!res.ok) {
      onNotify(res.error || 'Gagal memperbarui PIN.', 'error');
      return;
    }
    setPinDrafts((prev) => ({...prev, [userId]: ''}));
    onNotify('PIN berhasil diperbarui di server untuk semua perangkat.', 'success');
  };

  return (
    <div className="space-y-6">
      {/* Store Profile */}
      <section className="surface-card rounded-2xl p-6">
        <h2 className="font-display text-xl font-semibold text-stone-900">
          Pengaturan Toko &amp; Struk 58mm
        </h2>

        {/* Custom Logo Uploader */}
        <div className="mt-5 flex flex-col gap-4 rounded-2xl border border-stone-200/80 bg-stone-50/70 p-4 sm:flex-row sm:items-center">
          <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-stone-200 bg-white p-2 shadow-sm">
            <img
              src={db.settings.logoUrl || '/icon.svg'}
              alt="Logo toko Dapur FM"
              referrerPolicy="no-referrer"
              className="h-full w-full object-contain"
            />
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-sm font-bold text-stone-900">Logo Toko</div>
            <p className="mt-0.5 text-xs text-stone-500">
              Mendukung PNG (transparan), JPG, WebP, atau SVG. Otomatis tampil di header, halaman
              login, tab browser, dan bagian atas struk 58mm.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <label className="btn-lacquer inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-xl px-4 text-xs font-semibold">
                <Upload className="h-3.5 w-3.5" />
                Ganti Logo
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/svg+xml"
                  className="hidden"
                  onChange={handleUploadLogo}
                />
              </label>
              {db.settings.logoUrl ? (
                <button
                  type="button"
                  onClick={handleResetLogo}
                  className="inline-flex min-h-[38px] items-center gap-1.5 whitespace-nowrap rounded-xl border border-stone-200 bg-white px-3.5 text-xs font-semibold text-stone-700 transition-colors hover:border-rose-300 hover:text-rose-800"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Pakai Logo Bawaan
                </button>
              ) : null}
            </div>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="st-name" className="block text-xs font-semibold text-slate-600">
              Nama Toko
            </label>
            <input
              id="st-name"
              type="text"
              value={storeName}
              onChange={(e) => setStoreName(e.target.value)}
              className="mt-1 min-h-[42px] w-full rounded-lg border border-slate-200 px-3 text-sm"
            />
          </div>
          <div>
            <label htmlFor="st-phone" className="block text-xs font-semibold text-slate-600">
              No. Telepon / WhatsApp
            </label>
            <input
              id="st-phone"
              type="text"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="mt-1 min-h-[42px] w-full rounded-lg border border-slate-200 px-3 font-mono text-sm"
            />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="st-addr" className="block text-xs font-semibold text-slate-600">
              Alamat Outlet
            </label>
            <input
              id="st-addr"
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="mt-1 min-h-[42px] w-full rounded-lg border border-slate-200 px-3 text-sm"
            />
          </div>
          <div>
            <label htmlFor="st-foot" className="block text-xs font-semibold text-slate-600">
              Catatan Kaki Struk
            </label>
            <input
              id="st-foot"
              type="text"
              value={footerNote}
              onChange={(e) => setFooterNote(e.target.value)}
              className="mt-1 min-h-[42px] w-full rounded-lg border border-slate-200 px-3 text-sm"
            />
          </div>
          <div>
            <label htmlFor="st-mdr" className="block text-xs font-semibold text-slate-600">
              Estimasi Potongan MDR QRIS (%)
            </label>
            <input
              id="st-mdr"
              type="number"
              step="0.1"
              min="0"
              max="10"
              value={qrisMdr}
              onChange={(e) => setQrisMdr(e.target.value)}
              className="mt-1 min-h-[42px] w-full rounded-lg border border-slate-200 px-3 font-mono text-sm tabular-nums"
            />
          </div>
        </div>

        <div className="mt-5 border-t border-stone-100 pt-5">
          <h3 className="text-sm font-bold text-stone-900">
            Media Sosial Toko (WhatsApp, Instagram &amp; TikTok)
          </h3>
          <p className="mt-0.5 text-xs text-stone-500">
            Otomatis ditampilkan sebagai tautan aktif di halaman login, footer kasir, struk cetak,
            dan struk WhatsApp.
          </p>
          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label htmlFor="st-wa" className="block text-xs font-semibold text-slate-600">
                WhatsApp (WA)
              </label>
              <input
                id="st-wa"
                type="text"
                value={whatsappNumber}
                onChange={(e) => setWhatsappNumber(e.target.value)}
                placeholder="Contoh: 0812-3456-7890"
                className="mt-1 min-h-[42px] w-full rounded-lg border border-slate-200 px-3 font-mono text-sm"
              />
            </div>
            <div>
              <label htmlFor="st-ig" className="block text-xs font-semibold text-slate-600">
                Instagram (IG)
              </label>
              <input
                id="st-ig"
                type="text"
                value={instagramHandle}
                onChange={(e) => setInstagramHandle(e.target.value)}
                placeholder="Contoh: @dapurfm.dimsum"
                className="mt-1 min-h-[42px] w-full rounded-lg border border-slate-200 px-3 text-sm"
              />
            </div>
            <div>
              <label htmlFor="st-tt" className="block text-xs font-semibold text-slate-600">
                TikTok
              </label>
              <input
                id="st-tt"
                type="text"
                value={tiktokHandle}
                onChange={(e) => setTiktokHandle(e.target.value)}
                placeholder="Contoh: @dapurfm.dimsum"
                className="mt-1 min-h-[42px] w-full rounded-lg border border-slate-200 px-3 text-sm"
              />
            </div>
          </div>
        </div>

        <div className="mt-5 border-t border-stone-100 pt-5">
          <h3 className="text-sm font-bold text-stone-900">
            Pembayaran Non-Tunai (QRIS &amp; Rekening Owner)
          </h3>
          <p className="mt-0.5 text-xs text-stone-500">
            Otomatis ditampilkan di layar pembayaran saat kasir memilih metode QRIS atau Transfer.
          </p>

          <div className="mt-4 flex flex-col gap-4 rounded-2xl border border-stone-200/80 bg-stone-50/70 p-4 sm:flex-row sm:items-center">
            <div className="flex h-28 w-28 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-stone-200 bg-white p-2 shadow-sm">
              {db.settings.qrisImageUrl ? (
                <img
                  src={db.settings.qrisImageUrl}
                  alt="Gambar QRIS Toko"
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-contain"
                />
              ) : (
                <span className="text-center text-[11px] font-medium text-stone-400">
                  Belum ada QRIS
                </span>
              )}
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-sm font-bold text-stone-900">Gambar QRIS Toko</div>
              <p className="mt-0.5 text-xs text-stone-500">
                Unggah foto atau tangkapan layar QRIS statis (disimpan tajam agar mudah dipindai
                pembeli dari layar kasir).
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <label className="btn-lacquer inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-xl px-4 text-xs font-semibold">
                  <Upload className="h-3.5 w-3.5" />
                  {db.settings.qrisImageUrl ? 'Ganti Gambar QRIS' : 'Upload Gambar QRIS'}
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="hidden"
                    onChange={handleUploadQris}
                  />
                </label>
                {db.settings.qrisImageUrl ? (
                  <button
                    type="button"
                    onClick={handleRemoveQris}
                    className="inline-flex min-h-[38px] items-center gap-1.5 whitespace-nowrap rounded-xl border border-stone-200 bg-white px-3.5 text-xs font-semibold text-stone-700 transition-colors hover:border-rose-300 hover:text-rose-800"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Hapus QRIS
                  </button>
                ) : null}
              </div>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label htmlFor="st-bank" className="block text-xs font-semibold text-stone-600">
                Nama Bank / E-Wallet
              </label>
              <input
                id="st-bank"
                type="text"
                value={bankName}
                onChange={(e) => setBankName(e.target.value)}
                placeholder="Contoh: BCA / Mandiri / BRI"
                className="mt-1 min-h-[42px] w-full rounded-xl border border-stone-200 px-3 text-sm"
              />
            </div>
            <div>
              <label htmlFor="st-rek" className="block text-xs font-semibold text-stone-600">
                Nomor Rekening Owner
              </label>
              <input
                id="st-rek"
                type="text"
                inputMode="numeric"
                value={bankAccountNumber}
                onChange={(e) => setBankAccountNumber(e.target.value)}
                placeholder="Contoh: 1234567890"
                className="mt-1 min-h-[42px] w-full rounded-xl border border-stone-200 px-3 font-mono text-sm tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="st-holder" className="block text-xs font-semibold text-stone-600">
                Atas Nama Rekening
              </label>
              <input
                id="st-holder"
                type="text"
                value={bankAccountHolder}
                onChange={(e) => setBankAccountHolder(e.target.value)}
                placeholder="Contoh: Dapur FM"
                className="mt-1 min-h-[42px] w-full rounded-xl border border-stone-200 px-3 text-sm"
              />
            </div>
          </div>
        </div>

        <div className="mt-5 border-t border-stone-100 pt-5">
          <h3 className="text-sm font-bold text-stone-900">
            Dekorasi Banner Kasir (3 Slide)
          </h3>
          <p className="mt-0.5 text-xs text-stone-500">
            Tampil di bawah judul <strong>Kasir Penjualan</strong> dan bisa digeser kiri-kanan
            seperti banner toko. Gunakan gambar rasio memanjang (16:9). Kosongkan judul jika gambar
            sudah berisi tulisan promo.
          </p>

          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
            {bannerDrafts.map((banner, idx) => {
              const previewUrl = db.settings.banners?.[idx]?.imageUrl || banner.imageUrl;
              return (
                <div
                  key={banner.id || idx}
                  className="flex flex-col gap-3 rounded-2xl border border-stone-200/80 bg-stone-50/70 p-3.5"
                >
                  <div className="relative aspect-[16/9] w-full overflow-hidden rounded-xl border border-stone-200 bg-stone-900">
                    <img
                      src={previewUrl || MENU_FALLBACK_PLACEHOLDER}
                      alt={`Pratinjau Banner ${idx + 1}`}
                      referrerPolicy="no-referrer"
                      onError={(e) => {
                        e.currentTarget.src = MENU_FALLBACK_PLACEHOLDER;
                      }}
                      className="h-full w-full object-cover"
                    />
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-stone-800">Banner {idx + 1}</span>
                    <div className="flex items-center gap-1.5">
                      <label className="btn-lacquer inline-flex min-h-[32px] cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg px-2.5 text-[11px] font-semibold">
                        <Upload className="h-3 w-3" />
                        Ganti
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          className="hidden"
                          onChange={(e) => handleUploadBanner(idx, e)}
                        />
                      </label>
                      <button
                        type="button"
                        onClick={() => handleResetBanner(idx)}
                        className="inline-flex min-h-[32px] items-center gap-1 whitespace-nowrap rounded-lg border border-stone-200 bg-white px-2.5 text-[11px] font-semibold text-stone-700 transition-colors hover:border-rose-300 hover:text-rose-800"
                      >
                        Reset
                      </button>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <input
                      type="text"
                      value={banner.title}
                      onChange={(e) => {
                        const val = e.target.value;
                        setBannerDrafts((prev) =>
                          prev.map((item, i) => (i === idx ? {...item, title: val} : item)),
                        );
                      }}
                      placeholder="Judul promo (opsional)"
                      aria-label={`Judul Banner ${idx + 1}`}
                      className="min-h-[38px] w-full rounded-xl border border-stone-200 bg-white px-3 text-xs text-stone-900 placeholder:text-stone-400"
                    />
                    <input
                      type="text"
                      value={banner.subtitle}
                      onChange={(e) => {
                        const val = e.target.value;
                        setBannerDrafts((prev) =>
                          prev.map((item, i) => (i === idx ? {...item, subtitle: val} : item)),
                        );
                      }}
                      placeholder="Subjudul singkat (opsional)"
                      aria-label={`Subjudul Banner ${idx + 1}`}
                      className="min-h-[38px] w-full rounded-xl border border-stone-200 bg-white px-3 text-xs text-stone-900 placeholder:text-stone-400"
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="mt-5 border-t border-stone-100 pt-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <h3 className="text-sm font-bold text-stone-900">
                Printer Thermal Bluetooth Langsung (ESC/POS)
              </h3>
              <p className="mt-0.5 text-xs text-stone-500">
                Hubungkan printer thermal Bluetooth langsung dari browser tanpa popup dialog print.
                Mendukung Chrome Android &amp; Desktop.
              </p>
            </div>
            <span
              className={`shrink-0 text-xs font-semibold ${
                btPrinter.connected ? 'text-teal-800' : 'text-stone-500'
              }`}
            >
              {btPrinter.connected
                ? `Terhubung · ${btPrinter.deviceName || 'Printer Thermal'}`
                : 'Belum terhubung'}
            </span>
          </div>

          <div className="mt-4 space-y-4 rounded-2xl border border-stone-200/80 bg-stone-50/70 p-4">
            {!btPrinter.supported ? (
              <p className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
                Browser ini belum mendukung Web Bluetooth. Gunakan{' '}
                <strong>Google Chrome (Android / laptop)</strong> untuk koneksi langsung, atau tetap
                gunakan tombol <strong>Cetak 58mm</strong> / aplikasi RawBT.
              </p>
            ) : null}

            <div className="flex flex-wrap items-center gap-2.5">
              {btPrinter.connected ? (
                <>
                  <button
                    type="button"
                    disabled={btPrinter.printing}
                    onClick={async () => {
                      const res = await btPrinter.printTest(db.settings);
                      onNotify(
                        res.ok
                          ? 'Struk tes berhasil dikirim ke printer Bluetooth.'
                          : res.error || 'Gagal mencetak struk tes.',
                        res.ok ? 'success' : 'error',
                      );
                    }}
                    className="inline-flex min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-xl bg-teal-800 px-4 text-xs font-semibold text-white hover:bg-teal-900 disabled:opacity-50"
                  >
                    {btPrinter.printing ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Printer className="h-3.5 w-3.5" />
                    )}
                    Tes Cetak
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      btPrinter.disconnect();
                      onNotify('Koneksi printer Bluetooth diputuskan.');
                    }}
                    className="inline-flex min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-xl border border-stone-200 bg-white px-4 text-xs font-semibold text-stone-700 hover:border-rose-300 hover:text-rose-800"
                  >
                    Putuskan Printer
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  disabled={!btPrinter.supported || btPrinter.connecting}
                  onClick={async () => {
                    const res = await btPrinter.connect();
                    if (res.ok) {
                      onUpdateSettings({bluetoothPrinterName: res.deviceName || 'Printer Thermal'});
                      onNotify(`Printer terhubung: ${res.deviceName || 'Printer Thermal'}.`, 'success');
                    } else if (res.error) {
                      onNotify(res.error, 'error');
                    }
                  }}
                  className="btn-lacquer inline-flex min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-xl px-4 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-45"
                >
                  {btPrinter.connecting ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Bluetooth className="h-3.5 w-3.5" />
                  )}
                  {btPrinter.connecting ? 'Menghubungkan...' : 'Hubungkan Printer Bluetooth'}
                </button>
              )}
              {!btPrinter.connected && db.settings.bluetoothPrinterName ? (
                <span className="text-xs text-stone-500">
                  Terakhir dipakai: <strong className="text-stone-700">{db.settings.bluetoothPrinterName}</strong>
                </span>
              ) : null}
            </div>

            {btPrinter.error ? (
              <p className="text-xs font-medium text-rose-800">{btPrinter.error}</p>
            ) : null}

            <div className="grid grid-cols-1 gap-3 border-t border-stone-200/70 pt-3.5 sm:grid-cols-2">
              <div>
                <div className="text-xs font-semibold text-stone-700">Lebar Kertas Thermal</div>
                <div className="mt-1.5 grid grid-cols-2 gap-1 rounded-xl bg-white p-1 border border-stone-200">
                  {(['58mm', '80mm'] as const).map((w) => (
                    <button
                      key={w}
                      type="button"
                      onClick={() => {
                        onUpdateSettings({paperWidth: w});
                        onNotify(`Lebar kertas diatur ke ${w}.`, 'success');
                      }}
                      className={`min-h-[34px] rounded-lg text-xs font-semibold transition-colors ${
                        (db.settings.paperWidth || '58mm') === w
                          ? 'bg-stone-900 text-white'
                          : 'text-stone-600 hover:text-stone-900'
                      }`}
                    >
                      {w === '58mm' ? '58mm (32 kol)' : '80mm (48 kol)'}
                    </button>
                  ))}
                </div>
              </div>

              <label className="flex cursor-pointer items-start gap-2.5 self-end rounded-xl border border-stone-200 bg-white px-3.5 py-2.5 text-xs text-stone-700">
                <input
                  type="checkbox"
                  checked={Boolean(db.settings.autoPrintBluetooth)}
                  onChange={(e) => {
                    onUpdateSettings({autoPrintBluetooth: e.target.checked});
                    onNotify(
                      e.target.checked
                        ? 'Cetak otomatis Bluetooth diaktifkan.'
                        : 'Cetak otomatis Bluetooth dinonaktifkan.',
                    );
                  }}
                  className="mt-0.5 h-4 w-4 accent-rose-800"
                />
                <span>
                  <strong className="text-stone-900">Cetak otomatis saat bayar selesai</strong>
                  <span className="mt-0.5 block text-[11px] text-stone-500">
                    Hanya aktif bila printer Bluetooth sedang terhubung.
                  </span>
                </span>
              </label>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={handleSaveSettings}
          className="btn-lacquer mt-5 min-h-[44px] rounded-xl px-6 text-sm font-semibold"
        >
          Simpan Pengaturan
        </button>
      </section>

      {/* User & PIN Management */}
      <section className="surface-card rounded-2xl p-6">
        <h2 className="font-display text-lg font-semibold text-stone-900">
          Pengguna &amp; PIN Login
        </h2>
        <p className="mt-0.5 text-xs text-stone-500">
          Owner memiliki akses penuh; Kasir hanya mengakses transaksi, shift, dan riwayat.
        </p>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs text-slate-500">
                <th className="py-2 pr-4 font-semibold">Nama</th>
                <th className="py-2 pr-4 font-semibold">Peran</th>
                <th className="py-2 pr-4 font-semibold">Status</th>
                <th className="py-2 pr-4 font-semibold">Ubah PIN (4 digit)</th>
                <th className="py-2 text-right font-semibold">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {db.users.map((u) => (
                <tr key={u.id}>
                  <td className="py-3 pr-4 font-semibold text-slate-900">{u.name}</td>
                  <td className="py-3 pr-4 text-xs font-medium text-slate-600">{u.role}</td>
                  <td
                    className={`py-3 pr-4 text-xs font-semibold ${
                      u.isActive ? 'text-emerald-700' : 'text-red-700'
                    }`}
                  >
                    {u.isActive ? 'Aktif' : 'Nonaktif'}
                  </td>
                  <td className="py-3 pr-4">
                    <div className="flex items-center gap-2">
                      <input
                        type="password"
                        maxLength={4}
                        inputMode="numeric"
                        value={pinDrafts[u.id] || ''}
                        onChange={(e) =>
                          setPinDrafts((prev) => ({
                            ...prev,
                            [u.id]: e.target.value.replace(/\D/g, ''),
                          }))
                        }
                        placeholder="PIN baru"
                        className="min-h-[34px] w-24 rounded-md border border-slate-200 px-2 font-mono text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => void handleSaveNewPin(u.id)}
                        className="min-h-[34px] whitespace-nowrap rounded-md border border-slate-200 px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        Simpan
                      </button>
                    </div>
                  </td>
                  <td className="py-3 text-right">
                    {u.id !== currentUser.id ? (
                      <button
                        type="button"
                        onClick={async () => {
                          const res = await onToggleUserActive(u.id);
                          if (!res.ok) {
                            onNotify(res.error || 'Gagal mengubah status akun.', 'error');
                          } else {
                            onNotify('Status akun diperbarui.', 'success');
                          }
                        }}
                        className="min-h-[34px] whitespace-nowrap rounded-md border border-slate-200 px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        {u.isActive ? 'Nonaktifkan' : 'Aktifkan'}
                      </button>
                    ) : (
                      <span className="text-xs text-slate-400">Sedang login</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-2 border-t border-slate-100 pt-4 sm:grid-cols-[1fr_120px_130px_auto]">
          <input
            type="text"
            value={newUserName}
            onChange={(e) => setNewUserName(e.target.value)}
            placeholder="Nama kasir / staff baru"
            className="min-h-[40px] rounded-lg border border-slate-200 px-3 text-sm"
          />
          <input
            type="password"
            maxLength={4}
            inputMode="numeric"
            value={newUserPin}
            onChange={(e) => setNewUserPin(e.target.value.replace(/\D/g, ''))}
            placeholder="PIN 4 digit"
            className="min-h-[40px] rounded-lg border border-slate-200 px-3 font-mono text-sm"
          />
          <select
            value={newUserRole}
            onChange={(e) => setNewUserRole(e.target.value as UserRole)}
            className="min-h-[40px] rounded-lg border border-slate-200 bg-white px-3 text-sm"
          >
            <option value="KASIR">Kasir</option>
            <option value="OWNER">Owner</option>
          </select>
          <button
            type="button"
            onClick={() => void handleAddUserSubmit()}
            className="inline-flex min-h-[40px] items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-slate-900 px-4 text-xs font-semibold text-white hover:bg-slate-800"
          >
            <UserPlus className="h-4 w-4" />
            Tambah
          </button>
        </div>
      </section>

      {/* Sinkronisasi Server & Backup */}
      <section className="surface-card rounded-2xl p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-display text-lg font-semibold text-stone-900">
              Sinkronisasi Multi-Perangkat &amp; Backup
            </h2>
            <p className="mt-1 text-xs text-stone-500">
              Data menu, logo, QRIS, banner, stok, member, shift, dan transaksi otomatis tersinkron
              real-time antar HP/tablet/laptop lewat server. Backup terakhir:{' '}
              <strong className="font-mono text-slate-700 tabular-nums">
                {db.settings.lastBackupAt ? formatDateTime(db.settings.lastBackupAt) : 'Belum pernah'}
              </strong>
            </p>
            <p className="mt-1 text-xs text-stone-600">
              Status server:{' '}
              <strong
                className={
                  syncStatus === 'synced'
                    ? 'text-teal-800'
                    : syncStatus === 'syncing'
                      ? 'text-stone-700'
                      : 'text-amber-700'
                }
              >
                {syncStatus === 'synced'
                  ? 'Tersinkron'
                  : syncStatus === 'syncing'
                    ? 'Menyinkronkan...'
                    : syncStatus === 'offline'
                      ? 'Offline (tersimpan sementara di perangkat)'
                      : syncStatus === 'error'
                        ? 'Gagal sinkron — coba lagi'
                        : 'Siap'}
              </strong>
              {lastSyncAt ? (
                <span className="ml-1.5 font-mono text-[11px] text-stone-400 tabular-nums">
                  · {formatDateTime(lastSyncAt)}
                </span>
              ) : null}
            </p>
          </div>
          <button
            type="button"
            onClick={async () => {
              const ok = await onSyncNow();
              if (ok) onNotify('Data terbaru berhasil disinkronkan dari server.', 'success');
            }}
            disabled={syncStatus === 'syncing'}
            className="inline-flex min-h-[40px] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-stone-200 bg-white px-4 text-xs font-semibold text-stone-800 transition-colors hover:bg-stone-50 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncStatus === 'syncing' ? 'animate-spin' : ''}`} />
            Sinkron Sekarang
          </button>
        </div>

        <div className="mt-4 flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={handleDownloadBackup}
            className="inline-flex min-h-[44px] items-center gap-2 whitespace-nowrap rounded-lg bg-emerald-700 px-4 text-sm font-semibold text-white hover:bg-emerald-800"
          >
            <Download className="h-4 w-4" />
            Download Backup (.json)
          </button>
          <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-800 hover:bg-slate-50">
            <Upload className="h-4 w-4" />
            Restore dari File (.json)
            <input type="file" accept=".json" className="hidden" onChange={handleRestoreFile} />
          </label>
          {!confirmReset ? (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="inline-flex min-h-[44px] items-center gap-2 whitespace-nowrap rounded-lg border border-red-200 bg-white px-4 text-sm font-semibold text-red-700 hover:bg-red-50"
            >
              <RotateCcw className="h-4 w-4" />
              Reset Data Demo
            </button>
          ) : (
            <div className="inline-flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-1.5">
              <span className="text-xs font-medium text-red-800">Hapus transaksi &amp; reset?</span>
              <button
                type="button"
                onClick={async () => {
                  const res = await onResetDemo();
                  setConfirmReset(false);
                  if (!res.ok) {
                    onNotify(res.error || 'Gagal mereset data.', 'error');
                    return;
                  }
                  onNotify('Data dikembalikan ke contoh awal di semua perangkat.', 'success');
                }}
                className="min-h-[32px] rounded-md bg-red-700 px-3 text-xs font-semibold text-white"
              >
                Ya, Reset
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="min-h-[32px] rounded-md bg-white px-3 text-xs font-medium text-slate-700"
              >
                Batal
              </button>
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
