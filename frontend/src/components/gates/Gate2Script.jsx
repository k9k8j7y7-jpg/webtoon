import { useState, useEffect } from 'react';
import api from '../../api/client';
import useGateLoad from '../../hooks/useGateLoad';
import { GateSkeleton, GateLoadError } from '../GateLoadFallback';
import { FileText, Check, RefreshCw, AlertTriangle, X, Eye, Pencil, Plus, Trash2, Save } from 'lucide-react';

const SHOT_LABELS = { long: '롱샷', full: '풀샷', bust: '버스트', close_up: '클로즈업' };
const DIALOGUE_TYPE_LABELS = { speech: '대사', thought: '독백', narration: '나레이션' };

export default function Gate2Script({ projectId, episodeId, onRefresh, readOnly = false, gateStatus }) {
  const [script, setScript] = useState(null);
  const [generating, setGenerating] = useState(false);
  const [approving, setApproving] = useState(false);
  const [error, setError] = useState('');
  const [regenerated, setRegenerated] = useState(false);
  const [prevScript, setPrevScript] = useState(null);
  const [showPrevModal, setShowPrevModal] = useState(false);

  // 컷 편집 상태
  const [editingCut, setEditingCut] = useState(null); // { sceneIdx, cutIdx }
  const [editForm, setEditForm] = useState({ shot: 'bust', action: '', dialogue: [] });
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [toneGenerating, setToneGenerating] = useState(false);
  const [charNameMap, setCharNameMap] = useState({});

  const isInvalidated = gateStatus?.gates?.['2_script']?.status === 'invalidated';
  const purpose = gateStatus?.purpose || 'story';
  const isAdScript = ['instatoon_ad', 'brand_series'].includes(purpose);

  // 카피 디자인 (instatoon_ad·brand_series — 1컷 훅+마지막 컷 카피에 적용)
  const [copyDesign, setCopyDesign] = useState(() => {
    const cd = gateStatus?.idea_brief?.copy_design || { font: 'handwritten', position: 'auto', emphasis: [] };
    if (cd.emphasis && !Array.isArray(cd.emphasis)) cd.emphasis = [cd.emphasis];
    if (!cd.emphasis) cd.emphasis = [];
    return cd;
  });

  const loadScript = async () => {
    const { data } = await api.get(`/projects/${projectId}/episodes/${episodeId}/script`);
    if (data) setScript(data);
    // (112a) ref_key → 한글 이름 매핑
    try {
      const { data: plan } = await api.get(`/projects/${projectId}/episodes/${episodeId}/planning`);
      if (plan?.characters) {
        const m = {};
        plan.characters.forEach(c => { m[c.ref_key] = c.name || c.ref_key; });
        setCharNameMap(m);
      }
    } catch {}
  };

  const { loading, error: loadError, retry: retryLoad } = useGateLoad(loadScript);

  const handleGenerate = async () => {
    setGenerating(true);
    setError('');
    try {
      if (isInvalidated && script) {
        setPrevScript(script);
      }
      const { data } = await api.post(`/projects/${projectId}/episodes/${episodeId}/script`);
      setScript(data);
      if (isInvalidated) setRegenerated(true);
    } catch (err) {
      setError(err.response?.data?.detail || '대본을 만들지 못했어요.');
    } finally {
      setGenerating(false);
    }
  };

  const handleToneRegenerate = async (tone) => {
    setToneGenerating(true);
    setError('');
    try {
      const { data } = await api.post(`/projects/${projectId}/episodes/${episodeId}/script`, { tone });
      setScript(data);
    } catch (err) {
      setError(err.response?.data?.detail || '대본 생성에 실패했어요');
    } finally {
      setToneGenerating(false);
    }
  };

  const handleApprove = async () => {
    setApproving(true);
    try {
      await api.post(`/projects/${projectId}/episodes/${episodeId}/script/approve`, { auto_advance: false });
      await onRefresh();
    } catch (err) {
      setError(err.response?.data?.detail || '승인에 실패했습니다.');
    } finally {
      setApproving(false);
    }
  };

  // ── 컷 편집 ──────────────────────────────────────────

  const openEdit = (sceneIdx, cutIdx) => {
    const cut = script.scenes[sceneIdx].cuts[cutIdx];
    setEditForm({
      shot: cut.shot || 'bust',
      action: cut.action || '',
      dialogue: cut.dialogue ? cut.dialogue.map(d => ({ ...d })) : [],
      labels: cut.labels ? [...cut.labels] : [],
      isExplain: cut.kind === 'explain',
    });
    setSaveError('');
    setEditingCut({ sceneIdx, cutIdx });
  };

  const updateDialogueField = (i, field, value) => {
    setEditForm(prev => ({
      ...prev,
      dialogue: prev.dialogue.map((d, idx) => idx === i ? { ...d, [field]: value } : d),
    }));
  };

  const addDialogue = () => {
    setEditForm(prev => ({
      ...prev,
      dialogue: [...prev.dialogue, { type: 'speech', speaker: '', text: '' }],
    }));
  };

  const removeDialogue = (i) => {
    setEditForm(prev => ({
      ...prev,
      dialogue: prev.dialogue.filter((_, idx) => idx !== i),
    }));
  };

  const handleEditSave = async () => {
    setSaving(true);
    setSaveError('');
    try {
      // 딥 클론 후 해당 컷만 수정
      const newScript = JSON.parse(JSON.stringify(script));
      const cut = newScript.scenes[editingCut.sceneIdx].cuts[editingCut.cutIdx];
      cut.shot = editForm.shot;
      cut.action = editForm.action;
      cut.dialogue = editForm.dialogue;
      if (editForm.isExplain && editForm.labels) cut.labels = editForm.labels;

      const { data } = await api.put(
        `/projects/${projectId}/episodes/${episodeId}/script`,
        { script: newScript },
      );

      setScript(data.script || newScript);
      setEditingCut(null);
      // 무효화 전파 결과를 게이트 진행 표시에 반영
      if (onRefresh) await onRefresh();
    } catch (err) {
      setSaveError(err.response?.data?.detail || '저장하지 못했어요. 다시 해보세요.');
    } finally {
      setSaving(false);
    }
  };

  // ── 렌더링 ──────────────────────────────────────────

  // 광고 트랙: 총 컷 수 계산 (훅/카피 라벨 판정용)
  const _totalCuts = script?.scenes?.reduce((n, s) => n + (s.cuts?.length || 0), 0) || 0;
  const _isCopyPurpose = ['instatoon_ad', 'brand_series'].includes(purpose);

  // 광고 트랙: 장소 칩 — 고유 장소 수 계산
  const _uniqueLocNames = (() => {
    if (!_isCopyPurpose || !script?.scenes) return [];
    const names = [];
    const seen = new Set();
    for (const s of script.scenes) {
      for (const c of (s.cuts || [])) {
        const locId = c.location_id || s.location;
        if (!locId || seen.has(locId)) continue;
        seen.add(locId);
        const loc = script.locations?.find(l => l.ref_key === locId);
        names.push(loc?.name || locId.replace(/_/g, ' '));
      }
    }
    return names;
  })();

  const renderScenes = (editEnabled = false) => (
    <div className="space-y-3">
      {script.scenes.map((scene, sceneIdx) => (
        <div key={scene.scene_id} className="glass-card p-5">
          <div className="mb-3">
            <h3 className="font-bold font-serif text-ink-black dark:text-white line-clamp-2">씬 {scene.scene_no}: {scene.summary}</h3>
            {scene.location && (
              <span className="inline-flex items-center gap-1 mt-1 text-xs font-bold bg-gray-100 dark:bg-zinc-800 text-gray-600 dark:text-gray-300 px-2 py-1 rounded">
                📍 {(() => {
                  // 광고 트랙: "X 외 N곳" 표시
                  if (_isCopyPurpose && _uniqueLocNames.length > 0) {
                    const first = _uniqueLocNames[0].replace(/\s*\([\w_\s]+\)\s*$/, '');
                    return _uniqueLocNames.length > 1 ? `${first} 외 ${_uniqueLocNames.length - 1}곳` : first;
                  }
                  const loc = script.locations?.find(l => l.ref_key === scene.location);
                  const name = loc?.name || scene.location;
                  return name.replace(/\s*\([\w_\s]+\)\s*$/, '').replace(/_/g, ' ');
                })()}
              </span>
            )}
          </div>
          <div className="space-y-2">
            {scene.cuts?.map((cut, cutIdx) => {
              // 광고 트랙 훅/카피 라벨 판정
              const _globalCutNum = script.scenes.slice(0, sceneIdx).reduce((n, s) => n + (s.cuts?.length || 0), 0) + cutIdx + 1;
              const _isHookCut = _isCopyPurpose && _globalCutNum === 1;
              const _isCopyCut = _isCopyPurpose && _globalCutNum === _totalCuts && _totalCuts > 1;
              return (
              <div key={cut.cut_number} className="border-l-2 border-comic-blue/30 pl-3 py-2">
                <div className="flex items-center gap-2 text-xs font-bold text-gray-500 dark:text-gray-400">
                  <span className="bg-comic-blue/10 text-comic-blue px-1.5 py-0.5 rounded font-bold">
                    컷 {cut.cut_number}
                  </span>
                  {_isHookCut && <span className="bg-rose-500 text-white px-1.5 py-0.5 rounded text-[10px]">훅</span>}
                  {_isCopyCut && <span className="bg-indigo-500 text-white px-1.5 py-0.5 rounded text-[10px]">카피</span>}
                  {cut.kind === 'explain' && (() => {
                    const _DK = { zoom_inset: '확대 단면', icon_badges: '아이콘 배지', before_after: '전·후', steps: '단계', size_compare: '크기 비교', process: '작용 과정' };
                    return <span className="bg-purple-500 text-white px-1.5 py-0.5 rounded text-[10px]">설명 · {_DK[cut.device] || cut.device}</span>;
                  })()}
                  <span>{SHOT_LABELS[cut.shot] || cut.shot}</span>
                  <span>·</span>
                  <span>{cut.characters?.map(c => {
                      const key = typeof c === 'string' ? c : c.character_id;
                      return charNameMap[key] || key;
                    }).join(', ')}</span>
                  {editEnabled && (
                    <button
                      onClick={() => openEdit(sceneIdx, cutIdx)}
                      className="ml-auto flex items-center gap-1 px-2 py-0.5 text-xs font-bold text-comic-blue border border-comic-blue/30 hover:bg-comic-blue/10 rounded-lg transition-colors"
                    >
                      <Pencil size={11} /> 편집
                    </button>
                  )}
                </div>
                <p className="text-sm font-bold text-gray-700 dark:text-gray-300 mt-1">{cut.action}</p>
                {cut.dialogue?.map((d, i) => (
                  <p key={i} className="text-sm font-bold text-gray-600 dark:text-gray-400 mt-0.5 italic">
                    <span className="not-italic text-[10px] font-bold bg-gray-100 dark:bg-zinc-800 text-gray-500 dark:text-gray-400 px-1 py-0.5 rounded mr-1">
                      {DIALOGUE_TYPE_LABELS[d.type] || d.type}
                    </span>
                    {d.speaker ? `${charNameMap[d.speaker] || d.speaker}: ` : ''}{d.text?.replace(/^[\w_]+:\s*/, '')}
                  </p>
                ))}
                {cut.kind === 'explain' && cut.labels?.length > 0 && (
                  <div className="flex flex-wrap gap-1 mt-1.5">
                    {cut.labels.map((lbl, li) => (
                      <span key={li} className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-100 dark:bg-purple-900/30 text-purple-700 dark:text-purple-300">{lbl}</span>
                    ))}
                  </div>
                )}
              </div>
              );
            })}
          </div>
        </div>
      ))}

      {/* 카피 디자인 (instatoon_ad·brand_series) */}
      {isAdScript && script && !readOnly && (() => {
        const FONTS = [
          { key: 'handwritten', label: '손글씨' },
          { key: 'bold_gothic', label: '굵은 고딕' },
          { key: 'clean_gothic', label: '깔끔한 고딕' },
        ];
        const POSITIONS = [
          { key: 'auto', label: '자동' },
          { key: 'top', label: '상단' },
          { key: 'bottom', label: '하단' },
        ];
        // 마지막 컷의 헤드카피 텍스트에서 강조 단어 추출
        const lastScene = script.scenes?.[script.scenes.length - 1];
        const lastCut = lastScene?.cuts?.[lastScene.cuts.length - 1];
        const headDialogue = lastCut?.dialogue?.find(d => d.bubble_style === 'headcopy') || lastCut?.dialogue?.find(d => d.type === 'speech');
        const subDialogue = lastCut?.dialogue?.find(d => d.bubble_style === 'box' && d.type === 'narration');
        const headWords = headDialogue?.text ? headDialogue.text.split(/\s+/).filter(Boolean) : [];
        const subWords = subDialogue?.text ? subDialogue.text.split(/\s+/).filter(Boolean) : [];
        const allWords = [...new Set([...headWords, ...subWords])];
        const saveCopyDesign = (next) => {
          setCopyDesign(next);
          api.put(`/projects/${projectId}/episodes/${episodeId}/idea-brief/selection`, {
            ...(gateStatus?.idea_brief || {}),
            copy_design: next,
          }).catch(() => {});
        };
        return (
          <div className="bg-zinc-50 dark:bg-zinc-800/50 rounded-lg px-3 py-3 space-y-2.5">
            <p className="text-xs font-bold text-zinc-500 dark:text-zinc-400">카피 디자인</p>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs text-zinc-400 dark:text-zinc-500 shrink-0">글씨체</span>
              {FONTS.map(f => (
                <button key={f.key}
                  onClick={() => saveCopyDesign({ ...copyDesign, font: f.key })}
                  className={`px-3 py-1.5 rounded-full text-xs font-bold transition-colors ${
                    copyDesign.font === f.key
                      ? 'bg-amber-500 text-white'
                      : 'bg-zinc-200 dark:bg-zinc-700 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-300 dark:hover:bg-zinc-600'
                  }`}
                >{f.label}</button>
              ))}
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs text-zinc-400 dark:text-zinc-500 shrink-0">위치</span>
              {POSITIONS.map(p => (
                <button key={p.key}
                  onClick={() => saveCopyDesign({ ...copyDesign, position: p.key })}
                  className={`px-3 py-1.5 rounded-full text-xs font-bold transition-colors ${
                    copyDesign.position === p.key
                      ? 'bg-purple-500 text-white'
                      : 'bg-zinc-200 dark:bg-zinc-700 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-300 dark:hover:bg-zinc-600'
                  }`}
                >{p.label}</button>
              ))}
            </div>
            {allWords.length > 0 && (
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs text-zinc-400 dark:text-zinc-500 shrink-0">강조</span>
                {allWords.map(w => {
                  const emp = copyDesign.emphasis || [];
                  const isOn = emp.includes(w);
                  return (
                    <button key={w}
                      onClick={() => {
                        if (isOn) {
                          saveCopyDesign({ ...copyDesign, emphasis: emp.filter(x => x !== w) });
                        } else if (emp.length >= 2) {
                          // Gate2에는 toast 없으므로 무시 (UI로 최대 2 표시)
                        } else {
                          saveCopyDesign({ ...copyDesign, emphasis: [...emp, w] });
                        }
                      }}
                      className={`px-3 py-1.5 rounded-full text-xs font-bold transition-colors ${
                        isOn
                          ? 'bg-rose-500 text-white'
                          : 'bg-zinc-200 dark:bg-zinc-700 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-300 dark:hover:bg-zinc-600'
                      }`}
                    >{w}</button>
                  );
                })}
                <span className="text-[10px] text-zinc-400 dark:text-zinc-500">최대 2개 · 비워두면 AI가 골라요</span>
              </div>
            )}
          </div>
        );
      })()}

      {!readOnly && (!isInvalidated || regenerated) && (
        <button
          onClick={handleApprove}
          disabled={approving}
          className="flex items-center gap-1.5 px-5 py-2.5 bg-green-600 dark:bg-green-600 text-white rounded-full text-sm font-bold hover:bg-green-700 hover:-translate-y-0.5 transition-all shadow-sm disabled:opacity-50"
        >
          <Check size={14} /> {approving ? '승인 중...' : '승인하고 준비로 →'}
        </button>
      )}
    </div>
  );

  if (loading) return <GateSkeleton lines={4} />;
  if (loadError) return <GateLoadError message={loadError} onRetry={retryLoad} />;

  return (
    <div className="space-y-4">
      <div className="glass-card p-6">
        {!isAdScript && (
          <h2 className="text-lg font-bold font-serif text-ink-black dark:text-white flex items-center gap-2 mb-4">
            <FileText size={20} className="text-comic-blue" />
            대본
          </h2>
        )}
        {/* brand_series 컷 수 칩 6·8·10 */}
        {purpose === 'brand_series' && (
          <div className="mb-4 flex items-center gap-2 flex-wrap">
            <span className="text-xs font-bold text-gray-500 dark:text-gray-400">컷 수</span>
            {[
              { value: 6, label: '6컷', desc: '한 편 기본' },
              { value: 8, label: '8컷', desc: '여유 있게' },
              { value: 10, label: '10컷', desc: '길게' },
            ].map(f => {
              const current = gateStatus?.target_cuts || 6;
              return (
                <button key={f.value}
                  onClick={async () => {
                    try {
                      await api.put(`/projects/${projectId}/episodes/${episodeId}/idea-brief/selection`, { target_cuts: f.value });
                      onRefresh?.();
                    } catch {}
                  }}
                  disabled={generating}
                  className={`px-3 py-1.5 rounded-full text-xs font-bold transition-colors ${
                    current === f.value
                      ? 'bg-comic-blue text-white'
                      : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200 dark:hover:bg-zinc-700'
                  } disabled:opacity-50`}
                >{f.label} <span className="text-[10px] font-normal opacity-70">{f.desc}</span></button>
              );
            })}
          </div>
        )}

        {isAdScript && script?.scenes && (
          <div className="mb-4">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <p className="text-sm font-bold text-ink-black dark:text-white">
                {(() => { let n = 0; script.scenes.forEach(s => { n += s.cuts?.length || 0; }); return n; })()}컷 대본 — <span className="text-zinc-400 font-normal">AI가 만든 대본이에요</span>
              </p>
              <div className="flex items-center gap-1.5 flex-wrap">
                <button onClick={handleGenerate} disabled={generating || toneGenerating}
                  className="px-3 py-1.5 text-xs font-bold text-comic-blue border border-comic-blue/30 rounded-full hover:bg-comic-blue/10 disabled:opacity-50 transition-colors">
                  {generating ? '다시 쓰는 중…' : '다시 만들기'}
                </button>
                {['shorter', 'impact', 'emotional', 'humor', 'trust'].map(tone => (
                  <button key={tone} onClick={() => handleToneRegenerate(tone)} disabled={toneGenerating || generating}
                    className="px-2.5 py-1 text-[10px] font-bold bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 rounded-full hover:bg-zinc-200 dark:hover:bg-zinc-700 disabled:opacity-50 transition-colors">
                    {{ shorter: '더 짧게', impact: '임팩트', emotional: '감성', humor: '유머', trust: '신뢰' }[tone]}
                  </button>
                ))}
              </div>
            </div>
            {toneGenerating && <p className="text-xs text-comic-blue animate-pulse mt-2">톤에 맞게 다시 쓰는 중…</p>}
          </div>
        )}

        {/* 무효화 상태 + 아직 재생성 안 함: 재생성 필요 경고 */}
        {isInvalidated && !readOnly && !regenerated && (
          <div className="mb-4 p-4 bg-amber-50 dark:bg-amber-900/20 border-2 border-amber-200 dark:border-amber-800 rounded-xl">
            <div className="flex items-center gap-2 text-amber-700 dark:text-amber-300 text-sm font-bold mb-2">
              <AlertTriangle size={16} />
              기획이 수정되어 대본을 다시 만들어야 해요
            </div>
            <button
              onClick={handleGenerate}
              disabled={generating}
              className="flex items-center gap-1.5 px-5 py-2.5 bg-comic-orange text-white rounded-full text-sm font-bold hover:-translate-y-0.5 transition-all shadow-sm disabled:opacity-50"
            >
              {generating ? <><RefreshCw size={14} className="animate-spin" /> 대본 재생성 중...</> : '대본 재생성'}
            </button>
          </div>
        )}

        {/* 재생성 완료 안내 */}
        {regenerated && (
          <div className="mb-4 p-4 bg-green-50 dark:bg-green-900/20 border-2 border-green-200 dark:border-green-800 rounded-xl">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-green-700 dark:text-green-300 text-sm font-bold">
                <Check size={16} />
                대본이 재생성되었습니다
              </div>
              {prevScript && (
                <button
                  onClick={() => setShowPrevModal(true)}
                  className="flex items-center gap-1.5 text-xs font-bold text-amber-600 dark:text-amber-400 hover:text-amber-700 dark:hover:text-amber-300 transition-colors"
                >
                  <Eye size={14} /> 이전 대본 보기
                </button>
              )}
            </div>
          </div>
        )}

        {/* 데이터 없음: 최초 생성 */}
        {!script && !readOnly && !isInvalidated && (
          <button
            onClick={handleGenerate}
            disabled={generating}
            className="flex items-center gap-1.5 px-5 py-2.5 bg-ink-black text-white dark:bg-white dark:text-ink-black rounded-full text-sm font-bold hover:bg-comic-blue dark:hover:bg-comic-orange hover:-translate-y-0.5 transition-all shadow-sm disabled:opacity-50"
          >
            {generating ? <><RefreshCw size={14} className="animate-spin" /> 대본 생성 중...</> : '대본 생성'}
          </button>
        )}

        {!script && readOnly && (
          <p className="text-gray-400 dark:text-zinc-500 text-sm font-bold">아직 대본이 없어요.</p>
        )}

        {error && (
          <div className="text-sm font-bold mt-3">
            <p className="text-red-500 dark:text-red-400">{error}</p>
            <p className="text-gray-500 dark:text-gray-400 mt-1">일시적인 오류일 수 있습니다. 잠시 후 다시 시도해주세요.</p>
          </div>
        )}
      </div>

      {/* 무효화 + 아직 재생성 안 함: 이전 대본 흐리게 */}
      {script?.scenes && isInvalidated && !readOnly && !regenerated && (
        <div className="opacity-50 pointer-events-none">
          <p className="text-xs font-bold text-amber-600 dark:text-amber-400 mb-2">이전 대본 (참고용)</p>
          {renderScenes(false)}
        </div>
      )}

      {/* 정상·재생성 완료·readOnly: 대본 표시 + 편집 버튼 */}
      {script?.scenes && (!isInvalidated || readOnly || regenerated) && (
        <div>
          {renderScenes(!readOnly)}
        </div>
      )}

      {/* ── 컷 편집 모달 ── */}
      {editingCut !== null && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm"
          onClick={() => !saving && setEditingCut(null)}
        >
          <div
            className="bg-white dark:bg-night-card border-2 border-border dark:border-white/10 rounded-2xl w-full max-w-lg mx-4 max-h-[85vh] flex flex-col shadow-xl"
            onClick={e => e.stopPropagation()}
          >
            {/* 헤더 */}
            <div className="flex items-center justify-between p-5 border-b-2 border-border dark:border-zinc-800">
              <h3 className="font-bold font-serif text-ink-black dark:text-white">
                씬 {script.scenes[editingCut.sceneIdx].scene_no} · 컷 {script.scenes[editingCut.sceneIdx].cuts[editingCut.cutIdx].cut_number} 편집
              </h3>
              <button onClick={() => !saving && setEditingCut(null)} className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-300">
                <X size={20} />
              </button>
            </div>

            {/* 바디 */}
            <div className="overflow-y-auto p-5 space-y-5">
              {/* 샷 타입 */}
              <div>
                <label className="block text-xs font-bold text-gray-500 dark:text-gray-400 mb-1.5">샷 타입</label>
                <div className="flex gap-2 flex-wrap">
                  {Object.entries(SHOT_LABELS).map(([key, label]) => (
                    <button
                      key={key}
                      onClick={() => setEditForm(prev => ({ ...prev, shot: key }))}
                      className={`px-3 py-1.5 rounded-full text-xs font-bold border-2 transition-colors ${
                        editForm.shot === key
                          ? 'bg-comic-blue text-white border-comic-blue'
                          : 'border-border dark:border-zinc-700 text-gray-600 dark:text-gray-400 hover:border-comic-blue'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {/* 액션 */}
              <div>
                <label className="block text-xs font-bold text-gray-500 dark:text-gray-400 mb-1.5">액션 / 장면 설명</label>
                <textarea
                  value={editForm.action}
                  onChange={e => setEditForm(prev => ({ ...prev, action: e.target.value }))}
                  placeholder="이 컷에서 일어나는 장면을 설명하세요"
                  rows={3}
                  className="w-full px-3 py-2 text-sm font-bold border-2 border-border dark:border-zinc-700 rounded-xl bg-gray-50 dark:bg-zinc-900 text-ink-black dark:text-white focus:outline-none focus:border-comic-blue resize-none"
                />
              </div>

              {/* 대사 목록 */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="text-xs font-bold text-gray-500 dark:text-gray-400">대사</label>
                  <button
                    onClick={addDialogue}
                    className="flex items-center gap-1 text-xs font-bold text-comic-blue hover:text-comic-blue/70 transition-colors"
                  >
                    <Plus size={12} /> 대사 추가
                  </button>
                </div>

                <div className="space-y-3">
                  {editForm.dialogue.length === 0 && (
                    <p className="text-xs font-bold text-gray-400 dark:text-zinc-500 text-center py-4 border-2 border-dashed border-border dark:border-zinc-700 rounded-xl">
                      대사 없음 · 위 "+ 대사 추가"를 눌러 추가하세요
                    </p>
                  )}
                  {editForm.dialogue.map((d, i) => (
                    <div key={i} className="bg-gray-50 dark:bg-zinc-900 border border-border dark:border-zinc-700 rounded-xl p-3 space-y-2">
                      <div className="flex items-center gap-2">
                        {/* 타입 */}
                        <select
                          value={d.type || 'speech'}
                          onChange={e => updateDialogueField(i, 'type', e.target.value)}
                          className="text-xs font-bold border border-border dark:border-zinc-600 rounded-lg px-2 py-1 bg-white dark:bg-zinc-800 text-ink-black dark:text-white focus:outline-none"
                        >
                          <option value="speech">대사</option>
                          <option value="thought">독백</option>
                          <option value="narration">나레이션</option>
                        </select>
                        {/* 화자 (나레이션 제외) */}
                        {d.type !== 'narration' && (
                          <input
                            value={d.speaker || ''}
                            onChange={e => updateDialogueField(i, 'speaker', e.target.value)}
                            placeholder="화자 이름"
                            className="flex-1 min-w-0 text-xs font-bold border border-border dark:border-zinc-600 rounded-lg px-2 py-1 bg-white dark:bg-zinc-800 text-ink-black dark:text-white focus:outline-none"
                          />
                        )}
                        {/* 삭제 */}
                        <button
                          onClick={() => removeDialogue(i)}
                          className="ml-auto flex-shrink-0 text-gray-400 hover:text-red-500 transition-colors"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                      <textarea
                        value={d.text || ''}
                        onChange={e => updateDialogueField(i, 'text', e.target.value)}
                        placeholder={d.type === 'narration' ? '나레이션 내용을 입력하세요' : '대사를 입력하세요'}
                        rows={2}
                        className="w-full px-2 py-1.5 text-sm font-bold border border-border dark:border-zinc-600 rounded-lg bg-white dark:bg-zinc-800 text-ink-black dark:text-white focus:outline-none resize-none"
                      />
                    </div>
                  ))}
                </div>
              </div>

              {/* 설명 컷 라벨 편집 */}
              {editForm.isExplain && (
                <div>
                  <label className="block text-xs font-bold text-purple-600 dark:text-purple-400 mb-1.5">설명 컷 라벨</label>
                  <div className="space-y-2">
                    {(editForm.labels || []).map((lbl, li) => (
                      <input key={li} value={lbl}
                        onChange={e => {
                          const next = [...editForm.labels];
                          next[li] = e.target.value;
                          setEditForm(prev => ({ ...prev, labels: next }));
                        }}
                        className="w-full px-3 py-1.5 text-sm font-bold border border-purple-300 dark:border-purple-700 rounded-lg bg-white dark:bg-zinc-800 text-ink-black dark:text-white focus:outline-none focus:border-purple-500"
                        placeholder={`라벨 ${li + 1}`} />
                    ))}
                  </div>
                </div>
              )}

              {saveError && (
                <p className="text-xs font-bold text-red-500 dark:text-red-400">{saveError}</p>
              )}
            </div>

            {/* 푸터 */}
            <div className="flex gap-3 p-5 border-t-2 border-border dark:border-zinc-800">
              <button
                onClick={() => !saving && setEditingCut(null)}
                disabled={saving}
                className="flex-1 px-4 py-2.5 border-2 border-border dark:border-zinc-700 rounded-full text-sm font-bold text-gray-600 dark:text-gray-400 hover:border-gray-400 transition-colors disabled:opacity-50"
              >
                취소
              </button>
              <button
                onClick={handleEditSave}
                disabled={saving}
                className="flex-1 flex items-center justify-center gap-1.5 px-4 py-2.5 bg-comic-blue text-white rounded-full text-sm font-bold hover:bg-comic-blue/90 hover:-translate-y-0.5 transition-all shadow-sm disabled:opacity-50"
              >
                <Save size={14} /> {saving ? '저장 중...' : '저장'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 이전 대본 모달 */}
      {showPrevModal && prevScript && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm" onClick={() => setShowPrevModal(false)}>
          <div
            className="bg-white dark:bg-night-card border-2 border-border dark:border-white/10 rounded-2xl w-full max-w-2xl mx-4 max-h-[80vh] flex flex-col shadow-xl"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-center justify-between p-5 border-b-2 border-border dark:border-zinc-800">
              <h3 className="font-bold font-serif text-ink-black dark:text-white">이전 대본 (참고용)</h3>
              <button onClick={() => setShowPrevModal(false)} className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-300">
                <X size={20} />
              </button>
            </div>
            <div className="overflow-y-auto p-5 space-y-3">
              {prevScript.scenes.map((scene) => (
                <div key={scene.scene_id} className="bg-gray-50 dark:bg-zinc-900 border border-gray-200 dark:border-zinc-700 rounded-xl p-4">
                  <h4 className="font-bold text-sm text-gray-700 dark:text-gray-300 mb-2">씬 {scene.scene_no}: {scene.summary}</h4>
                  {scene.cuts?.map((cut) => (
                    <div key={cut.cut_number} className="border-l-2 border-gray-300 dark:border-zinc-600 pl-3 py-1 mb-1">
                      <span className="text-xs font-bold text-gray-500 dark:text-gray-400">컷 {cut.cut_number}</span>
                      <p className="text-sm text-gray-600 dark:text-gray-400">{cut.action}</p>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
