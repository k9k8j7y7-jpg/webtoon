import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Link2, Camera, Globe, MessageSquareQuote, X, Loader2, Sparkles, ImagePlus, Star, Plus } from 'lucide-react';
import api from '../api/client';
import InlinePacketConfirm from '../components/InlinePacketConfirm';
import AutoTextarea from '../components/AutoTextarea';
import UsageNotice from '../components/UsageNotice';
import { KIND_OPTIONS, CHANNEL_CHIPS, PRICE_TIERS } from '../utils/marketingLabels';

const inputCls = 'w-full px-3 py-2 rounded-xl bg-white dark:bg-zinc-900 border border-gray-200 dark:border-zinc-700 text-sm text-ink-black dark:text-white placeholder:text-gray-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-comic-orange';
const chipCls = (on) => `px-3 py-1.5 rounded-full text-xs font-bold transition-colors ${on ? 'bg-comic-orange text-white' : 'bg-gray-100 dark:bg-zinc-800 text-gray-600 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-zinc-700'}`;

// (205) 후기 행 방식 — 한 행 = 별 5개 + 붙여넣기 칸 + ×
const MAX_REVIEW_ROWS = 20;
let _rowSeq = 0;
const newRow = () => ({ id: ++_rowSeq, star: 0, text: '' });

function StarPicker({ value, onChange, disabled }) {
  return (
    <div className="flex items-center gap-0.5" role="radiogroup" aria-label="별점">
      {[1, 2, 3, 4, 5].map(n => (
        <button key={n} type="button" disabled={disabled} aria-label={`별 ${n}개`} aria-checked={value === n} role="radio"
          onClick={() => onChange(value === n ? 0 : n)}
          className="p-0.5 disabled:opacity-60">
          <Star size={18} className={n <= value ? 'fill-amber-400 text-amber-400' : 'text-gray-300 dark:text-zinc-600'} />
        </button>
      ))}
    </div>
  );
}

function ReviewRow({ row, onChange, onRemove, disabled }) {
  const removeBtn = (cls) => (
    <button type="button" onClick={onRemove} disabled={disabled} aria-label="후기 행 지우기"
      className={`shrink-0 text-gray-400 hover:text-red-500 disabled:opacity-40 ${cls}`}><X size={16} /></button>
  );
  return (
    <div className="flex flex-col min-[481px]:flex-row min-[481px]:items-start gap-1.5 min-[481px]:gap-2" data-testid="mk-review-row">
      <div className="flex items-center justify-between min-[481px]:pt-1.5 shrink-0">
        <StarPicker value={row.star} onChange={star => onChange({ ...row, star })} disabled={disabled} />
        {removeBtn('min-[481px]:hidden')}
      </div>
      <AutoTextarea className={`${inputCls} flex-1 min-w-0`} value={row.text} disabled={disabled}
        onChange={e => onChange({ ...row, text: e.target.value })}
        placeholder="후기 하나를 그대로 붙여넣기" data-testid="mk-review-row-text" />
      {removeBtn('hidden min-[481px]:block min-[481px]:pt-2')}
    </div>
  );
}

function Section({ no, title, hint, children }) {
  return (
    <div className="glass-card p-4 space-y-3">
      <div>
        <p className="text-sm font-bold text-ink-black dark:text-white"><span className="text-comic-orange mr-1">{no}</span>{title}</p>
        {hint && <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-0.5 break-keep">{hint}</p>}
      </div>
      {children}
    </div>
  );
}

export default function MarketingNewPage() {
  const navigate = useNavigate();
  const [kind, setKind] = useState('product');
  const [name, setName] = useState('');
  const [oneLine, setOneLine] = useState('');
  const [url, setUrl] = useState('');
  const [photo, setPhoto] = useState(null);
  const [webFill, setWebFill] = useState(false);
  const [channels, setChannels] = useState([]);
  const [reviewRows, setReviewRows] = useState(() => [newRow(), newRow(), newRow()]);
  const [reviewImages, setReviewImages] = useState([]);
  const photoRef = useRef(null);
  const reviewImgRef = useRef(null);

  const [filling, setFilling] = useState(false);
  const [draft, setDraft] = useState(null); // {report_id, filled, sources, notes}
  const [edit, setEdit] = useState(null);   // 편집 가능한 칸
  const [nextPackets, setNextPackets] = useState(null);
  const [confirming, setConfirming] = useState(false);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    api.get('/marketing/reports').then(({ data }) => setNextPackets(data.next_run_packets)).catch(() => setNextPackets(1));
  }, []);

  const filledRows = reviewRows.filter(r => r.text.trim());
  const updateRow = (id, next) => setReviewRows(rows => rows.map(r => (r.id === id ? next : r)));
  const removeRow = (id) => setReviewRows(rows => (rows.length <= 1 ? [newRow()] : rows.filter(r => r.id !== id)));
  const addRow = () => setReviewRows(rows => (rows.length >= MAX_REVIEW_ROWS ? rows : [...rows, newRow()]));

  const toggleChannel = (c) => setChannels(p => (p.includes(c) ? p.filter(x => x !== c) : [...p, c]));

  const handleFill = async () => {
    if (!name.trim()) { setError('이름을 적어 주세요'); return; }
    if (!oneLine.trim() && !url.trim() && !photo && !webFill) { setError('한 줄 설명을 적거나, 주소·사진·웹 보완 중 하나를 골라 주세요'); return; }
    setError('');
    setFilling(true);
    try {
      const form = new FormData();
      form.append('name', name.trim());
      form.append('kind', kind);
      form.append('description', oneLine.trim());
      form.append('url', url.trim());
      form.append('channels', channels.join(','));
      form.append('reviews_json', JSON.stringify(filledRows.map(r => ({ star: r.star || null, text: r.text }))));
      form.append('web_fill', webFill ? 'true' : 'false');
      if (photo) form.append('photo', photo);
      reviewImages.forEach(f => form.append('review_images', f));
      const { data } = await api.post('/marketing/reports', form, { headers: { 'Content-Type': 'multipart/form-data' }, timeout: 180000 });
      setDraft(data);
      setEdit({
        description: data.filled.description || '',
        features: data.filled.features || '',
        price_tier: data.filled.price_tier || '',
        channels: data.filled.channels || [],
        reviews: data.filled.reviews || [],
      });
    } catch (err) {
      setError(err.response?.data?.detail || '내용을 채우지 못했어요 · 다시 해 주세요');
    } finally {
      setFilling(false);
    }
  };

  const runAnalysis = async () => {
    if (!draft) return;
    setRunning(true);
    setError('');
    try {
      await api.post(`/marketing/reports/${draft.report_id}/run`, edit);
      window.dispatchEvent(new Event('packets:refresh'));
      navigate(`/marketing/${draft.report_id}`);
    } catch (err) {
      if (err.response?.status !== 402) setError(err.response?.data?.detail || '분석을 시작하지 못했어요');
      setRunning(false);
      setConfirming(false);
    }
  };

  const onAnalyzeClick = () => {
    if (!edit?.description?.trim()) { setError('설명을 한 줄 이상 적어 주세요'); return; }
    if (nextPackets > 0) setConfirming(true); else runAnalysis();
  };

  const priceLabel = nextPackets === null ? '' : nextPackets === 0 ? '무료' : `${nextPackets}패킷`;

  return (
    <div className="max-w-2xl mx-auto space-y-4 pb-10" data-testid="marketing-new">
      <button type="button" onClick={() => navigate('/marketing')} className="flex items-center gap-1 text-sm text-gray-500 dark:text-gray-400 hover:text-comic-orange">
        <ArrowLeft size={16} /> 내 마케팅
      </button>
      <h1 className="text-xl font-bold text-ink-black dark:text-white">새 리포트</h1>

      {/* 1. 무엇을 */}
      <Section no="1" title="무엇을 알릴까요">
        <div className="flex flex-wrap gap-2">
          {KIND_OPTIONS.map(k => (
            <button key={k.key} type="button" onClick={() => setKind(k.key)} className={chipCls(kind === k.key)} disabled={!!draft}>{k.label}</button>
          ))}
        </div>
        <input className={inputCls} value={name} onChange={e => setName(e.target.value)} maxLength={100} placeholder="이름 (예: 자연바람 아로마 헤어팩)" disabled={!!draft} data-testid="mk-name" />
        <AutoTextarea className={inputCls} value={oneLine} onChange={e => setOneLine(e.target.value)} maxLength={3000} placeholder="한 줄 설명 (예: 두피 쿨링 스파 트리트먼트 1kg, 쿠팡에서 팔아요)" disabled={!!draft} data-testid="mk-oneline" />
      </Section>

      {/* 2. 더 알려주기 */}
      <Section no="2" title="더 알려주기 (선택, 하나면 돼요)">
        <div className="space-y-2">
          <label className="flex items-center gap-2 text-xs font-bold text-gray-600 dark:text-gray-300"><Link2 size={14} /> 상세페이지 주소 붙여넣기</label>
          <input className={inputCls} value={url} onChange={e => setUrl(e.target.value)} placeholder="https://..." disabled={!!draft} data-testid="mk-url" />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input ref={photoRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={e => { setPhoto(e.target.files?.[0] || null); e.target.value = ''; }} data-testid="mk-photo-input" />
          <button type="button" onClick={() => photoRef.current?.click()} disabled={!!draft} className={chipCls(!!photo)}>
            <Camera size={13} className="inline mr-1" />{photo ? `사진: ${photo.name.slice(0, 16)}` : '사진 1장'}
          </button>
          {photo && !draft && <button type="button" onClick={() => setPhoto(null)} className="text-gray-400 hover:text-red-500"><X size={14} /></button>}
          <button type="button" onClick={() => setWebFill(v => !v)} disabled={!!draft} className={chipCls(webFill)} data-testid="mk-webfill">
            <Globe size={13} className="inline mr-1" />웹에서 보완
          </button>
        </div>
        <div>
          <p className="text-xs font-bold text-gray-600 dark:text-gray-300 mb-1.5">홍보하는 곳 (여러 개)</p>
          <div className="flex flex-wrap gap-2">
            {CHANNEL_CHIPS.map(c => (
              <button key={c} type="button" onClick={() => toggleChannel(c)} disabled={!!draft} className={chipCls(channels.includes(c))}>{c}</button>
            ))}
          </div>
        </div>
      </Section>

      {/* 3. 손님 후기 */}
      <Section no="3" title="손님 후기 (선택)" hint="이름·아이디는 지워주세요. 없는 후기는 만들지 않아요.">
        <div className="space-y-3" data-testid="mk-review-rows">
          {reviewRows.map(r => (
            <ReviewRow key={r.id} row={r} disabled={!!draft} onChange={next => updateRow(r.id, next)} onRemove={() => removeRow(r.id)} />
          ))}
        </div>
        <p className="text-[11px] text-gray-500 dark:text-gray-400 break-keep">후기 하나만 넣어주세요 · 이름·아이디는 지워주세요</p>
        {!draft && reviewRows.length < MAX_REVIEW_ROWS && (
          <button type="button" onClick={addRow} data-testid="mk-review-add"
            className="flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-bold border border-dashed border-gray-300 dark:border-zinc-600 text-gray-600 dark:text-gray-300 hover:border-comic-orange hover:text-comic-orange">
            <Plus size={13} /> 후기 추가
          </button>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <input ref={reviewImgRef} type="file" accept="image/jpeg,image/png,image/webp" multiple className="hidden"
            onChange={e => { const fs = Array.from(e.target.files || []); setReviewImages(p => [...p, ...fs].slice(0, 3)); e.target.value = ''; }} />
          <button type="button" onClick={() => reviewImgRef.current?.click()} disabled={!!draft || reviewImages.length >= 3} className={chipCls(reviewImages.length > 0)}>
            <ImagePlus size={13} className="inline mr-1" />후기 화면 캡처 ({reviewImages.length}/3)
          </button>
          {reviewImages.length > 0 && !draft && <button type="button" onClick={() => setReviewImages([])} className="text-[11px] text-gray-400 hover:text-red-500">비우기</button>}
          {!draft && filledRows.length > 0 && <span className="text-[11px] text-gray-500 dark:text-gray-400" data-testid="mk-review-count">후기 {filledRows.length}개</span>}
        </div>
      </Section>

      {error && <p className="text-sm text-red-500 dark:text-red-400 px-1" data-testid="mk-error">{error}</p>}

      {!draft && (
        <button type="button" onClick={handleFill} disabled={filling} data-testid="mk-fill"
          className="w-full py-3 rounded-2xl bg-ink-black dark:bg-white text-white dark:text-ink-black font-bold text-sm disabled:opacity-60 flex items-center justify-center gap-2">
          {filling ? <><Loader2 size={16} className="animate-spin" /> 내용 채우는 중 · 주소·사진은 30초쯤 걸려요</> : '다음 · 채워진 내용 확인하기'}
        </button>
      )}

      {/* 채워진 내용 확인 (편집 가능) */}
      {draft && edit && (
        <div className="glass-card p-4 space-y-3 border-comic-orange/40" data-testid="mk-filled">
          <div className="flex flex-wrap items-center gap-1.5">
            <p className="text-sm font-bold text-ink-black dark:text-white mr-1">채워진 내용</p>
            {(draft.sources || []).map(s => (
              <span key={s} className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-cyan-500/15 text-cyan-600 dark:text-cyan-400" data-testid="mk-source-chip">{s}</span>
            ))}
          </div>
          {(draft.notes || []).map((n, i) => <p key={i} className="text-[11px] text-amber-600 dark:text-amber-400">{n}</p>)}
          <label className="block text-xs font-bold text-gray-600 dark:text-gray-300">설명</label>
          <AutoTextarea className={inputCls} value={edit.description} onChange={e => setEdit({ ...edit, description: e.target.value })} data-testid="mk-filled-description" />
          <label className="block text-xs font-bold text-gray-600 dark:text-gray-300">특징</label>
          <AutoTextarea minRows={2} className={inputCls} value={edit.features} onChange={e => setEdit({ ...edit, features: e.target.value })} placeholder="(선택)" />
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold text-gray-600 dark:text-gray-300">가격대</span>
            {PRICE_TIERS.map(p => (
              <button key={p} type="button" onClick={() => setEdit({ ...edit, price_tier: edit.price_tier === p ? '' : p })} className={chipCls(edit.price_tier === p)}>{p}</button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold text-gray-600 dark:text-gray-300">홍보하는 곳</span>
            {CHANNEL_CHIPS.map(c => (
              <button key={c} type="button" onClick={() => setEdit({ ...edit, channels: edit.channels.includes(c) ? edit.channels.filter(x => x !== c) : [...edit.channels, c] })} className={chipCls(edit.channels.includes(c))}>{c}</button>
            ))}
          </div>
          <div>
            <p className="text-xs font-bold text-gray-600 dark:text-gray-300 mb-1.5 flex items-center gap-1"><MessageSquareQuote size={13} /> 손님 후기 {edit.reviews.length}개</p>
            {edit.reviews.length === 0 && <p className="text-[11px] text-gray-500 dark:text-gray-400">후기가 없으면 설명만으로 추정해요</p>}
            <ul className="space-y-1.5 max-h-[20rem] overflow-y-auto" data-testid="mk-review-list">
              {edit.reviews.map((r, i) => (
                <li key={i} className="flex items-start gap-2 text-xs text-gray-700 dark:text-gray-300 bg-gray-50 dark:bg-zinc-800/60 rounded-lg px-2.5 py-1.5" data-testid="mk-review-item">
                  <span className="flex-1 min-w-0 break-words whitespace-pre-line">{r.star ? <b className="text-amber-500 mr-1" data-testid="mk-review-star">★{r.star}</b> : <span className="text-gray-400 mr-1" data-testid="mk-review-star">☆</span>}{r.text}</span>
                  <button type="button" onClick={() => setEdit({ ...edit, reviews: edit.reviews.filter((_, j) => j !== i) })} className="shrink-0 text-gray-400 hover:text-red-500" aria-label="후기 빼기"><X size={14} /></button>
                </li>
              ))}
            </ul>
          </div>

          {!confirming ? (
            <button type="button" onClick={onAnalyzeClick} disabled={running} data-testid="mk-analyze"
              className="w-full py-3 rounded-2xl bg-comic-orange text-white font-bold text-sm disabled:opacity-60 flex items-center justify-center gap-2">
              <Sparkles size={16} /> 분석하기 · {priceLabel}
            </button>
          ) : (
            <InlinePacketConfirm
              testId="mk-analyze-confirm"
              message={`마케팅 리포트에 ${nextPackets}패킷을 써요 · 분석이 실패하면 차감되지 않아요. 계속할까요?`}
              confirmLabel={`네, ${nextPackets}패킷으로 분석`}
              busy={running}
              busyLabel="시작하는 중..."
              onCancel={() => setConfirming(false)}
              onConfirm={runAnalysis}
            />
          )}
          <UsageNotice />
        </div>
      )}
    </div>
  );
}
