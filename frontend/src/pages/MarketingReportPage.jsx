import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Loader2, ChevronDown, ChevronUp, ThumbsUp, ThumbsDown, Compass, MapPin, RefreshCw, Trash2, MessageSquareQuote, Sparkles, AlertTriangle, Image as ImageIcon, LayoutGrid, BookOpen, FileText } from 'lucide-react';
import { getSteps, gateToStepN } from '../components/StepHeader';
import api from '../api/client';
import resolveUrl from '../utils/resolveUrl';
import InlinePacketConfirm from '../components/InlinePacketConfirm';
import { KIND_LABEL, STAGE_LABEL, TRACK_LABEL, parseReviewLines } from '../utils/marketingLabels';

const POLL_MS = 4000;

function ItemList({ icon, title, items, tone }) {
  if (!items?.length) return null;
  return (
    <div>
      <p className={`text-xs font-bold mb-1.5 flex items-center gap-1 ${tone}`}>{icon} {title}</p>
      <ul className="space-y-1">
        {items.map((x, i) => (
          <li key={i} className="text-sm text-gray-700 dark:text-gray-200 flex flex-wrap items-baseline gap-x-2 break-keep">
            <span>· {x.text}</span>
            {x.count && <span className="text-[11px] text-gray-400 dark:text-gray-500">{x.count}</span>}
          </li>
        ))}
      </ul>
    </div>
  );
}

const TRACK_ICON = { onecut: ImageIcon, instatoon: LayoutGrid, series: BookOpen, detail: FileText };

// (211) 만든 작품 칩 — 썸네일(없으면 트랙 아이콘) + 제목(없으면 "트랙 · 단계 단계") + 상태
function stepName(ep) {
  const steps = getSteps(ep.purpose);
  const n = gateToStepN(ep.step || 1, steps);
  return steps.find(x => x.n === n)?.name || '';
}

function WorkChip({ ep, navigate }) {
  const Icon = TRACK_ICON[ep.track] || Sparkles;
  const done = ep.status === 'completed';
  const label = (ep.title || '').trim() || `${TRACK_LABEL[ep.track] || '작품'} · ${stepName(ep)} 단계`;
  const sub = done ? '완성' : `진행 중 · ${stepName(ep)}`;
  const path = `/projects/${ep.project_id}/episodes/${ep.id}/workflow`;
  return (
    <a href={`/WEBTOON${path}`} onClick={(e) => { e.preventDefault(); navigate(path); }} data-testid="mk-linked-work"
      className="flex items-center gap-2.5 max-w-full min-w-0 pr-3 rounded-xl bg-gray-50 dark:bg-zinc-800/60 border border-gray-200 dark:border-zinc-700 overflow-hidden no-underline">
      {ep.thumb
        ? <img src={resolveUrl(ep.thumb)} alt="" className="w-11 h-11 object-cover shrink-0" />
        : <span className="w-11 h-11 shrink-0 flex items-center justify-center bg-gray-200 dark:bg-zinc-700 text-gray-500 dark:text-gray-300"><Icon size={18} /></span>}
      <span className="min-w-0 flex flex-col py-1">
        <span className="text-xs font-bold text-ink-black dark:text-white truncate">{label}</span>
        <span className={`text-[11px] font-bold ${done ? 'text-emerald-600 dark:text-emerald-400' : 'text-comic-orange'}`}>{sub}</span>
      </span>
    </a>
  );
}

function StrategyCard({ s, index, links, onStart, starting }) {
  const [open, setOpen] = useState(false);
  const [dupOpen, setDupOpen] = useState(false); // (212) 이미 만든 작품이 있을 때 인라인 확인
  // 서버가 strategies[i].episodes를 주면 그걸 쓰고, 없으면(구버전 응답) links에서 만든다
  const mine = Array.isArray(s.episodes) ? s.episodes : links.filter(l => l.strategy_index === index).map(l => ({
    id: l.episode_id, project_id: l.project_id, title: l.title, track: '', purpose: l.purpose, step: l.current_gate,
    status: l.completed ? 'completed' : 'in_progress', thumb: l.thumbnail_url,
  }));
  const latest = mine.length ? mine.reduce((a, b) => (b.id > a.id ? b : a)) : null;
  const line = [TRACK_LABEL[s.track] || s.track, STAGE_LABEL[s.stage] || '', s.channel].filter(Boolean).join(' · ');
  return (
    <div className="glass-card p-4 space-y-2.5" data-testid="mk-strategy-card">
      <div className="flex items-start gap-3">
        <span className="shrink-0 w-7 h-7 rounded-full bg-comic-orange text-white text-sm font-bold flex items-center justify-center">{index + 1}</span>
        <div className="min-w-0 flex-1">
          <p className="text-lg font-bold leading-snug text-ink-black dark:text-white break-keep">{s.headline}</p>
          <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-1 break-keep">{line}</p>
        </div>
      </div>
      {mine.length > 0 && (
        <div className="space-y-1.5" data-testid="mk-linked-works">
          <p className="text-[11px] font-bold text-gray-500 dark:text-gray-400">만든 작품 {mine.length}개</p>
          <div className="flex flex-wrap gap-2 min-w-0">
            {mine.map(ep => <WorkChip key={ep.id} ep={ep} navigate={onStart.navigate} />)}
          </div>
        </div>
      )}
      {dupOpen && latest && (
        <div className="rounded-xl border border-comic-orange/40 bg-comic-orange/5 p-3 space-y-2" data-testid="mk-dup-confirm">
          <p className="text-sm font-bold text-ink-black dark:text-white">이미 만든 작품이 있어요</p>
          <div className="flex gap-2">
            <button type="button" onClick={() => onStart.navigate(`/projects/${latest.project_id}/episodes/${latest.id}/workflow`)}
              className="flex-1 py-2 rounded-xl text-sm font-bold bg-comic-orange text-white" data-testid="mk-dup-open">
              기존 작품 열기
            </button>
            <button type="button" onClick={() => { setDupOpen(false); onStart.start(index); }} disabled={starting !== null}
              className="flex-1 py-2 rounded-xl text-sm font-bold bg-gray-100 dark:bg-zinc-800 text-gray-700 dark:text-gray-200 disabled:opacity-60" data-testid="mk-dup-new">
              하나 더 만들기
            </button>
          </div>
        </div>
      )}
      <div className="flex items-center gap-2">
        <button type="button" onClick={() => (mine.length > 0 ? setDupOpen(o => !o) : onStart.start(index))} disabled={starting !== null} data-testid="mk-start"
          className="flex-1 py-2.5 rounded-xl bg-comic-orange text-white text-sm font-bold disabled:opacity-60 flex items-center justify-center gap-1">
          {starting === index ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />} 이걸로 만들기
        </button>
        <button type="button" onClick={() => setOpen(o => !o)} className="px-3 py-2.5 rounded-xl text-xs font-bold text-gray-500 dark:text-gray-400 bg-gray-100 dark:bg-zinc-800 flex items-center gap-1">
          자세히 {open ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
        </button>
      </div>
      {open && (
        <div className="text-sm space-y-1.5 text-gray-700 dark:text-gray-300 border-t border-gray-100 dark:border-zinc-800 pt-2.5">
          {s.sub && <p><span className="text-gray-400 dark:text-gray-500 mr-2">서브</span>{s.sub}</p>}
          {s.message && <p className="break-words"><span className="text-gray-400 dark:text-gray-500 mr-2">내용</span>{s.message}</p>}
          {s.target && <p><span className="text-gray-400 dark:text-gray-500 mr-2">대상</span>{s.target}</p>}
          {s.why && <p><span className="text-gray-400 dark:text-gray-500 mr-2">이유</span>{s.why}</p>}
          {s.tip && <p><span className="text-gray-400 dark:text-gray-500 mr-2">{s.channel || '채널'} 팁</span>{s.tip}</p>}
        </div>
      )}
    </div>
  );
}

export default function MarketingReportPage() {
  const { reportId } = useParams();
  const navigate = useNavigate();
  const [d, setD] = useState(null);
  const [error, setError] = useState('');
  const [starting, setStarting] = useState(null);
  const [startingToon, setStartingToon] = useState(null);
  const [rerunOpen, setRerunOpen] = useState(false);   // 다시 분석 확인
  const [addOpen, setAddOpen] = useState(false);       // 후기 추가하고 다시 분석
  const [addText, setAddText] = useState('');
  const [busy, setBusy] = useState(false);
  const [delOpen, setDelOpen] = useState(false);
  const [msg, setMsg] = useState('');

  const load = useCallback(() => {
    return api.get(`/marketing/reports/${reportId}`)
      .then(({ data }) => { setD(data); setError(''); return data; })
      .catch((err) => { setError(err.response?.data?.detail || '리포트를 불러오지 못했어요'); });
  }, [reportId]);

  useEffect(() => { load(); }, [load]);

  // (213) 다른 기기·탭에서 작품을 만들거나 지운 뒤 돌아오면 칩이 옛 상태로 남던 문제 — 화면이 다시 보이면 새로 읽음
  useEffect(() => {
    const onVisible = () => { if (document.visibilityState === 'visible') load(); };
    const onPageShow = (e) => { if (e.persisted) load(); };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('pageshow', onPageShow);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('pageshow', onPageShow);
    };
  }, [load]);

  // 분석 중이면 상태 폴링 (DB 기준 — 서버 재시작에도 유지)
  const pending = d && (d.status === 'queued' || d.status === 'running');
  useEffect(() => {
    if (!pending) return undefined;
    const t = setInterval(() => {
      api.get(`/marketing/reports/${reportId}/status`).then(({ data }) => {
        if (data.status === 'done' || data.status === 'failed') { load(); window.dispatchEvent(new Event('packets:refresh')); }
      }).catch(() => {});
    }, POLL_MS);
    return () => clearInterval(t);
  }, [pending, reportId, load]);

  const start = async (index) => {
    setStarting(index);
    setMsg('');
    try {
      const { data } = await api.post(`/marketing/reports/${reportId}/strategies/${index}/start`);
      navigate(`/projects/${data.project_id}/episodes/${data.episode_id}/workflow`);
    } catch (err) {
      setMsg(err.response?.data?.detail || '작품을 만들지 못했어요');
      setStarting(null);
    }
  };

  const startToon = async (index) => {
    setStartingToon(index);
    setMsg('');
    try {
      const { data } = await api.post(`/marketing/reports/${reportId}/review-toons/${index}/start`);
      navigate(`/projects/${data.project_id}/episodes/${data.episode_id}/workflow`);
    } catch (err) {
      const detail = err.response?.data?.detail;
      setMsg(typeof detail === 'string' ? detail : '작품을 만들지 못했어요');
      setStartingToon(null);
    }
  };

  const rerun = async (extraReviews) => {
    setBusy(true);
    setMsg('');
    try {
      const body = {};
      if (extraReviews?.length) body.reviews = [...(d.input?.reviews || []), ...extraReviews];
      await api.post(`/marketing/reports/${reportId}/run`, body);
      setRerunOpen(false); setAddOpen(false); setAddText('');
      window.dispatchEvent(new Event('packets:refresh'));
      await load();
    } catch (err) {
      if (err.response?.status !== 402) setMsg(err.response?.data?.detail || '다시 분석하지 못했어요');
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    setBusy(true);
    try {
      await api.delete(`/marketing/reports/${reportId}`);
      navigate('/marketing');
    } catch (err) {
      setMsg(err.response?.data?.detail || '지우지 못했어요');
      setBusy(false);
    }
  };

  if (error) {
    return (
      <div className="max-w-2xl mx-auto glass-card p-6 text-center space-y-3">
        <p className="text-sm text-red-500 dark:text-red-400">{error}</p>
        <button type="button" onClick={load} className="text-sm font-bold text-comic-orange underline">다시 시도</button>
      </div>
    );
  }
  if (!d) return <div className="py-20 text-center text-gray-400"><Loader2 className="inline animate-spin" /></div>;

  const rep = d.report || {};
  const sm = rep.summary || {};
  const strategies = rep.strategies || [];
  const toons = rep.review_toon_candidates || [];
  const ca = rep.channels_advice || {};
  const chans = [...(ca.primary || []), ...(ca.secondary || [])];
  const cost = d.next_run_packets;
  const costLabel = cost === 0 ? '무료' : `${cost}패킷`;

  return (
    <div className="max-w-5xl mx-auto space-y-4 pb-10" data-testid="marketing-report">
      <button type="button" onClick={() => navigate('/marketing')} className="flex items-center gap-1 text-sm text-gray-500 dark:text-gray-400 hover:text-comic-orange">
        <ArrowLeft size={16} /> 내 마케팅
      </button>
      <div className="flex items-center gap-2">
        <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-comic-orange/15 text-comic-orange">{KIND_LABEL[d.kind] || d.kind}</span>
        <h1 className="text-xl font-bold text-ink-black dark:text-white truncate">{d.name}</h1>
      </div>

      {pending && (
        <div className="glass-card p-6 flex items-center gap-4" data-testid="mk-progress">
          <Loader2 size={28} className="animate-spin text-comic-orange shrink-0" />
          <div>
            <p className="font-bold text-ink-black dark:text-white">분석 중 · 1분쯤 걸려요</p>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5 break-keep">완성되면 알려드려요 · 이 화면을 닫아도 괜찮아요</p>
          </div>
        </div>
      )}

      {d.status === 'failed' && (
        <div className="glass-card p-4 border-red-300 dark:border-red-800 space-y-2" data-testid="mk-failed">
          <p className="text-sm font-bold text-red-600 dark:text-red-400 flex items-center gap-1"><AlertTriangle size={15} /> 리포트를 만들지 못했어요 · 패킷은 차감되지 않았어요</p>
          <button type="button" onClick={() => (cost > 0 ? setRerunOpen(true) : rerun())} disabled={busy} className="text-sm font-bold text-comic-orange underline">다시 분석 · {costLabel}</button>
        </div>
      )}

      {d.status === 'done' && (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] items-start">
          {/* 분석 상자 */}
          <div className="glass-card p-4 space-y-4 lg:sticky lg:top-20" data-testid="mk-analysis">
            {sm.notice && (
              <div className="rounded-xl bg-amber-50 dark:bg-amber-900/20 border border-amber-300 dark:border-amber-700/60 p-3 space-y-2" data-testid="mk-hypothesis">
                <p className="text-sm font-bold text-amber-800 dark:text-amber-300 break-keep">{sm.notice} — 후기 5개만 붙여넣으면 더 정확해져요</p>
                {!addOpen ? (
                  <button type="button" onClick={() => setAddOpen(true)} className="text-xs font-bold text-amber-700 dark:text-amber-300 underline">후기 추가하고 다시 분석</button>
                ) : (
                  <div className="space-y-2">
                    <textarea value={addText} onChange={e => setAddText(e.target.value)} placeholder={'한 줄에 후기 하나씩 (이름·아이디는 지워주세요)'}
                      className="w-full min-h-[90px] px-3 py-2 rounded-xl bg-white dark:bg-zinc-900 border border-amber-300 dark:border-amber-700 text-sm text-ink-black dark:text-white" />
                    <InlinePacketConfirm
                      className=""
                      message={`후기 ${parseReviewLines(addText).length}개를 넣어 다시 분석해요 · ${costLabel}${cost > 0 ? ' (실패하면 차감 없음)' : ''}`}
                      confirmLabel="다시 분석"
                      disabled={!parseReviewLines(addText).length}
                      busy={busy}
                      onCancel={() => { setAddOpen(false); setAddText(''); }}
                      onConfirm={() => rerun(parseReviewLines(addText))}
                    />
                  </div>
                )}
              </div>
            )}
            <ItemList icon={<ThumbsUp size={13} />} title="손님이 좋아하는 것" items={sm.likes} tone="text-emerald-600 dark:text-emerald-400" />
            <ItemList icon={<ThumbsDown size={13} />} title="손님이 아쉬운 것" items={sm.dislikes} tone="text-rose-500 dark:text-rose-400" />
            {sm.direction && (
              <div>
                <p className="text-xs font-bold mb-1 flex items-center gap-1 text-cyan-600 dark:text-cyan-400"><Compass size={13} /> 방향</p>
                <p className="text-sm font-bold text-ink-black dark:text-white break-keep">{sm.direction}</p>
              </div>
            )}
            {(sm.where || chans.length > 0) && (
              <div>
                <p className="text-xs font-bold mb-1 flex items-center gap-1 text-purple-600 dark:text-purple-400"><MapPin size={13} /> 어디에 올릴까</p>
                {sm.where && <p className="text-sm text-gray-700 dark:text-gray-200 break-keep">{sm.where}</p>}
                <div className="flex flex-wrap gap-1 mt-1.5">
                  {chans.map(c => <span key={c} className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-purple-500/10 text-purple-600 dark:text-purple-300">{c}</span>)}
                </div>
                <p className="text-[10px] text-gray-400 dark:text-gray-500 mt-1">업종·손님 기준 추천이에요</p>
              </div>
            )}
            {sm.banned?.length > 0 && (
              <div className="pt-2 border-t border-gray-100 dark:border-zinc-800" data-testid="mk-banned">
                <p className="text-[11px] text-gray-400 dark:text-gray-500 mb-1">광고에 쓰면 안 되는 말 → 바꾼 말</p>
                <ul className="space-y-0.5">
                  {sm.banned.map((b, i) => (
                    <li key={i} className="text-[11px] text-gray-500 dark:text-gray-400"><s>{b.from}</s> → {b.to}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          {/* 제시 카드 */}
          <div className="space-y-3">
            <p className="text-sm font-bold text-ink-black dark:text-white break-keep">1번부터 올리고, 다음 주에 2번·3번을 올려보세요</p>
            {strategies.map((s, i) => (
              <StrategyCard key={i} s={s} index={i} links={d.links || []} onStart={{ start, navigate }} starting={starting} />
            ))}
            {toons.length > 0 && (
              <div className="space-y-2 pt-2">
                <p className="text-sm font-bold text-ink-black dark:text-white flex items-center gap-1"><MessageSquareQuote size={15} className="text-comic-orange" /> 손님 후기로 만들기</p>
                {toons.map((t, i) => (
                  <div key={i} className="glass-card p-4 space-y-2" data-testid="mk-review-card">
                    <p className="text-xs text-gray-500 dark:text-gray-400 break-words">“{t.review_quote}”</p>
                    <p className="font-bold text-ink-black dark:text-white break-keep">{t.headline}</p>
                    <button type="button" onClick={() => startToon(i)} disabled={startingToon !== null || starting !== null} data-testid="mk-review-start"
                      className="w-full py-2.5 rounded-xl bg-comic-orange text-white text-sm font-bold disabled:opacity-60 flex items-center justify-center gap-1">
                      {startingToon === i ? <><Loader2 size={14} className="animate-spin" /> 4컷으로 바꾸는 중 · 10~20초</> : <><Sparkles size={14} /> 인스타툰으로 만들기 · 무료</>}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {msg && <p className="text-sm text-red-500 dark:text-red-400" data-testid="mk-msg">{msg}</p>}

      {/* 하단: 다시 분석 · 삭제 */}
      {!pending && (
        <div className="space-y-2 pt-2">
          <div className="flex gap-2">
            {d.status === 'done' && (
              <button type="button" onClick={() => { setDelOpen(false); setRerunOpen(true); }} disabled={busy}
                className="flex items-center gap-1 px-4 py-2 rounded-full text-sm font-bold bg-gray-100 dark:bg-zinc-800 text-gray-600 dark:text-gray-300">
                <RefreshCw size={14} /> 다시 분석 · {costLabel}
              </button>
            )}
            <button type="button" onClick={() => { setRerunOpen(false); setDelOpen(true); }} disabled={busy}
              className="flex items-center gap-1 px-4 py-2 rounded-full text-sm font-bold text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20">
              <Trash2 size={14} /> 삭제
            </button>
          </div>
          {rerunOpen && (
            <InlinePacketConfirm
              testId="mk-rerun-confirm"
              message={`같은 내용으로 다시 분석해요 · ${costLabel}${cost > 0 ? ' (실패하면 차감 없음)' : ''}. 계속할까요?`}
              confirmLabel={`네, 다시 분석`}
              busy={busy}
              onCancel={() => setRerunOpen(false)}
              onConfirm={() => rerun()}
            />
          )}
          {delOpen && (
            <InlinePacketConfirm
              message="리포트를 지울까요? 붙여넣은 손님 후기도 함께 지워져요. 만든 작품은 그대로 남아요."
              confirmLabel="네, 지우기"
              busy={busy}
              onCancel={() => setDelOpen(false)}
              onConfirm={remove}
            />
          )}
        </div>
      )}
    </div>
  );
}
