/**
 * InpaintModal — (166) 이 부분만 다시 그리기 (한 컷 광고, 1패킷)
 * 완성 이미지 위에 드래그로 네모 1개(한 변 8%~60%) + 선택 메모 → POST /images/cuts/{id}/inpaint
 * 결과는 새 버전(되돌리기 ↶ 동일). 모달 안에서 전/후 토글.
 */
import { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X, RefreshCw, Eraser } from 'lucide-react';
import api, { pollJob } from '../../api/client';

const MIN = 0.08;
const MAX = 0.6;
const COPY_TOP = 0.3;
const COPY_BOTTOM = 0.2;

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function overlapsCopy(box, textBoxes) {
  if (!box) return false;
  const x2 = box.x + box.w, y2 = box.y + box.h;
  if (Array.isArray(textBoxes) && textBoxes.length) {
    return textBoxes.some(t => box.x < t.x + t.w && t.x < x2 && box.y < t.y + t.h && t.y < y2);
  }
  return box.y < COPY_TOP || y2 > 1 - COPY_BOTTOM;
}

export default function InpaintModal({ cut, toSrc, onClose, onDone }) {
  const imageSrc = toSrc(cut.image_url);
  const wrapRef = useRef(null);
  const dragRef = useRef(null);
  const openedAt = useRef(Date.now());
  const [box, setBox] = useState(null);       // {x,y,w,h} 0~1
  const [note, setNote] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null); // {before, after}
  const [showAfter, setShowAfter] = useState(true);

  useEffect(() => { openedAt.current = Date.now(); }, []);

  const tooSmall = box && (box.w < MIN || box.h < MIN);
  // (177) 저장된 글자 박스(생성 로그) 우선, 옛 이미지만 휴리스틱
  const overlap = overlapsCopy(box, cut.spec?.generation?.copy_text_boxes);

  const toNorm = (e) => {
    const r = wrapRef.current.getBoundingClientRect();
    return { x: clamp((e.clientX - r.left) / r.width, 0, 1), y: clamp((e.clientY - r.top) / r.height, 0, 1) };
  };
  const onDown = (e) => {
    if (running || result) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    const p = toNorm(e);
    dragRef.current = p;
    setConfirming(false);
    setBox({ x: p.x, y: p.y, w: 0, h: 0 });
  };
  const onMove = (e) => {
    const s = dragRef.current;
    if (!s) return;
    const p = toNorm(e);
    // 한 변 최대 60% — 드래그 중에 잘라 줌
    const dx = clamp(p.x - s.x, -MAX, MAX);
    const dy = clamp(p.y - s.y, -MAX, MAX);
    const x = dx < 0 ? s.x + dx : s.x;
    const y = dy < 0 ? s.y + dy : s.y;
    setBox({ x, y, w: Math.abs(dx), h: Math.abs(dy) });
  };
  const onUp = () => { dragRef.current = null; };

  const submit = async () => {
    setConfirming(false);
    setRunning(true);
    setError('');
    const before = imageSrc;
    try {
      const { data } = await api.post(`/images/cuts/${cut.cut_id}/inpaint`, { box, note: note.trim() || null });
      const job = await pollJob(data.job_id);
      const after = job?.result?.image_url;
      if (!after) throw new Error('no result');
      setResult({ before, after: `${toSrc(after)}&t=${Date.now()}` });
      onDone?.();
      setShowAfter(true);
      window.dispatchEvent(new Event('packets:refresh'));
    } catch (err) {
      const d = err.response?.data?.detail;
      if (err.response?.status === 402 && d?.message) setError(`${d.message} (잔량 ${d.balance}, 필요 ${d.needed})`);
      else if (typeof d === 'string') setError(d);
      else setError('부분 수정에 실패했어요 · 패킷은 차감되지 않았어요');
    } finally {
      setRunning(false);
    }
  };

  const shown = result ? (showAfter ? result.after : result.before) : imageSrc;

  return createPortal(
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 p-3"
      onClick={(e) => {
        if (e.target !== e.currentTarget) return;
        if (Date.now() - openedAt.current < 350 || running) return; // 고스트 클릭 실드
        onClose();
      }}
      data-testid="inpaint-modal"
    >
      <div className="bg-white dark:bg-night-card rounded-2xl w-full max-w-lg max-h-[92vh] overflow-y-auto p-4 sm:p-5 shadow-2xl border border-border dark:border-white/10">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-base font-bold text-ink-black dark:text-white flex items-center gap-2">
            <Eraser size={16} className="text-rose-500" /> 이 부분만 다시 그리기
          </h3>
          <button onClick={() => !running && onClose()} disabled={running}
            className="p-1 rounded-full hover:bg-gray-100 dark:hover:bg-zinc-800 disabled:opacity-40"><X size={18} className="text-gray-500 dark:text-gray-400" /></button>
        </div>

        <p className="text-xs text-gray-500 dark:text-gray-400 mb-2">
          {result ? '고친 결과예요. 마음에 안 들면 카드의 ↶ 되돌리기로 돌아갈 수 있어요.' : '고칠 부분을 손가락이나 마우스로 끌어서 네모로 잡아 주세요.'}
        </p>

        {/* 이미지 + 드래그 영역 */}
        <div
          ref={wrapRef}
          className="relative w-full select-none rounded-xl overflow-hidden bg-zinc-100 dark:bg-zinc-900"
          style={{ touchAction: 'none' }}
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onUp}
          data-testid="inpaint-canvas"
        >
          <img src={shown} alt="" draggable={false} className="w-full h-auto block pointer-events-none" />
          {box && !result && box.w > 0 && (
            <div
              className={`absolute border-2 ${tooSmall ? 'border-gray-400 border-dashed' : 'border-rose-500'} bg-rose-500/15 pointer-events-none`}
              style={{ left: `${box.x * 100}%`, top: `${box.y * 100}%`, width: `${box.w * 100}%`, height: `${box.h * 100}%` }}
            />
          )}
          {running && (
            <div className="absolute inset-0 bg-black/40 flex items-center justify-center text-white text-sm font-bold gap-2">
              <RefreshCw size={16} className="animate-spin" /> 고치는 중 · 30~60초
            </div>
          )}
        </div>

        {result && (
          <div className="flex justify-center gap-1.5 mt-2">
            {[['전', false], ['후', true]].map(([label, v]) => (
              <button key={label} onClick={() => setShowAfter(v)}
                className={`px-3 py-1 rounded-full text-xs font-bold ${showAfter === v ? 'bg-rose-500 text-white' : 'bg-gray-100 dark:bg-zinc-800 text-gray-600 dark:text-gray-300'}`}>
                {label}
              </button>
            ))}
          </div>
        )}

        {!result && (
          <>
            {tooSmall && <p className="mt-2 text-[11px] text-gray-500 dark:text-gray-400">조금 더 크게 잡아 주세요 (한 변 8% 이상)</p>}
            {box && !tooSmall && overlap && (
              <p className="mt-2 px-3 py-2 rounded-lg text-[11px] font-bold bg-orange-50 dark:bg-orange-900/20 text-orange-600 dark:text-orange-400 border border-orange-200 dark:border-orange-800">
                글자가 함께 바뀔 수 있어요
              </p>
            )}
            <label className="block text-xs font-bold text-gray-600 dark:text-gray-400 mt-3 mb-1">어떻게 고칠까요? (선택)</label>
            <input
              type="text"
              value={note}
              onChange={e => setNote(e.target.value.slice(0, 200))}
              placeholder="예: 손가락을 자연스럽게, 손목을 펴서"
              disabled={running}
              className="w-full px-3 py-2 rounded-lg border border-border dark:border-zinc-700 bg-white dark:bg-zinc-800 text-sm text-ink-black dark:text-white"
            />
          </>
        )}

        {error && <p className="mt-2 text-xs font-bold text-red-500 dark:text-red-400">{error}</p>}

        <div className="mt-4">
          {result ? (
            <button onClick={onClose} className="w-full py-2.5 rounded-xl text-sm font-bold bg-gray-100 dark:bg-zinc-800 text-gray-700 dark:text-gray-200">닫기</button>
          ) : confirming ? (
            <div className="flex items-center gap-2 p-2 rounded-xl bg-rose-50 dark:bg-rose-900/20 border border-rose-200 dark:border-rose-800">
              <span className="flex-1 text-xs font-bold text-rose-600 dark:text-rose-300">1패킷을 써요. 고칠까요?</span>
              <button onClick={() => setConfirming(false)} className="px-3 py-1.5 rounded-lg text-xs font-bold text-gray-600 dark:text-gray-300">취소</button>
              <button onClick={submit} className="px-3 py-1.5 rounded-lg text-xs font-bold bg-rose-500 text-white">확인</button>
            </div>
          ) : (
            <button
              onClick={() => setConfirming(true)}
              disabled={!box || tooSmall || running}
              className="w-full py-2.5 rounded-xl text-sm font-bold bg-rose-500 text-white hover:bg-rose-600 disabled:opacity-40"
            >
              이 부분만 다시 그리기 · 1패킷
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
