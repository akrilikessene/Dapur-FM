import React, {useCallback, useEffect, useState} from 'react';
import {ArrowRight, Delete, Loader2, Lock} from 'lucide-react';
import type {UserAccount} from '../types/pos';
import {SocialLinks} from './SocialLinks';

interface PinLoginProps {
  storeName: string;
  address: string;
  phone: string;
  logoUrl: string | null;
  whatsappNumber?: string;
  instagramHandle?: string;
  tiktokHandle?: string;
  onVerifyPin: (pin: string) => Promise<{
    ok: boolean;
    user?: UserAccount;
    error?: string;
    remainingSec?: number;
  }>;
  onLogin: (user: UserAccount) => void;
  onBackToStorefront?: () => void;
}

export const PinLogin: React.FC<PinLoginProps> = ({
  storeName,
  address,
  phone,
  logoUrl,
  whatsappNumber,
  instagramHandle,
  tiktokHandle,
  onVerifyPin,
  onLogin,
  onBackToStorefront,
}) => {
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [lockedUntil, setLockedUntil] = useState<number>(0);
  const [remainingSec, setRemainingSec] = useState(0);

  useEffect(() => {
    if (lockedUntil <= Date.now()) {
      setRemainingSec(0);
      return;
    }
    const tick = () => {
      const left = Math.ceil((lockedUntil - Date.now()) / 1000);
      if (left <= 0) {
        setRemainingSec(0);
        setLockedUntil(0);
        setError('');
      } else {
        setRemainingSec(left);
      }
    };
    tick();
    const id = window.setInterval(tick, 500);
    return () => window.clearInterval(id);
  }, [lockedUntil]);

  const isLocked = remainingSec > 0;

  const verifyPin = useCallback(
    async (code: string) => {
      if (submitting || Date.now() < lockedUntil || code.length !== 4) return;
      setSubmitting(true);
      setError('');
      try {
        const res = await onVerifyPin(code);
        if (!res.ok || !res.user) {
          setPin('');
          if (res.remainingSec && res.remainingSec > 0) {
            setLockedUntil(Date.now() + res.remainingSec * 1000);
          }
          setError(res.error || 'PIN tidak sesuai.');
          return;
        }
        setLockedUntil(0);
        onLogin(res.user);
      } finally {
        setSubmitting(false);
      }
    },
    [lockedUntil, onLogin, onVerifyPin, submitting],
  );

  const pressDigit = useCallback(
    (digit: string) => {
      if (submitting || Date.now() < lockedUntil) return;
      setError('');
      setPin((prev) => {
        if (prev.length >= 4) return prev;
        const next = prev + digit;
        if (next.length === 4) {
          setTimeout(() => {
            void verifyPin(next);
          }, 80);
        }
        return next;
      });
    },
    [lockedUntil, submitting, verifyPin],
  );

  const handleBackspace = useCallback(() => {
    if (submitting || Date.now() < lockedUntil) return;
    setError('');
    setPin((prev) => prev.slice(0, -1));
  }, [lockedUntil, submitting]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key >= '0' && e.key <= '9') {
        pressDigit(e.key);
      } else if (e.key === 'Backspace') {
        handleBackspace();
      } else if (e.key === 'Enter' && pin.length === 4) {
        void verifyPin(pin);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleBackspace, pin, pressDigit, verifyPin]);

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#f4f3ef] px-4 py-8 sm:px-6">
      {/* Subtle architectural radial lighting */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-32 -left-32 h-96 w-96 rounded-full bg-rose-900/[0.06] blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-24 -bottom-24 h-96 w-96 rounded-full bg-stone-900/[0.05] blur-3xl"
      />

      <div className="surface-elevated relative z-10 grid w-full max-w-[960px] overflow-hidden rounded-3xl lg:grid-cols-[1.18fr_1fr]">
        {/* Left editorial dimsum showcase */}
        <div className="relative hidden flex-col justify-between overflow-hidden bg-stone-950 p-10 text-white lg:flex">
          <img
            src="/src/assets/images/dimsum_paket_mix_1798297766193.jpg"
            alt="Sajian dimsum hangat Dapur FM"
            referrerPolicy="no-referrer"
            className="absolute inset-0 h-full w-full object-cover opacity-55"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-t from-stone-950 via-stone-950/55 to-stone-950/40"
          />

          <div className="relative z-10 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <img
                src={logoUrl || '/icon.svg'}
                alt={`Logo ${storeName}`}
                referrerPolicy="no-referrer"
                className="h-9 w-9 rounded-xl bg-white/10 object-contain p-0.5 backdrop-blur-sm"
              />
              <span className="text-xs font-semibold tracking-[0.18em] text-stone-200 uppercase">
                Point of Sale
              </span>
            </div>
            <span className="text-xs text-stone-300">Tersinkron Server</span>
          </div>

          <div className="relative z-10 max-w-sm">
            <h1 className="font-display text-4xl font-semibold leading-[1.1] tracking-tight text-white">
              {storeName}
            </h1>
            <p className="mt-4 text-sm leading-relaxed text-stone-200/90">
              Ruang kasir modern untuk pencatatan pesanan cepat, kontrol stok butiran dan paket,
              rekonsiliasi laci shift, hingga laporan laba kotor harian.
            </p>
            <div className="mt-6 h-px w-16 bg-amber-300/60" />
            <div className="mt-4 flex flex-wrap gap-x-3 gap-y-1 text-xs text-stone-300">
              <span>{address}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{phone}</span>
            </div>
            <SocialLinks
              whatsappNumber={whatsappNumber}
              instagramHandle={instagramHandle}
              tiktokHandle={tiktokHandle}
              variant="dark"
              compact
              className="mt-3 gap-x-4 gap-y-2"
            />
          </div>
        </div>

        {/* Right PIN entry panel */}
        <div className="flex flex-col justify-center bg-white px-6 py-8 sm:px-10 sm:py-10">
          <div className="text-center">
            {logoUrl ? (
              <div className="mx-auto flex h-16 w-16 items-center justify-center overflow-hidden rounded-2xl border border-stone-200 bg-white p-1.5 shadow-sm">
                <img
                  src={logoUrl}
                  alt={`Logo ${storeName}`}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-contain"
                />
              </div>
            ) : (
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-stone-900 text-white shadow-md shadow-stone-900/20">
                <Lock className="h-5 w-5" />
              </div>
            )}
            <h2 className="mt-4 font-display text-2xl font-semibold tracking-tight text-stone-900 lg:hidden">
              {storeName}
            </h2>
            <h2 className="mt-4 hidden font-display text-2xl font-semibold tracking-tight text-stone-900 lg:block">
              Masuk Kasir
            </h2>
            <p className="mt-1.5 text-xs text-stone-500 sm:text-sm">
              Masukkan 4 digit PIN Anda untuk membuka sesi
            </p>
          </div>

          {/* Tactile PIN dots */}
          <div
            className="my-7 flex items-center justify-center gap-4"
            aria-label={`PIN terisi ${pin.length} dari 4`}
          >
            {[0, 1, 2, 3].map((idx) => (
              <div
                key={idx}
                className={`h-3.5 w-3.5 rounded-full transition-all duration-150 ${
                  idx < pin.length
                    ? 'scale-110 bg-rose-800 ring-4 ring-rose-100'
                    : 'border-2 border-stone-300 bg-stone-50'
                }`}
              />
            ))}
          </div>

          <div className="mb-3 min-h-[20px] text-center text-xs font-medium text-rose-800">
            {isLocked ? `Terkunci sementara. Tunggu ${remainingSec} detik.` : error}
          </div>

          {/* Numpad */}
          <div className="mx-auto grid w-full max-w-[276px] grid-cols-3 gap-3">
            {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
              <button
                key={d}
                type="button"
                disabled={isLocked || submitting}
                onClick={() => pressDigit(d)}
                className="flex h-14 items-center justify-center rounded-2xl border border-stone-200/80 bg-stone-50/70 font-mono text-lg font-semibold text-stone-900 transition-all duration-150 hover:border-stone-300 hover:bg-white active:scale-[0.95] active:bg-stone-100 disabled:cursor-not-allowed disabled:opacity-45"
              >
                {d}
              </button>
            ))}
            <button
              type="button"
              disabled={isLocked || submitting}
              onClick={handleBackspace}
              aria-label="Hapus digit PIN"
              className="flex h-14 items-center justify-center rounded-2xl border border-stone-200/80 bg-white text-stone-500 transition-all duration-150 hover:bg-stone-50 hover:text-stone-900 active:scale-[0.95] disabled:cursor-not-allowed disabled:opacity-45"
            >
              <Delete className="h-5 w-5" />
            </button>
            <button
              type="button"
              disabled={isLocked || submitting}
              onClick={() => pressDigit('0')}
              className="flex h-14 items-center justify-center rounded-2xl border border-stone-200/80 bg-stone-50/70 font-mono text-lg font-semibold text-stone-900 transition-all duration-150 hover:border-stone-300 hover:bg-white active:scale-[0.95] active:bg-stone-100 disabled:cursor-not-allowed disabled:opacity-45"
            >
              0
            </button>
            <button
              type="button"
              onClick={() => void verifyPin(pin)}
              disabled={isLocked || submitting || pin.length !== 4}
              aria-label="Masuk dengan PIN"
              className="btn-lacquer flex h-14 items-center justify-center rounded-2xl text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-35"
            >
              {submitting ? <Loader2 className="h-5 w-5 animate-spin" /> : <ArrowRight className="h-5 w-5" />}
            </button>
          </div>

          <p className="mt-7 text-center text-[11px] text-stone-400">
            Akses khusus staf &amp; pemilik terdaftar
          </p>
          {onBackToStorefront ? (
            <button
              type="button"
              onClick={onBackToStorefront}
              className="mt-2.5 text-center text-xs font-semibold text-stone-600 underline decoration-stone-300 underline-offset-4 transition-colors hover:text-stone-950"
            >
              Kembali ke Beranda Menu
            </button>
          ) : null}
          <SocialLinks
            whatsappNumber={whatsappNumber}
            instagramHandle={instagramHandle}
            tiktokHandle={tiktokHandle}
            variant="light"
            compact
            className="mt-3 justify-center lg:hidden"
          />
        </div>
      </div>
    </div>
  );
};
