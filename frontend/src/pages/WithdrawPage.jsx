// 회원 탈퇴(214-B) — 지시서-탈퇴-보완2.md. 진입: 설정 "로그인 계정" 상자 마지막 줄 "회원 탈퇴 →"
// 흐름: preview → (사유 칩·체크) → [탈퇴하기] → 인라인 확인 → DELETE /users/me → 로그아웃(서버 호출 생략) → 랜딩 + 토스트
import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, Loader2, AlertTriangle } from 'lucide-react';
import api from '../api/client';
import { useAuth } from '../contexts/AuthContext';

const REASONS = [
  { key: 'not_using', label: '안 써요' },
  { key: 'expensive', label: '비싸요' },
  { key: 'missing_feature', label: '기능 부족' },
  { key: 'other_service', label: '다른 서비스' },
  { key: 'other', label: '기타' },
];

export const WITHDRAWN_TOAST_KEY = 'withdrawn_toast';

export default function WithdrawPage() {
  const navigate = useNavigate();
  const { logout } = useAuth();
  const [pv, setPv] = useState(null);
  const [error, setError] = useState('');
  const [reason, setReason] = useState(null);
  const [checked, setChecked] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  const load = useCallback(() => {
    setError('');
    return api.get('/users/me/withdraw-preview')
      .then(({ data }) => setPv(data))
      .catch((err) => setError(err.response?.data?.detail || '정보를 불러오지 못했어요'));
  }, []);
  useEffect(() => { load(); }, [load]);

  const doWithdraw = async () => {
    setBusy(true);
    setMsg('');
    try {
      await api.delete('/users/me', { data: { reason, confirm: true } });
    } catch (err) {
      const d = err.response?.data?.detail;
      setMsg(typeof d === 'string' ? d : '탈퇴하지 못했어요. 잠시 후 다시 시도해 주세요');
      setBusy(false);
      setConfirming(false);
      load();
      return;
    }
    // 토큰은 이미 무효(401) — 랜딩으로 먼저 옮긴 뒤 로그아웃(보호 라우트가 /login으로 보내지 않게)
    sessionStorage.setItem(WITHDRAWN_TOAST_KEY, '1');
    navigate('/', { replace: true });
    await logout({ skipServer: true });
  };

  if (error) {
    return (
      <div className="max-w-lg mx-auto glass-card p-6 text-center space-y-3">
        <p className="text-sm text-red-500 dark:text-red-400">{error}</p>
        <button type="button" onClick={load} className="text-sm font-bold text-comic-orange underline">다시 시도</button>
      </div>
    );
  }
  if (!pv) return <div className="py-20 text-center text-gray-400"><Loader2 className="inline animate-spin" /></div>;

  const pk = pv.packets || {};
  const li = 'text-sm text-gray-700 dark:text-gray-200 break-keep';

  return (
    <div className="max-w-lg mx-auto space-y-4 pb-10" data-testid="withdraw-page">
      <Link to="/settings" className="flex items-center gap-1 text-sm text-gray-500 dark:text-gray-400 no-underline hover:text-comic-orange">
        <ArrowLeft size={16} /> 설정
      </Link>
      <h1 className="text-xl font-bold font-serif text-ink-black dark:text-white">정말 떠나시나요</h1>

      <section className="glass-card p-4 sm:p-6 space-y-2" data-testid="withdraw-deleted">
        <h2 className="text-sm font-bold text-gray-700 dark:text-gray-200">지워지는 것</h2>
        <ul className="space-y-1">
          <li className={li}>· 내 작품 {pv.works}개</li>
          {pv.public_works > 0 && <li className={li}>· 공개한 작품 {pv.public_works}개는 바로 내려가요</li>}
          {pv.reports > 0 && <li className={li}>· 마케팅 리포트 {pv.reports}개</li>}
          <li className={li}>· 프로필(작가명·소개·프로필 사진)</li>
        </ul>
      </section>

      <section className="glass-card p-4 sm:p-6 space-y-2" data-testid="withdraw-kept">
        <h2 className="text-sm font-bold text-gray-700 dark:text-gray-200">남는 것</h2>
        <ul className="space-y-1">
          <li className={li}>· 결제·패킷 사용 기록은 법에 따라 보관해요</li>
          <li className={li}>· 남긴 댓글은 "탈퇴한 사용자"로 남아요</li>
          <li className={li}>· 백업본은 최대 15일 뒤 자동으로 지워져요</li>
        </ul>
      </section>

      {pk.balance > 0 && (
        <section className="rounded-2xl p-4 bg-amber-50 dark:bg-amber-900/20 border border-amber-300 dark:border-amber-700/60 space-y-2" data-testid="withdraw-packets">
          <p className="text-sm font-bold text-amber-800 dark:text-amber-300 flex items-start gap-1.5 break-keep">
            <AlertTriangle size={16} className="shrink-0 mt-0.5" />
            <span>남은 {pk.balance}패킷은 탈퇴하면 사라져요.{pk.has_paid ? ' 유료 충전분 환불은 탈퇴 전에 문의해 주세요' : ''}</span>
          </p>
          {pk.has_paid && (
            <Link to="/inquiries/new" className="inline-block text-xs font-bold text-amber-700 dark:text-amber-300 underline">문의하기</Link>
          )}
        </section>
      )}

      {!pv.can_withdraw ? (
        <section className="glass-card p-4 sm:p-6" data-testid="withdraw-blocked">
          <p className="text-sm font-bold text-gray-700 dark:text-gray-200 break-keep">{pv.blocked_reason}</p>
        </section>
      ) : (
        <section className="glass-card p-4 sm:p-6 space-y-4">
          <div>
            <p className="text-sm font-bold text-gray-700 dark:text-gray-200 mb-2">떠나는 이유 <span className="text-[11px] font-normal text-gray-400">(선택)</span></p>
            <div className="flex flex-wrap gap-2" data-testid="withdraw-reasons">
              {REASONS.map(r => (
                <button key={r.key} type="button" onClick={() => setReason(reason === r.key ? null : r.key)}
                  className={`px-3 py-1.5 rounded-full text-xs font-bold border transition-colors ${reason === r.key
                    ? 'bg-gray-800 text-white border-gray-800 dark:bg-white dark:text-gray-900 dark:border-white'
                    : 'bg-white dark:bg-night-bg text-gray-600 dark:text-gray-300 border-border dark:border-night-border'}`}>
                  {r.label}
                </button>
              ))}
            </div>
          </div>

          <label className="flex items-center gap-2 text-sm text-gray-700 dark:text-gray-200 cursor-pointer select-none">
            <input type="checkbox" checked={checked} onChange={e => { setChecked(e.target.checked); if (!e.target.checked) setConfirming(false); }}
              className="w-4 h-4 accent-gray-800 dark:accent-white" data-testid="withdraw-check" />
            위 내용을 확인했어요
          </label>

          {!confirming ? (
            <button type="button" onClick={() => setConfirming(true)} disabled={!checked} data-testid="withdraw-submit"
              className="w-full py-3 rounded-xl text-sm font-bold bg-gray-800 text-white dark:bg-white dark:text-gray-900 disabled:opacity-40">
              탈퇴하기
            </button>
          ) : (
            <div className="rounded-xl border border-gray-300 dark:border-night-border p-3 space-y-2" data-testid="withdraw-confirm">
              <p className="text-sm font-bold text-gray-800 dark:text-gray-100">되돌릴 수 없어요</p>
              {/* (보완 3) 강조 반전 — 탈퇴는 테두리만, 취소를 채움 */}
              <div className="flex gap-2">
                <button type="button" onClick={doWithdraw} disabled={busy} data-testid="withdraw-final"
                  className="flex-1 py-2.5 rounded-xl text-sm font-medium bg-transparent border border-gray-300 dark:border-white/20 text-gray-500 dark:text-gray-400 disabled:opacity-60 flex items-center justify-center gap-1">
                  {busy && <Loader2 size={14} className="animate-spin" />} 정말 탈퇴
                </button>
                <button type="button" onClick={() => setConfirming(false)} disabled={busy} data-testid="withdraw-cancel"
                  className="flex-1 py-2.5 rounded-xl text-sm font-bold bg-gray-800 text-white dark:bg-white dark:text-gray-900 disabled:opacity-60">
                  취소
                </button>
              </div>
            </div>
          )}
          {msg && <p className="text-sm text-red-500 dark:text-red-400" data-testid="withdraw-msg">{msg}</p>}
        </section>
      )}
    </div>
  );
}
