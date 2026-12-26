import React, {useState} from 'react';
import {Download} from 'lucide-react';
import {usePWAInstall} from '../hooks/usePWAInstall';
import {Modal} from './Modal';

export const PWAInstallButton: React.FC = () => {
  const {isInstallable, isInstalled, isIOS, install} = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className="flex min-h-[38px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-stone-200 bg-white px-3.5 text-xs font-semibold text-stone-800 transition-colors hover:border-stone-900 hover:bg-stone-900 hover:text-white"
      >
        <Download className="h-3.5 w-3.5" />
        Install App
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="flex min-h-[38px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-stone-200 bg-white px-3.5 text-xs font-semibold text-stone-800 transition-colors hover:border-stone-900 hover:bg-stone-900 hover:text-white"
        >
          <Download className="h-3.5 w-3.5" />
          Install di iOS
        </button>

        {showIOSGuide ? (
          <Modal
            title="Install di iPhone / iPad"
            onClose={() => setShowIOSGuide(false)}
            maxWidthClass="max-w-sm"
          >
            <ol className="space-y-2 text-sm text-slate-700">
              <li>1. Ketuk tombol <strong>Bagikan (Share)</strong> di toolbar Safari.</li>
              <li>2. Gulir ke bawah lalu pilih <strong>Tambahkan ke Layar Utama</strong>.</li>
              <li>3. Ketuk <strong>Tambah</strong> agar ikon Kasir Dapur FM muncul seperti aplikasi.</li>
            </ol>
            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="mt-4 flex min-h-[44px] w-full items-center justify-center rounded-lg bg-slate-900 text-sm font-semibold text-white"
            >
              Mengerti
            </button>
          </Modal>
        ) : null}
      </>
    );
  }

  return null;
};
