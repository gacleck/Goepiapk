import { useState } from 'react';
import {
  Award,
  Check,
  Gift,
  LogOut,
  MapPin,
  Phone,
  ShieldCheck,
  User as UserIcon,
} from 'lucide-react';
import {
  doc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { formatRupiah } from '../data/seedCatalog';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import type { LoyaltyLog, LoyaltyReward, Order, UserProfile } from '../types';

interface ProfileLoyaltyViewProps {
  userProfile: UserProfile | null;
  orders: Order[];
  loyaltyLogs: LoyaltyLog[];
  rewards: LoyaltyReward[];
  onSignIn: () => void;
  onSignOut: () => void;
  onSelectOrder: (order: Order) => void;
  onClaimRewardVoucher: (code: string) => void;
}

export function ProfileLoyaltyView({
  userProfile,
  orders,
  loyaltyLogs,
  rewards,
  onSignIn,
  onSignOut,
  onSelectOrder,
  onClaimRewardVoucher,
}: ProfileLoyaltyViewProps) {
  const [name, setName] = useState(userProfile?.name || '');
  const [phone, setPhone] = useState(userProfile?.phone || '');
  const [address, setAddress] = useState(userProfile?.address || '');
  const [otpInput, setOtpInput] = useState('');
  const [sentOtp, setSentOtp] = useState<string | null>(null);
  const [phoneVerified, setPhoneVerified] = useState(Boolean(userProfile?.phone));
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileNotice, setProfileNotice] = useState('');
  const [redeemingId, setRedeemingId] = useState<string | null>(null);

  if (!userProfile) {
    return (
      <div className="max-w-lg mx-auto py-12 px-4">
        <div className="bg-white rounded-2xl border border-[#4A2E1B]/12 p-6 sm:p-8 text-center space-y-4">
          <div className="w-14 h-14 mx-auto rounded-full bg-[#FAF6F2] border border-[#4A2E1B]/15 flex items-center justify-center text-[#9E5329]">
            <UserIcon className="w-7 h-7" />
          </div>
          <h2 className="font-[var(--font-display)] text-2xl font-bold text-[#4A2E1B]">
            Gabung Member Braga Poin
          </h2>
          <p className="text-sm text-[#4A2E1B]/75 leading-relaxed">
            Masuk untuk kumpulkan Braga Poin setiap transaksi, lacak pesanan kopi secara
            real-time, dan simpan alamat pengiriman di Bandung.
          </p>
          <button
            type="button"
            onClick={onSignIn}
            className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-[#4A2E1B] hover:bg-[#3A2314] text-white text-sm font-semibold transition-colors"
          >
            Masuk dengan Akun Google
          </button>
        </div>
      </div>
    );
  }

  const handleSendOtp = () => {
    if (!phone.trim() || phone.trim().length < 9) {
      setProfileNotice('Masukkan nomor WhatsApp/HP yang valid terlebih dahulu.');
      return;
    }
    const generated = String(Math.floor(1000 + Math.random() * 9000));
    setSentOtp(generated);
    setPhoneVerified(false);
    setProfileNotice(`Simulasi kode OTP WhatsApp dikirim: ${generated}`);
  };

  const handleVerifyOtp = () => {
    if (sentOtp && otpInput.trim() === sentOtp) {
      setPhoneVerified(true);
      setSentOtp(null);
      setOtpInput('');
      setProfileNotice('Nomor WhatsApp berhasil diverifikasi.');
    } else {
      setProfileNotice('Kode OTP tidak cocok. Silakan periksa kembali.');
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    setProfileNotice('');
    try {
      await updateDoc(doc(db, 'users', userProfile.uid), {
        name: name.trim() || userProfile.name,
        phone: phone.trim(),
        address: address.trim(),
        updatedAt: serverTimestamp(),
      });
      setProfileNotice('Profil dan alamat pengiriman Bandung berhasil disimpan.');
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `users/${userProfile.uid}`);
    } finally {
      setSavingProfile(false);
    }
  };

  const handleRedeemReward = async (reward: LoyaltyReward) => {
    if (userProfile.points < reward.pointsCost) return;
    setRedeemingId(reward.id);
    try {
      const nextPoints = userProfile.points - reward.pointsCost;
      await updateDoc(doc(db, 'users', userProfile.uid), {
        points: nextPoints,
        updatedAt: serverTimestamp(),
      });
      const logId = `log_${Date.now()}_${Math.floor(100 + Math.random() * 900)}`;
      await setDoc(doc(db, 'loyalty_logs', logId), {
        id: logId,
        userId: userProfile.uid,
        orderId: '',
        type: 'redeem',
        pointsDelta: -reward.pointsCost,
        description: `Tukar ${reward.title} (Kode: ${reward.voucherCode})`,
        createdAt: serverTimestamp(),
      });
      onClaimRewardVoucher(reward.voucherCode);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `users/${userProfile.uid}`);
    } finally {
      setRedeemingId(null);
    }
  };

  const nextTierThreshold =
    userProfile.points < 150 ? 150 : userProfile.points < 500 ? 500 : 500;
  const progressPct = Math.min(100, Math.round((userProfile.points / nextTierThreshold) * 100));

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-6 space-y-8">
      {/* Digital Loyalty Card + Profile Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-5 bg-[#4A2E1B] text-[#FAF6F2] rounded-2xl p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <span className="text-xs tracking-wide text-[#FAF6F2]/75">
                Kartu Keanggotaan Digital
              </span>
              <Award className="w-5 h-5 text-[#E5A97C]" />
            </div>
            <h2 className="mt-2 font-[var(--font-display)] text-2xl font-bold">
              Braga Poin · {userProfile.tier}
            </h2>
            <p className="mt-4 text-4xl font-bold font-mono tabular-nums text-white">
              {userProfile.points}{' '}
              <span className="text-sm font-sans font-normal text-[#FAF6F2]/75">poin</span>
            </p>
          </div>

          <div className="mt-6 space-y-2">
            <div className="flex justify-between text-xs text-[#FAF6F2]/80">
              <span>Progres Level Tier</span>
              <span className="tabular-nums">
                {userProfile.points >= 500
                  ? 'Tier Tertinggi Tercapai'
                  : `${userProfile.points} / ${nextTierThreshold} poin`}
              </span>
            </div>
            <div className="h-2 rounded-full bg-white/15 overflow-hidden">
              <div
                className="h-full bg-[#9E5329] rounded-full transition-all"
                style={{ width: `${progressPct}%` }}
              />
            </div>
            <p className="text-[11px] text-[#FAF6F2]/70 pt-1">
              Reguler (0+) · Penikmat Braga (150+) · Sultan Braga (500+)
            </p>
          </div>
        </div>

        {/* Profile & WhatsApp OTP Verification Form */}
        <form
          onSubmit={handleSaveProfile}
          className="lg:col-span-7 bg-white rounded-2xl border border-[#4A2E1B]/12 p-6 space-y-4"
        >
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base font-bold text-[#4A2E1B]">Profil & Alamat Bandung</h3>
              <p className="text-xs text-[#4A2E1B]/65">{userProfile.email}</p>
            </div>
            <button
              type="button"
              onClick={onSignOut}
              className="min-h-[38px] px-3 py-1.5 rounded-xl border border-[#4A2E1B]/15 text-xs font-medium text-[#4A2E1B] hover:bg-[#FAF6F2] flex items-center gap-1.5"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Keluar</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="prof-name" className="block text-xs font-medium text-[#4A2E1B] mb-1">
                Nama Lengkap
              </label>
              <input
                id="prof-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#4A2E1B]/15 bg-[#FAF6F2] text-sm focus:outline-none focus:ring-2 focus:ring-[#9E5329]"
              />
            </div>
            <div>
              <label htmlFor="prof-phone" className="block text-xs font-medium text-[#4A2E1B] mb-1">
                Nomor WhatsApp / HP
              </label>
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Phone className="w-3.5 h-3.5 text-[#4A2E1B]/45 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    id="prof-phone"
                    type="tel"
                    value={phone}
                    onChange={(e) => {
                      setPhone(e.target.value);
                      setPhoneVerified(false);
                    }}
                    placeholder="0812xxxxxxxx"
                    className="w-full min-h-[42px] pl-8 pr-3 py-2 rounded-xl border border-[#4A2E1B]/15 bg-[#FAF6F2] text-sm font-mono focus:outline-none focus:ring-2 focus:ring-[#9E5329]"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleSendOtp}
                  className="min-h-[42px] px-3 rounded-xl bg-[#FAF6F2] border border-[#4A2E1B]/20 text-xs font-semibold text-[#4A2E1B] whitespace-nowrap hover:border-[#9E5329]"
                >
                  {phoneVerified ? 'Terverifikasi' : 'Kirim OTP'}
                </button>
              </div>
            </div>
          </div>

          {sentOtp && (
            <div className="p-3 rounded-xl bg-[#FAF6F2] border border-[#9E5329]/25 flex flex-wrap items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#9E5329]" />
              <input
                type="text"
                maxLength={4}
                value={otpInput}
                onChange={(e) => setOtpInput(e.target.value)}
                placeholder="4 digit OTP"
                className="w-28 min-h-[36px] px-2.5 rounded-lg border border-[#4A2E1B]/20 bg-white text-sm font-mono"
              />
              <button
                type="button"
                onClick={handleVerifyOtp}
                className="min-h-[36px] px-3 rounded-lg bg-[#9E5329] text-white text-xs font-semibold"
              >
                Verifikasi OTP
              </button>
            </div>
          )}

          <div>
            <label htmlFor="prof-addr" className="block text-xs font-medium text-[#4A2E1B] mb-1">
              Alamat Pengiriman Utama (Area Bandung)
            </label>
            <div className="relative">
              <MapPin className="w-4 h-4 text-[#4A2E1B]/45 absolute left-3 top-3" />
              <input
                id="prof-addr"
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Jl. Riau No. 45, Bandung Wetan"
                className="w-full min-h-[42px] pl-9 pr-3 py-2 rounded-xl border border-[#4A2E1B]/15 bg-[#FAF6F2] text-sm focus:outline-none focus:ring-2 focus:ring-[#9E5329]"
              />
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 pt-1">
            <p className="text-xs text-[#9E5329] font-medium">{profileNotice}</p>
            <button
              type="submit"
              disabled={savingProfile}
              className="min-h-[42px] px-5 py-2 rounded-xl bg-[#4A2E1B] hover:bg-[#3A2314] text-white text-xs font-semibold transition-colors inline-flex items-center gap-1.5"
            >
              <Check className="w-3.5 h-3.5" />
              <span>{savingProfile ? 'Menyimpan...' : 'Simpan Profil'}</span>
            </button>
          </div>
        </form>
      </div>

      {/* Katalog Tukar Braga Poin */}
      <section className="space-y-4">
        <div>
          <h3 className="text-lg font-bold text-[#4A2E1B]">Tukar Braga Poin</h3>
          <p className="text-xs text-[#4A2E1B]/70">
            Tukarkan poinmu dengan voucher potongan harga langsung di Goedang Kopi Braga.
          </p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {rewards
            .filter((r) => r.isActive)
            .map((reward) => {
              const enough = userProfile.points >= reward.pointsCost;
              return (
                <div
                  key={reward.id}
                  className="bg-white rounded-2xl border border-[#4A2E1B]/12 p-5 flex items-center justify-between gap-4"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 text-xs font-semibold text-[#9E5329] tabular-nums">
                      <Gift className="w-4 h-4" />
                      <span>{reward.pointsCost} Braga Poin</span>
                    </div>
                    <h4 className="text-sm font-bold text-[#4A2E1B]">{reward.title}</h4>
                    <p className="text-xs text-[#4A2E1B]/70">{reward.description}</p>
                  </div>
                  <button
                    type="button"
                    disabled={!enough || redeemingId === reward.id}
                    onClick={() => handleRedeemReward(reward)}
                    className={`min-h-[42px] px-4 py-2 rounded-xl text-xs font-semibold shrink-0 transition-colors ${
                      enough
                        ? 'bg-[#9E5329] hover:bg-[#864521] text-white'
                        : 'bg-neutral-100 text-neutral-400 cursor-not-allowed'
                    }`}
                  >
                    {redeemingId === reward.id ? 'Menukar...' : 'Tukar Poin'}
                  </button>
                </div>
              );
            })}
        </div>
      </section>

      {/* Riwayat Transaksi & Mutasi Poin */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white rounded-2xl border border-[#4A2E1B]/12 p-5 space-y-4">
          <h3 className="text-base font-bold text-[#4A2E1B]">Riwayat Transaksi</h3>
          {orders.length === 0 ? (
            <p className="text-xs text-[#4A2E1B]/65 py-6 text-center">
              Belum ada transaksi. Pesan kopi pertamamu hari ini!
            </p>
          ) : (
            <div className="divide-y divide-[#4A2E1B]/10">
              {orders.map((order) => (
                <button
                  key={order.id}
                  type="button"
                  onClick={() => onSelectOrder(order)}
                  className="w-full py-3.5 text-left flex items-center justify-between gap-3 hover:bg-[#FAF6F2]/60 transition-colors px-1 rounded-lg"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-mono text-[#4A2E1B]/70 tabular-nums">
                      {order.orderNumber} · {order.status}
                    </p>
                    <p className="text-sm font-semibold text-[#4A2E1B] truncate mt-0.5">
                      {order.itemsSummary}
                    </p>
                  </div>
                  <span className="text-sm font-bold font-mono tabular-nums text-[#9E5329] shrink-0">
                    {formatRupiah(order.totalAmount)}
                  </span>
                </button>
              ))}
            </div>
          )}
        </section>

        <section className="bg-white rounded-2xl border border-[#4A2E1B]/12 p-5 space-y-4">
          <h3 className="text-base font-bold text-[#4A2E1B]">Riwayat Braga Poin</h3>
          {loyaltyLogs.length === 0 ? (
            <p className="text-xs text-[#4A2E1B]/65 py-6 text-center">
              Poin akan tercatat otomatis saat pesanan selesai diracik.
            </p>
          ) : (
            <div className="divide-y divide-[#4A2E1B]/10">
              {loyaltyLogs.map((log) => (
                <div
                  key={log.id}
                  className="py-3 flex items-center justify-between gap-3 text-xs"
                >
                  <p className="text-[#4A2E1B]">{log.description}</p>
                  <span
                    className={`font-mono font-bold tabular-nums shrink-0 ${
                      log.pointsDelta >= 0 ? 'text-emerald-700' : 'text-[#9E5329]'
                    }`}
                  >
                    {log.pointsDelta >= 0 ? `+${log.pointsDelta}` : log.pointsDelta} pts
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
