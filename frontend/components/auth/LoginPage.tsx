import React, { useState } from 'react';
import { useSchool } from '../../context/SchoolContext';
import { LuxuryCrest } from '../common/LuxuryCrest';
import { 
  ShieldCheck, Lock, User, Eye, EyeOff, 
  LogIn, AlertCircle, GraduationCap, HelpCircle, ChevronDown, ChevronUp, ArrowLeft, Send, CheckCircle2
} from 'lucide-react';

export const LoginPage: React.FC = () => {
  const { loginWithCredentials, schoolProfile } = useSchool();

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [mode, setMode] = useState<'login' | 'forgot'>('login');
  const [fgUser, setFgUser] = useState('');
  const [fgName, setFgName] = useState('');
  const [fgContact, setFgContact] = useState('');
  const [fgDone, setFgDone] = useState('');

  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage('');
    setIsLoading(true);
    try {
      const res = await fetch('/api/auth/user/forgot', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: fgUser, name: fgName, contact: fgContact }),
      });
      const d = await res.json().catch(() => null);
      if (d?.success) setFgDone(d.message);
      else setErrorMessage(d?.message || 'Gagal mengirim permintaan. Coba lagi.');
    } catch {
      setErrorMessage('Server tidak dapat dihubungi. Coba lagi nanti.');
    }
    setIsLoading(false);
  };
  const backToLogin = () => { setMode('login'); setFgDone(''); setErrorMessage(''); };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage('');
    if (!username.trim() || !password.trim()) {
      setErrorMessage('Harap masukkan nama pengguna dan kata sandi Anda.');
      return;
    }

    setIsLoading(true);

    const res = await loginWithCredentials(username, password);
    setIsLoading(false);
    if (!res.success) {
      setErrorMessage(res.message || 'Nama pengguna atau kata sandi tidak cocok. Silakan periksa kembali!');
    }
  };

  const inputCls = "w-full pl-10 pr-4 py-3 rounded-xl bg-amber-50/60 border border-amber-100 focus:border-amber-500 focus:bg-white focus:ring-2 focus:ring-amber-500/20 text-slate-800 placeholder-slate-400 text-xs outline-none transition font-medium";

  return (
    <div className="min-h-screen grid lg:grid-cols-2 bg-white text-slate-800 selection:bg-amber-500 selection:text-white">
      {/* Panel kiri: foto sekolah (diunggah Admin) */}
      <aside className="relative hidden lg:flex flex-col justify-between overflow-hidden text-white p-10 bg-gradient-to-br from-amber-800 via-amber-900 to-amber-950">
        {schoolProfile.loginPhoto && (
          <img src={schoolProfile.loginPhoto} alt="" className="absolute inset-0 w-full h-full object-cover" />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-amber-950/90 via-amber-950/55 to-amber-950/30" />

        <div className="relative z-10 flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-white/15 backdrop-blur border border-white/25 flex items-center justify-center overflow-hidden">
            {schoolProfile.logo
              ? <img src={schoolProfile.logo} alt="Logo" className="w-full h-full object-contain p-1" />
              : <GraduationCap className="w-6 h-6" />}
          </div>
          <div className="leading-tight">
            <div className="font-bold text-lg">{schoolProfile.name}</div>
            <div className="text-[11px] text-white/75">Sistem Informasi Akademik Terpadu</div>
          </div>
        </div>

        <div className="relative z-10 space-y-4 max-w-md">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 backdrop-blur border border-white/25 text-[10px] font-semibold tracking-wide">
            <ShieldCheck className="w-3 h-3" /> Sistem Akademik Modern
          </span>
          <h1 className="text-5xl font-extrabold tracking-tight">
            SIAKAD<span className="text-amber-300">04</span>
          </h1>
          <p className="text-sm text-white/85 leading-relaxed">
            Platform terpadu untuk mengelola seluruh aktivitas akademik siswa, guru, dan administrasi sekolah dalam satu sistem yang modern, cepat, dan aman.
          </p>
        </div>

        <div className="relative z-10 flex items-center gap-2 text-[11px] text-white/75">
          <ShieldCheck className="w-3.5 h-3.5" /> Koneksi Aman & Terenkripsi
        </div>
      </aside>

      {/* Panel kanan: form */}
      <main className="flex flex-col justify-between p-6 sm:p-10 bg-gradient-to-br from-white via-white to-amber-50/60">
        <div className="lg:hidden flex items-center gap-3">
          <LuxuryCrest size="sm" showSubtitle={false} />
          <div className="text-xs font-bold text-slate-800">{schoolProfile.name}</div>
        </div>

        <div className="w-full max-w-md mx-auto py-8 space-y-6 flex-1 flex flex-col justify-center">
          <div className="space-y-1.5">
            <h2 className="text-2xl font-extrabold text-slate-900">
              {mode === 'forgot' ? 'Pemulihan Kata Sandi' : 'Selamat Datang 👋'}
            </h2>
            <p className="text-xs text-slate-500">
              {mode === 'forgot' ? 'Kirim permintaan ke Administrator sekolah.' : 'Masuk ke akun SIAKAD Anda untuk melanjutkan.'}
            </p>
          </div>

          {errorMessage && (
            <div className="p-3.5 rounded-2xl bg-red-500/10 border border-red-500/30 text-red-600 text-xs flex items-center gap-2.5">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          {mode === 'forgot' && (
            fgDone ? (
              <div className="space-y-4 text-center">
                <CheckCircle2 className="w-10 h-10 text-amber-600 mx-auto" />
                <p className="text-xs text-slate-600">{fgDone}</p>
                <button type="button" onClick={backToLogin} className="text-xs font-bold text-amber-700 hover:underline cursor-pointer">Kembali ke halaman masuk</button>
              </div>
            ) : (
              <form onSubmit={handleForgotSubmit} className="space-y-4" autoComplete="off">
                <p className="text-xs text-slate-500">Isi data berikut. Administrator akan memeriksa lalu memberi Anda kata sandi baru.</p>
                {[
                  { l: 'Username / NISN / NIP', v: fgUser, set: setFgUser, req: true, ph: 'Contoh: NISN siswa' },
                  { l: 'Nama Lengkap', v: fgName, set: setFgName, req: true, ph: 'Sesuai data sekolah' },
                  { l: 'No. WhatsApp (opsional)', v: fgContact, set: setFgContact, req: false, ph: 'Agar mudah dihubungi' },
                ].map(f => (
                  <div key={f.l} className="space-y-1.5">
                    <label className="text-[10px] font-bold uppercase tracking-wider text-slate-600">{f.l}</label>
                    <input required={f.req} value={f.v} onChange={e => f.set(e.target.value)} placeholder={f.ph} autoComplete="off"
                      className="w-full px-4 py-3 rounded-xl bg-amber-50/60 border border-amber-100 focus:border-amber-500 focus:bg-white text-slate-800 placeholder-slate-400 text-xs outline-none transition font-medium" />
                  </div>
                ))}
                <button type="submit" disabled={isLoading}
                  className="w-full py-3 rounded-xl bg-gradient-to-r from-amber-500 to-amber-700 text-white font-bold text-xs shadow-lg shadow-amber-500/25 cursor-pointer flex items-center justify-center gap-2">
                  {isLoading ? <span className="inline-block w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" /> : <><Send className="w-4 h-4" /><span>Kirim Permintaan</span></>}
                </button>
                <button type="button" onClick={backToLogin} className="w-full flex items-center justify-center gap-1.5 text-xs text-slate-500 hover:text-amber-700 cursor-pointer">
                  <ArrowLeft className="w-3.5 h-3.5" /> Kembali ke halaman masuk
                </button>
              </form>
            )
          )}

          {mode === 'login' && <>
            <form onSubmit={handleLoginSubmit} className="space-y-4" autoComplete="off">
              <div className="space-y-1.5">
                <label className="text-[10px] font-bold uppercase tracking-wider text-slate-600">Username / NISN / NIP</label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-amber-600"><User className="w-4 h-4" /></div>
                  <input type="text" id="input-username" name="siakad-login-id" required autoFocus autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false}
                    data-lpignore="true" data-1p-ignore="true" value={username} onChange={(e) => setUsername(e.target.value)}
                    placeholder="Masukkan username atau NISN..." className={inputCls} />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-[10px] font-bold uppercase tracking-wider text-slate-600">Password</label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-amber-600"><Lock className="w-4 h-4" /></div>
                  <input type={showPassword ? 'text' : 'password'} id="input-password" name="siakad-login-secret" required autoComplete="new-password" autoCorrect="off" autoCapitalize="off" spellCheck={false}
                    data-lpignore="true" data-1p-ignore="true" value={password} onChange={(e) => setPassword(e.target.value)}
                    placeholder="Masukkan kata sandi..." className={inputCls + ' pr-10'} />
                  <button type="button" onClick={() => setShowPassword(!showPassword)}
                    className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-slate-500 hover:text-slate-700 cursor-pointer"
                    title={showPassword ? 'Sembunyikan sandi' : 'Tampilkan sandi'}>
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                <div className="flex justify-end">
                  <button type="button" onClick={() => { setMode('forgot'); setErrorMessage(''); }}
                    className="text-[11px] font-semibold text-amber-700 hover:underline cursor-pointer">Lupa password?</button>
                </div>
              </div>

              <button type="submit" id="btn-submit-login" disabled={isLoading}
                className="w-full py-3 rounded-xl bg-gradient-to-r from-amber-500 to-amber-700 hover:from-amber-600 hover:to-amber-800 text-white font-bold text-xs shadow-lg shadow-amber-500/25 active:scale-[0.99] transition cursor-pointer flex items-center justify-center gap-2 disabled:opacity-70">
                {isLoading ? (
                  <span className="inline-block w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                ) : (<><LogIn className="w-4 h-4" /><span>Masuk ke Akun</span></>)}
              </button>
            </form>

            <div className="rounded-2xl border border-amber-100 bg-amber-50/60 p-3">
              <button type="button" onClick={() => setShowHelp(!showHelp)}
                className="w-full flex items-center justify-between text-[11px] text-slate-600 hover:text-amber-700 transition cursor-pointer">
                <span className="flex items-center gap-1.5"><HelpCircle className="w-3.5 h-3.5 text-amber-600" /> Bantuan akun sekolah</span>
                {showHelp ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              </button>
              {showHelp && (
                <div className="mt-2.5 text-[11px] space-y-1.5 text-slate-500">
                  <p>• <strong className="text-slate-800">Siswa:</strong> username <code className="text-amber-700">siswa</code> atau nomor NISN</p>
                  <p className="italic">Lupa kata sandi? Gunakan tautan "Lupa password?" atau hubungi Administrator Sekolah.</p>
                </div>
              )}
            </div>
          </>}
        </div>

        <footer className="text-[11px] text-slate-500 flex flex-col sm:flex-row items-center justify-between gap-1">
          <span>© {new Date().getFullYear()} {schoolProfile.name} • NPSN {schoolProfile.npsn}</span>
          <span>Jl. Monumen Pancasila Sakti No.12, RT.1/RW.2, Lubang Buaya, Kec. Cipayung, Kota Jakarta Timur, Daerah Khusus Ibukota Jakarta 13810</span>
        </footer>
      </main>
    </div>
  );
};
