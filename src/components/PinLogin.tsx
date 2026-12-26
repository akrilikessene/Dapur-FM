import React, {useCallback, useEffect, useState} from 'react';
import {ArrowRight, Delete, Lock} from 'lucide-react';
import type {StoreSettings, UserAccount} from '../types/pos';

interface PinLoginProps {
  settings: StoreSettings;
  users: UserAccount[];
  onLogin: (user: UserAccount) => void;
}

export const PinLogin: React.FC<PinLoginProps> = ({settings, users, onLogin}) => {
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');

  const verifyPin = useCallback(
    (code: string) => {
      const matched = users.find((u) => u.isActive && u.pin === code);
      if (!matched) {
        setError('PIN tidak ditemukan atau akun sedang dinonaktifkan.');
        setPin('');
        return;
      }
      setError('');
      onLogin(matched);
    },
    [onLogin, users],
  );

  const pressDigit = useCallback(
    (digit: string) => {
      setError('');
      setPin((prev) => {
        if (prev.length >= 4) return prev;
        const next = prev + digit;
        if (next.length === 4) {
          setTimeout(() => verifyPin(next), 100);
        }
        return next;
      });
    },
    [verifyPin],
  );

  const handleBackspace = useCallback(() => {
    setError('');
    setPin((prev) => prev.slice(0, -1));
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key >= '0' && e.key <= '9') {
        pressDigit(e.key);
      } else if (e.key === 'Backspace') {
        handleBackspace();
      } else if (e.key === 'Enter' && pin.length === 4) {
        verifyPin(pin);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleBackspace, pin, pressDigit, verifyPin]);

  const ownerDemo = users.find((u) => u.isActive && u.role === 'OWNER');
  const kasirDemo = users.find((u) => u.isActive && u.role === 'KASIR');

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
                src={settings.logoUrl || '/icon.svg'}
                alt={`Logo ${settings.storeName}`}
                referrerPolicy="no-referrer"
                className="h-9 w-9 rounded-xl bg-white/10 object-contain p-0.5 backdrop-blur-sm"
              />
              <span className="text-xs font-semibold tracking-[0.18em] text-stone-200 uppercase">
                Point of Sale
              </span>
            </div>
            <span className="text-xs text-stone-300">Offline-Ready</span>
          </div>

          <div className="relative z-10 max-w-sm">
            <h1 className="font-display text-4xl font-semibold leading-[1.1] tracking-tight text-white">
              {settings.storeName}
            </h1>
            <p className="mt-4 text-sm leading-relaxed text-stone-200/90">
              Ruang kasir modern untuk pencatatan pesanan cepat, kontrol stok butiran dan paket,
              rekonsiliasi laci shift, hingga laporan laba kotor harian.
            </p>
            <div className="mt-6 h-px w-16 bg-amber-300/60" />
            <div className="mt-4 flex flex-wrap gap-x-3 gap-y-1 text-xs text-stone-300">
              <span>{settings.address}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{settings.phone}</span>
            </div>
          </div>
        </div>

        {/* Right PIN entry panel */}
        <div className="flex flex-col justify-center bg-white px-6 py-8 sm:px-10 sm:py-10">
          <div className="text-center">
            {settings.logoUrl ? (
              <div className="mx-auto flex h-16 w-16 items-center justify-center overflow-hidden rounded-2xl border border-stone-200 bg-white p-1.5 shadow-sm">
                <img
                  src={settings.logoUrl}
                  alt={`Logo ${settings.storeName}`}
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
              {settings.storeName}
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
            {error}
          </div>

          {/* Numpad */}
          <div className="mx-auto grid w-full max-w-[276px] grid-cols-3 gap-3">
            {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => pressDigit(d)}
                className="flex h-14 items-center justify-center rounded-2xl border border-stone-200/80 bg-stone-50/70 font-mono text-lg font-semibold text-stone-900 transition-all duration-150 hover:border-stone-300 hover:bg-white active:scale-[0.95] active:bg-stone-100"
              >
                {d}
              </button>
            ))}
            <button
              type="button"
              onClick={handleBackspace}
              aria-label="Hapus digit PIN"
              className="flex h-14 items-center justify-center rounded-2xl border border-stone-200/80 bg-white text-stone-500 transition-all duration-150 hover:bg-stone-50 hover:text-stone-900 active:scale-[0.95]"
            >
              <Delete className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={() => pressDigit('0')}
              className="flex h-14 items-center justify-center rounded-2xl border border-stone-200/80 bg-stone-50/70 font-mono text-lg font-semibold text-stone-900 transition-all duration-150 hover:border-stone-300 hover:bg-white active:scale-[0.95] active:bg-stone-100"
            >
              0
            </button>
            <button
              type="button"
              onClick={() => verifyPin(pin)}
              disabled={pin.length !== 4}
              aria-label="Masuk dengan PIN"
              className="btn-lacquer flex h-14 items-center justify-center rounded-2xl text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-35"
            >
              <ArrowRight className="h-5 w-5" />
            </button>
          </div>

          {/* Demo shortcuts */}
          <div className="mt-7 border-t border-stone-100 pt-5 text-center">
            <span className="text-[11px] font-medium text-stone-400">
              Pintasan masuk untuk uji coba
            </span>
            <div className="mt-2.5 flex items-center justify-center gap-2.5">
              {ownerDemo ? (
                <button
                  type="button"
                  onClick={() => onLogin(ownerDemo)}
                  className="min-h-[38px] whitespace-nowrap rounded-xl border border-stone-200 bg-white px-4 text-xs font-semibold text-stone-800 transition-colors hover:border-stone-900 hover:bg-stone-900 hover:text-white"
                >
                  Owner · <span className="font-mono">{ownerDemo.pin}</span>
                </button>
              ) : null}
              {kasirDemo ? (
                <button
                  type="button"
                  onClick={() => onLogin(kasirDemo)}
                  className="min-h-[38px] whitespace-nowrap rounded-xl border border-stone-200 bg-white px-4 text-xs font-semibold text-stone-800 transition-colors hover:border-stone-900 hover:bg-stone-900 hover:text-white"
                >
                  Kasir · <span className="font-mono">{kasirDemo.pin}</span>
                </button>
              ) : null}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
