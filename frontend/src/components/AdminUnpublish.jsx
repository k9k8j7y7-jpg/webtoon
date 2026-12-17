import { useState } from 'react';
import api from '../api/client';

// 서버 admin/router.py UNPUBLISH_REASONS와 같은 키
const REASONS = [
  { key: 'copyright', label: '저작권' },
  { key: 'inappropriate', label: '부적절' },
  { key: 'false_ad', label: '허위광고' },
  { key: 'other', label: '기타' },
];

/**
 * (220) 관리자 작품 비공개 — 갤러리 관리·작품 신고 공용.
 * 공개 작품: [비공개로 전환] → 사유 칩 + 인라인 확인 / 잠긴 작품: [잠금 해제] → 인라인 확인.
 * 운영자 작품(랜딩·예시)은 버튼을 띄우지 않는다(서버도 409).
 */
export default function AdminUnpublish({ episodeId, isPublic, locked, ownerIsAdmin, onChanged }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const close = () => { setOpen(false); setReason(''); setError(''); };
  const run = async (path, body) => {
    setBusy(true);
    setError('');
    try {
      const { data } = await api.post(`/admin/episodes/${episodeId}/${path}`, body);
      close();
      onChanged?.(data);
    } catch (err) {
      const d = err.response?.data?.detail;
      setError(typeof d === 'string' ? d : '처리하지 못했어요');
    } finally {
      setBusy(false);
    }
  };

  if (ownerIsAdmin) return <span className="text-[10px] text-gray-600">운영자 작품</span>;
  if (!isPublic && !locked) return <span className="text-gray-600 text-xs">—</span>;

  if (!open) {
    return (
      <div className="flex flex-col items-center gap-1">
        {locked && <span className="px-1.5 py-0.5 rounded bg-red-500/20 text-red-300 text-[10px] font-bold whitespace-nowrap">관리자 비공개</span>}
        <button type="button" onClick={() => setOpen(true)} data-testid={locked ? 'admin-unlock' : 'admin-unpublish'}
          className={`px-2.5 py-2 sm:py-1 rounded-lg text-[11px] font-bold whitespace-nowrap ${locked ? 'bg-white/5 text-gray-300 hover:bg-white/10' : 'bg-red-500/20 text-red-300 hover:bg-red-500/30'}`}>
          {locked ? '잠금 해제' : '비공개로 전환'}
        </button>
      </div>
    );
  }

  return (
    <div data-testid="admin-unpublish-confirm" className="w-60 sm:w-52 text-left space-y-2 p-2.5 rounded-lg bg-[#0d0d1a] border border-white/10">
      <p className="text-[11px] text-gray-300 break-keep whitespace-normal">
        {locked ? '잠금을 풀면 작가가 다시 공개할 수 있어요. 작품은 비공개로 남아요.' : '공유 링크가 끊기고 작가에게 알림이 가요. 사유를 골라 주세요.'}
      </p>
      {!locked && (
        <div className="flex flex-wrap gap-1">
          {REASONS.map((r) => (
            <button key={r.key} type="button" onClick={() => setReason(r.key)}
              className={`px-2.5 py-2 sm:px-2 sm:py-1 rounded-full text-[11px] font-bold ${reason === r.key ? 'bg-cyan-500 text-white' : 'bg-white/5 text-gray-400 hover:bg-white/10'}`}>
              {r.label}
            </button>
          ))}
        </div>
      )}
      {error && <p className="text-[11px] text-red-400 whitespace-normal">{error}</p>}
      <div className="flex gap-1.5">
        <button type="button" onClick={close} disabled={busy} className="flex-1 py-2 sm:py-1 rounded-lg text-[11px] font-bold bg-white/5 text-gray-300">취소</button>
        <button type="button" data-testid="admin-unpublish-run" disabled={busy || (!locked && !reason)}
          onClick={() => (locked ? run('unlock') : run('unpublish', { reason }))}
          className="flex-1 py-2 sm:py-1 rounded-lg text-[11px] font-bold bg-red-500/80 text-white disabled:opacity-40">
          {busy ? '처리 중…' : locked ? '해제' : '비공개'}
        </button>
      </div>
    </div>
  );
}
