import { useState, useEffect, useMemo, useRef } from 'react';
import api from '../../api/client';
import useGateLoad from '../../hooks/useGateLoad';
import { GateSkeleton, GateLoadError } from '../GateLoadFallback';
import { Lightbulb, Check, RefreshCw, Pencil, Save, Plus, Trash2, Sparkles, UserPlus, ChevronDown, ChevronUp, Send, FileText, Eye } from 'lucide-react';
import AdBriefForm from './AdBriefForm';
import { AD_PURPOSES, AD_MOODS, COPY_FONTS, COPY_POSITIONS, DEVICE_KR, labelOf, styleKo } from '../../utils/adBriefLabels';

// --- 3축 옵션 정의 ---
const GENRE_OPTIONS = [
  { key: 'romance', label: '로맨스' },
  { key: 'daily', label: '일상/힐링' },
  { key: 'comedy', label: '코미디' },
  { key: 'thriller', label: '스릴러' },
  { key: 'fantasy', label: '판타지' },
  { key: 'drama', label: '드라마' },
];

const MOOD_OPTIONS = [
  { key: 'warm', label: '따뜻한' },
  { key: 'cheerful', label: '유쾌한' },
  { key: 'tense', label: '긴장감' },
  { key: 'touching', label: '먹먹한' },
  { key: 'dark', label: '어두운' },
];

const DEVELOPMENT_OPTIONS = [
  { key: 'calm', label: '잔잔하게', desc: '감정선과 여운 중심' },
  { key: 'dramatic', label: '극적으로', desc: '뚜렷한 기승전결' },
  { key: 'twist', label: '반전 있게', desc: '마지막에 뒤집히는 결말' },
  { key: 'hook', label: '초반 후킹', desc: '첫 컷부터 강한 사건' },
  { key: 'growth', label: '성장·역전', desc: '바닥에서 올라가는 이야기' },
  { key: 'mystery', label: '미스터리·떡밥', desc: '의문과 단서, 끝에 여운' },
  { key: 'cliffhanger', label: '클리프행어', desc: '다음 화가 궁금해지는 끝맺음' },
];

const SYNOPSIS_LABELS = [['ki', '도입'], ['seung', '전개'], ['jeon', '전환'], ['gyeol', '결말']];

// 단락별 바꾸기 칩 세트
const SECTION_CHIPS = {
  ki:    [{ key: 'hook', label: '초반 후킹' }, { key: 'calm', label: '잔잔하게' }, { key: 'shorter', label: '더 짧게' }],
  seung: [{ key: 'dramatic', label: '극적으로' }, { key: 'calm', label: '잔잔하게' }, { key: 'mystery', label: '미스터리·떡밥' }, { key: 'conflict', label: '갈등 키우기' }, { key: 'comic', label: '코믹하게' }],
  jeon:  [{ key: 'dramatic', label: '극적으로' }, { key: 'twist', label: '반전 있게' }, { key: 'calm', label: '잔잔하게' }, { key: 'crisis', label: '위기 고조' }, { key: 'realization', label: '깨달음' }, { key: 'unexpected_help', label: '뜻밖의 도움' }],
  gyeol: [{ key: 'twist', label: '반전 있게' }, { key: 'happy_ending', label: '해피엔딩' }, { key: 'linger', label: '여운 남게' }, { key: 'cliffhanger', label: '클리프행어' }, { key: 'growth', label: '성장·역전' }, { key: 'warm', label: '따뜻하게' }, { key: 'humor_ending', label: '유머로 마무리' }],
};

// 주격 조사 이/가 (받침 유무)
const subjectJosa = (word) => {
  const w = word || '';
  const code = w.charCodeAt(w.length - 1) - 0xAC00;
  if (code < 0 || code > 11171) return '가';
  return code % 28 ? '이' : '가';
};

export default function Gate1Planning({ projectId, episodeId, onRefresh, gateStatus, readOnly = false, derivedFromSeries = false }) {
  // idea_brief 상태
  const [ideaBrief, setIdeaBrief] = useState(null);
  const [briefLoading, setBriefLoading] = useState(false);
  const [rawExpanded, setRawExpanded] = useState(false);
  const [rawEdit, setRawEdit] = useState('');
  const [reviseHint, setReviseHint] = useState('');
  const [revising, setRevising] = useState(false);
  // 기획서 저장 상태: null | 'dirty' | 'saving' | 'saved' | 'error'
  const [briefSaveStatus, setBriefSaveStatus] = useState(null);
  // 삭제한 캐릭터 이름 (이야기에 남아 있으면 재정리 배너)
  const [removedNames, setRemovedNames] = useState([]);
  // 마지막 기획 생성 시점 입력 서명 (null = 이 화면에서 아직 생성 안 함 → 안내 없음)
  const [lastGenSig, setLastGenSig] = useState(null);

  // 단락 바꾸기 상태
  const [openSection, setOpenSection] = useState(null);       // 칩 펼친 단락 키 (한 번에 하나)
  const [sectionLoading, setSectionLoading] = useState(null);  // 재생성 중인 단락 키
  const [sectionPrev, setSectionPrev] = useState({});          // 되돌리기용 이전 텍스트 {ki:'...', ...}
  const [sectionHighlight, setSectionHighlight] = useState(null); // 방금 바뀐 단락 키 (1초 하이라이트)
  const [customDirection, setCustomDirection] = useState('');  // 직접 입력 텍스트
  const [showCustomInput, setShowCustomInput] = useState(null); // 직접 입력 표시 중인 단락 키

  // onecut_ad 대본 상태
  const [adScript, setAdScript] = useState(null);
  const [adScriptEditing, setAdScriptEditing] = useState(false);
  const [adScriptForm, setAdScriptForm] = useState(null);
  const [adScriptSaving, setAdScriptSaving] = useState(false);
  const [adScriptApproving, setAdScriptApproving] = useState(false);
  const [adScriptGenerating, setAdScriptGenerating] = useState(false);
  const [adScriptHighlight, setAdScriptHighlight] = useState(false);
  // 카피 디자인 (onecut_ad 전용)
  const [copyDesign, setCopyDesign] = useState(() => {
    const cd = gateStatus?.idea_brief?.copy_design || { font: 'handwritten', position: 'auto', emphasis: [] };
    // 하위호환: emphasis가 문자열이면 배열로
    if (cd.emphasis && !Array.isArray(cd.emphasis)) cd.emphasis = [cd.emphasis];
    if (!cd.emphasis) cd.emphasis = [];
    return cd;
  });
  // (164) 서버 저장값(참고 광고 기본값 포함)이 바뀌면 화면 state 동기화
  const _savedCopyDesignKey = JSON.stringify(gateStatus?.idea_brief?.copy_design || null);
  useEffect(() => {
    const cd = gateStatus?.idea_brief?.copy_design;
    if (!cd) return;
    setCopyDesign({ ...cd, emphasis: Array.isArray(cd.emphasis) ? cd.emphasis : (cd.emphasis ? [cd.emphasis] : []) });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [_savedCopyDesignKey]);
  // 설명 장치 (onecut_ad 전용)
  // 기본 OFF: 제품 없거나 제품 특징 비었거나 목적이 SNS콘텐츠·이벤트·정보전달·밈
  const _DEVICE_OFF_PURPOSES = new Set(['sns_content', 'event_promo', 'info_delivery', 'meme_parody']);
  const _savedDevice = gateStatus?.idea_brief?.onecut_device;
  const _hasProduct = !!(gateStatus?.idea_brief?.product_name);
  const _hasProductInfo = !!gateStatus?.idea_brief?.product_info?.trim();
  const _deviceDefault = _savedDevice?.device
    ? true  // 이미 저장된 값이 있으면 존중
    : (_hasProduct && _hasProductInfo && !_DEVICE_OFF_PURPOSES.has(gateStatus?.idea_brief?.ad_purpose));
  const [onecutDeviceOn, setOnecutDeviceOn] = useState(() => _deviceDefault);
  const [onecutDevice, setOnecutDevice] = useState(() => _savedDevice?.device || 'process');
  const [onecutLabels, setOnecutLabels] = useState(() => _savedDevice?.labels || []);
  const [onecutCompare, setOnecutCompare] = useState(() => _savedDevice?.compare || '');

  const [characters, setCharacters] = useState([]);
  const [charTouched, setCharTouched] = useState(false); // 등장인물 user_touched
  const [planning, setPlanning] = useState(null);
  const [generating, setGenerating] = useState(false);
  const [suggesting, setSuggesting] = useState(false);
  const [approving, setApproving] = useState(false);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editData, setEditData] = useState(null);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');
  const showToast = (msg) => { setToast(msg); setTimeout(() => setToast(''), 5000); };

  // 3축 선택 상태 + 개별 touched
  const [genre, setGenre] = useState(null);
  const [mood, setMood] = useState(null);
  const [development, setDevelopment] = useState(null);
  const [genreTouched, setGenreTouched] = useState(false);
  const [moodTouched, setMoodTouched] = useState(false);
  const [devTouched, setDevTouched] = useState(false);

  // planning_draft 자동 저장 상태
  const [draftSaveStatus, setDraftSaveStatus] = useState(null); // null | 'saving' | 'saved' | 'error'
  const [draftSaveSource, setDraftSaveSource] = useState(null); // 'chars' | 'axis' | null
  const draftTimer = useRef(null);
  const draftInitialized = useRef(false); // 초기 복원 중 자동 저장 방지
  const lastSavedDraftSig = useRef(null); // 마지막 서버 저장된 draft 서명 (중복 저장 방지)

  const saveTimer = useRef(null);

  // idea_brief를 gate_status에서 초기화
  useEffect(() => {
    const brief = gateStatus?.idea_brief || null;
    setIdeaBrief(brief);
    if (brief) {
      setRawEdit(brief.raw || '');
    }
  }, [gateStatus?.idea_brief]);

  // onecut_ad: 기존 대본 로드 (Gate2 draft/approved 상태)
  useEffect(() => {
    const p = gateStatus?.purpose;
    if (p !== 'onecut_ad') return;
    const g2 = gateStatus?.gates?.['2_script']?.status;
    if (g2 === 'draft' || g2 === 'approved') {
      api.get(`/projects/${projectId}/episodes/${episodeId}/script`)
        .then(({ data }) => { if (data) setAdScript(data?.scenes ? data : data?.script || data); })
        .catch(() => {});
    }
  }, [gateStatus?.purpose, gateStatus?.gates?.['2_script']?.status, projectId, episodeId]);

  // planning_draft 복원 (gate_status에서)
  useEffect(() => {
    if (draftInitialized.current || !gateStatus) return;
    const draft = gateStatus.planning_draft;
    const lastGen = gateStatus.last_gen_input;
    if (draft) {
      // 저장된 카드 복원
      if (draft.characters?.length > 0 && characters.length === 0) {
        setCharacters(draft.characters.map(c => ({
          name: c.name || '', description: c.description || '',
          gender: c.gender || '기타', age: c.age || '',
        })));
        setCharTouched(true); // 복원된 값은 사용자가 편집한 것으로 간주
      }
      if (draft.genre) { setGenre(draft.genre); setGenreTouched(true); }
      if (draft.mood) { setMood(draft.mood); setMoodTouched(true); }
      if (draft.development) { setDevelopment(draft.development); setDevTouched(true); }
    }
    // stale 비교 기준 복원
    if (lastGen) {
      setLastGenSig(JSON.stringify({
        chars: (lastGen.characters || []).map(c => [
          (c.name || '').trim(), (c.description || '').trim(), c.gender || '', String(c.age ?? '').trim(),
        ]),
        genre: lastGen.genre, mood: lastGen.mood,
        briefStory: lastGen.brief_story || {},
      }));
    }
    // 복원된 값의 서명을 기록 (초기 1회 저장 방지)
    if (draft) {
      lastSavedDraftSig.current = computeDraftSig(
        draft.characters || [], draft.genre || null, draft.mood || null,
      );
    }
    // gateStatus가 로드되면 초기화 완료 (draft 유무와 무관)
    draftInitialized.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gateStatus]);

  // draft 서명 계산 (값 비교용, trim 적용)
  const computeDraftSig = (chars, g, m) => JSON.stringify({
    chars: chars.filter(c => (c.name || '').trim()).map(c => [
      (c.name || '').trim(), (c.description || '').trim(), c.gender || '', String(c.age ?? '').trim(),
    ]),
    genre: g || null, mood: m || null,
  });

  // planning_draft 서버 저장 (debounce 또는 즉시)
  const saveDraftToServer = async (chars, g, m, source = 'chars', snapshot = false) => {
    if (readOnly) return;
    const sig = computeDraftSig(chars, g, m);
    // 직전 저장값과 같으면 스킵
    if (!snapshot && sig === lastSavedDraftSig.current) return;
    setDraftSaveSource(source);
    setDraftSaveStatus('saving');
    try {
      await api.put(`/projects/${projectId}/episodes/${episodeId}/planning-draft`, {
        genre: g, mood: m, development,
        characters: chars.filter(c => (c.name || '').trim()),
        snapshot,
      });
      lastSavedDraftSig.current = sig;
      setDraftSaveStatus('saved');
      setTimeout(() => setDraftSaveStatus(prev => prev === 'saved' ? null : prev), 3000);
    } catch {
      setDraftSaveStatus('error');
    }
  };

  const scheduleDraftSave = (chars, g, m, source = 'chars') => {
    if (readOnly || !draftInitialized.current) return;
    if (draftTimer.current) clearTimeout(draftTimer.current);
    draftTimer.current = setTimeout(() => saveDraftToServer(chars, g, m, source), 800);
  };

  const loadPlanning = async () => {
    const { data } = await api.get(`/projects/${projectId}/episodes/${episodeId}/planning`);
    if (data) {
      setPlanning(data);
      // planning_draft가 없을 때만 story_options에서 3축 복원 (draft가 우선)
      if (data.story_options && !gateStatus?.planning_draft) {
        setGenre(data.story_options.genre || null);
        setMood(data.story_options.mood || null);
        setDevelopment(data.story_options.development || null);
        setGenreTouched(true);
        setMoodTouched(true);
        setDevTouched(true);
      }
    }
  };

  const { loading, error: loadError, retry: retryLoad } = useGateLoad(loadPlanning);

  // idea_brief 없고 raw가 있으면 자동 생성 트리거
  useEffect(() => {
    const brief = gateStatus?.idea_brief;
    if (brief && brief.raw && !brief.summary && !briefLoading && !loading && !readOnly) {
      triggerIdeaBrief();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, gateStatus?.idea_brief]);

  // cleanup: 언마운트 시 대기 중인 타이머 취소
  useEffect(() => {
    return () => { if (draftTimer.current) clearTimeout(draftTimer.current); };
  }, []);

  // idea_brief에서 등장인물/3축 채우기 공용 함수
  const applyBriefSuggestions = (data) => {
    // 3축: 개별 touched 안 된 것만 갱신
    if (data.suggested) {
      if (!genreTouched && data.suggested.genre) setGenre(data.suggested.genre);
      if (!moodTouched && data.suggested.mood) setMood(data.suggested.mood);
      if (!devTouched && data.suggested.development) setDevelopment(data.suggested.development);
    }
    // 등장인물: charTouched 안 되었고 비어있을 때만 채움
    if (data.characters?.length > 0 && !charTouched && characters.length === 0) {
      setCharacters(data.characters.map(c => ({
        name: c.name,
        description: c.description || '',
        gender: c.gender || '기타',
        age: c.age || '',
      })));
    }
  };

  const triggerIdeaBrief = async (raw = null) => {
    setBriefLoading(true);
    setError('');
    try {
      const { data } = await api.post(`/projects/${projectId}/episodes/${episodeId}/idea-brief`, {
        raw: raw || undefined,
      });
      setIdeaBrief(data);
      setRawEdit(data.raw || '');
      applyBriefSuggestions(data);
    } catch (err) {
      setError(err.response?.data?.detail || '아이디어 정리에 실패했습니다.');
    } finally {
      setBriefLoading(false);
    }
  };

  const handleRevise = async () => {
    if (!reviseHint.trim()) return;
    setRevising(true);
    setError('');
    try {
      const { data } = await api.post(`/projects/${projectId}/episodes/${episodeId}/idea-brief`, {
        hint: reviseHint.trim(),
      });
      setIdeaBrief(data);
      setReviseHint('');
      applyBriefSuggestions(data);
    } catch (err) {
      setError(err.response?.data?.detail || '재정리에 실패했습니다.');
    } finally {
      setRevising(false);
    }
  };

  // 단락 바꾸기 핸들러
  const handleSectionRewrite = async (sectionKey, dir) => {
    if (!ideaBrief?.story) return;
    const prevText = ideaBrief.story[sectionKey] || '';
    setSectionLoading(sectionKey);
    setError('');
    try {
      const { data } = await api.post(`/projects/${projectId}/episodes/${episodeId}/idea-brief`, {
        target_section: sectionKey,
        direction: dir,
      });
      // 이전 텍스트 보관 (되돌리기용)
      setSectionPrev(prev => ({ ...prev, [sectionKey]: prevText }));
      setIdeaBrief(data);
      // 하이라이트 1초
      setSectionHighlight(sectionKey);
      setTimeout(() => setSectionHighlight(h => h === sectionKey ? null : h), 1200);
      // 칩 줄 닫기
      setOpenSection(null);
      setShowCustomInput(null);
      setCustomDirection('');
    } catch (err) {
      setError(err.response?.data?.detail || '단락 바꾸기에 실패했습니다.');
    } finally {
      setSectionLoading(null);
    }
  };

  // 되돌리기
  const handleSectionUndo = (sectionKey) => {
    const prev = sectionPrev[sectionKey];
    if (!prev) return;
    // 현재 값을 prev에 넣고 이전 값 복원
    const current = ideaBrief?.story?.[sectionKey] || '';
    setSectionPrev(p => ({ ...p, [sectionKey]: current }));
    setIdeaBrief(b => ({ ...b, story: { ...(b?.story || {}), [sectionKey]: prev } }));
    setBriefSaveStatus('dirty');
  };

  // blur 시 idea_brief 필드 저장 (자동)
  const saveBriefField = (field, value) => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(async () => {
      setBriefSaveStatus('saving');
      try {
        await api.put(`/projects/${projectId}/episodes/${episodeId}/idea-brief`, {
          [field]: value,
        });
        setBriefSaveStatus('saved');
        setTimeout(() => setBriefSaveStatus(prev => prev === 'saved' ? null : prev), 2000);
      } catch {
        setBriefSaveStatus('error');
      }
    }, 500);
  };

  // [저장] 버튼 — 전체 필드 즉시 저장
  const saveBriefAll = async () => {
    if (!ideaBrief) return;
    setBriefSaveStatus('saving');
    try {
      await api.put(`/projects/${projectId}/episodes/${episodeId}/idea-brief`, {
        summary: ideaBrief.summary,
        characters: ideaBrief.characters,
        story: ideaBrief.story,
        tone: ideaBrief.tone,
      });
      setBriefSaveStatus('saved');
      setTimeout(() => setBriefSaveStatus(prev => prev === 'saved' ? null : prev), 2000);
    } catch {
      setBriefSaveStatus('error');
    }
  };

  const updateBriefField = (field, value) => {
    setIdeaBrief(prev => ({ ...prev, [field]: value }));
    setBriefSaveStatus('dirty');
  };

  const updateBriefStory = (key, value) => {
    setIdeaBrief(prev => ({
      ...prev,
      story: { ...(prev?.story || {}), [key]: value },
    }));
    setBriefSaveStatus('dirty');
  };

  const addBriefCharacter = () => {
    setIdeaBrief(prev => ({
      ...prev,
      characters: [...(prev?.characters || []), { name: '', description: '' }],
    }));
  };

  const updateBriefCharacter = (index, field, value) => {
    setIdeaBrief(prev => {
      const chars = [...(prev?.characters || [])];
      chars[index] = { ...chars[index], [field]: value };
      return { ...prev, characters: chars };
    });
    setBriefSaveStatus('dirty');
  };

  const removeBriefCharacter = (index) => {
    setIdeaBrief(prev => ({
      ...prev,
      characters: (prev?.characters || []).filter((_, i) => i !== index),
    }));
  };

  // 삭제한 캐릭터가 이야기(한 줄 소개·도입~결말)에 남아 있는지 — 남아 있으면 재정리 배너
  const briefStoryText = (brief) => [
    brief?.summary,
    ...SYNOPSIS_LABELS.map(([k]) => brief?.story?.[k]),
  ].filter(Boolean).join('\n');

  const staleRemovedNames = useMemo(() => {
    const text = briefStoryText(ideaBrief);
    return removedNames.filter((n) => text.includes(n));
  }, [removedNames, ideaBrief]);

  const markCharacterRemoved = (name) => {
    const n = (name || '').trim();
    if (!n) return;
    const next = removedNames.includes(n) ? removedNames : [...removedNames, n];
    setRemovedNames(next);
    const text = briefStoryText(ideaBrief);
    const stale = next.filter((x) => text.includes(x));
    if (stale.length > 0) setReviseHint(`${stale.join(', ')} 빼고 나머지 인물만으로 다시 정리`);
  };

  // 같은 이름을 다시 추가하면 삭제 목록에서 뺀다
  const unmarkCharacterRemoved = (name) => {
    const n = (name || '').trim();
    if (n && removedNames.includes(n)) setRemovedNames(removedNames.filter((x) => x !== n));
  };

  const toggleOption = (current, setter, key, touchSetter, axis) => {
    const newVal = current === key ? null : key;
    setter(newVal);
    touchSetter(true);
    // 새 값으로 즉시 저장 예약 (state 반영 전이므로 직접 계산)
    const g = axis === 'genre' ? newVal : genre;
    const m = axis === 'mood' ? newVal : mood;
    scheduleDraftSave(characters, g, m, 'axis');
  };

  const handleSuggestCharacters = async () => {
    // idea_brief 기준으로 등장인물 다시 뽑기
    if (!ideaBrief?.raw?.trim()) return;
    if (characters.length > 0) {
      if (!window.confirm('지금 등장인물을 기획서 기준으로 다시 채울까요?')) return;
    }
    // 아이디어 정리 캐릭터가 있으면 그것만 카드로 (조연을 지어내지 않음)
    const briefChars = (ideaBrief.characters || []).filter((c) => (c.name || '').trim());
    if (briefChars.length > 0) {
      const mapped = briefChars.map((c) => ({
        name: c.name,
        description: c.description || '',
        gender: c.gender || '기타',
        age: c.age || '',
      }));
      setCharacters(mapped);
      setCharTouched(false);
      saveDraftToServer(mapped, genre, mood);
      return;
    }
    setSuggesting(true);
    setError('');
    try {
      const { data } = await api.post(`/projects/${projectId}/episodes/${episodeId}/planning/suggest-characters`, {
        idea: ideaBrief.raw.trim(),
      });
      const suggestedChars = data.characters || [];
      setCharacters(suggestedChars);
      setCharTouched(false); // 자동 생성이므로 touched 리셋
      saveDraftToServer(suggestedChars, genre, mood);
    } catch (err) {
      setError(err.response?.data?.detail || '캐릭터 제안에 실패했습니다.');
    } finally {
      setSuggesting(false);
    }
  };

  const addCharacter = () => {
    const next = [...characters, { name: '', description: '', gender: '남', age: '' }];
    setCharacters(next);
    setCharTouched(true);
    saveDraftToServer(next, genre, mood);
  };

  const updateCharacter = (index, field, value) => {
    const updated = [...characters];
    updated[index] = { ...updated[index], [field]: value };
    setCharacters(updated);
    setCharTouched(true);
    scheduleDraftSave(updated, genre, mood, 'chars');
  };

  const removeCharacter = (index) => {
    const name = (characters[index]?.name || '').trim();
    const next = characters.filter((_, i) => i !== index);
    setCharacters(next);
    setCharTouched(true);
    saveDraftToServer(next, genre, mood);
    if (!name) return;
    // 같은 이름의 아이디어 정리 캐릭터도 삭제 (기획 생성 시 승계로 되살아나지 않게)
    const briefChars = ideaBrief?.characters || [];
    const remaining = briefChars.filter((c) => (c.name || '').trim() !== name);
    if (remaining.length !== briefChars.length) {
      setIdeaBrief(prev => ({ ...prev, characters: remaining }));
      saveBriefField('characters', remaining);
    }
    markCharacterRemoved(name);
  };

  // synopsis를 4단 또는 문자열로 표시하는 헬퍼
  const getSynopsisParts = (p) => {
    if (p?.synopsis_parts) return p.synopsis_parts;
    return null;
  };

  const formatSynopsisText = (p) => {
    const parts = getSynopsisParts(p);
    if (parts) {
      return SYNOPSIS_LABELS.map(([k, label]) => parts[k] ? `${label}: ${parts[k]}` : '').filter(Boolean).join('\n');
    }
    return p?.synopsis || '';
  };

  // 마지막 [기획 생성] 때의 입력(카드·장르·분위기·이야기 단락) — 이후 바뀌면 결과 카드에 재생성 안내
  const inputSig = useMemo(() => JSON.stringify({
    chars: characters.map((c) => [
      (c.name || '').trim(), (c.description || '').trim(), c.gender || '', String(c.age ?? '').trim(),
    ]),
    genre, mood,
    briefStory: ideaBrief?.story || {},
  }), [characters, genre, mood, ideaBrief?.story]);
  const inputsChanged = lastGenSig !== null && lastGenSig !== inputSig;

  const handleGenerate = async () => {
    // idea: idea_brief가 있으면 기승전결을 조합, 없으면 raw
    let ideaText = '';
    if (ideaBrief?.story) {
      const s = ideaBrief.story;
      const parts = [];
      if (ideaBrief.summary) parts.push(`한 줄 소개: ${ideaBrief.summary}`);
      if (s.ki) parts.push(`[도입] ${s.ki}`);
      if (s.seung) parts.push(`[전개] ${s.seung}`);
      if (s.jeon) parts.push(`[전환] ${s.jeon}`);
      if (s.gyeol) parts.push(`[결말] ${s.gyeol}`);
      if (ideaBrief.tone) parts.push(`톤: ${ideaBrief.tone}`);
      ideaText = parts.join('\n');
    } else {
      ideaText = ideaBrief?.raw || '';
    }
    if (!ideaText.trim()) return;
    if (staleRemovedNames.length > 0
      && !window.confirm('이야기를 다시 정리하지 않으면 삭제한 캐릭터가 다시 들어올 수 있어요. 계속할까요?')) return;

    setGenerating(true);
    setError('');
    try {
      const validChars = characters.filter((c) => c.name.trim());
      const storyOptions = (genre || mood)
        ? { genre, mood }
        : undefined;
      const { data } = await api.post(`/projects/${projectId}/episodes/${episodeId}/planning`, {
        idea: ideaText.trim(),
        characters: validChars.length > 0 ? validChars : undefined,
        story_options: storyOptions,
      });
      setPlanning(data);
      setLastGenSig(inputSig);
    } catch (err) {
      setError(err.response?.data?.detail || '기획 생성에 실패했습니다.');
    } finally {
      setGenerating(false);
    }
  };

  const handleApprove = async () => {
    if (inputsChanged
      && !window.confirm('아이디어가 마지막 기획 생성 이후 바뀌었어요. 바뀐 내용은 반영되지 않은 채로 승인할까요?')) return;
    setApproving(true);
    try {
      await api.post(`/projects/${projectId}/episodes/${episodeId}/planning/approve`, { auto_advance: false });
      await onRefresh();
    } catch (err) {
      setError(err.response?.data?.detail || '승인에 실패했습니다.');
    } finally {
      setApproving(false);
    }
  };

  // 연작 파생 기획: Gate 1은 항상 읽기 전용
  const isSeriesDerived = derivedFromSeries && planning?.derived_from_series;

  // ── 시놉시스 4단 렌더 컴포넌트 ──
  const SynopsisParts = ({ parts }) => (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-1">
      {SYNOPSIS_LABELS.map(([k, label]) => (
        <div key={k}>
          <span className="text-[11px] font-bold text-gray-400 dark:text-zinc-500">{label}</span>
          <p className="text-sm font-bold text-gray-700 dark:text-gray-300 mt-0.5">{parts[k] || ''}</p>
        </div>
      ))}
    </div>
  );

  // ── 읽기 전용 뷰 ──
  if (loading) return <GateSkeleton lines={3} />;
  if (loadError) return <GateLoadError message={loadError} onRetry={retryLoad} />;

  // 광고 트랙 readOnly는 아래 isAdPurpose 블록에서 처리
  const _purposeEarly = gateStatus?.purpose || 'story';
  const _isAdEarly = ['onecut_ad', 'instatoon_ad', 'brand_series'].includes(_purposeEarly);

  if ((readOnly || isSeriesDerived) && !_isAdEarly) {
    const synParts = getSynopsisParts(planning);
    return (
      <div className="space-y-4">
        {isSeriesDerived && (
          <div className="px-4 py-3 bg-purple-50 dark:bg-purple-900/20 border-2 border-purple-200 dark:border-purple-800 rounded-2xl flex items-center gap-2">
            <Lightbulb size={16} className="text-purple-500 shrink-0" />
            <span className="text-sm font-bold text-purple-600 dark:text-purple-400">
              연작 회차는 시리즈 기획(시리즈 기본 설정)을 따릅니다. 기획을 수정하려면 시리즈 홈에서 시리즈 기본 설정을 수정하세요.
            </span>
          </div>
        )}

        {/* 아이디어 정리 읽기 전용 */}
        {ideaBrief?.summary && (
          <div className="bg-gray-50 dark:bg-zinc-800/50 border-2 border-border dark:border-zinc-700 rounded-2xl p-5">
            <h2 className="text-sm font-bold text-gray-500 dark:text-gray-400 flex items-center gap-2 mb-3">
              <Sparkles size={16} className="text-comic-orange" /> 아이디어 정리
            </h2>

            {ideaBrief.raw && (
              <div className="mb-3">
                <span className="text-xs font-bold text-gray-400 dark:text-zinc-500">원문</span>
                <p className="text-sm text-gray-600 dark:text-gray-400 mt-0.5 whitespace-pre-wrap">{ideaBrief.raw}</p>
              </div>
            )}
            <div className="mb-2">
              <span className="text-xs font-bold text-gray-400 dark:text-zinc-500">한 줄 소개</span>
              <p className="text-sm font-bold text-gray-700 dark:text-gray-300 mt-0.5">{ideaBrief.summary}</p>
            </div>
            {ideaBrief.characters?.length > 0 && (
              <div className="mb-2">
                <span className="text-xs font-bold text-gray-400 dark:text-zinc-500">등장 캐릭터</span>
                <div className="mt-0.5 space-y-0.5">
                  {ideaBrief.characters.map((c, i) => (
                    <div key={i} className="text-sm text-gray-600 dark:text-gray-400">
                      <strong>{c.name}</strong> — {c.description}
                    </div>
                  ))}
                </div>
              </div>
            )}
            {ideaBrief.story && (
              <div className="mb-2 grid grid-cols-2 gap-2">
                {SYNOPSIS_LABELS.map(([k, label]) => (
                  <div key={k}>
                    <span className="text-xs font-bold text-gray-400 dark:text-zinc-500">{label}</span>
                    <p className="text-sm text-gray-600 dark:text-gray-400 mt-0.5">{ideaBrief.story[k]}</p>
                  </div>
                ))}
              </div>
            )}
            {ideaBrief.tone && (
              <div>
                <span className="text-xs font-bold text-gray-400 dark:text-zinc-500">톤</span>
                <p className="text-sm text-gray-600 dark:text-gray-400 mt-0.5">{ideaBrief.tone}</p>
              </div>
            )}
          </div>
        )}

        {/* 장르/분위기/전개 칩 (읽기 전용) */}
        {planning?.story_options && (
          <div className="flex flex-wrap gap-1.5 px-1">
            {planning.story_options.genre && (
              <span className="px-3 py-1 text-xs font-bold rounded-full border-2 border-comic-orange bg-comic-orange/10 text-comic-orange">
                {GENRE_OPTIONS.find(o => o.key === planning.story_options.genre)?.label || planning.story_options.genre}
              </span>
            )}
            {planning.story_options.mood && (
              <span className="px-3 py-1 text-xs font-bold rounded-full border-2 border-comic-blue bg-comic-blue/10 text-comic-blue">
                {MOOD_OPTIONS.find(o => o.key === planning.story_options.mood)?.label || planning.story_options.mood}
              </span>
            )}
            {planning.story_options.development && (
              <span className="px-3 py-1 text-xs font-bold rounded-full border-2 border-green-500 bg-green-500/10 text-green-600">
                {DEVELOPMENT_OPTIONS.find(o => o.key === planning.story_options.development)?.label || planning.story_options.development}
              </span>
            )}
          </div>
        )}

        {/* 기획 결과 읽기 전용 */}
        <div className="glass-card p-6">
          <h2 className="text-lg font-bold font-serif text-ink-black dark:text-white flex items-center gap-2 mb-4">
            <Lightbulb size={20} className="text-amber-500" />
            STEP 1 — 기획
            {isSeriesDerived && (
              <span className="text-xs font-bold text-purple-500 bg-purple-100 dark:bg-purple-900/40 px-2 py-0.5 rounded-full">시리즈에서 가져온 기획</span>
            )}
          </h2>
          {planning ? (
            <div className="space-y-4">
              <div>
                <span className="text-xs font-bold text-gray-500 dark:text-gray-400 uppercase">제목</span>
                <p className="font-bold font-serif text-ink-black dark:text-white mt-1">{planning.title}</p>
              </div>
              <div>
                <span className="text-xs font-bold text-gray-500 dark:text-gray-400 uppercase">한 줄 소개</span>
                <p className="text-sm font-bold text-gray-700 dark:text-gray-300 mt-1">{planning.logline}</p>
              </div>
              <div>
                <span className="text-xs font-bold text-gray-500 dark:text-gray-400 uppercase">시놉시스</span>
                {synParts ? (
                  <SynopsisParts parts={synParts} />
                ) : (
                  <p className="text-sm font-bold text-gray-700 dark:text-gray-300 mt-1 whitespace-pre-wrap">{planning.synopsis}</p>
                )}
              </div>
              {planning.characters?.length > 0 && (
                <div>
                  <span className="text-xs font-bold text-gray-500 dark:text-gray-400 uppercase">등장인물</span>
                  <div className="mt-1 space-y-2">
                    {planning.characters.map((c, i) => (
                      <div key={i} className="text-sm font-bold text-gray-700 dark:text-gray-300">
                        <strong>{c.name}</strong> ({c.ref_key}) — {c.gender && `${c.gender}, `}{c.age && `${c.age}세, `}{c.description}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <p className="text-gray-400 dark:text-zinc-500 text-sm font-bold">아직 기획이 없어요.</p>
          )}
        </div>
      </div>
    );
  }

  // ── 광고 브리프 모드 ──
  const purpose = gateStatus?.purpose || 'story';
  const isAdPurpose = ['onecut_ad', 'instatoon_ad', 'brand_series'].includes(purpose);

  // ── onecut_ad 대본 편집 핸들러 ──
  const SHOT_LABELS = { long: '롱샷', full: '풀샷', bust: '버스트', close_up: '클로즈업' };
  const SHOT_OPTIONS = ['long', 'full', 'bust', 'close_up'];

  const startAdScriptEdit = () => {
    if (!adScript?.scenes?.[0]?.cuts?.[0]) return;
    const cut = adScript.scenes[0].cuts[0];
    setAdScriptForm({
      shot: cut.shot || 'bust',
      action: cut.action || '',
      dialogue: (cut.dialogue || []).map(d => ({ ...d })),
    });
    setAdScriptEditing(true);
  };

  const saveAdScript = async () => {
    if (!adScriptForm || !adScript) return;
    setAdScriptSaving(true);
    try {
      const newScript = JSON.parse(JSON.stringify(adScript));
      const cut = newScript.scenes[0].cuts[0];
      cut.shot = adScriptForm.shot;
      cut.action = adScriptForm.action;
      cut.dialogue = adScriptForm.dialogue;
      const { data } = await api.put(
        `/projects/${projectId}/episodes/${episodeId}/script`,
        { script: newScript },
      );
      setAdScript(data.script || newScript);
      setAdScriptEditing(false);
    } catch (err) {
      showToast(err.response?.data?.detail || '대본 저장에 실패했어요');
    } finally {
      setAdScriptSaving(false);
    }
  };

  const approveAdScript = async () => {
    setAdScriptApproving(true);
    try {
      await api.post(`/projects/${projectId}/episodes/${episodeId}/script/approve`, { auto_advance: false });
      await onRefresh?.();
    } catch (err) {
      const status = err.response?.status;
      const detail = err.response?.data?.detail;
      if (status === 400 && /gate/i.test(detail || '')) {
        showToast('이미 다음 단계예요');
        onRefresh?.();
      } else {
        showToast(typeof detail === 'string' ? detail : '승인에 실패했어요');
      }
    } finally {
      setAdScriptApproving(false);
    }
  };

  if (isAdPurpose) {
    const cut = adScript?.scenes?.[0]?.cuts?.[0];
    const headcopy = cut?.dialogue?.find(d => d.bubble_style === 'headcopy');
    const subcopy = cut?.dialogue?.find(d => d.bubble_style === 'box' && d.type === 'narration');
    const speeches = cut?.dialogue?.filter(d => d.type === 'speech') || [];

    // 광고 보기 모드: "이렇게 만들었어요" 카드 (ViewerPage 패턴)
    if (readOnly && gateStatus?.idea_brief) {
      const ib = gateStatus.idea_brief;
      const br = ib.ad_brief_result || {};
      const copySel = ib.copy_selected ?? 0;
      const copies = ib.copy_candidates || [];
      const chosen = copies[copySel] || copies[0] || {};
      const sceneSel = ib.scene_selected ?? 0;
      const scenes = ib.scene_ideas || [];
      const chosenScene = scenes[sceneSel] || scenes[0] || {};
      const planChars = gateStatus?.planning_draft?.characters || [];
      const cd = ib.copy_design || {};
      const copyDesignText = [
        labelOf(COPY_FONTS, cd.font),
        labelOf(COPY_POSITIONS, cd.position) && `위치 ${labelOf(COPY_POSITIONS, cd.position)}`,
        cd.emphasis?.length ? `강조 '${Array.isArray(cd.emphasis) ? cd.emphasis.join(', ') : cd.emphasis}'` : null,
      ].filter(Boolean).join(' · ');
      const od = ib.onecut_device;
      const deviceOn = od && od.device && od.device !== 'OFF' && DEVICE_KR[od.device];
      const deviceText = deviceOn
        ? `${DEVICE_KR[od.device]}${od.labels?.length ? ' · ' + od.labels.join(', ') : ''}`
        : null;
      const extraLinesArr = ib.copy?.extra_lines || [];
      const refAds = gateStatus?.reference_ads || [];
      const hasRefAds = refAds.some(r => r.from_ref_brief);
      const _AdRow = ({ label, value }) => {
        if (value === null || value === undefined || (typeof value === 'string' && !value.trim())) return null;
        return (
          <div className="flex gap-3 text-sm">
            <span className="text-zinc-400 dark:text-zinc-500 shrink-0 w-20">{label}</span>
            <span className="text-zinc-700 dark:text-zinc-200 min-w-0 break-words">{value}</span>
          </div>
        );
      };
      return (
        <div className="space-y-4">
          <div className="glass-card p-5 space-y-4">
            <h3 className="text-base font-bold font-serif text-ink-black dark:text-white flex items-center gap-2">
              <FileText size={16} className="text-cyan-500" /> 이렇게 만들었어요
            </h3>

            {/* 카피 */}
            {chosen.head && (
              <div className="bg-zinc-100 dark:bg-zinc-800 rounded-xl px-4 py-3 text-center">
                <p className="text-base font-black text-ink-black dark:text-white">{chosen.head}</p>
                {chosen.sub && <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">{chosen.sub}</p>}
                {copyDesignText && <p className="text-[10px] text-zinc-400 dark:text-zinc-500 mt-1.5">{copyDesignText}</p>}
              </div>
            )}

            {/* 부연·CTA */}
            {extraLinesArr.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {extraLinesArr.map((el, i) => (
                  <span key={i} className="px-2 py-0.5 bg-zinc-100 dark:bg-zinc-800 text-zinc-500 dark:text-zinc-400 text-[10px] rounded-full">
                    {el.role === 'note' ? '부연' : el.role === 'caution' ? '주의' : 'CTA'}: {el.text}
                  </span>
                ))}
              </div>
            )}

            {/* 상세 정보 */}
            <div className="space-y-2">
              <_AdRow label="광고 목적" value={labelOf(AD_PURPOSES, ib.ad_purpose)} />
              <_AdRow label="전달 내용" value={br.key_message || ib.key_message} />
              <_AdRow label="제품명" value={ib.product_name || ib.product?.name} />
              <_AdRow label="분위기" value={labelOf(AD_MOODS, ib.mood)} />
              <_AdRow label="참고 광고" value={hasRefAds ? '사용' : null} />
              {chosenScene.scene && <_AdRow label="장면" value={chosenScene.scene} />}
              <_AdRow label="추천 스타일" value={styleKo(ib.recommended_style || br.recommended_style)} />
              <_AdRow label="설명 장치" value={deviceText} />
              <_AdRow label="컷 수" value={ib.target_cuts ? `${ib.target_cuts}컷` : null} />
              <_AdRow label="이번 화 소재" value={ib.episode_topic} />
              {planChars[0]?.name && (
                <_AdRow label="모델" value={`${planChars[0].name} (${planChars[0].age || ''} ${planChars[0].gender || ''})`} />
              )}
            </div>
          </div>
        </div>
      );
    }

    return (
      <div className="space-y-4">
        <AdBriefForm
          projectId={projectId}
          episodeId={episodeId}
          gateStatus={gateStatus}
          scriptGenerating={adScriptGenerating}
          onBriefDone={async ({ selectedCopy, selectedScene, briefResult, productName: pName, productInfo: pInfo, productInfoWeb: pInfoWeb, episodeTopic, visualPointsSelected, targetCuts, characterSuggestion, refBrief, extraLines }) => {
            setAdScriptGenerating(true);
            try {
              const currentGate = gateStatus?.current_gate || 1;

              // 1) 선택 + 모델 설정 + 카피 디자인 저장
              const ib = { ...(gateStatus?.idea_brief || {}), copy_selected: selectedCopy, scene_selected: selectedScene };
              // (164) copy_design은 여기서 쓰지 않음 — 서버가 참고 광고 기본값을 넣고, 사용자 변경은 saveCopyDesign이 저장
              if (pName) ib.product_name = pName;
              if (pInfo) ib.product_info = pInfo;
              if (pInfoWeb) ib.product_info_web = pInfoWeb;
              if (episodeTopic !== undefined) ib.episode_topic = episodeTopic;
              if (visualPointsSelected) ib.visual_points_selected = visualPointsSelected;
              if (targetCuts) ib.target_cuts = targetCuts;
              if (characterSuggestion) ib.character_suggestion = characterSuggestion;
              if (refBrief) ib.ref_brief = refBrief;
              if (extraLines?.length) ib.copy = { extra_lines: extraLines };
              await api.put(`/projects/${projectId}/episodes/${episodeId}/idea-brief/selection`, ib);

              // 2) gate 1 승인 — 광고 3종은 이야기형 POST /planning 금지 (idea-brief/selection이 모델·기획안 설정)
              if (currentGate === 1) {
                await api.post(`/projects/${projectId}/episodes/${episodeId}/planning/approve`, {});
              }

              // 3) onecut_ad: 대본 생성/재생성 (대본 카드에 표시)
              if (purpose === 'onecut_ad') {
                try {
                  const { data } = await api.post(`/projects/${projectId}/episodes/${episodeId}/script`, {});
                  setAdScript(data?.scenes ? data : data?.script || data);
                  setAdScriptHighlight(true);
                  setTimeout(() => {
                    setAdScriptHighlight(false);
                    document.getElementById('ad-script-card')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                  }, 300);
                } catch (e) {
                  const status = e.response?.status;
                  if (status === 400 && /gate/i.test(e.response?.data?.detail || '')) {
                    showToast('이미 다음 단계예요');
                  } else {
                    showToast('대본 생성에 실패했어요 · 다시 만들기');
                  }
                }
              }

              // 4) instatoon_ad·brand_series: 대본 자동 생성 (gate2에서 바로 보이도록)
              if (purpose === 'instatoon_ad' || purpose === 'brand_series') {
                try {
                  await api.post(`/projects/${projectId}/episodes/${episodeId}/script`, {});
                } catch (e) {
                  const status = e.response?.status;
                  if (status === 400 && /gate/i.test(e.response?.data?.detail || '')) {
                    showToast('이미 다음 단계예요');
                  } else {
                    showToast('대본 생성에 실패했어요 · 다시 만들기');
                  }
                }
              }

              onRefresh?.();
              // 완료 후 스크롤 (대본 단계로)
              if (purpose !== 'onecut_ad') {
                setTimeout(() => {
                  document.getElementById('gate-2-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }, 400);
              }
            } catch (err) {
              const detail = err.response?.data?.detail;
              const msg = typeof detail === 'string' ? detail : (typeof detail === 'object' && detail?.message ? detail.message : '처리에 실패했어요');
              showToast(msg);
              console.error('onBriefDone error:', err.response?.data || err.message);
            } finally {
              setAdScriptGenerating(false);
            }
          }}
        />

        {/* ① 대본 생성 중 스켈레톤 */}
        {purpose === 'onecut_ad' && adScriptGenerating && (
          <div className="glass-card p-5 space-y-3 animate-pulse">
            <div className="flex items-center gap-2 text-sm font-bold text-comic-blue">
              <RefreshCw size={14} className="animate-spin" /> 대본을 다시 쓰는 중… 10초쯤
            </div>
            <div className="h-4 bg-zinc-200 dark:bg-zinc-700 rounded w-3/4" />
            <div className="h-12 bg-zinc-200 dark:bg-zinc-700 rounded" />
            <div className="h-4 bg-zinc-200 dark:bg-zinc-700 rounded w-1/2" />
          </div>
        )}

        {/* onecut_ad 대본 카드 */}
        {purpose === 'onecut_ad' && adScript && cut && !adScriptGenerating && (
          <div id="ad-script-card" className={`glass-card p-5 space-y-3 transition-all duration-500 ${adScriptHighlight ? 'ring-2 ring-comic-blue/50' : ''}`}>
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold font-serif text-ink-black dark:text-white flex items-center gap-2">
                <FileText size={18} className="text-comic-blue" />
                한 컷 대본
              </h3>
              {!adScriptEditing && !readOnly && (
                <button onClick={startAdScriptEdit}
                  className="flex items-center gap-1 px-2.5 py-1 text-xs font-bold text-comic-blue border border-comic-blue/30 hover:bg-comic-blue/10 rounded-lg transition-colors">
                  <Pencil size={11} /> 편집
                </button>
              )}
            </div>

            {adScriptEditing && adScriptForm ? (
              /* ── 편집 모드 ── */
              <div className="space-y-3">
                <div>
                  <label className="text-xs font-bold text-zinc-500 dark:text-zinc-400 mb-1 block">장면 지문</label>
                  <textarea value={adScriptForm.action}
                    onChange={e => setAdScriptForm(p => ({ ...p, action: e.target.value }))}
                    rows={2}
                    className="w-full rounded-lg border border-border dark:border-night-border bg-white dark:bg-night-bg px-3 py-2 text-sm text-ink-black dark:text-white" />
                </div>
                <div>
                  <label className="text-xs font-bold text-zinc-500 dark:text-zinc-400 mb-1 block">샷 / 앵글</label>
                  <div className="flex flex-wrap gap-1.5">
                    {SHOT_OPTIONS.map(s => (
                      <button key={s} onClick={() => setAdScriptForm(p => ({ ...p, shot: s }))}
                        className={`px-2.5 py-1 text-xs font-bold rounded-full border transition-colors ${adScriptForm.shot === s
                          ? 'bg-comic-blue text-white border-comic-blue'
                          : 'border-zinc-300 dark:border-zinc-600 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800'}`}>
                        {SHOT_LABELS[s]}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="space-y-2">
                  <label className="text-xs font-bold text-zinc-500 dark:text-zinc-400">대사 · 카피</label>
                  {adScriptForm.dialogue.map((d, i) => (
                    <div key={i} className="flex items-start gap-2 bg-zinc-50 dark:bg-zinc-800/50 rounded-lg p-2">
                      <span className="shrink-0 mt-1.5 text-[10px] font-bold bg-zinc-200 dark:bg-zinc-700 text-zinc-500 dark:text-zinc-400 px-1.5 py-0.5 rounded">
                        {d.bubble_style === 'headcopy' ? '헤드카피' : d.bubble_style === 'box' ? '서브카피' : d.type === 'speech' ? '말풍선' : '나레이션'}
                      </span>
                      <input value={d.text}
                        onChange={e => {
                          const dlg = [...adScriptForm.dialogue];
                          dlg[i] = { ...dlg[i], text: e.target.value };
                          setAdScriptForm(p => ({ ...p, dialogue: dlg }));
                        }}
                        className="flex-1 rounded border border-border dark:border-night-border bg-white dark:bg-night-bg px-2 py-1 text-sm text-ink-black dark:text-white" />
                    </div>
                  ))}
                </div>
                <div className="flex gap-2 pt-1">
                  <button onClick={saveAdScript} disabled={adScriptSaving}
                    className="flex items-center gap-1 px-4 py-2 text-sm font-bold text-white bg-comic-blue rounded-full hover:bg-comic-blue/90 disabled:opacity-50 transition-colors">
                    <Save size={13} /> {adScriptSaving ? '저장 중…' : '저장'}
                  </button>
                  <button onClick={() => setAdScriptEditing(false)}
                    className="px-4 py-2 text-sm font-bold text-zinc-500 dark:text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 transition-colors">
                    취소
                  </button>
                </div>
              </div>
            ) : (
              /* ── 보기 모드 (② 라벨 + ③ 캐릭터명 한글) ── */
              <div className="space-y-2.5">
                <div className="flex items-center gap-2 text-xs">
                  <span className="font-bold text-zinc-400 dark:text-zinc-500">샷</span>
                  <span className="bg-comic-blue/10 text-comic-blue px-1.5 py-0.5 rounded font-bold">{SHOT_LABELS[cut.shot] || cut.shot}</span>
                  <span className="font-bold text-zinc-400 dark:text-zinc-500 ml-2">모델</span>
                  {cut.characters?.map((c, ci) => {
                    const cid = typeof c === 'string' ? c : c.character_id;
                    const planChars = planning?.characters || gateStatus?.planning_draft?.characters || [];
                    const found = planChars.find(pc => pc.ref_key === cid || pc.character_id === cid);
                    const displayName = found?.name || (ci === 0 && planChars[0]?.name) || cid;
                    return <span key={cid} className="text-zinc-600 dark:text-zinc-300 font-bold">{displayName}</span>;
                  })}
                </div>
                <div>
                  <p className="text-[10px] font-bold text-zinc-400 dark:text-zinc-500 mb-0.5">장면</p>
                  <p className="text-sm text-zinc-700 dark:text-zinc-300">{cut.action}</p>
                </div>

                {headcopy && (
                  <div className="bg-zinc-900 dark:bg-zinc-900 text-white rounded-lg px-4 py-3 text-center">
                    <p className="text-[10px] font-bold text-zinc-500 mb-1">헤드카피</p>
                    <p className="text-lg font-black tracking-tight">{headcopy.text}</p>
                    {subcopy && <>
                      <p className="text-[10px] font-bold text-zinc-500 mt-2 mb-0.5">서브카피</p>
                      <p className="text-xs text-zinc-300">{subcopy.text}</p>
                    </>}
                  </div>
                )}

                {/* 카피 디자인 (onecut_ad 전용) */}
                {purpose === 'onecut_ad' && headcopy && !readOnly && (() => {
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
                  const headWords = headcopy.text ? headcopy.text.split(/\s+/).filter(Boolean) : [];
                  const subWords = subcopy?.text ? subcopy.text.split(/\s+/).filter(Boolean) : [];
                  const allWords = [...new Set([...headWords, ...subWords])];
                  const saveCopyDesign = (raw) => {
                    const { from_ref: _fromRef, ...next } = raw; // 사용자가 바꾼 값 = 참고 기본값 아님
                    setCopyDesign(next);
                    api.put(`/projects/${projectId}/episodes/${episodeId}/idea-brief/selection`, {
                      ...(gateStatus?.idea_brief || {}),
                      copy_design: next,
                    }).catch(() => {});
                  };
                  return (
                    <div className="bg-zinc-50 dark:bg-zinc-800/50 rounded-lg px-3 py-3 space-y-2.5">
                      <p className="text-xs font-bold text-zinc-500 dark:text-zinc-400">카피 디자인</p>
                      {/* 글씨체 */}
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
                      {/* 위치 */}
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
                      {/* 강조 단어 (최대 2개) */}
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
                                    showToast('강조는 2개까지 선택할 수 있어요');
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

                {/* 설명 장치 추가 (onecut_ad 전용) */}
                {purpose === 'onecut_ad' && !readOnly && (() => {
                  const DEVICES = [
                    { key: 'zoom_inset', label: '확대 단면', count: 1, ph: ['특징'] },
                    { key: 'icon_badges', label: '아이콘 배지', count: 3, ph: ['특징1', '특징2', '특징3'] },
                    { key: 'before_after', label: '전·후', count: 2, ph: ['사용 전', '사용 후'] },
                    { key: 'steps', label: '단계', count: [3,4], ph: ['1단계', '2단계', '3단계'] },
                    { key: 'size_compare', label: '크기 비교', count: 1, ph: ['대용량'] },
                    { key: 'process', label: '작용 과정', count: [3,4], ph: ['과정1', '과정2', '과정3'] },
                  ];
                  const CIRCLED = ['①', '②', '③', '④'];
                  const needsPrefix = (dev) => ['steps', 'process'].includes(dev);
                  const hasLeadingNum = (s) => /^[\d①②③④⑤.\-)\s]/.test(s);
                  const curDev = DEVICES.find(d => d.key === onecutDevice) || DEVICES[5];
                  const labelCount = Array.isArray(curDev.count) ? (onecutLabels.length >= curDev.count[1] ? curDev.count[1] : Math.max(curDev.count[0], onecutLabels.length)) : curDev.count;
                  // AI 제안 (visual_points[0])에서 프리필
                  const aiVp = (gateStatus?.idea_brief?.ad_brief_result?.visual_points || [])[0];

                  const saveDevice = (on, dev, labels, compare) => {
                    const payload = on ? { device: dev, labels: labels.slice(0, Array.isArray(curDev.count) ? curDev.count[1] : curDev.count), compare: dev === 'size_compare' ? compare : undefined } : null;
                    api.put(`/projects/${projectId}/episodes/${episodeId}/idea-brief/selection`, { onecut_device: payload }).catch(() => {});
                  };

                  const handleToggle = () => {
                    const next = !onecutDeviceOn;
                    setOnecutDeviceOn(next);
                    if (next && onecutLabels.length === 0) {
                      // AI 제안 라벨이 있고, 플레이스홀더("특징N", "과정N" 등)가 아닌 실제 값이면 프리필
                      const aiLabels = (aiVp?.labels || []).filter(l => l && !/^(특징|과정|단계)\d*$/.test(l));
                      if (aiLabels.length > 0) {
                        const dev = aiVp?.device || 'process';
                        setOnecutDevice(dev);
                        setOnecutLabels(aiLabels);
                        setOnecutCompare(aiVp?.compare || '');
                        saveDevice(true, dev, aiLabels, aiVp?.compare || '');
                      } else {
                        // 빈 라벨 — 사용자에게 안내
                        const d = DEVICES.find(x => x.key === onecutDevice) || DEVICES[5];
                        const cnt = Array.isArray(d.count) ? d.count[0] : d.count;
                        const emptyLabels = Array(cnt).fill('');
                        setOnecutLabels(emptyLabels);
                        saveDevice(true, onecutDevice, emptyLabels, onecutCompare);
                        showToast('라벨을 적어주세요');
                      }
                    } else {
                      saveDevice(next, onecutDevice, onecutLabels, onecutCompare);
                    }
                  };

                  const handleDeviceChange = (key) => {
                    const d = DEVICES.find(x => x.key === key);
                    setOnecutDevice(key);
                    const cnt = Array.isArray(d.count) ? d.count[0] : d.count;
                    // 기존 값 개수만큼 유지, 부족하면 빈 문자열로 채움 (플레이스홀더 금지)
                    const kept = onecutLabels.slice(0, cnt).map(l => /^(특징|과정|단계)\d*$/.test(l) ? '' : l);
                    const newLabels = kept.length >= cnt ? kept : [...kept, ...Array(cnt - kept.length).fill('')];
                    setOnecutLabels(newLabels);
                    setOnecutCompare('');
                    saveDevice(true, key, newLabels, '');
                  };

                  const handleLabelChange = (i, v) => {
                    const n = [...onecutLabels]; n[i] = v.slice(0, 8); setOnecutLabels(n);
                    saveDevice(true, onecutDevice, n, onecutCompare);
                  };

                  const handleAddLabel = () => {
                    if (!Array.isArray(curDev.count) || onecutLabels.length >= curDev.count[1]) return;
                    const n = [...onecutLabels, '']; setOnecutLabels(n);
                    saveDevice(true, onecutDevice, n, onecutCompare);
                  };

                  const handleRemoveLabel = () => {
                    const minC = Array.isArray(curDev.count) ? curDev.count[0] : curDev.count;
                    if (onecutLabels.length <= minC) return;
                    const n = onecutLabels.slice(0, -1); setOnecutLabels(n);
                    saveDevice(true, onecutDevice, n, onecutCompare);
                  };

                  return (
                    <div className="bg-purple-50/50 dark:bg-purple-900/10 rounded-lg px-3 py-3 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <p className="text-xs font-bold text-purple-600 dark:text-purple-400">설명 장치 추가 (선택)</p>
                        <button onClick={handleToggle}
                          className={`relative w-10 h-5 rounded-full transition-colors ${onecutDeviceOn ? 'bg-purple-500' : 'bg-zinc-300 dark:bg-zinc-600'}`}>
                          <span className={`absolute top-0.5 w-4 h-4 bg-white rounded-full shadow transition-transform ${onecutDeviceOn ? 'left-5.5 translate-x-0' : 'left-0.5'}`}
                            style={{ left: onecutDeviceOn ? '22px' : '2px' }} />
                        </button>
                      </div>
                      {onecutDeviceOn && <>
                        <p className="text-[10px] text-zinc-400 dark:text-zinc-500">캐릭터가 제품 특징을 그림 안에서 설명해요 · 패킷 동일</p>
                        {/* 장치 칩 */}
                        <div className="flex flex-wrap gap-1.5">
                          {DEVICES.map(d => (
                            <button key={d.key} onClick={() => handleDeviceChange(d.key)}
                              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition-colors ${
                                onecutDevice === d.key ? 'bg-purple-500 text-white' : 'bg-white dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 hover:bg-purple-100 dark:hover:bg-purple-900/20'
                              }`}>{d.label}</button>
                          ))}
                        </div>
                        {/* 라벨 입력 */}
                        <div className="space-y-1.5">
                          {onecutLabels.slice(0, labelCount).map((lbl, li) => (
                            <div key={li} className="flex items-center gap-1.5">
                              {needsPrefix(onecutDevice) && (
                                <span className="text-xs font-bold text-purple-400 w-4 text-center shrink-0">
                                  {hasLeadingNum(lbl) ? '' : CIRCLED[li] || ''}
                                </span>
                              )}
                              <input value={lbl}
                                onChange={e => handleLabelChange(li, e.target.value)}
                                className="flex-1 px-2.5 py-1.5 text-xs rounded-lg border border-purple-300 dark:border-purple-700 bg-white dark:bg-zinc-800 text-ink-black dark:text-white placeholder-zinc-400 focus:outline-none focus:border-purple-500"
                                placeholder={curDev.ph[li] || `라벨 ${li + 1}`} maxLength={8} />
                            </div>
                          ))}
                          {Array.isArray(curDev.count) && (
                            <div className="flex gap-2">
                              {onecutLabels.length < curDev.count[1] && (
                                <button onClick={handleAddLabel} className="text-[10px] font-bold text-purple-500 hover:text-purple-600">+ 라벨 추가</button>
                              )}
                              {onecutLabels.length > curDev.count[0] && (
                                <button onClick={handleRemoveLabel} className="text-[10px] font-bold text-zinc-400 hover:text-zinc-600">− 라벨 삭제</button>
                              )}
                            </div>
                          )}
                        </div>
                        {onecutDevice === 'size_compare' && (
                          <input value={onecutCompare} onChange={e => { setOnecutCompare(e.target.value); saveDevice(true, onecutDevice, onecutLabels, e.target.value); }}
                            className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-purple-300 dark:border-purple-700 bg-white dark:bg-zinc-800 text-ink-black dark:text-white placeholder-zinc-400 focus:outline-none focus:border-purple-500"
                            placeholder="비교 대상 (예: 300g)" maxLength={20} />
                        )}
                      </>}
                    </div>
                  );
                })()}

                {speeches.length > 0 ? speeches.map((d, i) => {
                  const planChars = planning?.characters || gateStatus?.planning_draft?.characters || [];
                  const speakerName = d.speaker && planChars.find(pc => pc.ref_key === d.speaker)?.name || d.speaker;
                  return (
                    <p key={i} className="text-sm italic text-zinc-600 dark:text-zinc-400">
                      <span className="not-italic text-[10px] font-bold bg-zinc-100 dark:bg-zinc-800 text-zinc-500 px-1 py-0.5 rounded mr-1">말풍선</span>
                      {speakerName ? `${speakerName}: ` : ''}{d.text}
                    </p>
                  );
                }) : (
                  <p className="text-xs text-zinc-400 dark:text-zinc-500">말풍선: 없음</p>
                )}
              </div>
            )}

            {/* 승인 버튼 */}
            {!readOnly && !adScriptEditing && (
              <button onClick={approveAdScript} disabled={adScriptApproving}
                className="neon-btn w-full flex items-center justify-center gap-1.5 px-5 py-2.5 text-sm font-bold rounded-full disabled:opacity-50">
                <Check size={14} /> {adScriptApproving ? '승인 중…' : '승인하고 준비 단계로 →'}
              </button>
            )}
          </div>
        )}
      </div>
    );
  }

  // ── 편집 모드 (story) ──
  return (
    <div className="space-y-4">

      {/* 아이디어 정리 카드 */}
      <div className="glass-card !border-comic-orange/30 dark:!border-comic-orange/20 p-5">
        <h2 className="text-base font-bold font-serif text-ink-black dark:text-white flex items-center gap-2 mb-3">
          <Sparkles size={18} className="text-comic-orange" />
          아이디어 정리
        </h2>

        {/* 삭제한 캐릭터가 이야기에 남아 있음 → 재정리 안내 */}
        {staleRemovedNames.length > 0 && !briefLoading && (
          <div className="mb-3 flex items-start gap-2 px-3 py-2 rounded-xl border-2 border-yellow-300 bg-yellow-50 text-yellow-800 dark:border-yellow-500/40 dark:bg-yellow-500/10 dark:text-yellow-200 text-xs font-bold">
            <span>⚠</span>
            <span>
              삭제한 {staleRemovedNames.join(', ')}{subjectJosa(staleRemovedNames[staleRemovedNames.length - 1])} 이야기에 아직 나와요 — 이야기를 다시 정리해 주세요
            </span>
          </div>
        )}

        {/* 원문 접이식 */}
        {ideaBrief?.raw && (
          <div className="mb-3">
            <button
              onClick={() => setRawExpanded(!rawExpanded)}
              className="flex items-center gap-1 text-xs font-bold text-gray-500 dark:text-gray-400 hover:text-comic-orange transition-colors"
            >
              {rawExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
              원문 보기
            </button>
            {rawExpanded && (
              <div className="mt-2">
                <textarea
                  value={rawEdit}
                  onChange={(e) => setRawEdit(e.target.value)}
                  className="w-full px-3 py-2 border-2 border-border dark:border-zinc-700 bg-transparent rounded-xl text-sm font-bold text-gray-700 dark:text-gray-300 focus:outline-none focus:border-comic-orange resize-none"
                  rows={3}
                />
                <button
                  onClick={() => triggerIdeaBrief(rawEdit.trim())}
                  disabled={briefLoading || !rawEdit.trim()}
                  className="mt-1 flex items-center gap-1 px-3 py-1.5 text-xs font-bold text-comic-orange hover:bg-comic-orange/10 border border-comic-orange/30 rounded-full transition-all disabled:opacity-50"
                >
                  <RefreshCw size={12} className={briefLoading ? 'animate-spin' : ''} /> 다시 정리
                </button>
              </div>
            )}
          </div>
        )}

        {/* 로딩 */}
        {briefLoading && (
          <div className="flex items-center gap-2 py-6 justify-center text-comic-orange">
            <RefreshCw size={16} className="animate-spin" />
            <span className="text-sm font-bold">이야기를 정리하고 있어요</span>
          </div>
        )}

        {/* idea_brief 내용 5칸 */}
        {ideaBrief?.summary && !briefLoading && (
          <div className="space-y-3">
            {/* 저장 상태 */}
            {briefSaveStatus && (
              <div className="flex justify-end">
                {briefSaveStatus === 'dirty' && (
                  <button onClick={saveBriefAll} className="px-2.5 py-0.5 text-[10px] font-bold text-white bg-comic-blue rounded-full hover:bg-blue-600 transition-colors">저장</button>
                )}
                {briefSaveStatus === 'saving' && <span className="text-[10px] text-blue-500 font-bold">저장 중…</span>}
                {briefSaveStatus === 'saved' && <span className="text-[10px] text-emerald-600 font-bold">저장됨 ✓</span>}
                {briefSaveStatus === 'error' && (
                  <button onClick={saveBriefAll} className="px-2.5 py-0.5 text-[10px] font-bold text-white bg-red-500 rounded-full hover:bg-red-600 transition-colors">저장 실패 — 다시</button>
                )}
              </div>
            )}
            {/* 한 줄 소개 */}
            <div>
              <label className="block text-xs font-bold text-gray-500 dark:text-gray-400 mb-1">한 줄 소개</label>
              <input
                type="text"
                value={ideaBrief.summary}
                onChange={(e) => updateBriefField('summary', e.target.value)}
                onBlur={() => saveBriefField('summary', ideaBrief.summary)}
                className="w-full px-3 py-2 border-2 border-border dark:border-zinc-700 bg-transparent rounded-xl text-sm font-bold text-ink-black dark:text-white focus:outline-none focus:border-comic-orange"
              />
            </div>

            {/* 등장 캐릭터 */}
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-bold text-gray-500 dark:text-gray-400">등장 캐릭터</label>
                <button
                  onClick={addBriefCharacter}
                  className="text-xs font-bold text-comic-orange hover:underline flex items-center gap-0.5"
                >
                  <Plus size={12} /> 추가
                </button>
              </div>
              {ideaBrief.characters?.map((c, i) => (
                <div key={i} className="flex items-center gap-2 mb-1.5">
                  <input
                    value={c.name}
                    onChange={(e) => updateBriefCharacter(i, 'name', e.target.value)}
                    onBlur={() => { saveBriefField('characters', ideaBrief.characters); unmarkCharacterRemoved(c.name); }}
                    placeholder="이름"
                    className="w-24 min-w-0 px-2 py-1.5 border-2 border-border dark:border-zinc-700 bg-transparent rounded-lg text-sm font-bold text-ink-black dark:text-white focus:outline-none focus:border-comic-orange"
                  />
                  <input
                    value={c.description || ''}
                    onChange={(e) => updateBriefCharacter(i, 'description', e.target.value)}
                    onBlur={() => saveBriefField('characters', ideaBrief.characters)}
                    placeholder="특징"
                    className="flex-1 min-w-0 px-2 py-1.5 border-2 border-border dark:border-zinc-700 bg-transparent rounded-lg text-sm font-bold text-ink-black dark:text-white focus:outline-none focus:border-comic-orange"
                  />
                  <button
                    onClick={() => { removeBriefCharacter(i); saveBriefField('characters', ideaBrief.characters.filter((_, j) => j !== i)); markCharacterRemoved(c.name); }}
                    className="p-1 text-gray-300 hover:text-red-500 dark:text-zinc-600 dark:hover:text-red-400 transition-colors"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </div>

            {/* 이야기 기승전결 + 단락 바꾸기 */}
            <div>
              <label className="block text-xs font-bold text-gray-500 dark:text-gray-400 mb-1">이야기</label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {SYNOPSIS_LABELS.map(([key, label]) => (
                  <div key={key}>
                    <div className="flex items-center justify-between mb-0.5">
                      <span className="text-[11px] font-bold text-gray-400 dark:text-zinc-500">{label}</span>
                      <div className="flex items-center gap-1.5">
                        {sectionPrev[key] && !sectionLoading && (
                          <button
                            onClick={() => handleSectionUndo(key)}
                            className="text-[10px] font-bold text-comic-blue hover:underline"
                          >↶ 되돌리기</button>
                        )}
                        <button
                          onClick={() => { setOpenSection(openSection === key ? null : key); setShowCustomInput(null); setCustomDirection(''); }}
                          disabled={sectionLoading === key}
                          className="text-[10px] font-bold text-purple-500 dark:text-purple-400 hover:text-purple-700 dark:hover:text-purple-300 transition-colors disabled:opacity-50"
                        >✨ 다시 쓰기</button>
                      </div>
                    </div>
                    <textarea
                      value={ideaBrief.story?.[key] || ''}
                      onChange={(e) => updateBriefStory(key, e.target.value)}
                      onBlur={() => saveBriefField('story', ideaBrief.story)}
                      disabled={sectionLoading === key}
                      className={`w-full px-2 py-1.5 border-2 bg-transparent rounded-lg text-sm font-bold text-gray-700 dark:text-gray-300 focus:outline-none focus:border-comic-orange resize-none transition-colors ${
                        sectionHighlight === key
                          ? 'border-purple-400 dark:border-purple-500 bg-purple-50/50 dark:bg-purple-500/10'
                          : 'border-border dark:border-zinc-700'
                      } ${sectionLoading === key ? 'opacity-50' : ''}`}
                      rows={2}
                    />
                    {sectionLoading === key && (
                      <div className="flex items-center gap-1 mt-0.5 text-purple-500">
                        <RefreshCw size={10} className="animate-spin" />
                        <span className="text-[10px] font-bold">바꾸는 중…</span>
                      </div>
                    )}
                    {/* 칩 줄 */}
                    {openSection === key && !sectionLoading && (
                      <div className="mt-1.5 space-y-1.5">
                        <div className="text-[11px] font-medium text-gray-500 dark:text-zinc-400">
                          어떻게 다시 쓸까요?
                        </div>
                        <div className="flex flex-wrap gap-1.5 items-center">
                          {(SECTION_CHIPS[key] || []).map(chip => (
                            <button
                              key={chip.key}
                              onClick={() => handleSectionRewrite(key, chip.key)}
                              className="inline-flex items-center justify-center h-8 px-2.5 text-[11px] font-bold rounded-full border border-purple-300 dark:border-purple-600 text-purple-600 dark:text-purple-300 hover:bg-purple-500 hover:text-white dark:hover:bg-purple-600 transition-all whitespace-nowrap"
                            >{chip.label}</button>
                          ))}
                          {showCustomInput !== key ? (
                            <button
                              onClick={() => setShowCustomInput(key)}
                              className="inline-flex items-center justify-center h-8 px-2.5 text-[11px] font-bold rounded-full border border-dashed border-gray-300 dark:border-zinc-600 text-gray-500 dark:text-zinc-400 hover:border-purple-400 hover:text-purple-500 transition-all whitespace-nowrap"
                            >직접 입력…</button>
                          ) : (
                            <div className="flex items-center gap-1.5 min-w-0 w-full sm:w-auto">
                              <input
                                type="text"
                                value={customDirection}
                                onChange={(e) => setCustomDirection(e.target.value)}
                                onKeyDown={(e) => e.key === 'Enter' && customDirection.trim() && handleSectionRewrite(key, customDirection.trim())}
                                placeholder="예: 엄마가 먼저 안아주게"
                                autoFocus
                                className="flex-1 sm:w-44 min-w-0 h-8 px-2.5 text-[11px] font-bold border border-purple-300 dark:border-purple-600 bg-transparent rounded-full text-ink-black dark:text-white focus:outline-none focus:border-purple-500 placeholder-gray-400"
                              />
                              <button
                                onClick={() => customDirection.trim() && handleSectionRewrite(key, customDirection.trim())}
                                disabled={!customDirection.trim()}
                                className="inline-flex items-center justify-center h-8 px-3 text-[11px] font-bold text-white bg-purple-500 rounded-full hover:bg-purple-600 transition-colors disabled:opacity-50 whitespace-nowrap"
                              >적용</button>
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* 톤 */}
            <div>
              <label className="block text-xs font-bold text-gray-500 dark:text-gray-400 mb-1">톤</label>
              <input
                type="text"
                value={ideaBrief.tone || ''}
                onChange={(e) => updateBriefField('tone', e.target.value)}
                onBlur={() => saveBriefField('tone', ideaBrief.tone)}
                className="w-full px-3 py-2 border-2 border-border dark:border-zinc-700 bg-transparent rounded-xl text-sm font-bold text-ink-black dark:text-white focus:outline-none focus:border-comic-orange"
              />
            </div>

            {/* "이렇게 바꿔줘" 재정리 */}
            <div className="flex items-center gap-2 pt-1">
              <input
                type="text"
                value={reviseHint}
                onChange={(e) => setReviseHint(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleRevise()}
                placeholder="이렇게 바꿔줘 (예: 결말을 해피엔딩으로)"
                className="flex-1 px-3 py-2 border-2 border-border dark:border-zinc-700 bg-transparent rounded-full text-sm font-bold text-ink-black dark:text-white focus:outline-none focus:border-comic-orange placeholder-gray-400"
              />
              <button
                onClick={handleRevise}
                disabled={revising || !reviseHint.trim()}
                className="flex items-center gap-1 px-4 py-2 text-xs font-bold text-white bg-comic-orange rounded-full hover:-translate-y-0.5 transition-all shadow-sm disabled:opacity-50"
              >
                {revising ? <RefreshCw size={12} className="animate-spin" /> : <Send size={12} />}
                {revising ? '정리 중...' : '다시 정리'}
              </button>
            </div>
          </div>
        )}

        {/* idea_brief가 아직 없고 raw도 없을 때 (기존 에피소드 호환) */}
        {!ideaBrief?.raw && !briefLoading && (
          <p className="text-sm text-gray-400 dark:text-zinc-500 py-2">
            아이디어 정리 없이 만들어진 작품입니다. 아래에서 직접 기획을 생성하세요.
          </p>
        )}
      </div>

      {/* 기존 게이트1 설정 (장르/분위기/등장인물/기획 생성) */}
      <div className="glass-card p-6">
        <h2 className="text-lg font-bold font-serif text-ink-black dark:text-white flex items-center gap-2 mb-4">
          <Lightbulb size={20} className="text-amber-500" />
          STEP 1 — 기획
        </h2>

        <div className="space-y-5">
          {/* 3축 선택 */}
          <div className="space-y-3">
            {/* 장르 */}
            <div>
              <label className="block text-xs font-bold text-gray-500 dark:text-gray-400 mb-1.5">장르 <span className="font-normal text-gray-400">(선택)</span></label>
              <div className="flex flex-wrap gap-1.5">
                {GENRE_OPTIONS.map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => toggleOption(genre, setGenre, opt.key, setGenreTouched, 'genre')}
                    className={`px-3 py-1.5 text-xs font-bold rounded-full border-2 transition-all ${
                      genre === opt.key
                        ? 'border-comic-orange bg-comic-orange text-white'
                        : 'border-border dark:border-zinc-700 text-gray-600 dark:text-gray-400 hover:border-comic-orange/50'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* 분위기 */}
            <div>
              <label className="block text-xs font-bold text-gray-500 dark:text-gray-400 mb-1.5">분위기 <span className="font-normal text-gray-400">(선택)</span></label>
              <div className="flex flex-wrap gap-1.5">
                {MOOD_OPTIONS.map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => toggleOption(mood, setMood, opt.key, setMoodTouched, 'mood')}
                    className={`px-3 py-1.5 text-xs font-bold rounded-full border-2 transition-all ${
                      mood === opt.key
                        ? 'border-comic-blue bg-comic-blue text-white'
                        : 'border-border dark:border-zinc-700 text-gray-600 dark:text-gray-400 hover:border-comic-blue/50'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* 이야기 전개 칩 제거 — 단락 바꾸기(SECTION_CHIPS)로 대체 (2026-10-15) */}
            {/* 저장 상태 — 3축 영역 오른쪽 끝 */}
            {draftSaveStatus && draftSaveSource === 'axis' && (
              <div className="flex justify-end mt-1">
                <span className={`text-xs font-bold ${
                  draftSaveStatus === 'saving' ? 'text-blue-500 dark:text-blue-400' :
                  draftSaveStatus === 'saved' ? 'text-emerald-600 dark:text-emerald-400' :
                  'text-red-500 dark:text-red-400'
                }`}>
                  {draftSaveStatus === 'saving' && '저장 중…'}
                  {draftSaveStatus === 'saved' && '저장됨 ✓'}
                  {draftSaveStatus === 'error' && '저장 실패'}
                </span>
              </div>
            )}
          </div>

          {/* 등장인물 섹션 */}
          <div>
            <div className="flex items-center justify-between mb-2 flex-wrap gap-1">
              <label className="block text-sm font-bold text-gray-700 dark:text-gray-300">
                등장인물 <span className="text-gray-400 font-normal">(선택)</span>
              </label>
              <div className="flex gap-2">
                <button
                  onClick={handleSuggestCharacters}
                  disabled={suggesting || !(ideaBrief?.raw || '').trim()}
                  className="flex items-center gap-1 px-3 py-1.5 text-xs font-bold text-comic-blue hover:text-white border-2 border-comic-blue/30 hover:bg-comic-blue rounded-full transition-all disabled:opacity-50"
                >
                  {suggesting ? (
                    <><RefreshCw size={12} className="animate-spin" /> 생성 중...</>
                  ) : (
                    <><Sparkles size={12} /> 자동 생성</>
                  )}
                </button>
                <button
                  onClick={addCharacter}
                  className="flex items-center gap-1 px-3 py-1.5 text-xs font-bold text-gray-500 dark:text-gray-400 hover:text-comic-orange border-2 border-border dark:border-zinc-700 hover:border-comic-orange rounded-full transition-all"
                >
                  <UserPlus size={12} /> 직접 추가
                </button>
              </div>
            </div>

            {characters.length > 0 ? (
              <div className="space-y-2">
                {characters.map((c, i) => (
                  <div
                    key={i}
                    className="p-3 border-2 border-border dark:border-zinc-700 rounded-xl bg-gray-50 dark:bg-zinc-800/50"
                  >
                    {/* PC: 한 줄 / 모바일: 2줄 */}
                    <div className="flex items-center gap-2">
                      <input
                        value={c.name}
                        onChange={(e) => updateCharacter(i, 'name', e.target.value)}
                        onBlur={() => unmarkCharacterRemoved(c.name)}
                        placeholder="이름"
                        className="w-28 sm:w-24 min-w-0 px-3 py-1.5 border-2 border-border dark:border-zinc-600 bg-white dark:bg-zinc-800 rounded-lg text-sm font-bold text-ink-black dark:text-white focus:outline-none focus:border-comic-orange"
                      />
                      {/* PC에서만 설명 인라인 표시 */}
                      <input
                        value={c.description || ''}
                        onChange={(e) => updateCharacter(i, 'description', e.target.value)}
                        placeholder="추가설명 (예: 포메라니안, 안경 쓴 회사원)"
                        className="hidden sm:block flex-1 min-w-0 px-3 py-1.5 border-2 border-border dark:border-zinc-600 bg-white dark:bg-zinc-800 rounded-lg text-sm font-bold text-ink-black dark:text-white focus:outline-none focus:border-comic-orange"
                      />
                      <select
                        value={c.gender || '남'}
                        onChange={(e) => updateCharacter(i, 'gender', e.target.value)}
                        className="px-3 py-1.5 border-2 border-border dark:border-zinc-600 bg-white dark:bg-zinc-800 rounded-lg text-sm font-bold text-ink-black dark:text-white focus:outline-none focus:border-comic-orange"
                      >
                        <option value="남">남</option>
                        <option value="여">여</option>
                        <option value="기타">기타</option>
                      </select>
                      <input
                        type="number"
                        value={c.age || ''}
                        onChange={(e) => updateCharacter(i, 'age', e.target.value)}
                        placeholder="나이"
                        className="w-20 px-3 py-1.5 border-2 border-border dark:border-zinc-600 bg-white dark:bg-zinc-800 rounded-lg text-sm font-bold text-ink-black dark:text-white focus:outline-none focus:border-comic-orange"
                      />
                      <button
                        onClick={() => removeCharacter(i)}
                        className="p-1.5 text-gray-300 hover:text-red-500 dark:text-zinc-600 dark:hover:text-red-400 transition-colors shrink-0"
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                    {/* 모바일: 설명 2줄째 */}
                    <textarea
                      value={c.description || ''}
                      onChange={(e) => updateCharacter(i, 'description', e.target.value)}
                      placeholder="추가설명 (예: 포메라니안, 안경 쓴 회사원)"
                      rows={2}
                      className="sm:hidden w-full mt-2 px-3 py-1.5 border-2 border-border dark:border-zinc-600 bg-white dark:bg-zinc-800 rounded-lg text-sm font-bold text-ink-black dark:text-white focus:outline-none focus:border-comic-orange resize-none"
                    />
                  </div>
                ))}
                {/* 저장 상태 — 캐릭터 카드 아래 우측 */}
                {draftSaveStatus && draftSaveSource === 'chars' && (
                  <div className="flex justify-end">
                    <span className={`text-xs font-bold ${
                      draftSaveStatus === 'saving' ? 'text-blue-500 dark:text-blue-400' :
                      draftSaveStatus === 'saved' ? 'text-emerald-600 dark:text-emerald-400' :
                      'text-red-500 dark:text-red-400'
                    }`}>
                      {draftSaveStatus === 'saving' && '저장 중…'}
                      {draftSaveStatus === 'saved' && '저장됨 ✓'}
                      {draftSaveStatus === 'error' && '저장 실패'}
                    </span>
                  </div>
                )}
              </div>
            ) : (
              <div className="text-center py-4 border-2 border-dashed border-border dark:border-zinc-700 rounded-xl">
                <p className="text-sm text-gray-400 dark:text-zinc-500">
                  등장인물을 추가하면 더 정확한 기획이 생성됩니다
                </p>
              </div>
            )}
          </div>

          {/* 기획 생성 버튼 */}
          <button
            onClick={handleGenerate}
            disabled={generating || (!(ideaBrief?.raw || '').trim() && !(ideaBrief?.story?.ki || '').trim())}
            className={`flex items-center gap-1.5 px-5 py-2.5 rounded-full text-sm font-bold hover:-translate-y-0.5 transition-all shadow-sm disabled:opacity-50 ${
              inputsChanged && !generating
                ? 'bg-orange-500 text-white hover:bg-orange-600'
                : 'bg-ink-black text-white dark:bg-white dark:text-ink-black hover:bg-comic-blue dark:hover:bg-comic-orange'
            }`}
          >
            {generating
              ? <><RefreshCw size={14} className="animate-spin" /> 생성 중...</>
              : inputsChanged
                ? '기획 다시 생성 — 아이디어가 바뀌었어요'
                : '기획 생성'
            }
          </button>
        </div>

        {error && (
          <div className="flex items-center gap-2 mt-3">
            <p className="text-red-500 dark:text-red-400 text-sm font-bold">{error}</p>
            <button
              onClick={() => triggerIdeaBrief()}
              disabled={briefLoading}
              className="flex items-center gap-1 px-3 py-1 text-xs font-bold text-white bg-red-500 hover:bg-red-600 rounded-full transition-colors disabled:opacity-50"
            >
              <RefreshCw size={10} /> 다시 정리
            </button>
          </div>
        )}
      </div>

      {planning && (() => {
        const synParts = getSynopsisParts(planning);
        return (
        <div className="glass-card p-6 space-y-4">
          {inputsChanged && !generating && (
            <div className="flex items-start gap-2 px-3 py-2 rounded-xl border-2 border-yellow-300 bg-yellow-50 text-yellow-800 dark:border-yellow-500/40 dark:bg-yellow-500/10 dark:text-yellow-200 text-xs font-bold">
              <span>⚠</span>
              <span>아이디어가 바뀌었어요 — [기획 생성]을 다시 하면 반영돼요</span>
            </div>
          )}
          <div className="flex items-start justify-between gap-2">
            {editing ? (
              <input
                value={editData.title}
                onChange={(e) => setEditData({ ...editData, title: e.target.value })}
                className="text-lg font-bold font-serif text-ink-black dark:text-white bg-transparent border-b-2 border-comic-orange focus:outline-none w-full"
              />
            ) : (
              <div className="min-w-0 flex-1">
                <h3 className="font-bold font-serif text-ink-black dark:text-white break-words">{planning.title}</h3>
                {planning.suggested_title && planning.suggested_title !== planning.title && (
                  <div className="flex items-center gap-2 mt-1">
                    <span className="text-xs text-gray-400 dark:text-zinc-500">AI 추천:</span>
                    <span className="text-xs font-bold text-gray-500 dark:text-gray-400">{planning.suggested_title}</span>
                    <button
                      onClick={async () => {
                        try {
                          await api.put(`/projects/${projectId}/episodes/${episodeId}/planning`, {
                            title: planning.suggested_title,
                            planning: { ...planning, title: planning.suggested_title },
                          });
                          setPlanning({ ...planning, title: planning.suggested_title, suggested_title: undefined });
                        } catch {}
                      }}
                      className="text-xs font-bold text-comic-blue hover:underline"
                    >
                      적용
                    </button>
                  </div>
                )}
              </div>
            )}
            {!editing && (
              <button
                onClick={() => { setEditing(true); setEditData({ title: planning.title, logline: planning.logline, synopsis: planning.synopsis, synopsis_parts: planning.synopsis_parts || null, characters: planning.characters ? planning.characters.map(c => ({ ...c })) : [] }); }}
                className="flex items-center gap-1 px-3 py-1.5 text-xs font-bold text-gray-500 dark:text-gray-400 hover:text-comic-orange border-2 border-border dark:border-zinc-700 rounded-full transition-all shrink-0"
              >
                <Pencil size={12} /> 수정
              </button>
            )}
          </div>

          <div>
            <span className="text-xs font-bold text-gray-500 dark:text-gray-400 uppercase">한 줄 소개</span>
            {editing ? (
              <textarea
                value={editData.logline}
                onChange={(e) => setEditData({ ...editData, logline: e.target.value })}
                className="w-full mt-1 px-3 py-2 border-2 border-border dark:border-zinc-700 bg-transparent rounded-xl text-sm font-bold text-gray-700 dark:text-gray-300 focus:outline-none focus:border-comic-orange resize-none"
                rows={2}
              />
            ) : (
              <p className="text-sm font-bold text-gray-700 dark:text-gray-300 mt-1">{planning.logline}</p>
            )}
          </div>

          <div>
            <span className="text-xs font-bold text-gray-500 dark:text-gray-400 uppercase">시놉시스</span>
            {editing ? (
              editData.synopsis_parts ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-1">
                  {SYNOPSIS_LABELS.map(([key, label]) => (
                    <div key={key}>
                      <span className="text-[11px] font-bold text-gray-400 dark:text-zinc-500">{label}</span>
                      <textarea
                        value={editData.synopsis_parts[key] || ''}
                        onChange={(e) => {
                          const newParts = { ...editData.synopsis_parts, [key]: e.target.value };
                          const synText = SYNOPSIS_LABELS.map(([k, l]) => newParts[k] ? `${l}: ${newParts[k]}` : '').filter(Boolean).join('\n');
                          setEditData({ ...editData, synopsis_parts: newParts, synopsis: synText });
                        }}
                        className="w-full px-2 py-1.5 border-2 border-border dark:border-zinc-700 bg-transparent rounded-lg text-sm font-bold text-gray-700 dark:text-gray-300 focus:outline-none focus:border-comic-orange resize-none"
                        rows={2}
                      />
                    </div>
                  ))}
                </div>
              ) : (
                <textarea
                  value={editData.synopsis}
                  onChange={(e) => setEditData({ ...editData, synopsis: e.target.value })}
                  className="w-full mt-1 px-3 py-2 border-2 border-border dark:border-zinc-700 bg-transparent rounded-xl text-sm font-bold text-gray-700 dark:text-gray-300 focus:outline-none focus:border-comic-orange resize-none"
                  rows={6}
                />
              )
            ) : (
              synParts ? (
                <SynopsisParts parts={synParts} />
              ) : (
                <p className="text-sm font-bold text-gray-700 dark:text-gray-300 mt-1 whitespace-pre-wrap">{planning.synopsis}</p>
              )
            )}
          </div>

          {(editing ? editData.characters : planning.characters)?.length > 0 && (
            <div>
              <span className="text-xs font-bold text-gray-500 dark:text-gray-400 uppercase">등장인물</span>
              <div className="mt-1 space-y-2">
                {editing ? editData.characters.map((c, i) => (
                  <div key={i} className="flex gap-2 items-start">
                    <input
                      value={c.name}
                      onChange={(e) => { const chars = [...editData.characters]; chars[i] = { ...chars[i], name: e.target.value }; setEditData({ ...editData, characters: chars }); }}
                      className="w-24 px-2 py-1 border-2 border-border dark:border-zinc-700 bg-transparent rounded-lg text-sm font-bold focus:outline-none focus:border-comic-orange"
                      placeholder="이름"
                    />
                    <input
                      value={c.ref_key}
                      onChange={(e) => { const chars = [...editData.characters]; chars[i] = { ...chars[i], ref_key: e.target.value }; setEditData({ ...editData, characters: chars }); }}
                      className="w-20 px-2 py-1 border-2 border-border dark:border-zinc-700 bg-transparent rounded-lg text-sm font-bold focus:outline-none focus:border-comic-orange"
                      placeholder="ref_key"
                    />
                    <input
                      value={c.description}
                      onChange={(e) => { const chars = [...editData.characters]; chars[i] = { ...chars[i], description: e.target.value }; setEditData({ ...editData, characters: chars }); }}
                      className="flex-1 px-2 py-1 border-2 border-border dark:border-zinc-700 bg-transparent rounded-lg text-sm font-bold focus:outline-none focus:border-comic-orange"
                      placeholder="설명"
                    />
                  </div>
                )) : planning.characters.map((c, i) => (
                  <div key={i} className="text-sm font-bold text-gray-700 dark:text-gray-300">
                    <strong>{c.name}</strong> ({c.ref_key}) — {c.gender && `${c.gender}, `}{c.age && `${c.age}세, `}{c.description}
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="flex gap-2">
            {editing ? (
              <>
                <button
                  onClick={async () => {
                    setSaving(true);
                    try {
                      const saveData = {
                        title: editData.title,
                        logline: editData.logline,
                        synopsis: editData.synopsis,
                        planning: { ...planning, title: editData.title, logline: editData.logline, synopsis: editData.synopsis, synopsis_parts: editData.synopsis_parts, characters: editData.characters },
                      };
                      await api.put(`/projects/${projectId}/episodes/${episodeId}/planning`, saveData);
                      setPlanning({ ...planning, title: editData.title, logline: editData.logline, synopsis: editData.synopsis, synopsis_parts: editData.synopsis_parts, characters: editData.characters });
                      setEditing(false);
                    } catch (err) {
                      setError('수정 저장에 실패했습니다.');
                    } finally {
                      setSaving(false);
                    }
                  }}
                  disabled={saving}
                  className="flex items-center gap-1.5 px-5 py-2.5 bg-comic-blue text-white rounded-full text-sm font-bold hover:-translate-y-0.5 transition-all shadow-sm disabled:opacity-50"
                >
                  <Save size={14} /> {saving ? '저장 중...' : '수정 저장'}
                </button>
                <button
                  onClick={() => setEditing(false)}
                  className="flex items-center gap-1.5 px-5 py-2.5 border-2 border-border dark:border-zinc-700 text-gray-600 dark:text-gray-400 rounded-full text-sm font-bold hover:-translate-y-0.5 transition-all"
                >
                  취소
                </button>
              </>
            ) : (
              <button
                onClick={handleApprove}
                disabled={approving}
                className="flex items-center gap-1.5 px-5 py-2.5 bg-green-600 dark:bg-green-600 text-white rounded-full text-sm font-bold hover:bg-green-700 hover:-translate-y-0.5 transition-all shadow-sm disabled:opacity-50"
              >
                <Check size={14} /> {approving ? '승인 중...' : '승인하고 STEP 2 대본으로 →'}
              </button>
            )}
          </div>
        </div>
        );
      })()}
      {/* 토스트 */}
      {toast && (
        <div className="fixed bottom-20 left-1/2 -translate-x-1/2 z-[70] bg-ink-black dark:bg-white text-white dark:text-ink-black px-5 py-2.5 rounded-full text-sm font-bold shadow-lg animate-slide-up">
          {toast}
        </div>
      )}
    </div>
  );
}
