/**
 * AdBriefForm — 광고 브리프 입력 + 기획안 결과 + 카피 다시 쓰기
 * purpose = onecut_ad | instatoon_ad | brand_series 일 때 Gate1 에서 렌더.
 */
import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../../api/client';
import { useAuth } from '../../contexts/AuthContext';
import { Sparkles, RefreshCw, Check, ChevronDown, ChevronUp, X, Camera, Loader2, BarChart3, MessageSquareQuote, ArrowLeft } from 'lucide-react';
import AutoTextarea from '../AutoTextarea';
import UsageNotice from '../UsageNotice';
import { AD_PURPOSES, AD_MOODS, styleKo } from '../../utils/adBriefLabels';

// ref_brief API 응답 → 폼 state 매핑
const _PURPOSE_MAP = { product: 'product_ad', brand: 'brand_promo', sns: 'sns_content', event: 'event_promo', info: 'info_delivery', meme: 'meme_parody' };
const _MOOD_MAP = { premium: 'premium', webtoon: 'webtoon', humor: 'humor', emotion: 'emotional', realistic: 'photo_real' };
const _CHAR_TYPE_LABEL = { mascot: '마스코트가 있으면 준비 단계에서 사진·이미지로 캐릭터 만들기에 올리세요 (무료)', photo_real: '실사 모델 사진 1장(정면) 준비하세요', webtoon: '준비에서 프리셋 또는 자동 생성(2패킷)' };

// product_name_hint에 실제 브랜드명이 들어올 경우 → 범용 자리표시로 치환
const _sanitizeHint = (hint) => {
  if (!hint) return null;
  // 이미 자리표시면 그대로
  if (/^\(.+\)$/.test(hint.trim())) return hint;
  // 그 외 → "(가게 이름)"
  return '(가게 이름)';
};

const COPY_DIRECTIONS = [
  { key: 'shorter', label: '더 짧게' },
  { key: 'impact', label: '임팩트' },
  { key: 'emotional', label: '감성' },
  { key: 'humor', label: '유머' },
  { key: 'trust', label: '신뢰' },
];

// 컷 수 칩 + 직접 입력 범위
const CUT_COUNT_RULES = {
  instatoon_ad: { chips: [4, 6, 8], min: 4, max: 10 },
  brand_series: { chips: [6, 8, 10], min: 4, max: 20 },
};

// 손님 후기 웹툰 고정 부연 (서버 prompts/review_toon.py REVIEW_NOTE와 동일)
const REVIEW_NOTE = '실제 고객 후기를 바탕으로 재구성했어요';

const MSG_PLACEHOLDERS = [
  '예: 우리 가게 시그니처 메뉴를 알리고 싶어요',
  '예: 두피 케어 오일, 산뜻하고 가볍게',
  '예: 겨울 한정 딸기라떼 출시!',
  '예: 반려동물 전용 영양제, 건강하게',
];

export default function AdBriefForm({ projectId, episodeId, gateStatus, onBriefDone, scriptGenerating = false }) {
  const [adPurpose, setAdPurpose] = useState('product_ad');
  const [keyMessage, setKeyMessage] = useState('');
  const [mood, setMood] = useState('ai_pick');
  const [showExtras, setShowExtras] = useState(false);
  const [target, setTarget] = useState('');
  const [brandColors, setBrandColors] = useState('');
  const [avoid, setAvoid] = useState('');
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState('');

  // 기획안 결과
  const [briefResult, setBriefResult] = useState(null);
  const [selectedCopy, setSelectedCopy] = useState(0);
  const [selectedScene, setSelectedScene] = useState(0);
  const [rewriting, setRewriting] = useState(null); // null | direction key string
  const [vpChecked, setVpChecked] = useState([]);  // visual_points 체크 상태 (인덱스 배열)

  // 부연·CTA 줄
  const [extraLines, setExtraLines] = useState([]); // [{role, text}]
  const EXTRA_ROLES = [
    { role: 'note', label: '+ 부연 설명', placeholder: '예) 출시 후 사전예약자 중에서 추첨해요', maxLen: 20 },
    { role: 'caution', label: '+ 조건·주의', placeholder: '예) 만 19세 이상 가입 가능', maxLen: 20 },
    { role: 'cta', label: '+ 행동 유도 버튼', placeholder: '예) 사전예약은 프로필 링크에서', maxLen: 14 },
  ];

  // 제품 정보
  const [productName, setProductName] = useState('');
  const [productInfo, setProductInfo] = useState('');
  const [enriching, setEnriching] = useState(false);
  const [enrichResult, setEnrichResult] = useState(null);
  const [enrichApplied, setEnrichApplied] = useState(false); // 반영 후 접힘
  const [enrichExpanded, setEnrichExpanded] = useState(false); // 접힌 후 다시 펼침

  // brand_series: 이번 화 소재
  const purpose = gateStatus?.purpose || 'story';
  const [episodeTopic, setEpisodeTopic] = useState('');
  const prefilledFrom = gateStatus?.idea_brief?.prefilled_from;
  const prefilledEpisodeNo = /^episode (\d+)$/.exec(prefilledFrom || '')?.[1];
  const prefilledExampleToken = /^example (.+)$/.exec(prefilledFrom || '')?.[1];

  // 컷 수 (instatoon_ad·brand_series)
  const cutRule = CUT_COUNT_RULES[purpose];
  const [targetCuts, setTargetCuts] = useState(gateStatus?.target_cuts || cutRule?.chips[0] || null);
  const [customCuts, setCustomCuts] = useState('');
  const commitCustomCuts = () => {
    const n = parseInt(customCuts, 10);
    if (Number.isNaN(n)) { setCustomCuts(''); return; }
    const clamped = Math.min(cutRule.max, Math.max(cutRule.min, n));
    setTargetCuts(clamped);
    setCustomCuts(cutRule.chips.includes(clamped) ? '' : String(clamped));
  };

  // ── 참고 광고 ──
  const [refAnalyzing, setRefAnalyzing] = useState(false);
  const [refResult, setRefResult] = useState(null);       // API 응답 전체
  const [refError, setRefError] = useState('');
  const [refRemaining, setRefRemaining] = useState(null);  // 오늘 남은 횟수
  const [refPanelOpen, setRefPanelOpen] = useState(true);
  const [refCopyToggle, setRefCopyToggle] = useState(true); // "이 카피 구조로" 토글

  // ── 마케팅 리포트 프리필 (idea_brief.marketing) ──
  const navigate = useNavigate();
  const { user } = useAuth();
  const mk = gateStatus?.idea_brief?.marketing || null;
  const [mkCopyToggle, setMkCopyToggle] = useState(true); // 카피 구조 토글 기본 ON (참고 광고와 동일)
  const [hasReports, setHasReports] = useState(false);
  useEffect(() => {
    if (mk || !user?.features?.marketing) return;
    api.get('/marketing/reports').then(({ data }) => setHasReports((data.reports || []).some(r => r.status === 'done'))).catch(() => {});
  }, [mk, user]);

  // ── 손님 후기로 시작하기 (인스타툰 · idea_brief.origin=review) ──
  const showReviewEntry = purpose === 'instatoon_ad' && !!user?.features?.marketing;
  const savedReview = gateStatus?.idea_brief?.origin === 'review' ? (gateStatus?.idea_brief?.review_toon || null) : null;
  const [rvResult, setRvResult] = useState(null);   // 이번 화면에서 만든 결과
  const [rvReset, setRvReset] = useState(false);    // [다른 후기로] → 입력 다시 보기
  const [rvPrev, setRvPrev] = useState(null);       // (207) [다른 후기로] 전 카드 — {data, wasResult}
  const review = rvResult || (rvReset ? null : savedReview);
  const reviewActive = !!(rvResult || savedReview || rvReset);  // 고정 note 판정 (입력 다시 보기 중에도 유지)
  const [rvText, setRvText] = useState('');
  const [rvBusy, setRvBusy] = useState(false);
  const [rvError, setRvError] = useState('');
  const [rvRemaining, setRvRemaining] = useState(null);
  const [rvCopyToggle, setRvCopyToggle] = useState(true);
  const [rvOpen, setRvOpen] = useState(true);
  useEffect(() => {
    if (!showReviewEntry || review) return;
    api.get('/ad/review-toon/remaining').then(({ data }) => setRvRemaining(data.remaining_today)).catch(() => {});
  }, [showReviewEntry, review]);
  const isFixedNote = (el) => reviewActive && el.role === 'note' && el.text === REVIEW_NOTE;

  // ref_brief → extra_lines 프리필 힌트
  const [refExtraHint, setRefExtraHint] = useState('');

  // placeholder 로테이션
  const [phIdx, setPhIdx] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setPhIdx(i => (i + 1) % MSG_PLACEHOLDERS.length), 3000);
    return () => clearInterval(t);
  }, []);

  // 기존 브리프 복원
  useEffect(() => {
    if (cutRule && gateStatus?.target_cuts && !cutRule.chips.includes(gateStatus.target_cuts)) {
      setCustomCuts(String(gateStatus.target_cuts));
    }
    const ib = gateStatus?.idea_brief;
    if (ib?.ad_purpose) {
      setAdPurpose(ib.ad_purpose);
      setKeyMessage(ib.key_message || '');
      setMood(ib.mood || 'ai_pick');
      setTarget(ib.target_audience || '');
      if (ib.extras) {
        setBrandColors(ib.extras.brand_colors || '');
        setAvoid(ib.extras.avoid || '');
        if (ib.extras.brand_colors || ib.extras.avoid) setShowExtras(true);
      }
      if (ib.product_name) setProductName(ib.product_name);
      if (ib.product_info) setProductInfo(ib.product_info);
      if (ib.episode_topic) setEpisodeTopic(ib.episode_topic);
      if (ib.copy_candidates?.length) {
        setBriefResult({
          key_message: ib.ad_brief_result?.key_message || '',
          target_summary: ib.ad_brief_result?.target_summary || '',
          copy_candidates: ib.copy_candidates,
          scene_ideas: ib.scene_ideas || [],
          recommended_style: ib.recommended_style || 'korean_webtoon',
        });
        setSelectedCopy(ib.copy_selected ?? 0);
        setSelectedScene(ib.scene_selected ?? 0);
        if (ib.visual_points_selected) setVpChecked(ib.visual_points_selected);
      }
    }
    // (163) 저장된 부연 줄 복원 — 대본 생성 후 재마운트돼도 유지
    // (158) 옛 추가 설정 CTA 값은 부연 CTA 줄이 비어 있을 때만 그 자리에 표시 (마이그레이션 없음)
    const savedLines = Array.isArray(ib?.copy?.extra_lines) ? ib.copy.extra_lines.filter(el => el?.role) : [];
    const restored = savedLines.map(el => ({ role: el.role, text: el.text || '' }));
    if (ib?.cta && !restored.some(el => el.role === 'cta' && el.text.trim())) {
      const rest = restored.filter(el => el.role !== 'cta');
      restored.length = 0;
      restored.push(...rest, { role: 'cta', text: ib.cta });
    }
    if (restored.length) setExtraLines(restored);
  }, [episodeId]);

  // ── 손님 후기 → 4컷 프리필 ──
  const handleReviewToon = async (file) => {
    if (rvBusy) return;
    if (!file && rvText.trim().length < 10) { setRvError('후기를 한 문장 이상 붙여 넣어 주세요'); return; }
    setRvBusy(true);
    setRvError('');
    try {
      const form = new FormData();
      if (file) form.append('review_image', file);
      else form.append('review_text', rvText.trim());
      form.append('episode_id', String(episodeId));
      if (productName.trim()) form.append('product_name', productName.trim());
      const { data } = await api.post('/ad/review-toon', form, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      setRvResult({
        review_text: data.review_text, hook: data.hook, cuts: data.cuts, head: data.head, sub: data.sub,
        not_in_review: data.not_in_review || [], banned: data.banned || [], ref_structure: data.ref_structure,
      });
      setRvReset(false);
      setRvPrev(null);  // (207) 새 후기 카드가 생기면 돌아가기 대상 없음
      setRvRemaining(data.remaining_today);
      setRvCopyToggle(true);
      setRvOpen(true);
      // 프리필: 목적·전달 내용·분위기·4컷·고정 부연
      if (data.prefill?.ad_purpose) setAdPurpose(data.prefill.ad_purpose);
      if (data.prefill?.key_message) setKeyMessage(data.prefill.key_message);
      setMood(data.prefill?.mood || 'emotional');
      setTargetCuts(4);
      setCustomCuts('');
      setExtraLines(prev => [{ role: 'note', text: REVIEW_NOTE }, ...prev.filter(el => el.role !== 'note')]);
    } catch (err) {
      const detail = err.response?.data?.detail;
      setRvError(typeof detail === 'string' ? detail : '후기를 웹툰으로 바꾸지 못했어요');
      if (err.response?.status === 429) setRvRemaining(0);
    } finally {
      setRvBusy(false);
    }
  };
  const handleReviewImage = (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) handleReviewToon(file);
  };

  // ── 참고 광고 업로드 ──
  const handleRefUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    setRefAnalyzing(true);
    setRefError('');
    setRefResult(null);
    try {
      const form = new FormData();
      form.append('image', file);
      form.append('track', purpose.replace('_ad', '').replace('brand_series', 'series'));
      form.append('episode_id', String(episodeId));
      const { data } = await api.post('/ad/ref-brief', form, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      setRefResult(data);
      setRefRemaining(data.remaining_today);
      setRefPanelOpen(true);
      setRefCopyToggle(true);

      // 프리필
      const p = _PURPOSE_MAP[data.ad_purpose];
      if (p) setAdPurpose(p);
      const m = _MOOD_MAP[data.mood];
      if (m) setMood(m);
      if (data.message) setKeyMessage(data.message);
      if (data.product_features_hint) setProductInfo(data.product_features_hint);
      if (data.target) { setTarget(data.target); if (!showExtras) setShowExtras(true); }
      // (159) 브랜드 색 — 비어 있을 때만
      if (data.brand_colors && !brandColors.trim()) { setBrandColors(data.brand_colors); if (!showExtras) setShowExtras(true); }

      // extra_lines 프리필
      if (data.extra_lines?.length) {
        const MAX_LEN = { note: 20, caution: 20, cta: 14 };
        const prefilled = data.extra_lines.slice(0, 3).map(el => {
          const role = el.role || 'note';
          const max = MAX_LEN[role] || 20;
          const truncated = el.text?.length > max;
          return { role, text: (el.text || '').slice(0, max), _truncated: truncated };
        });
        setExtraLines(prefilled.map(({ role, text }) => ({ role, text })));
        setRefExtraHint(prefilled.some(p => p._truncated) ? '참고 광고의 작은 글자를 부연 문구에 넣었어요 · 일부 줄였어요' : '참고 광고의 작은 글자를 부연 문구에 넣었어요');
      }

      // character_suggestion·ref_brief를 즉시 idea_brief에 저장 (Gate3에서 참조)
      try {
        const patch = {};
        if (data.character_suggestion) patch.character_suggestion = data.character_suggestion;
        if (data.copy_candidates || data.excluded) patch.ref_brief = { copy_candidates: data.copy_candidates, copy_design: data.copy_design, aspect: data.aspect, excluded: data.excluded };
        if (Object.keys(patch).length) {
          await api.put(`/projects/${projectId}/episodes/${episodeId}/idea-brief/selection`, patch);
        }
      } catch { /* 저장 실패해도 프리필은 유지 */ }
    } catch (err) {
      const detail = err.response?.data?.detail || '참고 광고를 읽지 못했어요';
      setRefError(detail);
      if (err.response?.status === 429) setRefRemaining(0);
    } finally {
      setRefAnalyzing(false);
    }
  };

  const handleGenerate = async () => {
    if (!keyMessage.trim()) return;
    setGenerating(true);
    setError('');
    try {
      const extras = {};
      if (brandColors) extras.brand_colors = brandColors;
      if (avoid) extras.avoid = avoid;
      if (refResult && refCopyToggle) {
        extras.ref_structure = {
          message: refResult.message,
          copy_candidates: refResult.copy_candidates,
          copy_design: refResult.copy_design,
          aspect: refResult.aspect,
        };
      } else if (review?.ref_structure && rvCopyToggle) {
        // 손님 후기 웹툰의 헤드·서브 = 참고 카피 구조
        extras.ref_structure = review.ref_structure;
      } else if (mk?.ref_structure && mkCopyToggle) {
        // 마케팅 리포트 제시의 헤드·서브 = 참고 카피 구조 (ref_brief 경로와 같은 extras.ref_structure)
        extras.ref_structure = mk.ref_structure;
      }
      const { data } = await api.post(`/projects/${projectId}/episodes/${episodeId}/ad-brief`, {
        ad_purpose: adPurpose,
        key_message: keyMessage.trim(),
        mood,
        target_audience: target.trim(),
        // (158) 행동 유도 문구 = 부연 문구의 CTA 줄
        cta: (extraLines.find(el => el.role === 'cta')?.text || '').trim(),
        extras: Object.keys(extras).length ? extras : null,
      });
      setBriefResult(data);
      setSelectedCopy(0);
      setSelectedScene(0);
      // visual_points 기본 체크: 8컷 3개, 6컷 2개, 4컷 1개
      const _vps = data.visual_points || [];
      const _tc = targetCuts || 8;
      const _defaultCount = _tc >= 8 ? 3 : _tc >= 6 ? 2 : 1;
      setVpChecked(_vps.slice(0, _defaultCount).map((_, i) => i));
    } catch (err) {
      setError(err.response?.data?.detail || '기획안 생성에 실패했어요');
    } finally {
      setGenerating(false);
    }
  };

  const handleRewrite = async (direction) => {
    if (!briefResult?.copy_candidates?.[selectedCopy] || rewriting) return;
    setRewriting(direction);
    try {
      const c = briefResult.copy_candidates[selectedCopy];
      const { data } = await api.post(`/projects/${projectId}/episodes/${episodeId}/ad-brief/rewrite-copy`, {
        head: c.head, sub: c.sub, direction, key_message: keyMessage,
      });
      // 3후보 전부 갱신
      const newCandidates = briefResult.copy_candidates.map((old, i) =>
        i === selectedCopy ? data : old
      );
      setBriefResult(prev => ({ ...prev, copy_candidates: newCandidates }));
    } catch {
      alert('다시 쓰기에 실패했어요. 다시 시도해 주세요.');
    }
    finally { setRewriting(null); }
  };

  const handleEnrichProduct = async () => {
    if (!productName.trim()) return;
    setEnriching(true);
    setEnrichResult(null);
    setEnrichApplied(false);
    setEnrichExpanded(false);
    try {
      const { data } = await api.post(`/projects/${projectId}/episodes/${episodeId}/ad-brief/enrich-product`, {
        name: productName.trim(),
        info: productInfo.trim(),
      });
      setEnrichResult(data);
    } catch {
      setEnrichResult({ error: '지금은 보완하지 못했어요' });
    } finally {
      setEnriching(false);
    }
  };

  const handleApplyEnrich = () => {
    if (!enrichResult) return;
    const parts = [productInfo];
    if (enrichResult.features) parts.push(`특징: ${enrichResult.features}`);
    if (enrichResult.ingredients) parts.push(`성분: ${enrichResult.ingredients}`);
    if (enrichResult.usage) parts.push(`활용법: ${enrichResult.usage}`);
    setProductInfo(parts.filter(Boolean).join('\n'));
    setEnrichApplied(true);
    setEnrichExpanded(false);
  };

  const handleProceed = () => {
    onBriefDone?.({
      selectedCopy,
      selectedScene,
      briefResult,
      adPurpose, keyMessage, mood,
      productName: productName.trim(),
      productInfo: productInfo.trim(),
      productInfoWeb: enrichResult && !enrichResult.error ? [enrichResult.features, enrichResult.ingredients, enrichResult.usage].filter(Boolean).join('\n') : '',
      episodeTopic: episodeTopic.trim(),
      visualPointsSelected: vpChecked,
      targetCuts: cutRule ? targetCuts : undefined,
      characterSuggestion: refResult?.character_suggestion || undefined,
      refBrief: refResult ? { copy_candidates: refResult.copy_candidates, copy_design: refResult.copy_design, aspect: refResult.aspect, excluded: refResult.excluded } : undefined,
      extraLines: reviewActive
        ? [{ role: 'note', text: REVIEW_NOTE }, ...extraLines.filter(el => el.role !== 'note' && el.text.trim())]
        : extraLines.filter(el => el.text.trim()),
    });
  };

  return (
    <div className="space-y-4">
      {/* ── 마케팅 리포트에서 가져옴 ── */}
      {mk && (
        <div className="glass-card p-4 space-y-2.5 border-comic-orange/40" data-testid="mk-prefill-card">
          <div className="flex flex-wrap items-center gap-2">
            <BarChart3 size={16} className="text-comic-orange" />
            <span className="text-sm font-bold text-ink-black dark:text-white">마케팅 리포트에서 가져왔어요</span>
            <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-comic-orange/15 text-comic-orange" data-testid="mk-prefill-badge">
              제시 {(mk.strategy_index ?? 0) + 1} · {({ onecut_ad: '한 컷', instatoon_ad: '인스타툰', brand_series: '연재툰' })[purpose] || '광고'}
            </span>
            <button type="button" onClick={() => navigate(`/marketing/${mk.report_id}`)} className="ml-auto text-[11px] font-bold text-gray-400 hover:text-comic-orange">리포트 보기</button>
          </div>
          {(mk.channel || mk.tip) && (
            <div className="flex flex-wrap gap-1.5">
              {mk.channel && <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-purple-500/10 text-purple-600 dark:text-purple-300">{mk.channel}</span>}
              {mk.tip && <span className="px-2 py-0.5 rounded-full text-[11px] bg-gray-100 dark:bg-zinc-800 text-gray-600 dark:text-gray-300 break-keep">팁 · {mk.tip}</span>}
            </div>
          )}
          {mk.ref_structure?.copy_candidates?.[0]?.head && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-gray-500 dark:text-gray-400">참고 카피 구조</span>
                <label className="flex items-center gap-1 text-[10px] text-gray-400">
                  <input type="checkbox" checked={mkCopyToggle} onChange={e => setMkCopyToggle(e.target.checked)} className="w-3 h-3 accent-amber-500" data-testid="mk-copy-toggle" />
                  이 카피 구조로
                </label>
              </div>
              <div className="px-3 py-1.5 bg-gray-50 dark:bg-zinc-800 rounded-lg text-xs">
                <span className="font-bold text-ink-black dark:text-white">{mk.ref_structure.copy_candidates[0].head}</span>
                {mk.ref_structure.copy_candidates[0].sub && <span className="text-gray-500 dark:text-gray-400"> / {mk.ref_structure.copy_candidates[0].sub}</span>}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ── 시작 카드: 참고 광고 + (인스타툰) 손님 후기 — 나란히 (폰은 세로) ── */}
      <div className={showReviewEntry ? 'grid grid-cols-1 sm:grid-cols-2 gap-4 items-start' : ''} data-testid="start-cards">
      {/* ── 참고 광고로 시작하기 ── */}
      <div className="glass-card p-4 space-y-3 min-w-0">
        {!refResult ? (
          <>
            <div className="flex items-start gap-3">
              <Camera size={20} className="text-cyan-500 mt-0.5 shrink-0" />
              <div className="flex-1">
                <p className="text-sm font-bold text-ink-black dark:text-white">참고 광고로 시작하기</p>
                <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">광고 캡처 한 장 올리면 브리프를 채워드려요 (무료{refRemaining != null ? ` · 오늘 ${refRemaining}번 남음` : ' · 오늘 5번'})</p>
              </div>
            </div>
            {refAnalyzing ? (
              <div className="flex items-center gap-2 px-3 py-2 bg-cyan-50 dark:bg-cyan-900/20 rounded-xl text-xs font-bold text-cyan-600 dark:text-cyan-400">
                <Loader2 size={14} className="animate-spin" /> 읽는 중 · 15~20초
              </div>
            ) : (
              <>
                <label className={`flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold cursor-pointer transition-colors ${
                  refRemaining === 0
                    ? 'bg-gray-100 dark:bg-zinc-800 text-gray-400 cursor-not-allowed'
                    : 'bg-cyan-500 text-white hover:bg-cyan-600'
                }`}>
                  <Camera size={14} />
                  이미지 올리기
                  <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden"
                    onChange={handleRefUpload} disabled={refRemaining === 0} />
                </label>
                <p className="text-[10px] text-gray-400 dark:text-gray-500 text-center">참고 광고의 브랜드명·로고·문구는 빼고 구도와 분위기만 가져와요</p>
                {!mk && hasReports && (
                  <button type="button" onClick={() => navigate('/marketing')} data-testid="mk-import-link"
                    className="block mx-auto text-[11px] font-bold text-comic-orange hover:underline">
                    내 마케팅 리포트에서 가져오기 →
                  </button>
                )}
              </>
            )}
            {refError && <p className="text-xs text-red-500 dark:text-red-400 font-bold text-center">{refError}</p>}
          </>
        ) : (
          /* 성공: 요약 + 접힘 가능한 제안 패널 */
          <>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Camera size={16} className="text-cyan-500" />
                <span className="text-xs font-bold text-cyan-600 dark:text-cyan-400">참고 광고 반영됨</span>
              </div>
              <div className="flex items-center gap-2">
                <button onClick={() => { setRefResult(null); setRefError(''); }}
                  className="text-[10px] text-gray-400 hover:text-gray-600 dark:hover:text-gray-300">다시 올리기</button>
                <button onClick={() => setRefPanelOpen(!refPanelOpen)}>
                  {refPanelOpen ? <ChevronUp size={14} className="text-gray-400" /> : <ChevronDown size={14} className="text-gray-400" />}
                </button>
              </div>
            </div>
            {refPanelOpen && (
              <div className="space-y-3">
                {/* 추천 트랙 */}
                {refResult.recommended_track && (() => {
                  const trackMap = { onecut: 'onecut_ad', instatoon: 'instatoon_ad', series: 'brand_series', detail: 'detail' };
                  const recPurpose = trackMap[refResult.recommended_track];
                  const trackLabel = { onecut: '한 컷', instatoon: '인스타툰', series: '연재툰', detail: '상세페이지' }[refResult.recommended_track];
                  if (recPurpose && recPurpose !== purpose) {
                    return (
                      <div className="px-3 py-2 bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-700 rounded-xl text-xs font-bold text-blue-600 dark:text-blue-400">
                        이 광고는 <strong>{trackLabel}</strong>이 더 맞아요 · {refResult.track_reason}
                      </div>
                    );
                  }
                  return null;
                })()}

                {/* 캐릭터 제안 */}
                {refResult.character_suggestion?.type && (
                  <div className="px-3 py-2 bg-purple-50 dark:bg-purple-900/20 border border-purple-200 dark:border-purple-700 rounded-xl text-xs">
                    <span className="font-bold text-purple-600 dark:text-purple-400">캐릭터 제안</span>
                    <p className="text-purple-500 dark:text-purple-400 mt-0.5">
                      {_CHAR_TYPE_LABEL[refResult.character_suggestion.type] || refResult.character_suggestion.note}
                    </p>
                  </div>
                )}

                {/* 설명 장치 */}
                {refResult.explain_device?.on && (
                  <div className="px-3 py-2 bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-700 rounded-xl text-xs font-bold text-green-600 dark:text-green-400">
                    설명 장치 추천: {refResult.explain_device.type || '켜짐'} · {refResult.explain_device.reason}
                  </div>
                )}

                {/* 카피 후보 */}
                {refResult.copy_candidates?.filter(c => c.head).length > 0 && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold text-gray-500 dark:text-gray-400">참고 카피 구조</span>
                      <label className="flex items-center gap-1 text-[10px] text-gray-400">
                        <input type="checkbox" checked={refCopyToggle} onChange={e => setRefCopyToggle(e.target.checked)}
                          className="w-3 h-3 accent-amber-500" />
                        이 카피 구조로
                      </label>
                    </div>
                    {refResult.copy_candidates.filter(c => c.head).map((c, i) => (
                      <div key={i} className="px-3 py-1.5 bg-gray-50 dark:bg-zinc-800 rounded-lg text-xs">
                        <span className="font-bold text-ink-black dark:text-white">{c.head}</span>
                        {c.sub && <span className="text-gray-500 dark:text-gray-400"> / {c.sub}</span>}
                      </div>
                    ))}
                  </div>
                )}

                {/* (159) 브랜드 색 */}
                {refResult.brand_colors && (
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] font-bold text-gray-500 dark:text-gray-400">브랜드 색</span>
                    <span className="px-2 py-0.5 bg-orange-50 dark:bg-orange-900/20 text-orange-600 dark:text-orange-400 border border-orange-200 dark:border-orange-700 text-[10px] font-bold rounded-full">{refResult.brand_colors}</span>
                  </div>
                )}

                {/* 뺀 것 */}
                {refResult.excluded?.length > 0 && (
                  <div>
                    <span className="text-[11px] font-bold text-gray-500 dark:text-gray-400 block mb-1">뺀 것</span>
                    <div className="flex flex-wrap gap-1">
                      {refResult.excluded.map((ex, i) => (
                        <span key={i} className="px-2 py-0.5 bg-gray-100 dark:bg-zinc-800 text-gray-500 dark:text-gray-400 text-[10px] rounded-full">{ex}</span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>

      {/* ── 손님 후기로 시작하기 (인스타툰) ── */}
      {showReviewEntry && (
        <div className="glass-card p-4 space-y-3 min-w-0" data-testid="review-toon-card">
          {!review ? (
            <>
              {rvPrev && !rvBusy && (
                <button type="button" data-testid="review-toon-back"
                  onClick={() => { if (rvPrev.wasResult) setRvResult(rvPrev.data); setRvReset(false); setRvPrev(null); setRvError(''); setRvOpen(true); }}
                  className="flex items-center gap-1 text-xs font-bold text-comic-orange hover:underline">
                  <ArrowLeft size={13} /> 방금 만든 후기로 돌아가기
                </button>
              )}
              <div className="flex items-start gap-3">
                <MessageSquareQuote size={20} className="text-comic-orange mt-0.5 shrink-0" />
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-bold text-ink-black dark:text-white">손님 후기로 시작하기</p>
                  <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5" data-testid="review-toon-remaining">
                    후기 하나로 4컷을 짜드려요 (무료 · 오늘 {rvRemaining ?? 3}번 남음)
                  </p>
                </div>
              </div>
              {rvBusy ? (
                <div className="flex items-center gap-2 px-3 py-2 bg-orange-50 dark:bg-orange-900/20 rounded-xl text-xs font-bold text-comic-orange">
                  <Loader2 size={14} className="animate-spin" /> 후기를 4컷으로 바꾸는 중 · 10~20초
                </div>
              ) : (
                <>
                  <textarea value={rvText} onChange={e => setRvText(e.target.value)} rows={3}
                    placeholder="손님 후기 1개를 붙여 넣으세요"
                    data-testid="review-toon-text"
                    className="w-full px-3 py-2 border border-border dark:border-zinc-700 rounded-xl bg-white dark:bg-zinc-800 text-ink-black dark:text-white placeholder-gray-400 text-sm focus:outline-none focus:border-comic-orange resize-none" />
                  <div className="flex gap-2">
                    <button type="button" onClick={() => handleReviewToon(null)}
                      disabled={rvRemaining === 0 || rvText.trim().length < 10} data-testid="review-toon-submit"
                      className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl text-sm font-bold bg-comic-orange text-white disabled:opacity-50">
                      <Sparkles size={14} /> 후기로 만들기
                    </button>
                    <label className={`flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl text-sm font-bold cursor-pointer ${
                      rvRemaining === 0 ? 'bg-gray-100 dark:bg-zinc-800 text-gray-400 cursor-not-allowed' : 'bg-gray-100 dark:bg-zinc-800 text-gray-600 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-zinc-700'
                    }`}>
                      <Camera size={14} /> 캡처로
                      <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden"
                        onChange={handleReviewImage} disabled={rvRemaining === 0} data-testid="review-toon-image" />
                    </label>
                  </div>
                  <p className="text-[10px] text-gray-400 dark:text-gray-500 text-center break-keep">이름·아이디는 지워주세요. 없는 후기는 만들지 않고, 후기에 있는 말로만 짜요.</p>
                </>
              )}
              {rvError && <p className="text-xs text-red-500 dark:text-red-400 font-bold text-center">{rvError}</p>}
            </>
          ) : (
            <>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <MessageSquareQuote size={16} className="text-comic-orange shrink-0" />
                  <span className="text-xs font-bold text-comic-orange" data-testid="review-toon-applied">손님 후기로 만들었어요</span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {showReviewEntry && (
                    <button type="button" data-testid="review-toon-other"
                      onClick={() => { setRvPrev({ data: review, wasResult: !!rvResult }); setRvResult(null); setRvReset(true); setRvError(''); }}
                      className="flex items-center gap-1 px-2.5 py-1 rounded-lg border border-comic-orange/50 text-[11px] font-bold text-comic-orange bg-white dark:bg-zinc-900 hover:bg-orange-50 dark:hover:bg-orange-900/20">
                      <RefreshCw size={12} /> 다른 후기로
                    </button>
                  )}
                  <button type="button" onClick={() => setRvOpen(o => !o)} aria-label="접기">
                    {rvOpen ? <ChevronUp size={14} className="text-gray-400" /> : <ChevronDown size={14} className="text-gray-400" />}
                  </button>
                </div>
              </div>
              {rvOpen && (
                <div className="space-y-2.5">
                  {review.review_text && (
                    <p className="text-xs text-gray-500 dark:text-gray-400 break-words line-clamp-3">“{review.review_text}”</p>
                  )}
                  {review.hook && <p className="text-sm font-bold text-ink-black dark:text-white break-keep">{review.hook}</p>}
                  <ol className="space-y-1" data-testid="review-toon-beats">
                    {(review.cuts || []).map((c, i) => (
                      <li key={i} className="text-xs text-gray-600 dark:text-gray-300 flex gap-2 break-keep">
                        <span className="shrink-0 px-1.5 rounded bg-orange-50 dark:bg-orange-900/20 text-comic-orange font-bold text-[10px] leading-5">{i + 1} {c.beat}</span>
                        <span className="min-w-0">{c.line}</span>
                      </li>
                    ))}
                  </ol>
                  {review.ref_structure?.copy_candidates?.[0]?.head && (
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold text-gray-500 dark:text-gray-400">참고 카피 구조</span>
                        <label className="flex items-center gap-1 text-[10px] text-gray-400">
                          <input type="checkbox" checked={rvCopyToggle} onChange={e => setRvCopyToggle(e.target.checked)} className="w-3 h-3 accent-amber-500" data-testid="review-copy-toggle" />
                          이 카피 구조로
                        </label>
                      </div>
                      <div className="px-3 py-1.5 bg-gray-50 dark:bg-zinc-800 rounded-lg text-xs">
                        <span className="font-bold text-ink-black dark:text-white">{review.ref_structure.copy_candidates[0].head}</span>
                        {review.ref_structure.copy_candidates[0].sub && <span className="text-gray-500 dark:text-gray-400"> / {review.ref_structure.copy_candidates[0].sub}</span>}
                      </div>
                    </div>
                  )}
                  {review.not_in_review?.length > 0 && (
                    <p className="text-[11px] text-amber-600 dark:text-amber-400 break-keep">후기에 없는 내용이 섞였어요: {review.not_in_review.join(' · ')}</p>
                  )}
                  <p className="text-[10px] text-gray-400 dark:text-gray-500 break-keep">그림 아래에 “{REVIEW_NOTE}”가 항상 들어가요</p>
                </div>
              )}
            </>
          )}
        </div>
      )}
      </div>

      {/* ── 브리프 입력 ── */}
      <div className="glass-card p-5 space-y-4">
        <h3 className="text-base font-bold font-serif text-ink-black dark:text-white flex items-center gap-2">
          <Sparkles size={18} className="text-amber-500" /> 광고 브리프
        </h3>

        {/* 예시 보기 → (모든 광고 브리프에 표시) */}
        <a
          href="/WEBTOON/?filter=example#gallery"
          target="_blank"
          rel="noreferrer"
          className="text-xs font-bold text-cyan-500 hover:text-cyan-400 self-end"
        >
          예시 보기 →
        </a>

        {/* brand_series 프리필 안내 */}
        {purpose === 'brand_series' && (prefilledEpisodeNo || prefilledFrom === 'project') && (
          <div className="px-3 py-2 bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-700 rounded-xl text-xs font-bold text-blue-600 dark:text-blue-400">
            {prefilledEpisodeNo ? `${prefilledEpisodeNo}화 설정을 가져왔어요` : '시리즈 기본값에서 불러왔어요'} · 이번 화 소재를 적어주세요
          </div>
        )}

        {/* 예시 프리필 안내 */}
        {prefilledExampleToken && (
          <div className="px-3 py-2 bg-purple-50 dark:bg-purple-900/20 border border-purple-200 dark:border-purple-700 rounded-xl text-xs font-bold text-purple-600 dark:text-purple-400">
            예시 설정을 가져왔어요 · 제품명과 특징만 내 것으로 바꿔주세요
          </div>
        )}

        {/* brand_series 이번 화 소재 */}
        {purpose === 'brand_series' && (
          <div>
            <label className="text-xs font-bold text-gray-500 dark:text-gray-400 mb-1.5 block">이번 화 소재</label>
            <input type="text" value={episodeTopic} onChange={e => setEpisodeTopic(e.target.value)}
              placeholder="예: 겨울 건조 편 · 비워두면 AI가 골라요"
              className="w-full px-3 py-2.5 text-sm rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-ink-black dark:text-white placeholder-gray-400 focus:outline-none focus:border-amber-400" />
          </div>
        )}

        {/* 컷 수 — 칩 + 직접 입력 */}
        {cutRule && (
          <div>
            <label className="text-xs font-bold text-gray-500 dark:text-gray-400 mb-2 block">몇 컷으로 만들까요?</label>
            <div className="flex flex-wrap items-center gap-2">
              {cutRule.chips.map(n => (
                <button key={n} onClick={() => { setTargetCuts(n); setCustomCuts(''); }}
                  className={`px-3 py-1.5 rounded-full text-xs font-bold transition-colors ${
                    targetCuts === n && !customCuts
                      ? 'bg-amber-500 text-white'
                      : 'bg-gray-100 dark:bg-zinc-800 text-gray-600 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-zinc-700'
                  }`}
                >{n}컷</button>
              ))}
              <input type="number" inputMode="numeric" min={cutRule.min} max={cutRule.max}
                value={customCuts}
                onChange={e => setCustomCuts(e.target.value)}
                onBlur={commitCustomCuts}
                onKeyDown={e => e.key === 'Enter' && e.currentTarget.blur()}
                placeholder="직접"
                aria-label={`컷 수 직접 입력 (${cutRule.min}~${cutRule.max})`}
                className={`w-16 px-2 py-1.5 text-xs font-bold text-center rounded-full border bg-white dark:bg-zinc-800 text-ink-black dark:text-white placeholder-gray-400 focus:outline-none focus:border-amber-400 ${
                  customCuts ? 'border-amber-500' : 'border-border dark:border-zinc-700'
                }`} />
              <span className="text-[10px] text-gray-400 dark:text-gray-500">{cutRule.min}~{cutRule.max}컷</span>
            </div>
          </div>
        )}

        {/* 목적 칩 */}
        <div>
          <label className="text-xs font-bold text-gray-500 dark:text-gray-400 mb-2 block">광고 목적</label>
          <div className="flex flex-wrap gap-2">
            {AD_PURPOSES.map(p => (
              <button key={p.key} onClick={() => setAdPurpose(p.key)}
                className={`px-3 py-1.5 rounded-full text-xs font-bold transition-colors ${
                  adPurpose === p.key
                    ? 'bg-amber-500 text-white'
                    : 'bg-gray-100 dark:bg-zinc-800 text-gray-600 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-zinc-700'
                }`}
              >{p.label}</button>
            ))}
          </div>
        </div>

        {/* 전달 내용 */}
        <div>
          <label className="text-xs font-bold text-gray-500 dark:text-gray-400 mb-1 block">어떤 내용을 전달하고 싶나요?</label>
          <AutoTextarea
            value={keyMessage} onChange={e => setKeyMessage(e.target.value)}
            placeholder={MSG_PLACEHOLDERS[phIdx]}
            data-testid="brief-key-message"
            className="w-full px-3 py-2.5 border-2 border-border dark:border-zinc-700 rounded-xl bg-white dark:bg-zinc-800 text-sm text-ink-black dark:text-white placeholder-gray-500 dark:placeholder-gray-500 focus:border-amber-500 focus:outline-none"
          />
        </div>

        {/* 제품 정보 */}
        <div className="space-y-2">
          <label className="text-xs font-bold text-gray-500 dark:text-gray-400 block">제품</label>
          <input type="text" value={productName} onChange={e => setProductName(e.target.value)}
            placeholder={_sanitizeHint(refResult?.product_name_hint) || "제품명 (예: 밀본 스칼프 오일)"}
            className="w-full px-3 py-2 border border-border dark:border-zinc-700 rounded-xl bg-white dark:bg-zinc-800 text-ink-black dark:text-white placeholder-gray-400 text-sm focus:outline-none focus:border-amber-400" />
          <AutoTextarea value={productInfo} onChange={e => setProductInfo(e.target.value)}
            placeholder="제품 특징·활용법 (상세페이지 문구를 붙여 넣어도 돼요)"
            data-testid="brief-product-info"
            className="w-full px-3 py-2 border border-border dark:border-zinc-700 rounded-xl bg-white dark:bg-zinc-800 text-ink-black dark:text-white placeholder-gray-400 text-sm focus:outline-none focus:border-amber-400" />
          <div className="flex gap-2">
            <button onClick={handleEnrichProduct} disabled={enriching || !productName.trim()}
              className="flex items-center gap-1 px-3 py-1.5 text-xs font-bold text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-900/20 border border-indigo-200 dark:border-indigo-700 rounded-full hover:bg-indigo-100 dark:hover:bg-indigo-900/30 disabled:opacity-50 transition-colors">
              {enriching ? '검색 중…' : '웹에서 보완'}
            </button>
          </div>
          {/* 반영 후 접힌 상태 */}
          {enrichApplied && !enrichExpanded && (
            <div className="flex items-center gap-2 text-xs text-green-600 dark:text-green-400 font-bold">
              <span>✓ 웹 정보 반영됨</span>
              <button onClick={() => setEnrichExpanded(true)}
                className="text-indigo-500 dark:text-indigo-400 hover:underline font-bold">보기·수정</button>
            </div>
          )}
          {/* 결과 카드 (미반영 또는 펼침) */}
          {enrichResult && !enrichResult.error && (!enrichApplied || enrichExpanded) && (
            <div className="bg-indigo-50 dark:bg-indigo-900/20 border border-indigo-200 dark:border-indigo-700 rounded-xl p-3 space-y-2 text-xs">
              <p className="text-[11px] text-indigo-600 dark:text-indigo-400 font-bold">웹에서 찾은 정보예요 — 맞는지 확인하고 틀린 건 고쳐주세요</p>
              {[
                { key: 'features', label: '특징' },
                { key: 'ingredients', label: '성분' },
                { key: 'usage', label: '활용법' },
              ].map(({ key, label }) => enrichResult[key] ? (
                <div key={key} className="relative">
                  <label className="text-[10px] font-bold text-indigo-500 dark:text-indigo-400 block mb-0.5">{label}</label>
                  <div className="flex gap-1">
                    <textarea value={enrichResult[key]}
                      onChange={e => setEnrichResult(prev => ({ ...prev, [key]: e.target.value }))}
                      rows={Math.max(2, Math.min(8, (enrichResult[key] || '').split('\n').length + 1))}
                      style={{ minHeight: '4rem', height: 'auto' }}
                      className="flex-1 px-2 py-1.5 text-xs rounded-lg border border-indigo-200 dark:border-indigo-700 bg-white dark:bg-zinc-800 text-ink-black dark:text-white resize-vertical focus:outline-none focus:border-indigo-400" />
                    <button onClick={() => setEnrichResult(prev => ({ ...prev, [key]: '' }))}
                      title="제외"
                      className="self-start px-1.5 py-1.5 text-gray-400 hover:text-red-500 transition-colors">×</button>
                  </div>
                </div>
              ) : null)}
              {enrichResult.sources?.length > 0 && (
                <p className="text-[10px] text-gray-400">
                  출처: {enrichResult.sources.slice(0, 3).map((url, i) => {
                    try {
                      const hostname = new URL(url).hostname.replace(/^www\./, '');
                      // Google 그라운딩 리다이렉트 URL은 도메인 대신 "출처 N"
                      const label = hostname.includes('vertexaisearch') || hostname.includes('googleapis') ? `출처 ${i + 1}` : hostname;
                      return <span key={i}>{i > 0 && ' · '}<a href={url} target="_blank" rel="noopener" className="text-indigo-400 hover:underline">{label}</a></span>;
                    } catch {
                      return <span key={i}>{i > 0 && ' · '}출처 {i + 1}</span>;
                    }
                  })}
                </p>
              )}
              <div className="flex gap-2 mt-1">
                <button onClick={handleApplyEnrich}
                  className="px-3 py-1 text-xs font-bold text-white bg-indigo-500 rounded-full hover:bg-indigo-600 transition-colors">반영</button>
                <button onClick={() => { setEnrichResult(null); setEnrichApplied(false); }}
                  className="px-3 py-1 text-xs font-bold text-gray-500 bg-gray-100 dark:bg-zinc-700 rounded-full hover:bg-gray-200 transition-colors">무시</button>
              </div>
            </div>
          )}
          {enrichResult?.error && (
            <p className="text-xs text-amber-600 dark:text-amber-400">{enrichResult.error}</p>
          )}
        </div>

        {/* 분위기 */}
        <div>
          <label className="text-xs font-bold text-gray-500 dark:text-gray-400 mb-2 block">분위기</label>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {AD_MOODS.map(m => (
              <button key={m.key} onClick={() => setMood(m.key)}
                className={`flex flex-col items-start px-3 py-2 rounded-xl border-2 text-left transition-all ${
                  mood === m.key
                    ? 'border-amber-500 bg-amber-50 dark:bg-amber-900/20'
                    : 'border-border dark:border-zinc-700 hover:border-gray-300 dark:hover:border-zinc-600'
                }`}
              >
                <span className={`text-xs font-bold ${mood === m.key ? 'text-amber-700 dark:text-amber-400' : 'text-ink-black dark:text-white'}`}>{m.label}</span>
                <span className="text-[10px] text-gray-400 dark:text-gray-500">{m.desc}</span>
              </button>
            ))}
          </div>
        </div>

        {/* 추가 설정 (접힘) */}
        <button onClick={() => setShowExtras(!showExtras)}
          className="flex items-center gap-1 text-xs font-bold text-gray-400 dark:text-gray-500 hover:text-gray-600 dark:hover:text-gray-300"
        >
          추가 설정 {showExtras ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
        </button>
        {showExtras && (
          <div className="space-y-3 pl-2 border-l-2 border-border dark:border-zinc-700">
            <div>
              <label className="text-[11px] font-bold text-gray-400 dark:text-gray-500 mb-1 block">타깃</label>
              <input type="text" value={target} onChange={e => setTarget(e.target.value)}
                placeholder="예: 2030 여성, 반려동물 주인"
                className="w-full px-3 py-2 border border-border dark:border-zinc-700 rounded-lg bg-white dark:bg-zinc-800 text-xs text-ink-black dark:text-white" />
            </div>
            <div>
              <label className="text-[11px] font-bold text-gray-400 dark:text-gray-500 mb-1 block">브랜드 색</label>
              <input type="text" value={brandColors} onChange={e => setBrandColors(e.target.value)}
                placeholder="예: #FF6B00, 주황+흰"
                className="w-full px-3 py-2 border border-border dark:border-zinc-700 rounded-lg bg-white dark:bg-zinc-800 text-xs text-ink-black dark:text-white" />
            </div>
            <div>
              <label className="text-[11px] font-bold text-gray-400 dark:text-gray-500 mb-1 block">넣지 말 것</label>
              <input type="text" value={avoid} onChange={e => setAvoid(e.target.value)}
                placeholder="예: 일본풍, 만화체"
                className="w-full px-3 py-2 border border-border dark:border-zinc-700 rounded-lg bg-white dark:bg-zinc-800 text-xs text-ink-black dark:text-white" />
            </div>
          </div>
        )}

        {error && <p className="text-xs text-red-500 dark:text-red-400 font-bold">{error}</p>}

        <button onClick={handleGenerate} disabled={generating || !keyMessage.trim()}
          className="w-full flex items-center justify-center gap-2 px-4 py-3 bg-amber-500 text-white rounded-xl text-sm font-bold hover:bg-amber-600 disabled:opacity-50 transition-colors"
        >
          {generating ? <><RefreshCw size={14} className="animate-spin" /> 기획안 만드는 중...</> : <><Sparkles size={14} /> 광고 기획안 만들기</>}
        </button>
        <UsageNotice />
      </div>

      {/* ── 기획안 결과 ── */}
      {briefResult && (
        <div className="glass-card p-5 space-y-4">
          <h3 className="text-base font-bold font-serif text-ink-black dark:text-white">기획안</h3>

          {/* 핵심 메시지 + 타깃 */}
          <div className="p-3 bg-amber-50 dark:bg-amber-900/20 rounded-xl">
            <p className="text-sm font-bold text-amber-800 dark:text-amber-300">{briefResult.key_message}</p>
            {briefResult.target_summary && (
              <p className="text-[11px] text-amber-600 dark:text-amber-400 mt-1">타깃: {briefResult.target_summary}</p>
            )}
          </div>

          {/* 카피 후보 3 */}
          <div>
            <label className="text-xs font-bold text-gray-500 dark:text-gray-400 mb-2 block">카피 후보 — 하나를 골라주세요</label>
            <div className="space-y-2">
              {briefResult.copy_candidates?.map((c, i) => (
                <button key={i} onClick={() => setSelectedCopy(i)}
                  className={`w-full text-left p-3 rounded-xl border-2 transition-all ${
                    selectedCopy === i
                      ? 'border-amber-500 bg-amber-50 dark:bg-amber-900/20'
                      : 'border-border dark:border-zinc-700 hover:border-gray-300 dark:hover:border-zinc-600'
                  }`}
                >
                  <p className="text-sm font-bold text-ink-black dark:text-white">{c.head}</p>
                  <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">{c.sub}</p>
                </button>
              ))}
            </div>
            {/* 다시 쓰기 칩 */}
            <div className="flex flex-wrap gap-1.5 mt-2">
              <span className="text-[10px] text-gray-400 dark:text-gray-500 self-center mr-1">✨ 다시 쓰기:</span>
              {COPY_DIRECTIONS.map(d => {
                const isActive = rewriting === d.key;
                return (
                  <button key={d.key} onClick={() => handleRewrite(d.key)} disabled={!!rewriting}
                    className={`px-2 py-1 rounded-full text-[10px] font-bold transition-colors ${
                      isActive ? 'bg-amber-500 text-white' : 'bg-gray-100 dark:bg-zinc-800 text-gray-600 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-zinc-700'
                    } disabled:opacity-50`}
                  >{isActive ? <span className="inline-flex items-center gap-1"><svg className="animate-spin h-3 w-3" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none"/><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"/></svg>{d.label}</span> : d.label}</button>
                );
              })}
            </div>
          </div>

          {/* 부연 문구 (선택) */}
          <div>
            <label className="text-xs font-bold text-gray-500 dark:text-gray-400 mb-2 block">부연 문구 (선택)</label>
            <p className="text-[10px] text-gray-400 dark:text-gray-500 mb-2">작은 글씨로 그림 아래쪽에 들어가요. 글이 많으면 그림이 작아져요.</p>
            {refExtraHint && (
              <div className="flex items-center gap-1.5 mb-2">
                <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-cyan-50 dark:bg-cyan-900/20 text-cyan-600 dark:text-cyan-400 border border-cyan-200 dark:border-cyan-700">
                  {refExtraHint}
                </span>
                <button onClick={() => setRefExtraHint('')} className="text-gray-400 hover:text-gray-600"><X size={12} /></button>
              </div>
            )}
            {/* 현재 추가된 줄 */}
            {extraLines.map((el, i) => {
              const rule = EXTRA_ROLES.find(r => r.role === el.role) || EXTRA_ROLES[0];
              const fixed = isFixedNote(el);
              const over = !fixed && el.text.length > rule.maxLen;
              if (fixed) {
                return (
                  <div key={i} className="flex items-center gap-2 mb-2" data-testid="review-note-fixed">
                    <span className="text-[10px] font-bold text-gray-500 dark:text-gray-400 w-14 shrink-0">부연 · 고정</span>
                    <div className="flex-1 text-xs px-3 py-2 rounded-lg border border-border dark:border-zinc-700 bg-gray-50 dark:bg-zinc-800 text-gray-600 dark:text-gray-300 break-keep">{el.text}</div>
                    <span className="w-[14px] shrink-0" />
                  </div>
                );
              }
              return (
                <div key={i} className="flex items-center gap-2 mb-2">
                  <span className="text-[10px] font-bold text-gray-500 dark:text-gray-400 w-14 shrink-0">
                    {el.role === 'note' ? '부연' : el.role === 'caution' ? '주의' : 'CTA'}
                  </span>
                  <div className="flex-1 relative">
                    <input
                      value={el.text}
                      onChange={e => setExtraLines(prev => prev.map((x, j) => j === i ? { ...x, text: e.target.value } : x))}
                      placeholder={rule.placeholder}
                      maxLength={rule.maxLen + 5}
                      className={`w-full text-xs px-3 py-2 rounded-lg border ${over ? 'border-red-400 bg-red-50 dark:bg-red-900/20' : 'border-border dark:border-zinc-700 bg-white dark:bg-zinc-900'} text-ink-black dark:text-white`}
                    />
                    <span className={`absolute right-2 top-1/2 -translate-y-1/2 text-[10px] ${over ? 'text-red-500 font-bold' : 'text-gray-400'}`}>
                      {el.text.length}/{rule.maxLen}
                    </span>
                  </div>
                  <button onClick={() => setExtraLines(prev => prev.filter((_, j) => j !== i))}
                    className="text-gray-400 hover:text-red-500 transition-colors"><X size={14} /></button>
                </div>
              );
            })}
            {extraLines.some((el) => { const r = EXTRA_ROLES.find(x => x.role === el.role); return r && !isFixedNote(el) && el.text.length > r.maxLen; }) && <p className="text-[10px] text-red-500 mb-1">짧게 써 주세요</p>}
            {/* 추가 버튼 */}
            <div className="flex flex-wrap gap-1.5">
              {EXTRA_ROLES.filter(r => !extraLines.some(el => el.role === r.role)).map(r => (
                <button key={r.role}
                  onClick={() => setExtraLines(prev => [...prev, { role: r.role, text: '' }])}
                  className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-gray-100 dark:bg-zinc-800 text-gray-600 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-zinc-700 transition-colors"
                >{r.label}</button>
              ))}
            </div>
          </div>

          {/* 장면 아이디어 3 */}
          <div>
            <label className="text-xs font-bold text-gray-500 dark:text-gray-400 mb-2 block">장면 아이디어 — 하나를 골라주세요</label>
            <div className="space-y-2">
              {briefResult.scene_ideas?.map((s, i) => (
                <button key={i} onClick={() => setSelectedScene(i)}
                  className={`w-full text-left p-3 rounded-xl border-2 transition-all ${
                    selectedScene === i
                      ? 'border-purple-500 bg-purple-50 dark:bg-purple-900/20'
                      : 'border-border dark:border-zinc-700 hover:border-gray-300 dark:hover:border-zinc-600'
                  }`}
                >
                  <p className="text-xs text-ink-black dark:text-white">{s.scene}</p>
                  <span className="text-[10px] text-gray-400 dark:text-gray-500">{s.shot}</span>
                </button>
              ))}
            </div>
          </div>

          {/* 보여줄 특징 — visual_points 칩 (instatoon_ad·brand_series만) */}
          {purpose !== 'onecut_ad' && briefResult.visual_points?.length > 0 && (
            <div>
              <label className="text-xs font-bold text-gray-500 dark:text-gray-400 mb-2 block">
                보여줄 특징 — 체크한 특징은 캐릭터가 그림으로 설명해요 · 컷당 1패킷 동일
              </label>
              <div className="flex flex-wrap gap-2">
                {briefResult.visual_points.map((vp, i) => {
                  const checked = vpChecked.includes(i);
                  const DEVICE_KR = { zoom_inset: '확대 단면', icon_badges: '아이콘 배지', before_after: '전·후', steps: '단계', size_compare: '크기 비교', process: '작용 과정' };
                  return (
                    <button key={i}
                      onClick={() => setVpChecked(prev => prev.includes(i) ? prev.filter(x => x !== i) : [...prev, i])}
                      className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border-2 transition-all ${
                        checked
                          ? 'border-purple-500 bg-purple-50 dark:bg-purple-900/20 text-purple-700 dark:text-purple-300'
                          : 'border-border dark:border-zinc-700 text-gray-500 dark:text-gray-400 hover:border-gray-300 dark:hover:border-zinc-600'
                      }`}
                    >
                      <span className={`w-4 h-4 rounded border-2 flex items-center justify-center text-[10px] ${
                        checked ? 'border-purple-500 bg-purple-500 text-white' : 'border-gray-300 dark:border-zinc-600'
                      }`}>{checked ? '✓' : ''}</span>
                      <span>{vp.feature}</span>
                      <span className="text-[10px] text-purple-400 dark:text-purple-500">{DEVICE_KR[vp.device] || vp.device}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* 추천 스타일 */}
          {briefResult.recommended_style && (
            <p className="text-[11px] text-gray-400 dark:text-gray-500">
              추천 스타일: <span className="font-bold text-gray-600 dark:text-gray-300">{styleKo(briefResult.recommended_style)}</span>
              <span className="ml-1">(준비 단계에서 바꿀 수 있어요)</span>
            </p>
          )}

          {/* 진행 버튼 */}
          <button onClick={handleProceed}
            disabled={scriptGenerating}
            className="w-full flex items-center justify-center gap-2 px-4 py-3 bg-green-600 text-white rounded-xl text-sm font-bold hover:bg-green-700 transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {scriptGenerating ? (
              <><RefreshCw size={14} className="animate-spin" /> 대본 만드는 중 — 30초쯤</>
            ) : (
              <><Check size={14} /> {(gateStatus?.current_gate || 1) >= 2 ? '이 카피로 대본 다시 만들기' : '이대로 진행'}</>
            )}
          </button>
        </div>
      )}
    </div>
  );
}
