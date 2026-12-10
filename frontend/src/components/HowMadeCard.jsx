/**
 * HowMadeCard — "이렇게 만들었어요" 공용 카드 (175)
 * 데이터 = 서버 화이트리스트 빌더 {brief, how} (showcase/router.py _extract_public_brief·_extract_public_how)
 *   - 뷰어: GET /showcase/view/{token} 의 brief·how
 *   - 1단계 보기 모드·완성 화면: GET /showcase/episodes/{id}/how-made
 * variant: 'viewer'(어두운 뷰어 배경) | 'workflow'(작업 화면 glass-card, 라이트/다크)
 * collapsible: 접힌 상태로 시작(완성 화면 171)
 */
import { useState, useEffect } from 'react';
import { ChevronDown, ChevronUp, FileText } from 'lucide-react';
import api from '../api/client';
import { AD_PURPOSES, AD_MOODS, COPY_FONTS, COPY_POSITIONS, DEVICE_KR, labelOf, styleKo } from '../utils/adBriefLabels';

const ROLE_KO = { note: '부연', caution: '주의', cta: 'CTA' };
const KIND_KO = { photo: '사진', preset: '프리셋', auto: '자동' };

const THEME = {
  viewer: {
    box: 'bg-white/5 border border-white/10 rounded-2xl p-5 space-y-3',
    title: 'text-lg font-bold text-white',
    h4a: 'text-sm font-bold text-cyan-400 mb-2',
    h4b: 'text-sm font-bold text-purple-400 mb-2',
    label: 'text-gray-500',
    value: 'text-gray-200',
    head: 'text-white font-bold',
    sub: 'text-gray-400',
    chip: 'bg-white/10 text-gray-300',
    muted: 'text-gray-500',
  },
  workflow: {
    box: 'bg-zinc-50 dark:bg-zinc-800/50 border border-zinc-200 dark:border-zinc-700 rounded-2xl p-4 space-y-2.5',
    title: 'text-base font-bold font-serif text-ink-black dark:text-white',
    h4a: 'text-xs font-bold text-cyan-600 dark:text-cyan-400 mb-1',
    h4b: 'text-xs font-bold text-purple-600 dark:text-purple-400 mb-1',
    label: 'text-zinc-400 dark:text-zinc-500',
    value: 'text-zinc-700 dark:text-zinc-200',
    head: 'text-ink-black dark:text-white font-bold',
    sub: 'text-zinc-500 dark:text-zinc-400',
    chip: 'bg-zinc-200 dark:bg-zinc-700 text-zinc-600 dark:text-zinc-300',
    muted: 'text-zinc-400 dark:text-zinc-500',
  },
};

function Row({ t, label, children, value }) {
  const v = children ?? value;
  if (v === null || v === undefined || v === false || (typeof v === 'string' && !v.trim())) return null;
  return (
    <div className="flex gap-3 text-sm">
      <span className={`${t.label} shrink-0 w-20`}>{label}</span>
      <div className={`${t.value} min-w-0 break-words`}>{v}</div>
    </div>
  );
}

function Chips({ t, items }) {
  if (!items?.length) return null;
  return (
    <div className="flex flex-wrap gap-1">
      {items.map((x, i) => <span key={i} className={`px-2 py-0.5 rounded-full text-[11px] ${t.chip}`}>{x}</span>)}
    </div>
  );
}

export function characterText(c) {
  const meta = [KIND_KO[c.kind], c.gender, c.age].filter(Boolean).join(' · ');
  return meta ? `${c.name} (${meta})` : c.name;
}

export default function HowMadeCard({ brief, how, variant = 'workflow', collapsible = false, footer = null }) {
  const t = THEME[variant] || THEME.workflow;
  const [open, setOpen] = useState(!collapsible);
  const b = brief || {};
  const h = how || {};
  if (!brief && !how) return null;

  const cd = b.copy_design || {};
  const emphasis = Array.isArray(cd.emphasis) ? cd.emphasis : (cd.emphasis ? [cd.emphasis] : []);
  const copyDesign = [
    labelOf(COPY_FONTS, cd.font),
    labelOf(COPY_POSITIONS, cd.position) && `위치 ${labelOf(COPY_POSITIONS, cd.position)}`,
    emphasis.length ? `강조 '${emphasis.join(', ')}'` : null,
  ].filter(Boolean).join(' · ');
  const od = b.onecut_device;
  const deviceOn = od && od.device && od.device !== 'OFF' && DEVICE_KR[od.device];
  const deviceText = deviceOn ? `${DEVICE_KR[od.device]}${od.labels?.length ? ' · ' + od.labels.join(', ') : ''}` : null;
  const points = (b.visual_points || []).map(p => p.feature + (DEVICE_KR[p.device] ? ` (${DEVICE_KR[p.device]})` : ''));
  const ref = h.reference_ads;
  const refText = ref ? (ref.used ? `사용${ref.follow_layout ? ' · 구도 따라가기' : ''}` : '사용 안 함') : null;
  const chars = h.character_list || [];

  const header = (
    <h3 className={`${t.title} flex items-center gap-2`}>
      {variant === 'viewer' ? '📋' : <FileText size={16} className="text-cyan-500" />} 이렇게 만들었어요
    </h3>
  );

  return (
    <div className="space-y-4" data-testid="how-made-card">
      {collapsible ? (
        <button type="button" onClick={() => setOpen(o => !o)} className="w-full flex items-center justify-between">
          {header}
          {open ? <ChevronUp size={16} className={t.muted} /> : <ChevronDown size={16} className={t.muted} />}
        </button>
      ) : header}

      {open && (
        <>
          {/* 뭘 말했나 */}
          <div className={t.box}>
            <h4 className={t.h4a}>뭘 말했나</h4>
            {b.copy_selected && (b.copy_selected.head || b.copy_selected.sub) && (
              <Row t={t} label="카피">
                <div className="space-y-1">
                  {b.copy_selected.head && <p className={t.head}>{b.copy_selected.head}</p>}
                  {b.copy_selected.sub && <p className={t.sub}>{b.copy_selected.sub}</p>}
                  <Chips t={t} items={(b.extra_lines || []).map(el => `${ROLE_KO[el.role] || el.role}: ${el.text}`)} />
                </div>
              </Row>
            )}
            <Row t={t} label="카피 디자인" value={copyDesign} />
            <Row t={t} label="광고 목적" value={labelOf(AD_PURPOSES, b.ad_purpose)} />
            <Row t={t} label="전달 내용" value={b.message} />
            <Row t={t} label="제품명" value={b.product_name} />
            {b.product_info && (
              <Row t={t} label="제품 특징">
                <details className="text-sm">
                  <summary className={`${t.muted} cursor-pointer`}>펼치기</summary>
                  <p className="mt-1 whitespace-pre-line break-words">{b.product_info}</p>
                </details>
              </Row>
            )}
            <Row t={t} label="분위기" value={labelOf(AD_MOODS, b.mood)} />
            <Row t={t} label="설명 장치" value={deviceText} />
            <Row t={t} label="보여줄 특징" value={deviceOn ? points.join(', ') : null} />
            <Row t={t} label="컷 수" value={b.target_cuts ? `${b.target_cuts}컷` : null} />
            <Row t={t} label="이번 화 소재" value={b.episode_topic} />
            <Row t={t} label="시작" value={b.from_review ? '손님 후기로 만들었어요' : null} />
            {variant !== 'viewer' && b.marketing_from && (
              <Row t={t} label="마케팅 리포트" value={`${b.marketing_from.report_name || '리포트'} · 제시 ${(b.marketing_from.strategy_index ?? 0) + 1}`} />
            )}
          </div>

          {/* 어떻게 그렸나 */}
          <div className={t.box}>
            <h4 className={t.h4b}>어떻게 그렸나</h4>
            {refText && (
              <Row t={t} label="참고 광고">
                <div className="space-y-1">
                  <p>{refText}</p>
                  {/* 뺀 것 칩 — 작업 화면만 (공개 뷰어엔 참고 광고 브랜드명이 드러날 수 있어 숨김) */}
                  {variant !== 'viewer' && b.excluded?.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1">
                      <span className={`text-[11px] ${t.muted}`}>뺀 것</span>
                      <Chips t={t} items={b.excluded} />
                    </div>
                  )}
                </div>
              </Row>
            )}
            <Row t={t} label="장면" value={b.scene} />
            <Row t={t} label="추천 스타일" value={b.recommended_style ? styleKo(b.recommended_style) : null} />
            <Row t={t} label="그림 스타일" value={h.style?.name_ko} />
            <Row t={t} label="캐릭터" value={chars.length ? chars.map(characterText).join(' / ') : null} />
            <Row t={t} label="제품" value={h.product?.photo_count
              ? `제품 사진 ${h.product.photo_count}장 · 라벨 글자 ${h.product.has_label_text ? '있음' : '없음'}`
              : null} />
          </div>
          {footer}
        </>
      )}
    </div>
  );
}

/** 내 작품용: 소유자 엔드포인트에서 불러와 렌더 (1단계 보기 모드·완성 화면) */
export function MyHowMadeCard({ episodeId, collapsible = false, refreshKey }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let alive = true;
    setError('');
    api.get(`/showcase/episodes/${episodeId}/how-made`)
      .then(({ data }) => { if (alive) setData(data); })
      .catch((err) => { if (alive) setError(err.response?.data?.detail || '불러오지 못했어요'); });
    return () => { alive = false; };
  }, [episodeId, refreshKey]);
  if (error) return <p className="text-xs text-red-500 dark:text-red-400">이렇게 만들었어요 · {error}</p>;
  if (!data) return null;
  return (
    <div className="glass-card p-5">
      <HowMadeCard brief={data.brief} how={data.how} variant="workflow" collapsible={collapsible} />
    </div>
  );
}
