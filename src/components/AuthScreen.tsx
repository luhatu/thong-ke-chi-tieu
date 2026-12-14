import React, { useState } from 'react';
import { KeyRound, Play, RefreshCw, ShieldCheck } from 'lucide-react';

interface AuthScreenProps {
  message?: string;
  hasSavedKey: boolean;
  onSubmitKey: (key: string) => void;
  onEnterDemo: () => void;
  onRetry: () => void;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({
  message,
  hasSavedKey,
  onSubmitKey,
  onEnterDemo,
  onRetry,
}) => {
  const [rawInput, setRawInput] = useState('');
  const [err, setErr] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const s = rawInput.trim();
    const match = s.match(/[#&]k=([A-Za-z0-9]{20,100})/) || s.match(/^([A-Za-z0-9]{20,100})$/);
    if (!match) {
      setErr('Link hoặc mã bí mật không hợp lệ (cần mã từ 20 ký tự trở lên).');
      return;
    }
    setErr('');
    onSubmitKey(match[1]);
  };

  return (
    <div className="min-h-dvh flex items-center justify-center p-4 bg-[#F7F8FA] dark:bg-[#0F1419]">
      <div className="w-full max-w-md bg-white dark:bg-[#182026] border border-slate-200 dark:border-slate-800 rounded-3xl p-6 sm:p-8 shadow-sm">
        <div className="flex items-center gap-3 mb-5">
          <img
            src="icon.png"
            alt="Thống kê chi tiêu"
            className="w-12 h-12 rounded-2xl object-cover border border-slate-200 dark:border-slate-700"
          />
          <div>
            <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
              Thống kê chi tiêu
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Sổ thu chi dùng chung
            </p>
          </div>
        </div>

        {message && (
          <div className="mb-5 p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/60 text-sm text-amber-800 dark:text-amber-200">
            {message}
          </div>
        )}

        <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed mb-5">
          Mở ứng dụng bằng đường link riêng có chứa{' '}
          <code className="font-num text-[13px] bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 rounded">
            #k=...
          </code>{' '}
          hoặc dán đường link / mã bí mật của bạn vào bên dưới.
        </p>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label className="block text-[13px] font-medium text-slate-500 dark:text-slate-400 mb-1.5">
              Link riêng hoặc mã bí mật
            </label>
            <div className="relative">
              <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={rawInput}
                onChange={(e) => setRawInput(e.target.value)}
                placeholder="https://...#k=... hoặc mã bí mật"
                className="w-full h-11 pl-10 pr-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#EF5350]"
              />
            </div>
            {err && <p className="mt-1.5 text-[13px] text-red-600 dark:text-red-400">{err}</p>}
          </div>

          <button
            type="submit"
            className="w-full h-11 rounded-xl bg-[#EF5350] hover:bg-[#E53935] text-white font-semibold text-sm transition-colors flex items-center justify-center gap-2 cursor-pointer"
          >
            <ShieldCheck className="w-4 h-4" />
            Mở sổ của tôi
          </button>
        </form>

        <div className="mt-5 pt-5 border-t border-slate-100 dark:border-slate-800 flex flex-col gap-2.5">
          {hasSavedKey && (
            <button
              type="button"
              onClick={onRetry}
              className="w-full h-11 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-medium text-sm transition-colors flex items-center justify-center gap-2 cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              Thử kết nối lại
            </button>
          )}
          <button
            type="button"
            onClick={onEnterDemo}
            className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/60 text-slate-700 dark:text-slate-300 font-medium text-sm transition-colors flex items-center justify-center gap-2 cursor-pointer"
          >
            <Play className="w-4 h-4" />
            Xem thử giao diện với dữ liệu mẫu
          </button>
        </div>
      </div>
    </div>
  );
};
