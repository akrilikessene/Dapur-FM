import React, {useMemo, useState} from 'react';
import {Plus, Search, Star} from 'lucide-react';
import type {Member, StoreSettings, UserRole} from '../types/pos';
import {rp, uid} from '../utils/format';
import {Modal} from './Modal';

interface MembersViewProps {
  members: Member[];
  settings: StoreSettings;
  userRole: UserRole;
  onSaveMember: (member: Member, isEdit: boolean) => void;
  onDeleteMember: (memberId: string) => void;
  onAdjustPoints: (memberId: string, delta: number, reason: string) => void;
  onUpdatePointRules: (earnPerAmount: number, pointValue: number) => void;
  onNotify: (msg: string, tone?: 'default' | 'error' | 'success') => void;
}

export const MembersView: React.FC<MembersViewProps> = ({
  members,
  settings,
  userRole,
  onSaveMember,
  onDeleteMember,
  onAdjustPoints,
  onUpdatePointRules,
  onNotify,
}) => {
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<Member | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [notes, setNotes] = useState('');

  const [pointTarget, setPointTarget] = useState<Member | null>(null);
  const [pointDelta, setPointDelta] = useState('5');
  const [pointMode, setPointMode] = useState<'ADD' | 'SUB'>('ADD');
  const [pointReason, setPointReason] = useState('');

  const [earnPerDraft, setEarnPerDraft] = useState(String(settings.memberEarnPerAmount || 10000));
  const [pointValDraft, setPointValDraft] = useState(String(settings.memberPointValue || 500));

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return members;
    return members.filter(
      (m) =>
        m.name.toLowerCase().includes(q) ||
        m.phone.toLowerCase().includes(q) ||
        m.notes.toLowerCase().includes(q),
    );
  }, [members, search]);

  const totalPoints = useMemo(
    () => members.reduce((s, m) => s + (m.points || 0), 0),
    [members],
  );
  const totalSpent = useMemo(
    () => members.reduce((s, m) => s + (m.totalSpent || 0), 0),
    [members],
  );

  const openEditor = (member?: Member) => {
    if (member) {
      setIsNew(false);
      setEditing(member);
      setName(member.name);
      setPhone(member.phone);
      setNotes(member.notes);
    } else {
      setIsNew(true);
      setEditing({
        id: uid('mem'),
        name: '',
        phone: '',
        points: 0,
        totalSpent: 0,
        visitCount: 0,
        notes: '',
        createdAt: new Date().toISOString(),
      });
      setName('');
      setPhone('');
      setNotes('');
    }
  };

  const handleSave = () => {
    if (!editing) return;
    if (!name.trim()) {
      onNotify('Nama member wajib diisi.', 'error');
      return;
    }
    onSaveMember(
      {
        ...editing,
        name: name.trim(),
        phone: phone.trim(),
        notes: notes.trim(),
      },
      !isNew,
    );
    onNotify(isNew ? 'Member baru berhasil didaftarkan.' : 'Data member diperbarui.', 'success');
    setEditing(null);
  };

  const handleSavePoints = () => {
    if (!pointTarget) return;
    const abs = Math.max(0, Math.round(Number(pointDelta) || 0));
    if (abs <= 0) {
      onNotify('Jumlah poin harus lebih dari 0.', 'error');
      return;
    }
    const delta = pointMode === 'ADD' ? abs : -abs;
    onAdjustPoints(pointTarget.id, delta, pointReason);
    onNotify(`Poin ${pointTarget.name} berhasil diperbarui.`, 'success');
    setPointTarget(null);
  };

  return (
    <div className="space-y-6">
      {/* KPI Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="surface-obsidian rounded-2xl p-5">
          <div className="text-xs font-medium text-stone-300">Total Member Terdaftar</div>
          <div className="mt-1.5 font-mono text-2xl font-bold text-white tabular-nums">
            {members.length} pelanggan
          </div>
          <div className="mt-1 text-[11px] text-stone-400">
            Aktif mengumpulkan poin belanja
          </div>
        </div>
        <div className="surface-card rounded-2xl p-5">
          <div className="text-xs text-stone-500">Total Poin Beredar</div>
          <div className="mt-1.5 font-mono text-2xl font-bold text-teal-800 tabular-nums">
            {totalPoints.toLocaleString('id-ID')} poin
          </div>
          <div className="mt-1 text-[11px] text-stone-500 tabular-nums">
            Senilai {rp(totalPoints * (settings.memberPointValue || 500))}
          </div>
        </div>
        <div className="surface-card rounded-2xl p-5">
          <div className="text-xs text-stone-500">Akumulasi Belanja Member</div>
          <div className="mt-1.5 font-mono text-2xl font-bold text-stone-900 tabular-nums">
            {rp(totalSpent)}
          </div>
          <div className="mt-1 text-[11px] text-stone-500 tabular-nums">
            1 poin tiap belanja {rp(settings.memberEarnPerAmount || 10000)}
          </div>
        </div>
      </div>

      {/* Member Directory */}
      <section className="surface-card rounded-2xl p-6">
        <div className="flex flex-col gap-3 border-b border-stone-100 pb-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-display text-xl font-semibold text-stone-900">
              Daftar Member &amp; Poin
            </h2>
            <p className="text-xs text-stone-500">
              Pilih member di layar Kasir untuk otomatis menambah atau menukar poin menjadi potongan
              harga
            </p>
          </div>
          <button
            type="button"
            onClick={() => openEditor()}
            className="btn-lacquer inline-flex min-h-[42px] items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-4 text-xs font-semibold"
          >
            <Plus className="h-4 w-4" />
            Tambah Member
          </button>
        </div>

        <div className="relative mt-4 max-w-sm">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-stone-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nama atau nomor WhatsApp..."
            className="min-h-[42px] w-full rounded-full border border-stone-200 bg-white pr-4 pl-10 text-sm placeholder:text-stone-400 focus:border-rose-800 focus:outline-none focus:ring-2 focus:ring-rose-100"
          />
        </div>

        {filtered.length === 0 ? (
          <p className="mt-6 text-center text-sm text-stone-500">
            {members.length === 0
              ? 'Belum ada member terdaftar.'
              : 'Tidak ada member yang cocok dengan pencarian.'}
          </p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-stone-200 text-xs text-stone-500">
                  <th className="py-2.5 pr-4 font-semibold">Nama Member</th>
                  <th className="py-2.5 pr-4 font-semibold">No. HP / WhatsApp</th>
                  <th className="py-2.5 pr-4 text-right font-semibold">Poin</th>
                  <th className="py-2.5 pr-4 text-right font-semibold">Kunjungan</th>
                  <th className="py-2.5 pr-4 text-right font-semibold">Total Belanja</th>
                  <th className="py-2.5 text-right font-semibold">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {filtered.map((m) => (
                  <tr key={m.id} className="hover:bg-stone-50/70">
                    <td className="py-3 pr-4">
                      <div className="font-semibold text-stone-900">{m.name}</div>
                      {m.notes ? (
                        <div className="text-[11px] text-stone-500">{m.notes}</div>
                      ) : null}
                    </td>
                    <td className="py-3 pr-4 font-mono text-xs text-stone-600 tabular-nums">
                      {m.phone || '-'}
                    </td>
                    <td className="py-3 pr-4 text-right font-mono font-bold text-teal-800 tabular-nums">
                      {m.points.toLocaleString('id-ID')}
                    </td>
                    <td className="py-3 pr-4 text-right font-mono text-xs text-stone-600 tabular-nums">
                      {m.visitCount}x
                    </td>
                    <td className="py-3 pr-4 text-right font-mono text-xs font-semibold text-stone-900 tabular-nums">
                      {rp(m.totalSpent)}
                    </td>
                    <td className="py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        {userRole === 'OWNER' ? (
                          <button
                            type="button"
                            onClick={() => {
                              setPointTarget(m);
                              setPointMode('ADD');
                              setPointDelta('5');
                              setPointReason('');
                            }}
                            className="inline-flex min-h-[34px] items-center gap-1 whitespace-nowrap rounded-xl border border-stone-200 bg-white px-2.5 text-xs font-semibold text-stone-700 hover:bg-stone-50"
                          >
                            <Star className="h-3.5 w-3.5" />
                            Poin
                          </button>
                        ) : null}
                        <button
                          type="button"
                          onClick={() => openEditor(m)}
                          className="min-h-[34px] whitespace-nowrap rounded-xl border border-stone-200 bg-white px-2.5 text-xs font-medium text-stone-700 hover:bg-stone-50"
                        >
                          Edit
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Point Rules (Owner Only) */}
      {userRole === 'OWNER' ? (
        <section className="surface-card rounded-2xl p-6">
          <h2 className="font-display text-lg font-semibold text-stone-900">
            Aturan Poin Member
          </h2>
          <p className="mt-0.5 text-xs text-stone-500">
            Sesuaikan berapa rupiah perolehan 1 poin dan nilai potongan setiap 1 poin saat ditukar.
          </p>
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
            <div>
              <label htmlFor="pt-earn" className="block text-xs font-semibold text-stone-600">
                Minimal belanja untuk 1 poin (Rp)
              </label>
              <input
                id="pt-earn"
                type="number"
                min={1000}
                step={1000}
                value={earnPerDraft}
                onChange={(e) => setEarnPerDraft(e.target.value)}
                className="mt-1 min-h-[42px] w-full rounded-xl border border-stone-200 px-3 font-mono text-sm tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="pt-val" className="block text-xs font-semibold text-stone-600">
                Nilai tukar 1 poin (Rp)
              </label>
              <input
                id="pt-val"
                type="number"
                min={0}
                step={100}
                value={pointValDraft}
                onChange={(e) => setPointValDraft(e.target.value)}
                className="mt-1 min-h-[42px] w-full rounded-xl border border-stone-200 px-3 font-mono text-sm tabular-nums"
              />
            </div>
            <button
              type="button"
              onClick={() => {
                const earn = Math.max(1000, Math.round(Number(earnPerDraft) || 10000));
                const val = Math.max(0, Math.round(Number(pointValDraft) || 0));
                onUpdatePointRules(earn, val);
                onNotify('Aturan poin member disimpan.', 'success');
              }}
              className="btn-lacquer min-h-[42px] whitespace-nowrap rounded-xl px-5 text-xs font-semibold"
            >
              Simpan Aturan
            </button>
          </div>
        </section>
      ) : null}

      {/* Modal: Add/Edit Member */}
      {editing ? (
        <Modal
          title={isNew ? 'Tambah Member Baru' : `Edit Member: ${editing.name}`}
          onClose={() => setEditing(null)}
          maxWidthClass="max-w-sm"
        >
          <div className="space-y-3.5">
            <div>
              <label htmlFor="mem-name" className="block text-xs font-semibold text-stone-600">
                Nama Lengkap / Panggilan
              </label>
              <input
                id="mem-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Contoh: Bu Rina"
                className="mt-1 min-h-[42px] w-full rounded-xl border border-stone-200 px-3 text-sm"
              />
            </div>
            <div>
              <label htmlFor="mem-phone" className="block text-xs font-semibold text-stone-600">
                Nomor HP / WhatsApp
              </label>
              <input
                id="mem-phone"
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="0812-xxxx-xxxx"
                className="mt-1 min-h-[42px] w-full rounded-xl border border-stone-200 px-3 font-mono text-sm tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="mem-note" className="block text-xs font-semibold text-stone-600">
                Catatan Favorit (opsional)
              </label>
              <input
                id="mem-note"
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Contoh: Suka chili oil ekstra"
                className="mt-1 min-h-[42px] w-full rounded-xl border border-stone-200 px-3 text-sm"
              />
            </div>
            <div className="flex items-center gap-2 pt-2">
              {!isNew && userRole === 'OWNER' ? (
                <button
                  type="button"
                  onClick={() => {
                    onDeleteMember(editing.id);
                    onNotify(`${editing.name} dihapus.`);
                    setEditing(null);
                  }}
                  className="min-h-[44px] rounded-xl border border-rose-200 bg-white px-4 text-xs font-semibold text-rose-800 hover:bg-rose-50"
                >
                  Hapus
                </button>
              ) : null}
              <button
                type="button"
                onClick={handleSave}
                className="btn-lacquer min-h-[44px] flex-1 rounded-xl text-sm font-bold"
              >
                Simpan Member
              </button>
            </div>
          </div>
        </Modal>
      ) : null}

      {/* Modal: Manual Point Adjust */}
      {pointTarget ? (
        <Modal
          title={`Koreksi Poin: ${pointTarget.name}`}
          subtitle={`Saldo saat ini: ${pointTarget.points} poin`}
          onClose={() => setPointTarget(null)}
          maxWidthClass="max-w-sm"
        >
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-1 rounded-xl bg-stone-100 p-1">
              <button
                type="button"
                onClick={() => setPointMode('ADD')}
                className={`min-h-[38px] rounded-lg text-xs font-semibold ${
                  pointMode === 'ADD' ? 'bg-white text-stone-900 shadow-sm' : 'text-stone-600'
                }`}
              >
                Tambah Poin
              </button>
              <button
                type="button"
                onClick={() => setPointMode('SUB')}
                className={`min-h-[38px] rounded-lg text-xs font-semibold ${
                  pointMode === 'SUB' ? 'bg-white text-stone-900 shadow-sm' : 'text-stone-600'
                }`}
              >
                Kurangi Poin
              </button>
            </div>
            <div>
              <label htmlFor="adj-pt" className="block text-xs font-semibold text-stone-600">
                Jumlah Poin
              </label>
              <input
                id="adj-pt"
                type="number"
                min={1}
                value={pointDelta}
                onChange={(e) => setPointDelta(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-stone-200 px-3 font-mono text-sm tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="adj-rsn" className="block text-xs font-semibold text-stone-600">
                Alasan (opsional)
              </label>
              <input
                id="adj-rsn"
                type="text"
                value={pointReason}
                onChange={(e) => setPointReason(e.target.value)}
                placeholder="Contoh: Bonus ulang tahun"
                className="mt-1 min-h-[42px] w-full rounded-xl border border-stone-200 px-3 text-sm"
              />
            </div>
            <button
              type="button"
              onClick={handleSavePoints}
              className="btn-lacquer min-h-[46px] w-full rounded-xl text-sm font-bold"
            >
              Simpan Perubahan Poin
            </button>
          </div>
        </Modal>
      ) : null}
    </div>
  );
};
