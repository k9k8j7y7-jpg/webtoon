import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useLocation } from 'react-router-dom';
import { X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';

// 댓글 신고 사유(서버 REPORT_REASONS와 같은 키)
export const COMMENT_REPORT_REASONS = [
  { value: 'spam', label: '스팸·광고' },
  { value: 'abuse', label: '욕설·비방' },
  { value: 'sexual', label: '음란·선정' },
  { value: 'other', label: '기타' },
];

// (222) 작품 신고 = 댓글 사유 + 저작권(서버 EPISODE_REPORT_REASONS)
export const EPISODE_REPORT_REASONS = [
  { value: 'copyright', label: '저작권 침해' },
  ...COMMENT_REPORT_REASONS,
];

/**
 * 신고 모달 — 댓글·작품 공용. onSubmit(reason)은 실패 시 throw, 결과는 모달 안에 표시(alert 없음).
 * 항상 어두운 화면(뷰어·랜딩)에서 뜨므로 색은 고정.
 */
export default function ReportModal({ title, reasons, onClose, onSubmit }) {
  const { user } = useAuth();
  const location = useLocation();
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');
  const [shield, setShield] = useState(true); // 여는 탭의 고스트 클릭 방지

  useEffect(() => {
    const t = setTimeout(() => setShield(false), 350);
    return () => clearTimeout(t);
  }, []);

  const submit = async () => {
    setBusy(true);
    setError('');
    try {
      await onSubmit(reason);
      setDone(true);
    } catch (err) {
      const d = err.response?.data?.detail;
      setError(typeof d === 'string' ? d : '신고하지 못했어요. 잠시 후 다시 시도해 주세요');
    } finally {
      setBusy(false);
    }
  };

  return createPortal(
    <div className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-black/60 p-4" onClick={shield ? undefined : onClose}>
      <div data-testid="report-modal" className="w-full max-w-sm bg-[#141a2e] border border-white/10 rounded-2xl shadow-2xl p-5 text-white" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-base font-bold">{title}</h3>
          <button type="button" onClick={onClose} className="p-1 text-gray-400 hover:text-white" aria-label="닫기"><X size={18} /></button>
        </div>
        {!user ? (
          <div className="space-y-4" data-testid="report-login">
            <p className="text-sm text-gray-300 break-keep">로그인하면 신고할 수 있어요. 로그인 없이는 페이지 아래 이메일로 알려 주세요.</p>
            <Link to="/login" state={{ from: location.pathname }} className="flex items-center justify-center h-10 rounded-full text-sm font-bold bg-white/10 text-white no-underline">로그인</Link>
          </div>
        ) : done ? (
          <div className="space-y-4" data-testid="report-done">
            <p className="text-sm text-gray-200 break-keep">신고했어요. 운영팀이 확인할게요.</p>
            <button type="button" onClick={onClose} className="w-full h-10 rounded-full text-sm font-bold bg-white/10 text-white">닫기</button>
          </div>
        ) : (
          <>
            <div className="space-y-2">
              {reasons.map((r) => (
                <label key={r.value} className={`flex items-center gap-3 px-3 py-2.5 rounded-xl border cursor-pointer ${reason === r.value ? 'border-cyan-400/60 bg-cyan-500/10' : 'border-white/10'}`}>
                  <input type="radio" name="report-reason" value={r.value} checked={reason === r.value} onChange={() => setReason(r.value)} className="accent-cyan-400" />
                  <span className="text-sm">{r.label}</span>
                </label>
              ))}
            </div>
            {error && <p className="mt-3 text-xs font-bold text-red-400">{error}</p>}
            <div className="mt-4 flex gap-2">
              <button type="button" onClick={onClose} className="flex-1 h-10 rounded-full text-sm font-bold bg-white/10 text-gray-300">취소</button>
              <button type="button" onClick={submit} disabled={!reason || busy} data-testid="report-submit"
                className="flex-1 h-10 rounded-full text-sm font-bold bg-red-500/80 text-white disabled:opacity-40">
                {busy ? '보내는 중…' : '신고하기'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>,
    document.body
  );
}
