import { useState, useEffect } from 'react';
import api, { pollJob, safetyNotice } from '../../api/client';
import JobProgress from '../JobProgress';
import InlinePacketConfirm from '../InlinePacketConfirm';
import PhotoConsent from '../PhotoConsent';
import ErrorBoundary from '../ErrorBoundary';
import useGateLoad from '../../hooks/useGateLoad';
import { GateSkeleton, GateLoadError } from '../GateLoadFallback';
import { Users, MapPin, Palette, Check, RefreshCw, X, ChevronDown, ChevronUp, AlertTriangle, Edit3, Plus, Trash2, Sparkles, Link, Unlink, Star, Library, Camera, Package, Upload, Info, Lock } from 'lucide-react';
import { PAGE_FORMATS, FORMAT_KEYS } from '../../utils/pageFormats';

const API_BASE = import.meta.env.VITE_API_URL || '/WEBTOON';

// (102) 그림체 키 → 한글 라벨
import { styleKo } from '../../utils/adBriefLabels';

export default function Gate3Assets({ projectId, episodeId, onRefresh, gateStatus }) {
  const [characters, setCharacters] = useState([]);
  const [locations, setLocations] = useState([]);
  const [styles, setStyles] = useState(null);
  const [presets, setPresets] = useState({ core: [], beta: [] });
  const [job, setJob] = useState(null);
  const [phase, setPhase] = useState(''); // characters | locations
  const [approving, setApproving] = useState(false);
  const [error, setError] = useState('');
  const [lightbox, setLightbox] = useState(null);
  const [showBeta, setShowBeta] = useState(false);
  const [styleChanged, setStyleChanged] = useState(false);
  const [cacheBuster, setCacheBuster] = useState(Date.now());
  // P3: 캐릭터 피커
  const [showPicker, setShowPicker] = useState(false);
  const [pickerTab, setPickerTab] = useState('project'); // 'project' | 'library' | 'preset'
  const [projectChars, setProjectChars] = useState([]);
  const [libraryChars, setLibraryChars] = useState([]);
  const [presetChars, setPresetChars] = useState([]);
  const [pickerLoading, setPickerLoading] = useState(false);
  const [pickerError, setPickerError] = useState('');
  const [toast, setToast] = useState('');
  // 교체 모드: 상한 도달 시 기존 캐릭터 중 누구를 교체할지
  const [replaceState, setReplaceState] = useState(null); // { newCharId, newCharName, existing: [{id,name}] }
  // (98) 그림체 불일치 확인
  const [styleConfirm, setStyleConfirm] = useState(null); // { charId, charName, charStyle, overrideRefKey }

  // 컷 비율
  const aspectRatio = gateStatus?.aspect_ratio || '9:16';
  const aspectRatioLocked = gateStatus?.aspect_ratio_locked ?? true; // 미설정 시 잠금 (기존 에피소드)
  const [arSaving, setArSaving] = useState(false);

  const setAspectRatio = async (ratio) => {
    if (aspectRatioLocked || arSaving) return;
    setArSaving(true);
    try {
      await api.post(`/projects/${projectId}/episodes/${episodeId}/aspect-ratio`, { aspect_ratio: ratio });
      await onRefresh();
    } catch (err) {
      setError(err.response?.data?.detail || err.message);
    } finally {
      setArSaving(false);
    }
  };

  // 페이지 형식
  const pageFormat = gateStatus?.page_format || 'vertical';
  const pageFormatLocked = gateStatus?.page_format_locked ?? true;
  const [pfSaving, setPfSaving] = useState(false);
  const currentFmt = PAGE_FORMATS[pageFormat] || PAGE_FORMATS.vertical;
  const formatForcesRatio = !!currentFmt.cell_ratio; // 2x2·3단은 비율 강제

  const setPageFormat = async (fmt) => {
    if (pageFormatLocked || pfSaving) return;
    setPfSaving(true);
    try {
      await api.post(`/projects/${projectId}/episodes/${episodeId}/page-format`, { page_format: fmt });
      await onRefresh();
    } catch (err) {
      setError(err.response?.data?.detail || err.message);
    } finally {
      setPfSaving(false);
    }
  };

  // 제품 자산 (광고)
  const isAd = gateStatus?.is_ad || false;
  const purpose = gateStatus?.purpose || 'story';
  const isAdPurpose = ['onecut_ad', 'instatoon_ad', 'brand_series'].includes(purpose);

  // 참고 광고 상태
  const [refAds, setRefAds] = useState(gateStatus?.reference_ads || []);
  const [refAdUploading, setRefAdUploading] = useState(false);
  const [refAdModal, setRefAdModal] = useState(false);
  const [products, setProducts] = useState([]);
  const [productName, setProductName] = useState('');
  const [productFeatures, setProductFeatures] = useState('');
  const [showProductForm, setShowProductForm] = useState(false);
  const [uploadingProductPhoto, setUploadingProductPhoto] = useState(null);
  const [generatingSheet, setGeneratingSheet] = useState(null);

  // 제품 추가/편집 모달
  const [productModal, setProductModal] = useState(null); // null | { step: 'upload'|'analyze'|'result', productId, ... }
  const [modalProductPhoto, setModalProductPhoto] = useState(null); // File
  const [modalHoldingPhoto, setModalHoldingPhoto] = useState(null); // File
  const [modalPhotoPreview, setModalPhotoPreview] = useState('');
  const [modalHoldingPreview, setModalHoldingPreview] = useState('');
  const [analyzing, setAnalyzing] = useState(false);
  const [analyzeResult, setAnalyzeResult] = useState(null);
  // 분석 결과 편집 폼
  const [modalForm, setModalForm] = useState({
    name: '', name_ko: '', colors: '', label_text: '', shape: 'bottle', size_hint: 'one_hand', description: '',
  });

  const extractError = (err) => {
    const d = err.response?.data?.detail;
    if (typeof d === 'string') return d;
    if (d?.message) return d.message;
    return err.message || '오류가 발생했습니다';
  };

  const loadProducts = async () => {
    try {
      const { data } = await api.get(`/projects/${projectId}/episodes/${episodeId}/products`);
      setProducts(data);
      // idea_brief.product 미리채움: 제품이 0개이고 idea_brief에 제품 정보가 있으면
      if (data.length === 0 && gateStatus?.idea_brief?.product?.name) {
        const p = gateStatus.idea_brief.product;
        setProductName(p.name || '');
        setProductFeatures(p.features || '');
        setShowProductForm(true);
      }
    } catch { /* ignore */ }
  };

  const createProduct = async () => {
    if (!productName.trim()) return;
    try {
      await api.post(`/projects/${projectId}/episodes/${episodeId}/products`, {
        name: productName.trim(),
        features: productFeatures.trim() || null,
      });
      setProductName('');
      setProductFeatures('');
      setShowProductForm(false);
      await loadProducts();
    } catch (err) {
      setError(extractError(err));
    }
  };

  const deleteProduct = async (productId) => {
    try {
      await api.delete(`/products/${productId}`);
      await loadProducts();
    } catch (err) {
      setError(extractError(err));
    }
  };

  const uploadProductPhoto = async (productId, file) => {
    setUploadingProductPhoto(productId);
    try {
      const form = new FormData();
      form.append('file', file);
      await api.post(`/products/${productId}/photo`, form, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      setCacheBuster(Date.now());
      await loadProducts();
    } catch (err) {
      setError(extractError(err));
    } finally {
      setUploadingProductPhoto(null);
    }
  };

  const generateProductSheet = async (productId) => {
    setGeneratingSheet(productId);
    try {
      await api.post(`/products/${productId}/generate-sheet`);
      setCacheBuster(Date.now());
      await loadProducts();
      window.dispatchEvent(new Event('packets:refresh'));
    } catch (err) {
      const detail = err.response?.data?.detail;
      if (err.response?.status === 402 && detail?.message) {
        // (197) 402 안내는 상단 토스트(api/client → Layout) 하나로
      } else {
        setError(safetyNotice(err) || '생성이 잠시 지연되고 있어요. 다시 시도해 주세요.');
      }
    } finally {
      setGeneratingSheet(null);
    }
  };

  // ── 제품 모달: 열기 ──
  const openProductModal = (existingProduct = null) => {
    setModalProductPhoto(null);
    setModalHoldingPhoto(null);
    setModalPhotoPreview(existingProduct?.photo_url ? imageUrl(existingProduct.photo_url) : '');
    setModalHoldingPreview(existingProduct?.holding_photo_url ? imageUrl(existingProduct.holding_photo_url) : '');
    setAnalyzeResult(null);
    setAnalyzing(false);
    if (existingProduct) {
      setModalForm({
        name: existingProduct.name || '', name_ko: existingProduct.name_ko || '',
        colors: existingProduct.colors || '', label_text: existingProduct.label_text || '',
        shape: existingProduct.shape || 'bottle', size_hint: existingProduct.size_hint || 'one_hand',
        description: existingProduct.description || '',
      });
      setProductModal({ step: existingProduct.photo_url ? 'result' : 'upload', productId: existingProduct.id });
    } else {
      setModalForm({ name: '', name_ko: '', colors: '', label_text: '', shape: 'bottle', size_hint: 'one_hand', description: '' });
      setProductModal({ step: 'upload', productId: null });
    }
  };

  const closeProductModal = () => {
    setProductModal(null);
    setModalProductPhoto(null);
    setModalHoldingPhoto(null);
    setModalPhotoPreview('');
    setModalHoldingPreview('');
    setAnalyzeResult(null);
    setAnalyzing(false);
  };

  // ── 제품 모달: 사진 업로드 + 분석 ──
  const handleModalAnalyze = async () => {
    if (!productModal) return;
    setAnalyzing(true);
    try {
      let pid = productModal.productId;
      // 제품 레코드가 없으면 생성
      if (!pid) {
        const { data } = await api.post(`/projects/${projectId}/episodes/${episodeId}/products`, {
          name: modalForm.name || '제품',
        });
        pid = data.id;
        setProductModal(prev => ({ ...prev, productId: pid }));
      }
      // 사진 업로드
      if (modalProductPhoto) {
        const form = new FormData();
        form.append('file', modalProductPhoto);
        await api.post(`/products/${pid}/photo`, form, { headers: { 'Content-Type': 'multipart/form-data' } });
      }
      // 들고 사진 업로드
      if (modalHoldingPhoto) {
        const form = new FormData();
        form.append('file', modalHoldingPhoto);
        await api.post(`/products/${pid}/holding-photo`, form, { headers: { 'Content-Type': 'multipart/form-data' } });
      }
      // 분석
      const { data: result } = await api.post(`/products/${pid}/analyze`);
      setAnalyzeResult(result);
      setModalForm({
        name: result.name || modalForm.name,
        name_ko: result.name_ko || '',
        colors: result.colors || '',
        label_text: result.label_text || '',
        shape: result.shape || 'bottle',
        size_hint: result.size_hint || 'one_hand',
        description: result.description || '',
      });
      setProductModal(prev => ({ ...prev, step: 'result', sizeRatio: result.size_ratio }));
    } catch (err) {
      setError(extractError(err));
    } finally {
      setAnalyzing(false);
    }
  };

  // ── 제품 모달: 저장 ──
  const handleModalSave = async () => {
    if (!productModal?.productId) return;
    try {
      await api.put(`/products/${productModal.productId}`, {
        name: modalForm.name,
        name_ko: modalForm.name_ko || null,
        description: modalForm.description || null,
        shape: modalForm.shape,
        size_hint: modalForm.size_hint,
        label_text: modalForm.label_text || null,
        size_ratio: productModal.sizeRatio ?? null,
      });
      closeProductModal();
      setCacheBuster(Date.now());
      await loadProducts();
    } catch (err) {
      setError(extractError(err));
    }
  };

  const SHAPE_CHIPS = [
    { key: 'bottle', label: '병' }, { key: 'can', label: '캔' }, { key: 'box', label: '박스' },
    { key: 'tube', label: '튜브' }, { key: 'flat', label: '납작' }, { key: 'pouch', label: '파우치' },
    { key: 'other', label: '기타' },
  ];
  const SIZE_CHIPS = [
    { key: 'palm', label: '손바닥 크기' }, { key: 'one_hand', label: '한 손에 쥐는' },
    { key: 'two_hands', label: '두 손으로 드는' }, { key: 'tabletop', label: '탁자 위에 놓는' }, { key: 'large', label: '사람만 한' },
  ];

  const imageUrl = (path) => {
    if (!path) return '';
    if (path.startsWith('http')) return path;
    return `${API_BASE}${path.startsWith('/') ? '' : '/'}${path}?v=${cacheBuster}`;
  };

  const loadAssets = async () => {
    const [charRes, locRes, styleRes, presetsRes, planningRes] = await Promise.all([
      api.get(`/projects/${projectId}/episodes/${episodeId}/characters`),
      api.get(`/projects/${projectId}/episodes/${episodeId}/locations`),
      api.get(`/projects/${projectId}/episodes/${episodeId}/style`).catch(() => ({ data: null })),
      api.get('/styles/presets').catch(() => ({ data: { core: [], beta: [] } })),
      api.get(`/projects/${projectId}/episodes/${episodeId}/planning`).catch(() => ({ data: null })),
    ]);
    setScriptChars(planningRes.data?.characters || []);

    const charDetails = await Promise.all(
      charRes.data.map((c) => api.get(`/characters/${c.id}`).then((r) => r.data).catch(() => c))
    );
    const locDetails = await Promise.all(
      locRes.data.map((l) => api.get(`/locations/${l.id}`).then((r) => r.data).catch(() => l))
    );

    setCharacters(charDetails);
    setLocations(locDetails);
    setStyles(styleRes.data);
    setPresets(presetsRes.data);
    await loadProducts();
  };

  const { loading: initialLoading, error: loadError, retry: retryLoad } = useGateLoad(loadAssets);

  // ⑧ 분위기→스타일 자동 선택 (광고 purpose, 스타일 미선택 시)
  const MOOD_STYLE_MAP = { premium: 'emotional_romance', webtoon: 'korean_webtoon', humor: 'korean_webtoon', emotional: 'emotional_romance', photo_real: 'semi_realistic', realistic: 'semi_realistic', ai_pick: 'korean_webtoon' };
  useEffect(() => {
    if (!isAdPurpose || initialLoading) return;
    // 스타일이 이미 선택되어 있으면 스킵
    if (styles?.preset_key) return;
    const recommended = gateStatus?.idea_brief?.recommended_style;
    const charType = gateStatus?.idea_brief?.character_suggestion?.type;
    const mood = gateStatus?.idea_brief?.ad_brief_result?.mood || gateStatus?.idea_brief?.mood;
    const mapped = charType === 'mascot' ? 'sd_gag' : (recommended || (mood && MOOD_STYLE_MAP[mood]) || 'korean_webtoon');
    api.put(`/projects/${projectId}/episodes/${episodeId}/style`, { preset_key: mapped })
      .then(({ data }) => setStyles(data))
      .catch((err) => {
        // (160) 저장 실패를 삼키지 않음 — 사용자가 스타일을 직접 고르도록 안내
        console.warn('recommended style apply failed', mapped, err.response?.data?.detail);
        setToast('추천 스타일을 적용하지 못했어요 · 아래에서 직접 골라 주세요');
        setTimeout(() => setToast(''), 4000);
      });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdPurpose, styles?.preset_key, initialLoading]);

  const [skippedInfo, setSkippedInfo] = useState(null);
  const [charGenConfirm, setCharGenConfirm] = useState(null); // (196) { n, at } 인라인 확인
  // 대본(기획) 등장인물 — 시트 생성 대상·실사 추가 선택지
  const [scriptChars, setScriptChars] = useState([]);
  const [showRealPicker, setShowRealPicker] = useState(false);
  const photoRealKeys = new Set(characters.filter((c) => c.is_photo_real).map((c) => c.ref_key));
  const linkedKeys = new Set(
    characters.filter((c) => c.episode_id && c.episode_id !== Number(episodeId)).map((c) => c.ref_key),
  );
  const photoRealCount = characters.filter((c) => c.is_photo_real).length;

  // (196) 자동 생성: window.confirm 대신 누른 버튼 아래 인라인 확인. at = 어느 버튼 아래에 띄울지
  const generateCharacters = (at) => {
    const targets = scriptChars.filter((sc) => !photoRealKeys.has(sc.ref_key) && !linkedKeys.has(sc.ref_key));
    const n = targets.length;
    if (n === 0) {
      setToast(photoRealCount > 0
        ? `만들 캐릭터 시트가 없어요 (사진 캐릭터 ${photoRealCount}명 제외)`
        : '만들 캐릭터 시트가 없어요');
      setTimeout(() => setToast(''), 4000);
      return;
    }
    setCharGenConfirm({ n, at });
  };
  const renderCharGenConfirm = (at) => (charGenConfirm?.at === at ? (
    <InlinePacketConfirm
      testId="chargen-confirm"
      className=""
      message={`${charGenConfirm.n}명 × 2패킷을 사용해요. 계속할까요?`}
      confirmLabel="네, 만들기"
      confirmIcon={<Sparkles size={14} />}
      onCancel={() => setCharGenConfirm(null)}
      onConfirm={() => { setCharGenConfirm(null); runGenerateCharacters(); }}
      disabled={!!job}
    />
  ) : null);

  const runGenerateCharacters = async () => {
    setPhase('characters');
    setError('');
    setSkippedInfo(null);
    try {
      const { data } = await api.post(`/projects/${projectId}/episodes/${episodeId}/characters`);
      setJob({ job_id: data.job_id, status: 'processing', progress: { done: 0, total: 0 } });
      const jobResult = await pollJob(data.job_id, setJob);
      setJob(null);
      setError(safetyNotice(jobResult) || '');
      setStyleChanged(false);
      setCacheBuster(Date.now());
      await loadAssets();
      window.dispatchEvent(new Event('packets:refresh'));
      // 연결 캐릭터 스킵 안내
      const skipped = jobResult?.result?.skipped;
      if (skipped && skipped.length > 0) {
        setSkippedInfo(skipped);
      }
    } catch (err) {
      setJob(null);
      const detail = err.response?.data?.detail;
      if (err.response?.status === 402 && detail?.message) {
        // (197) 402 안내는 상단 토스트(api/client → Layout) 하나로
      } else {
        setError(safetyNotice(err) || '생성이 잠시 지연되고 있어요. 다시 시도해 주세요.');
      }
    }
  };

  const generateLocations = async () => {
    setPhase('locations');
    setError('');
    try {
      const { data } = await api.post(`/projects/${projectId}/episodes/${episodeId}/locations`);
      setJob({ job_id: data.job_id, status: 'processing', progress: { done: 0, total: 0 } });
      const jobResult = await pollJob(data.job_id, setJob);
      setJob(null);
      setError(safetyNotice(jobResult) || '');
      setStyleChanged(false);
      setCacheBuster(Date.now());
      await loadAssets();
      window.dispatchEvent(new Event('packets:refresh'));
    } catch (err) {
      setJob(null);
      const detail = err.response?.data?.detail;
      if (err.response?.status === 402 && detail?.message) {
        // (197) 402 안내는 상단 토스트(api/client → Layout) 하나로
      } else {
        setError(safetyNotice(err) || '생성이 잠시 지연되고 있어요. 다시 시도해 주세요.');
      }
    }
  };

  const selectStyle = async (presetKey) => {
    try {
      const hadAssets = characters.length > 0 || locations.length > 0;
      const wasChanged = styles?.preset_key && styles.preset_key !== presetKey;

      // 스타일 변경 시 연결된 캐릭터 중 다른 스타일이 있으면 경고
      if (wasChanged && characters.length > 0) {
        const mismatchChars = characters.filter(c => c.style && c.style !== presetKey);
        if (mismatchChars.length > 0) {
          const names = mismatchChars.map(c => c.name).join(', ');
          if (!window.confirm(`${names}(은)는 다른 스타일로 만들어진 캐릭터입니다. 스타일을 바꾸면 그림체가 섞일 수 있어요.\n\n스타일을 변경하시겠습니까? (해당 캐릭터를 연결 해제하고 새로 만드는 것을 권장합니다)`)) {
            return;
          }
        }
      }

      const { data } = await api.put(`/projects/${projectId}/episodes/${episodeId}/style`, { preset_key: presetKey });
      setStyles(data);
      if (hadAssets && wasChanged) {
        setStyleChanged(true);
      }
    } catch (err) {
      setError(err.response?.data?.detail || err.message);
    }
  };

  const handleApprove = async () => {
    setApproving(true);
    try {
      await api.post(`/projects/${projectId}/episodes/${episodeId}/assets/approve`);
      await onRefresh();
    } catch (err) {
      setError(err.response?.data?.detail || err.message);
    } finally {
      setApproving(false);
    }
  };

  // ── 캐릭터 캐릭터 편집 ──
  const [editingChar, setEditingChar] = useState(null); // { id, gender, age_group, ... }
  const [savingChar, setSavingChar] = useState(false);
  const [uploadingCharPhoto, setUploadingCharPhoto] = useState(false);
  const [charPhotoExtracted, setCharPhotoExtracted] = useState(false); // 사진 추출 안내 표시
  const [usePhotoReference, setUsePhotoReference] = useState(false);
  const [charPhotoError, setCharPhotoError] = useState(''); // 사진 업로드 에러 (카드 내 표시)
  const [photoReadConsent, setPhotoReadConsent] = useState(false); // (225) 외형 읽기용 동의 — 실사 캐릭터 동의(consent_given)와 별개, 저장 안 함
  const [replaceConsent, setReplaceConsent] = useState(false); // 실사 사진 교체 — 새 사진마다 다시 체크(처음 동의로 갈음 안 함), 서버도 400

  // is_animal은 백엔드가 게이트1 판정 규칙(story/service._is_animal_character)으로 내려줌
  const openCharEditor = (c, overrides = {}) => {
    setReplaceConsent(false);
    setEditingChar({
      id: c.id,
      name: c.name,
      is_animal: c.is_animal ?? false,
      is_photo_real: c.is_photo_real || false,
      consent_given: c.consent_given || false,
      gender: c.gender || '',
      age_group: c.age_group || '',
      hair_style: c.hair_style || '',
      hair_color: c.hair_color || '',
      body_type: c.body_type || '',
      mood: c.mood || '',
      detail_notes: c.detail_notes || '',
      reference_photos: c.reference_photos || [],
      ...overrides,
    });
    setCharPhotoExtracted(false);
    setCharPhotoError('');
    setPhotoReadConsent(false);
    setUsePhotoReference(false);
  };

  // 실사 캐릭터 추가: 대본 인물의 레코드만 만들고(시트 생성 없음, 0패킷) 실사 체크된 편집 폼을 연다
  const addRealCharacter = async (refKey) => {
    setShowRealPicker(false);
    setError('');
    try {
      const { data } = await api.post(`/projects/${projectId}/episodes/${episodeId}/characters/stub`, { ref_key: refKey, is_photo_real: true });
      await loadAssets();
      openCharEditor(data, { is_photo_real: true });
    } catch (err) {
      setError(extractError(err));
    }
  };

  const updateCharField = (field, value) => {
    setEditingChar(prev => ({ ...prev, [field]: value }));
  };

  const uploadCharPhotos = async (charId, files) => {
    setUploadingCharPhoto(true);
    setCharPhotoError('');
    try {
      const formData = new FormData();
      for (const file of files) formData.append('files', file);
      const isAnimal = editingChar?.is_animal ?? false;
      const isPhotoReal = editingChar?.is_photo_real ?? false;
      const consentGiven = isPhotoReal ? (editingChar?.consent_given ?? false) : photoReadConsent;
      const { data } = await api.post(
        `/characters/${charId}/photos?is_animal=${isAnimal}&is_photo_real=${isPhotoReal}&consent_given=${consentGiven}`,
        formData,
        { headers: { 'Content-Type': 'multipart/form-data' } },
      );
      // 추출 결과로 폼 필드 채움
      const ext = data.extracted || {};
      if (ext.description) {
        // 동물: description → detail_notes, appearance_en → appearance_en
        updateCharField('detail_notes', ext.description);
        if (ext.appearance_en) updateCharField('appearance_en', ext.appearance_en);
      } else {
        // 인물: 구조화 필드 채움
        if (ext.gender) updateCharField('gender', ext.gender);
        if (ext.age_group) updateCharField('age_group', ext.age_group);
        if (ext.hair_style) updateCharField('hair_style', ext.hair_style);
        if (ext.hair_color) updateCharField('hair_color', ext.hair_color);
        if (ext.body_type) updateCharField('body_type', ext.body_type);
        if (ext.mood) updateCharField('mood', ext.mood);
        // 한글 외형 요약 → 고정 외형 메모
        if (ext.appearance_ko) updateCharField('detail_notes', ext.appearance_ko);
        else if (ext.extra_notes) updateCharField('detail_notes', ext.extra_notes);
      }
      // appearance_en 갱신 (백엔드에서 조립)
      if (data.appearance_en) updateCharField('appearance_en', data.appearance_en);
      // is_animal 자동 감지 (마스코트·캐릭터)
      if (data.is_animal != null) updateCharField('is_animal', data.is_animal);
      // reference_photos 갱신
      setEditingChar(prev => ({ ...prev, reference_photos: data.reference_photos || [] }));
      setCharPhotoExtracted(true);
      setCacheBuster(Date.now());
    } catch (err) {
      const detail = err.response?.data?.detail;
      if (err.response?.status === 402 && detail?.message) {
        // (197) 402 안내는 상단 토스트(api/client → Layout) 하나로
      } else {
        setCharPhotoError(typeof detail === 'string' ? detail : detail?.message || err.message);
      }
    } finally {
      setUploadingCharPhoto(false);
    }
  };

  const deleteCharPhotos = async (charId) => {
    try {
      await api.delete(`/characters/${charId}/photos`);
      setEditingChar(prev => ({ ...prev, reference_photos: [] }));
      setCharPhotoExtracted(false);
      setUsePhotoReference(false);
    } catch (err) {
      setError(err.response?.data?.detail || err.message);
    }
  };

  const saveCharConditions = async () => {
    if (!editingChar) return;
    setSavingChar(true);
    try {
      await api.put(`/characters/${editingChar.id}`, {
        name: editingChar.name || null,
        gender: editingChar.gender || null,
        age_group: editingChar.age_group || null,
        hair_style: editingChar.hair_style || null,
        hair_color: editingChar.hair_color || null,
        body_type: editingChar.body_type || null,
        mood: editingChar.mood || null,
        detail_notes: editingChar.detail_notes || null,
        is_photo_real: editingChar.is_photo_real || false,
        consent_given: editingChar.consent_given || false,
      });
      setEditingChar(null);
      await loadAssets();
    } catch (err) {
      setError(err.response?.data?.detail || err.message);
    } finally {
      setSavingChar(false);
    }
  };

  const saveAndRegenerate = async (characterId) => {
    if (editingChar) {
      setSavingChar(true);
      try {
        await api.put(`/characters/${editingChar.id}`, {
          name: editingChar.name || null,
          gender: editingChar.gender || null,
          age_group: editingChar.age_group || null,
          hair_style: editingChar.hair_style || null,
          hair_color: editingChar.hair_color || null,
          body_type: editingChar.body_type || null,
          mood: editingChar.mood || null,
          detail_notes: editingChar.detail_notes || null,
          is_photo_real: editingChar.is_photo_real || false,
          consent_given: editingChar.consent_given || false,
        });
      } catch (err) {
        setError(err.response?.data?.detail || err.message);
        setSavingChar(false);
        return;
      }
      setSavingChar(false);
      setEditingChar(null);
    }
    // 재생성 경고: 연결된 에피소드 2개 이상이면 확인
    try {
      const { data: linkInfo } = await api.get(`/characters/${characterId}/link-info`);
      if (linkInfo.episode_count >= 2) {
        if (!window.confirm(`${linkInfo.episode_count}개 작품에서 사용 중입니다. 새 이미지는 이후 생성부터 적용되며, 이미 만든 컷 이미지는 바뀌지 않습니다. 재생성하시겠습니까?`)) return;
      }
    } catch {}
    setPhase('characters');
    setError('');
    try {
      const { data } = await api.post(`/characters/${characterId}/regenerate`, {
        use_photo_reference: usePhotoReference,
      });
      setJob({ job_id: data.job_id, status: 'processing', progress: { done: 0, total: 1 } });
      await pollJob(data.job_id, setJob);
      setJob(null);
      setCacheBuster(Date.now());
      await loadAssets();
      window.dispatchEvent(new Event('packets:refresh'));
    } catch (err) {
      setJob(null);
      const detail = err.response?.data?.detail;
      if (err.response?.status === 402 && detail?.message) {
        // (197) 402 안내는 상단 토스트(api/client → Layout) 하나로
      } else {
        setError(safetyNotice(err) || '생성이 잠시 지연되고 있어요. 다시 시도해 주세요.');
      }
    }
  };

  // ── 장소 제안·편집 ──
  const [suggestionList, setSuggestionList] = useState([]); // 편집 중인 장소 목록
  const [suggestLoading, setSuggestLoading] = useState(false);
  const [showSuggestEditor, setShowSuggestEditor] = useState(false);
  const [locMoodEdit, setLocMoodEdit] = useState({}); // {id: mood_notes}
  const [savingLocId, setSavingLocId] = useState(null);
  const [locError, setLocError] = useState('');
  const [uploadingPhotoLocId, setUploadingPhotoLocId] = useState(null);
  const [reconvertingLocId, setReconvertingLocId] = useState(null);

  const loadSuggestions = async () => {
    setSuggestLoading(true);
    setLocError('');
    try {
      const { data } = await api.get(`/projects/${projectId}/episodes/${episodeId}/locations/suggest`);
      const list = (data.locations || []).map(l => ({
        ref_key: l.ref_key || '',
        name: l.name || '',
        description: l.description || '',
        mood_notes: '',
        photoUrl: null,       // 사진 대체 URL (서버 업로드 후)
        photoPreview: null,   // 로컬 미리보기 URL
      }));
      setSuggestionList(list);
      setShowSuggestEditor(true);
    } catch (err) {
      setLocError(err.response?.data?.detail || err.message);
    } finally {
      setSuggestLoading(false);
    }
  };

  const addSuggestionItem = () => {
    setSuggestionList(prev => [...prev, { ref_key: `custom_${Date.now()}`, name: '', description: '', mood_notes: '', photoUrl: null, photoPreview: null }]);
  };

  const updateSuggestion = (idx, field, value) => {
    setSuggestionList(prev => prev.map((item, i) => i === idx ? { ...item, [field]: value } : item));
  };

  const removeSuggestion = (idx) => {
    setSuggestionList(prev => {
      const item = prev[idx];
      if (item?.photoPreview) URL.revokeObjectURL(item.photoPreview);
      return prev.filter((_, i) => i !== idx);
    });
  };

  const [uploadingSuggestIdx, setUploadingSuggestIdx] = useState(null);

  const uploadSuggestionPhoto = async (idx, file) => {
    const item = suggestionList[idx];
    if (!item) return;
    setUploadingSuggestIdx(idx);
    setLocError('');
    try {
      const formData = new FormData();
      formData.append('file', file);
      const { data } = await api.post(
        `/projects/${projectId}/episodes/${episodeId}/locations/upload-photo?ref_key=${encodeURIComponent(item.ref_key)}`,
        formData,
        { headers: { 'Content-Type': 'multipart/form-data' } },
      );
      const preview = URL.createObjectURL(file);
      setSuggestionList(prev => prev.map((it, i) =>
        i === idx ? { ...it, photoUrl: data.url, photoPreview: preview } : it
      ));
    } catch (err) {
      setLocError(err.response?.data?.detail || err.message);
    } finally {
      setUploadingSuggestIdx(null);
    }
  };

  const clearSuggestionPhoto = (idx) => {
    setSuggestionList(prev => prev.map((it, i) => {
      if (i === idx) {
        if (it.photoPreview) URL.revokeObjectURL(it.photoPreview);
        return { ...it, photoUrl: null, photoPreview: null };
      }
      return it;
    }));
  };

  const generateFromSuggestions = async () => {
    const valid = suggestionList.filter(l => l.name.trim());
    if (!valid.length) return;
    setPhase('locations');
    setError('');
    setLocError('');
    try {
      // 사진이 있는 항목에 reference_photo_url 포함
      const payload = valid.map(l => {
        const out = { ref_key: l.ref_key, name: l.name, description: l.description, mood_notes: l.mood_notes };
        if (l.photoUrl) out.reference_photo_url = l.photoUrl;
        return out;
      });
      const { data } = await api.post(`/projects/${projectId}/episodes/${episodeId}/locations`, { locations: payload });
      setJob({ job_id: data.job_id, status: 'processing', progress: { done: 0, total: valid.length } });
      await pollJob(data.job_id, setJob);
      setJob(null);
      setShowSuggestEditor(false);
      setCacheBuster(Date.now());
      await loadAssets();
      window.dispatchEvent(new Event('packets:refresh'));
    } catch (err) {
      setJob(null);
      const detail = err.response?.data?.detail;
      if (err.response?.status === 402 && detail?.message) {
        // (197) 402 안내는 상단 토스트(api/client → Layout) 하나로
      } else {
        setLocError(safetyNotice(err) || '생성이 잠시 지연되고 있어요. 다시 시도해 주세요.');
      }
    }
  };

  const saveLocationMood = async (locId) => {
    setSavingLocId(locId);
    setLocError('');
    const mood = locMoodEdit[locId];
    if (mood === undefined) { setSavingLocId(null); return; }
    try {
      await api.put(`/locations/${locId}`, { mood_notes: mood });
      setLocMoodEdit(prev => { const n = {...prev}; delete n[locId]; return n; });
      await loadAssets();
    } catch (err) {
      setLocError(err.response?.data?.detail || err.message);
    } finally {
      setSavingLocId(null);
    }
  };

  const regenerateLocation = async (locId) => {
    setPhase('locations');
    setError('');
    setLocError('');
    try {
      const { data } = await api.post(`/locations/${locId}/regenerate`);
      setJob({ job_id: data.job_id, status: 'processing', progress: { done: 0, total: 1 } });
      await pollJob(data.job_id, setJob);
      setJob(null);
      setCacheBuster(Date.now());
      await loadAssets();
      window.dispatchEvent(new Event('packets:refresh'));
    } catch (err) {
      setJob(null);
      const detail = err.response?.data?.detail;
      if (err.response?.status === 402 && detail?.message) {
        // (197) 402 안내는 상단 토스트(api/client → Layout) 하나로
      } else {
        setLocError(safetyNotice(err) || '생성이 잠시 지연되고 있어요. 다시 시도해 주세요.');
      }
    }
  };

  const uploadLocationPhoto = async (locId, file) => {
    setUploadingPhotoLocId(locId);
    setLocError('');
    try {
      const formData = new FormData();
      formData.append('file', file);
      await api.post(`/locations/${locId}/photo`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      setCacheBuster(Date.now());
      await loadAssets();
      window.dispatchEvent(new Event('packets:refresh'));
    } catch (err) {
      const detail = err.response?.data?.detail;
      if (err.response?.status === 402 && detail?.message) {
        // (197) 402 안내는 상단 토스트(api/client → Layout) 하나로
      } else {
        setLocError(safetyNotice(err) || '생성이 잠시 지연되고 있어요. 다시 시도해 주세요.');
      }
    } finally {
      setUploadingPhotoLocId(null);
    }
  };

  const reconvertLocationPhoto = async (locId) => {
    setReconvertingLocId(locId);
    setLocError('');
    try {
      await api.post(`/locations/${locId}/reconvert`);
      setCacheBuster(Date.now());
      await loadAssets();
      window.dispatchEvent(new Event('packets:refresh'));
    } catch (err) {
      const detail = err.response?.data?.detail;
      if (err.response?.status === 402 && detail?.message) {
        // (197) 402 안내는 상단 토스트(api/client → Layout) 하나로
      } else {
        setLocError(safetyNotice(err) || '생성이 잠시 지연되고 있어요. 다시 시도해 주세요.');
      }
    } finally {
      setReconvertingLocId(null);
    }
  };

  const deleteLocationPhoto = async (locId) => {
    setLocError('');
    try {
      await api.delete(`/locations/${locId}/photo`);
      await loadAssets();
    } catch (err) {
      setLocError(err.response?.data?.detail || err.message);
    }
  };

  // ── P3: 피커 열기 ──
  const [mappingState, setMappingState] = useState(null); // { characterId, candidates, characterName }
  const [mappingChoice, setMappingChoice] = useState('');

  const openPicker = async () => {
    if (!hasStyle) {
      setError('스타일을 먼저 선택해주세요');
      const el = document.getElementById('style-section');
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    setShowPicker(true);
    setPickerLoading(true);
    setPickerTab('project');
    setPickerError('');
    setMappingState(null);
    setReplaceState(null);
    try {
      const fetches = [
        api.get(`/projects/${projectId}/characters`),
        isAdPurpose
          ? api.get('/characters/mine').catch(() => ({ data: [] }))
          : api.get('/users/me/characters').catch(() => ({ data: [] })),
      ];
      if (isAdPurpose) fetches.push(api.get('/characters/presets').catch(() => ({ data: [] })));
      const results = await Promise.all(fetches);
      const projRes = results[0];
      const libRes = results[1];
      const presetRes = results[2];

      const linkedIds = new Set(characters.map(c => c.id));
      const currentStyle = styles?.preset_key;
      const styleFilter = (c) => c.is_photo_real || !c.style || !currentStyle || c.style === currentStyle;
      setProjectChars(projRes.data.filter(c => !linkedIds.has(c.id) && styleFilter(c)));

      if (isAdPurpose) {
        // 내 캐릭터: 프로젝트 소속 제외(이미 "이 프로젝트" 탭에 있음) + 중복 제거
        const projIds = new Set(projRes.data.map(c => c.id));
        setLibraryChars((libRes.data || []).filter(c => !linkedIds.has(c.id) && !projIds.has(c.id)));
        setPresetChars((presetRes?.data || []).filter(c => !linkedIds.has(c.id) && c.front_image_url));
      } else {
        setLibraryChars((libRes.data || []).filter(c => !linkedIds.has(c.id) && c.project_id !== projectId && styleFilter(c)));
      }

      // 다른 스타일 캐릭터 수
      const otherStyleCount = projRes.data.filter(c => !linkedIds.has(c.id) && c.style && currentStyle && c.style !== currentStyle).length;
      setPickerError(otherStyleCount > 0 ? `__other_style_count__${otherStyleCount}` : '');
    } catch (err) {
      setError(err.response?.data?.detail || err.message);
    } finally {
      setPickerLoading(false);
    }
  };

  const linkCharacter = async (characterId, overrideRefKey) => {
    setPickerError('');

    // (98) 그림체 불일치 사전 확인
    const currentStyle = styles?.preset_key;
    const allChars = [...projectChars, ...libraryChars, ...presetChars];
    const picked = allChars.find(c => c.id === characterId);
    if (picked && currentStyle && picked.style && picked.style !== currentStyle && !picked.is_photo_real && !styleConfirm) {
      setStyleConfirm({ charId: characterId, charName: picked.name || '', charStyle: picked.style, overrideRefKey });
      return;
    }
    setStyleConfirm(null);

    // (99) 교체 토스트용 — 기존 캐릭터 이름 기억
    const prevCharNames = characters.map(c => c.name || c.ref_key);

    try {
      const payload = { character_id: characterId };
      if (overrideRefKey) payload.override_ref_key = overrideRefKey;
      const { data } = await api.post(`/projects/${projectId}/episodes/${episodeId}/characters/link`, payload);
      if (data.needs_mapping) {
        setMappingState({
          characterId: data.character_id,
          candidates: data.candidates,
          characterName: data.character_name,
        });
        setMappingChoice(data.candidates[0] || '');
        return;
      }
      const pickedChar = (pickerTab === 'library' ? libraryChars : pickerTab === 'preset' ? presetChars : projectChars).find(c => c.id === characterId);
      const charName = pickedChar?.name || '';
      // (101) 이름이 같으면 출처(프로젝트명 또는 그림체) 붙이기
      const charLabel = (() => {
        if (!charName) return '';
        const source = pickedChar?.project_title || styleKo(pickedChar?.style);
        return source ? `${charName}(${source})` : charName;
      })();
      setShowPicker(false);
      setMappingState(null);
      setReplaceState(null);
      setCacheBuster(Date.now());
      await loadAssets();
      // (99) "A → B로 바꿨어요" 토스트
      if (data.style_warning) {
        setToast(`${charLabel || '캐릭터'} 연결됨 — ${data.style_warning}`);
        setTimeout(() => setToast(''), 4000);
      } else if (charName) {
        const prev = prevCharNames.length === 1 ? prevCharNames[0] : '';
        setToast(prev ? `${prev} → ${charLabel}(으)로 바꿨어요` : `${charLabel}(으)로 바꿨어요`);
        setTimeout(() => setToast(''), 4000);
      }
    } catch (err) {
      if (err.response?.status === 409 && isAdPurpose) {
        // 상한 도달 → 교체 모드
        const existing = characters.map(c => ({ id: c.id, name: c.name || c.ref_key }));
        const newChar = [...projectChars, ...libraryChars, ...presetChars].find(c => c.id === characterId);
        if (existing.length === 1) {
          // 1명 상한: 자동 교체
          try {
            await api.delete(`/projects/${projectId}/episodes/${episodeId}/characters/${existing[0].id}/link?force=true`);
            await linkCharacter(characterId, overrideRefKey);
          } catch (err2) {
            setPickerError(err2.response?.data?.detail || err2.message);
          }
        } else {
          // 2명 상한: 선택 UI
          setReplaceState({ newCharId: characterId, newCharName: newChar?.name || '', existing });
        }
      } else {
        const detail = err.response?.data?.detail;
        const msg = typeof detail === 'string' ? detail : detail?.message || err.message;
        setPickerError(msg);
      }
    }
  };

  // 연재툰 새 화: 지난 화 모델 일괄 연결 (0패킷)
  const linkPreviousCharacters = async () => {
    setError('');
    try {
      const { data } = await api.post(`/projects/${projectId}/episodes/${episodeId}/characters/link-previous`);
      if (!data.linked_characters?.length) setError('지난 화에 연결된 모델이 없어요. 아래에서 골라주세요');
      setCacheBuster(Date.now());
      await loadAssets();
    } catch (err) {
      setError(err.response?.data?.detail || '지난 화 모델을 가져오지 못했어요');
    }
  };

  const confirmMapping = async () => {
    if (!mappingState || !mappingChoice) return;
    await linkCharacter(mappingState.characterId, mappingChoice);
  };

  const unlinkCharacter = async (characterId) => {
    try {
      await api.delete(`/projects/${projectId}/episodes/${episodeId}/characters/${characterId}/link`);
      setCacheBuster(Date.now());
      await loadAssets();
    } catch (err) {
      if (err.response?.status === 409) {
        const detail = err.response.data.detail;
        const cuts = detail?.referencing_cuts || [];
        if (window.confirm(`이 캐릭터를 참조하는 컷이 ${cuts.length}개 있습니다 (${cuts.slice(0, 5).join(', ')}${cuts.length > 5 ? '...' : ''}). 연결을 해제하시겠습니까?`)) {
          try {
            await api.delete(`/projects/${projectId}/episodes/${episodeId}/characters/${characterId}/link?force=true`);
            setCacheBuster(Date.now());
            await loadAssets();
          } catch (err2) {
            setError(err2.response?.data?.detail || err2.message);
          }
        }
      } else {
        setError(err.response?.data?.detail || err.message);
      }
    }
  };

  const deleteCharacter = async (characterId) => {
    try {
      await api.delete(`/characters/${characterId}`);
      setCacheBuster(Date.now());
      await loadAssets();
    } catch (err) {
      const detail = err.response?.data?.detail;
      setError(typeof detail === 'object' ? detail.message : (detail || err.message));
    }
  };

  const togglePromote = async (character) => {
    try {
      if (character.user_id) {
        await api.post(`/characters/${character.id}/demote`);
      } else {
        await api.post(`/characters/${character.id}/promote`);
      }
      await loadAssets();
    } catch (err) {
      setError(err.response?.data?.detail || err.message);
    }
  };

  const hasCharacters = characters.length > 0;
  const hasLocations = locations.length > 0;
  const hasStyle = !!styles?.preset_key;
  const currentGate = gateStatus?.current_gate || 1;
  const isReadOnly = currentGate > 3;
  const canApprove = hasCharacters && hasStyle && !isReadOnly;

  const StyleButton = ({ preset, selected }) => {
    const [imgErr, setImgErr] = useState(false);
    return (
      <button
        onClick={() => selectStyle(preset.key)}
        className={`relative flex flex-col items-center w-[120px] rounded-xl border-2 transition-all shadow-sm overflow-hidden
          ${selected
            ? 'bg-comic-orange/10 border-comic-orange dark:bg-comic-orange/20'
            : 'bg-white dark:bg-zinc-800 border-border dark:border-zinc-700 hover:border-comic-orange/50 dark:hover:border-comic-orange/50 hover:-translate-y-0.5'}`}
      >
        {/* 썸네일 */}
        <div className="relative w-full aspect-square bg-gray-100 dark:bg-zinc-700">
          {!imgErr ? (
            <img
              src={`${API_BASE}/styles/${preset.key}.jpg`}
              alt={preset.label}
              className="w-full h-full object-cover rounded-t-[9px]"
              onError={() => setImgErr(true)}
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center">
              <Palette size={28} className="text-gray-300 dark:text-gray-600" />
            </div>
          )}
          {selected && (
            <div className="absolute top-1.5 right-1.5 w-5 h-5 bg-comic-orange rounded-full flex items-center justify-center shadow">
              <Check size={12} className="text-white" />
            </div>
          )}
        </div>
        {/* 라벨 */}
        <div className="flex flex-col items-center gap-1 px-2 py-2">
          <span className="text-xs font-bold leading-tight text-center text-gray-700 dark:text-gray-200">{preset.label}</span>
          {preset.tier === 'beta' && (
            <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-purple-100 text-purple-600 dark:bg-purple-900/30 dark:text-purple-400 font-bold">Beta</span>
          )}
        </div>
      </button>
    );
  };

  // ── 제품 섹션 렌더 (광고: 캐릭터 위 / story: 장소 뒤) ──
  const renderProductSection = () => (
    <ErrorBoundary label="제품 자산">
    <div className="glass-card p-6">
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-lg font-bold font-serif text-ink-black dark:text-white flex items-center gap-2">
          <Package size={20} className="text-amber-500" /> 제품
          {isAd && <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400">광고</span>}
        </h2>
        {products.length === 0 && (
          <button onClick={() => openProductModal()}
            className="flex items-center gap-1 px-3 py-2 text-xs font-bold text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-700 hover:bg-amber-100 dark:hover:bg-amber-900/40 rounded-full transition-colors">
            <Plus size={12} /> 제품 추가
          </button>
        )}
      </div>
      {products.length > 0 ? (
        <div className="space-y-3">
          {products.map((p) => (
            <div key={p.id} className="border-2 border-border dark:border-zinc-700 rounded-xl p-3 bg-white/50 dark:bg-zinc-800/50">
              <div className="flex items-start gap-3">
                <div className="flex-shrink-0">
                  {p.photo_url ? (
                    <img src={imageUrl(p.photo_url)} alt={p.name}
                      className="w-16 h-16 object-contain rounded-lg border border-border dark:border-zinc-700 cursor-pointer bg-[url('data:image/svg+xml,<svg xmlns=%22http://www.w3.org/2000/svg%22 width=%228%22 height=%228%22><rect width=%224%22 height=%224%22 fill=%22%23ccc%22/><rect x=%224%22 y=%224%22 width=%224%22 height=%224%22 fill=%22%23ccc%22/></svg>')]"
                      onClick={() => setLightbox({ url: imageUrl(p.photo_url), label: `${p.name} 사진` })} />
                  ) : (
                    <div className="w-16 h-16 border-2 border-dashed border-gray-300 dark:border-zinc-600 rounded-lg flex items-center justify-center">
                      <Camera size={16} className="text-gray-400" />
                    </div>
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="font-bold text-sm text-ink-black dark:text-white">{p.name}</div>
                  {p.name_ko && p.name_ko !== p.name && (
                    <div className="text-xs text-gray-500 dark:text-gray-400">{p.name_ko}</div>
                  )}
                  <div className="flex flex-wrap gap-1 mt-1">
                    {p.shape && (
                      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-amber-50 dark:bg-amber-900/20 text-amber-700 dark:text-amber-400">
                        {SHAPE_CHIPS.find(s => s.key === p.shape)?.label || p.shape}
                      </span>
                    )}
                    {p.size_hint && (
                      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-blue-50 dark:bg-blue-900/20 text-blue-700 dark:text-blue-400">
                        {SIZE_CHIPS.find(s => s.key === p.size_hint)?.label || p.size_hint}
                        {p.size_ratio && p.holding_photo_url ? ` · ${p.size_ratio}×` : ''}
                      </span>
                    )}
                  </div>
                </div>
                <div className="flex gap-1 flex-shrink-0">
                  <button onClick={() => openProductModal(p)} className="p-1.5 text-gray-400 hover:text-amber-500 dark:hover:text-amber-400 transition-colors" title="편집"><Edit3 size={14} /></button>
                  <button onClick={() => deleteProduct(p.id)} className="p-1.5 text-gray-300 hover:text-red-500 dark:text-zinc-600 dark:hover:text-red-400 transition-colors" title="삭제"><Trash2 size={14} /></button>
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <p className="text-sm text-gray-400 dark:text-gray-500">
          제품 사진을 올리면 웹툰 컷에 제품이 참조로 들어가요{!isAd && ' (선택)'}
        </p>
      )}
    </div>
    </ErrorBoundary>
  );

  // ── 참고 광고 섹션 렌더 ──
  const renderRefAdsSection = () => {
    if (!isAdPurpose) return null;

    const handleRefAdUpload = async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      setRefAdUploading(true);
      try {
        const fd = new FormData();
        fd.append('file', file);
        const { data } = await api.post(
          `/projects/${projectId}/episodes/${episodeId}/reference-ads`,
          fd, { headers: { 'Content-Type': 'multipart/form-data' } }
        );
        setRefAds(prev => [...prev, data]);
        setRefAdModal(false);
        await onRefresh();
      } catch (err) {
        const detail = err.response?.data?.detail;
        const msg = typeof detail === 'string' ? detail : '참고 광고 업로드에 실패했어요';
        setToast(msg); setTimeout(() => setToast(''), 4000);
      } finally {
        setRefAdUploading(false);
      }
    };

    const toggleFollowLayout = async (idx) => {
      try {
        const ad = refAds[idx];
        const { data } = await api.put(
          `/projects/${projectId}/episodes/${episodeId}/reference-ads/${idx}`,
          { follow_layout: !ad.follow_layout }
        );
        setRefAds(data.reference_ads || refAds.map((a, i) => i === idx ? { ...a, follow_layout: !a.follow_layout } : a));
      } catch (err) {
        setToast(err.response?.data?.detail || '변경에 실패했어요'); setTimeout(() => setToast(''), 4000);
      }
    };

    const deleteRefAd = async (idx) => {
      if (!window.confirm('이 참고 광고를 삭제할까요?')) return;
      try {
        await api.delete(`/projects/${projectId}/episodes/${episodeId}/reference-ads/${idx}`);
        setRefAds(refAds.filter((_, i) => i !== idx));
        await onRefresh();
      } catch (err) {
        setToast(err.response?.data?.detail || '삭제에 실패했어요'); setTimeout(() => setToast(''), 4000);
      }
    };

    return (
      <div className="glass-card p-6">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-bold font-serif text-ink-black dark:text-white flex items-center gap-2">
            <Sparkles size={20} className="text-purple-500" /> 참고 광고
          </h2>
          {refAds.length < 2 && (
            <button onClick={() => setRefAdModal(true)}
              className="flex items-center gap-1 px-3 py-2 text-xs font-bold text-purple-600 dark:text-purple-400 bg-purple-50 dark:bg-purple-900/20 border border-purple-200 dark:border-purple-700 hover:bg-purple-100 dark:hover:bg-purple-900/40 rounded-full transition-colors">
              <Plus size={12} /> 참고 광고 추가
            </button>
          )}
        </div>

        {refAds.length > 0 ? (
          <div className="space-y-3">
            {refAds.map((ad, idx) => (
              <div key={idx} className="border-2 border-border dark:border-zinc-700 rounded-xl p-3 bg-white/50 dark:bg-zinc-800/50">
                {ad.from_ref_brief && (
                  <span className="inline-block mb-2 px-2 py-0.5 text-[10px] font-bold rounded-full bg-cyan-50 dark:bg-cyan-900/20 text-cyan-600 dark:text-cyan-400 border border-cyan-200 dark:border-cyan-700">브리프에서 가져온 참고 광고</span>
                )}
                <div className="flex items-start gap-3">
                  {(ad.url || ad.image_url) && (
                    <img src={imageUrl(ad.url || ad.image_url)} alt="참고 광고"
                      className="w-16 h-20 object-cover rounded-lg border border-border dark:border-zinc-700 cursor-pointer flex-shrink-0"
                      onClick={() => setLightbox({ url: imageUrl(ad.url || ad.image_url), label: '참고 광고' })} />
                  )}
                  <div className="flex-1 min-w-0">
                    {ad.analysis && (
                      <div className="flex flex-wrap gap-1 mb-2">
                        {ad.analysis.mood && <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-purple-50 dark:bg-purple-900/20 text-purple-700 dark:text-purple-400">{ad.analysis.mood}</span>}
                        {ad.analysis.layout && <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-blue-50 dark:bg-blue-900/20 text-blue-700 dark:text-blue-400">{ad.analysis.layout}</span>}
                        {ad.analysis.color_tone && <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-pink-50 dark:bg-pink-900/20 text-pink-700 dark:text-pink-400">{ad.analysis.color_tone}</span>}
                      </div>
                    )}
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input type="checkbox" checked={!!ad.follow_layout}
                        onChange={() => toggleFollowLayout(idx)}
                        className="w-4 h-4 rounded border-zinc-300 dark:border-zinc-600 text-purple-600 focus:ring-purple-500" />
                      <span className="text-xs text-zinc-600 dark:text-zinc-400">레이아웃 따라가기</span>
                    </label>
                  </div>
                  <button onClick={() => deleteRefAd(idx)}
                    className="p-1.5 text-gray-300 hover:text-red-500 dark:text-zinc-600 dark:hover:text-red-400 transition-colors flex-shrink-0" title="삭제">
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-sm text-gray-400 dark:text-gray-500">
            참고할 광고 이미지를 올리면 분위기·구도를 분석해요 (선택, 최대 2장)
          </p>
        )}

        {/* 참고 광고 업로드 모달 */}
        {refAdModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50" onClick={() => !refAdUploading && setRefAdModal(false)}>
            <div className="bg-white dark:bg-night-card rounded-2xl shadow-2xl w-full max-w-sm mx-4 p-6" onClick={e => e.stopPropagation()}>
              <h3 className="text-base font-bold text-ink-black dark:text-white mb-3">참고 광고 이미지</h3>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mb-4 leading-relaxed">
                분위기·구도만 참고해요.<br />글자·로고·실제 인물은 재현하지 않아요.
              </p>
              <label className="flex items-center justify-center gap-2 w-full py-3 border-2 border-dashed border-purple-300 dark:border-purple-700 rounded-xl text-sm font-bold text-purple-600 dark:text-purple-400 hover:bg-purple-50 dark:hover:bg-purple-900/20 cursor-pointer transition-colors">
                <Upload size={16} /> {refAdUploading ? '업로드 중…' : '이미지 선택'}
                <input type="file" accept="image/*" className="hidden" onChange={handleRefAdUpload} disabled={refAdUploading} />
              </label>
              <button onClick={() => setRefAdModal(false)} disabled={refAdUploading}
                className="mt-3 w-full text-center text-sm text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-300">
                취소
              </button>
            </div>
          </div>
        )}
      </div>
    );
  };

  if (initialLoading) return <GateSkeleton lines={4} />;
  if (loadError) return <GateLoadError message={loadError} onRetry={retryLoad} />;

  return (
    <div className="space-y-4">
      {isReadOnly && (
        <div className="flex items-center gap-2 px-4 py-2.5 bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 rounded-xl">
          <Info size={16} className="text-blue-500 flex-shrink-0" />
          <span className="text-sm font-bold text-blue-600 dark:text-blue-400">읽기 전용 — 자산 수정은 가능합니다</span>
        </div>
      )}
      {/* 스타일 (최상단) */}
      <div id="style-section" className="glass-card p-6">
        <h2 className="text-lg font-bold font-serif text-ink-black dark:text-white flex items-center gap-2 mb-4">
          <Palette size={20} className="text-pink-500" /> 스타일 선택
        </h2>

        {/* 코어 추천 */}
        <div className="mb-3">
          <p className="text-xs font-bold text-gray-500 dark:text-gray-400 mb-2">추천</p>
          <div className="flex flex-wrap gap-3">
            {presets.core.map((p) => (
              <StyleButton key={p.key} preset={p} selected={styles?.preset_key === p.key} />
            ))}
          </div>
        </div>

        {/* 베타 확장 */}
        {presets.beta.length > 0 && (
          <div>
            <button
              onClick={() => setShowBeta(!showBeta)}
              className="flex items-center gap-1 text-xs font-bold text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300 transition-colors mb-2"
            >
              {showBeta ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
              확장 스타일 ({presets.beta.length})
            </button>
            {showBeta && (
              <div className="flex flex-wrap gap-3">
                {presets.beta.map((p) => (
                  <StyleButton key={p.key} preset={p} selected={styles?.preset_key === p.key} />
                ))}
              </div>
            )}
          </div>
        )}

        {hasStyle && (
          <p className="text-xs font-bold text-green-600 dark:text-green-400 mt-3">
            <Check size={12} className="inline mr-1" />
            {styleKo(styles.preset_key)} 스타일 선택됨
          </p>
        )}

        {styleChanged && (
          <div className="flex items-center gap-2 mt-3 px-3 py-2 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 rounded-lg">
            <AlertTriangle size={14} className="text-amber-500 flex-shrink-0" />
            <p className="text-xs font-bold text-amber-700 dark:text-amber-400">
              스타일이 변경되었습니다. 일관성을 위해 캐릭터/장소를 재생성하세요.
            </p>
          </div>
        )}
      </div>

      {/* 페이지 형식 — onecut_ad에서는 숨김 */}
      {!['onecut_ad', 'brand_series'].includes(purpose) && <div className="glass-card p-6">
        <h2 className="text-lg font-bold font-serif text-ink-black dark:text-white flex items-center gap-2 mb-4">
          <svg width="20" height="20" viewBox="0 0 20 20" fill="none" className="text-indigo-500"><rect x="2" y="2" width="16" height="16" rx="2" stroke="currentColor" strokeWidth="1.5"/><line x1="10" y1="2" x2="10" y2="18" stroke="currentColor" strokeWidth="1.2"/><line x1="2" y1="10" x2="18" y2="10" stroke="currentColor" strokeWidth="1.2"/></svg>
          형식
        </h2>
        <div className="flex gap-3 flex-wrap">
          {FORMAT_KEYS.map((key) => {
            const fmt = PAGE_FORMATS[key];
            const selected = pageFormat === key;
            const disabled = pageFormatLocked || pfSaving;
            return (
              <button
                key={key}
                onClick={() => setPageFormat(key)}
                disabled={disabled}
                className={`flex flex-col items-center gap-2 px-4 py-3 rounded-xl text-sm font-bold border-2 transition-all min-w-[100px]
                  ${selected
                    ? 'bg-indigo-50 dark:bg-indigo-900/20 border-indigo-500 text-indigo-600 dark:text-indigo-400'
                    : 'bg-white dark:bg-zinc-800 border-border dark:border-zinc-700 text-gray-500 dark:text-gray-400'}
                  ${disabled ? 'opacity-60 cursor-not-allowed' : 'hover:border-indigo-400 dark:hover:border-indigo-500 hover:-translate-y-0.5 cursor-pointer'}`}
              >
                {/* CSS 격자 미니 아이콘 */}
                <div className="w-10 h-10 flex items-center justify-center">
                  {key === 'vertical' && (
                    <div className="w-6 h-9 border-2 border-current rounded-sm flex flex-col gap-[2px] p-[2px]">
                      <div className="flex-1 bg-current/20 rounded-[1px]" />
                      <div className="flex-1 bg-current/20 rounded-[1px]" />
                      <div className="flex-1 bg-current/20 rounded-[1px]" />
                    </div>
                  )}
                  {key === 'single_page' && (
                    <div className="w-9 h-9 border-2 border-current rounded-sm flex items-center justify-center p-[2px]">
                      <div className="w-full h-full bg-current/20 rounded-[1px]" />
                    </div>
                  )}
                  {key === 'grid_2x2' && (
                    <div className="w-9 h-9 border-2 border-current rounded-sm grid grid-cols-2 grid-rows-2 gap-[2px] p-[2px]">
                      <div className="bg-current/20 rounded-[1px]" />
                      <div className="bg-current/20 rounded-[1px]" />
                      <div className="bg-current/20 rounded-[1px]" />
                      <div className="bg-current/20 rounded-[1px]" />
                    </div>
                  )}
                  {key === 'strip_3' && (
                    <div className="w-8 h-9 border-2 border-current rounded-sm flex flex-col gap-[2px] p-[2px]">
                      <div className="flex-1 bg-current/20 rounded-[1px]" />
                      <div className="flex-1 bg-current/20 rounded-[1px]" />
                      <div className="flex-1 bg-current/20 rounded-[1px]" />
                    </div>
                  )}
                </div>
                <span className="text-xs leading-tight text-center">{fmt.label}</span>
                {fmt.cell_ratio && (
                  <span className="text-[10px] text-gray-400 dark:text-gray-500 -mt-1">컷 {fmt.cell_ratio}</span>
                )}
                {key === 'single_page' && (
                  <span className="text-[10px] text-gray-400 dark:text-gray-500 -mt-1">비율 자유</span>
                )}
              </button>
            );
          })}
        </div>
        {!pageFormatLocked && (
          <p className="text-xs font-bold text-amber-600 dark:text-amber-400 mt-3 flex items-center gap-1">
            <AlertTriangle size={12} />
            형식은 첫 이미지 생성 후 변경할 수 없습니다
          </p>
        )}
        {pageFormatLocked && (
          <p className="text-xs font-bold text-gray-500 dark:text-gray-400 mt-3 flex items-center gap-1">
            <Lock size={12} />
            {currentFmt.label} 잠금됨
          </p>
        )}
      </div>}

      {/* 컷 비율 — onecut_ad에서는 숨김 */}
      {!['onecut_ad', 'brand_series'].includes(purpose) && <div className="glass-card p-6">
        <h2 className="text-lg font-bold font-serif text-ink-black dark:text-white flex items-center gap-2 mb-4">
          <svg width="20" height="20" viewBox="0 0 20 20" fill="none" className="text-blue-500"><rect x="2" y="2" width="16" height="16" rx="2" stroke="currentColor" strokeWidth="1.5"/><rect x="6" y="4" width="8" height="12" rx="1" stroke="currentColor" strokeWidth="1.2" strokeDasharray="2 1"/></svg>
          컷 비율
          {formatForcesRatio && (
            <span className="text-xs font-bold text-indigo-500 dark:text-indigo-400 ml-1">
              ({currentFmt.label} → {currentFmt.cell_ratio} 고정)
            </span>
          )}
        </h2>
        <div className="flex gap-3 flex-wrap">
          {[
            { value: '1:1', label: '정사각 1:1', w: 'w-10', h: 'h-10' },
            { value: '9:16', label: '세로 9:16', w: 'w-7', h: 'h-10' },
            { value: '3:4', label: '세로 3:4', w: 'w-8', h: 'h-10' },
            { value: '16:9', label: '가로 16:9', w: 'w-10', h: 'h-6' },
            { value: '4:3', label: '가로 4:3', w: 'w-10', h: 'h-8' },
          ].map(({ value, label, w, h }) => (
            <button
              key={value}
              onClick={() => setAspectRatio(value)}
              disabled={aspectRatioLocked || arSaving || formatForcesRatio}
              className={`flex flex-col items-center gap-2 px-4 py-3 rounded-xl text-sm font-bold border-2 transition-all min-w-[80px]
                ${aspectRatio === value
                  ? 'bg-blue-50 dark:bg-blue-900/20 border-blue-500 text-blue-600 dark:text-blue-400'
                  : 'bg-white dark:bg-zinc-800 border-border dark:border-zinc-700 text-gray-500 dark:text-gray-400'}
                ${(aspectRatioLocked || formatForcesRatio) ? 'opacity-60 cursor-not-allowed' : 'hover:border-blue-400 dark:hover:border-blue-500 hover:-translate-y-0.5 cursor-pointer'}`}
            >
              <div className={`${w} ${h} border-2 rounded-md border-current`} />
              <span className="text-xs">{label}</span>
            </button>
          ))}
        </div>
        {formatForcesRatio && !aspectRatioLocked && (
          <p className="text-xs font-bold text-indigo-500 dark:text-indigo-400 mt-3 flex items-center gap-1">
            <Info size={12} />
            {currentFmt.label} 형식이 비율을 {currentFmt.cell_ratio}(으)로 고정합니다
          </p>
        )}
        {!aspectRatioLocked && !formatForcesRatio && (
          <p className="text-xs font-bold text-amber-600 dark:text-amber-400 mt-3 flex items-center gap-1">
            <AlertTriangle size={12} />
            비율은 첫 이미지 생성 후 변경할 수 없습니다
          </p>
        )}
        {aspectRatioLocked && (
          <p className="text-xs font-bold text-gray-500 dark:text-gray-400 mt-3 flex items-center gap-1">
            <Check size={12} />
            {aspectRatio} 비율 잠금됨
          </p>
        )}
      </div>}

      {/* 연출 강도 */}
      <DramaLevelSelector projectId={projectId} episodeId={episodeId} gateStatus={gateStatus} onRefresh={onRefresh} />

      {/* 제품 자산 — 광고: 캐릭터(모델) 위에 배치 */}
      {isAdPurpose && renderProductSection()}

      {/* 캐릭터 */}
      {skippedInfo && (
        <div className="flex items-start gap-2 p-3 bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 rounded-xl text-sm text-blue-700 dark:text-blue-400 mb-3">
          <Users size={16} className="mt-0.5 flex-shrink-0" />
          <div>
            <span className="font-bold">{skippedInfo.length}명</span>은 이미 연결되어 건너뛰었습니다: {skippedInfo.map(s => s.name || s.ref_key).join(', ')}
            <button onClick={() => setSkippedInfo(null)} className="ml-2 text-blue-500 hover:text-blue-700 dark:hover:text-blue-300"><X size={12} className="inline" /></button>
          </div>
        </div>
      )}
      {job && phase === 'characters' && <JobProgress job={job} label="캐릭터 시트 생성" />}
      <div className="glass-card p-6">
        <div className="mb-4">
          <h2 className="text-lg font-bold font-serif text-ink-black dark:text-white flex items-center gap-2 mb-3">
            <Users size={20} className="text-purple-500" /> 캐릭터 시트
          </h2>
          {/* 참고 광고 캐릭터 제안 배너 */}
          {gateStatus?.idea_brief?.character_suggestion?.type && !hasCharacters && (() => {
            const ct = gateStatus.idea_brief.character_suggestion.type;
            const isReal = ct === 'mascot' || ct === 'photo_real';
            return (
              <div className="mb-3 px-3 py-2.5 bg-cyan-50 dark:bg-cyan-900/20 border border-cyan-200 dark:border-cyan-700 rounded-xl text-xs text-cyan-600 dark:text-cyan-400 space-y-2">
                <div>
                  <span className="font-bold">참고 광고 제안:</span>{' '}
                  {ct === 'mascot' && '마스코트가 있으면 사진·이미지로 올리세요 (무료)'}
                  {ct === 'photo_real' && '실사 모델 사진 1장(정면) 준비하세요 (무료)'}
                  {ct === 'webtoon' && '자동 생성 또는 프리셋에서 골라보세요 (2패킷)'}
                </div>
                {isReal ? (
                  <button
                    onClick={() => {
                      if (scriptChars.length === 1) addRealCharacter(scriptChars[0].ref_key);
                      else setShowRealPicker(v => !v);
                    }}
                    disabled={!!job || scriptChars.length === 0}
                    className="flex items-center gap-1 px-3 py-1.5 text-xs font-bold text-white bg-cyan-500 rounded-full hover:bg-cyan-600 disabled:opacity-50 transition-colors"
                  ><Camera size={12} /> 사진·이미지로 캐릭터 만들기</button>
                ) : (
                  <button
                    onClick={() => generateCharacters('card')}
                    disabled={!!job || !hasStyle}
                    className="flex items-center gap-1 px-3 py-1.5 text-xs font-bold text-white bg-cyan-500 rounded-full hover:bg-cyan-600 disabled:opacity-50 transition-colors"
                  ><Sparkles size={12} /> 자동 생성</button>
                )}
                {renderCharGenConfirm('card')}
              </div>
            );
          })()}
          <div className="flex flex-col gap-2">
            {purpose === 'brand_series' ? (<>
              {/* brand_series: 지난 화 모델 / 저장된 캐릭터에서 고르기 / 새로 만들기 */}
              {!hasCharacters && !isReadOnly && /^episode \d+$/.test(gateStatus?.idea_brief?.prefilled_from || '') && (
                <button onClick={linkPreviousCharacters} disabled={!!job}
                  className="flex items-center justify-center gap-1.5 w-full h-12 px-4 neon-btn !rounded-full text-xs font-bold disabled:opacity-50">
                  <Users size={12} /> 지난 화 모델 그대로 쓰기 (무료)
                </button>
              )}
              <button onClick={openPicker} disabled={!!job}
                className="flex items-center justify-center gap-1.5 w-full h-12 px-4 bg-purple-600 text-white rounded-full text-xs font-bold hover:bg-purple-700 hover:-translate-y-0.5 transition-all shadow-sm disabled:opacity-50">
                <Link size={12} /> 저장된 캐릭터에서 고르기
              </button>
              <button onClick={() => generateCharacters('series')} disabled={!!job || !hasStyle}
                className="flex items-center justify-center gap-1.5 w-full h-12 px-4 text-xs font-bold text-purple-600 dark:text-purple-400 bg-purple-50 dark:bg-purple-900/20 border border-purple-200 dark:border-purple-700 hover:bg-purple-100 dark:hover:bg-purple-900/40 rounded-full transition-colors disabled:opacity-50">
                {hasCharacters ? <><RefreshCw size={12} /> 재생성 (1인 2패킷)</> : '새로 만들기 (1인 2패킷)'}
              </button>
              {renderCharGenConfirm('series')}
              {characters.length === 1 && characters.length < 2 && (
                <button onClick={openPicker} disabled={!!job}
                  className="flex items-center justify-center gap-1.5 w-full h-12 px-4 text-xs font-bold text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-700 hover:bg-blue-100 dark:hover:bg-blue-900/40 rounded-full transition-colors disabled:opacity-50">
                  <Plus size={12} /> 모델 추가 (최대 2명)
                </button>
              )}
            </>) : (<>
            <button
              onClick={() => generateCharacters('main')}
              disabled={!!job || !hasStyle}
              className="flex items-center justify-center gap-1.5 w-full h-12 px-4 bg-purple-600 text-white rounded-full text-xs font-bold hover:bg-purple-700 hover:-translate-y-0.5 transition-all shadow-sm disabled:opacity-50"
            >
              {hasCharacters ? <><RefreshCw size={12} /> 재생성 (1인 2패킷)</> : '등장 캐릭터 자동 생성 (1인 2패킷)'}
            </button>
            {renderCharGenConfirm('main')}
            <div className="relative">
              <button
                onClick={() => {
                  if (scriptChars.length === 1) {
                    addRealCharacter(scriptChars[0].ref_key);
                  } else {
                    setShowRealPicker((v) => !v);
                  }
                }}
                disabled={!!job || scriptChars.length === 0}
                className="flex items-center justify-center gap-1.5 w-full h-12 px-4 text-xs font-bold text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-700 hover:bg-blue-100 dark:hover:bg-blue-900/40 rounded-full transition-colors disabled:opacity-50"
              >
                <Camera size={12} /> 사진·이미지로 캐릭터 만들기 (무료)
              </button>
              {showRealPicker && (
                <div className="absolute right-0 mt-1 z-20 min-w-[180px] p-1 rounded-xl border border-border dark:border-zinc-700 bg-white dark:bg-zinc-900 shadow-lg">
                  <p className="px-2 py-1 text-[10px] font-bold text-gray-400 dark:text-zinc-500">대본 등장인물 중 선택</p>
                  {scriptChars.map((sc) => {
                    const already = photoRealKeys.has(sc.ref_key);
                    return (
                      <button
                        key={sc.ref_key}
                        onClick={() => addRealCharacter(sc.ref_key)}
                        disabled={already}
                        className="w-full text-left px-2 py-1.5 text-xs font-bold rounded-lg text-ink-black dark:text-white hover:bg-blue-50 dark:hover:bg-blue-900/30 disabled:opacity-40 disabled:hover:bg-transparent"
                      >
                        {sc.name || sc.ref_key}
                        <span className="ml-1 text-[10px] font-normal text-gray-400 dark:text-zinc-500">{already ? '사진 등록됨' : sc.ref_key}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
            <button
              onClick={openPicker}
              disabled={!!job}
              className="flex items-center justify-center gap-1.5 w-full h-12 px-4 text-xs font-bold text-purple-600 dark:text-purple-400 bg-purple-50 dark:bg-purple-900/20 border border-purple-200 dark:border-purple-700 hover:bg-purple-100 dark:hover:bg-purple-900/40 rounded-full transition-colors disabled:opacity-50"
            >
              <Link size={12} /> 캐릭터 불러오기
            </button>
            </>)}
          </div>
        </div>
        {hasCharacters && photoRealCount > 0 && (
          <p className="text-[11px] font-bold text-blue-500 dark:text-blue-400 -mt-2 mb-3 text-right">
            재생성 시 사진 캐릭터 {photoRealCount}명 제외
          </p>
        )}
        {!hasStyle && (
          <p className="text-sm font-bold text-amber-500 dark:text-amber-400 mb-3">스타일을 먼저 선택해주세요</p>
        )}
        {hasCharacters ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {characters.map((c) => (
              <div key={c.id} className="border-2 border-border dark:border-zinc-700 rounded-xl p-3 bg-white/50 dark:bg-zinc-800/50">
                <div className="mb-2">
                  <div className="mb-1.5">
                    <div className="font-bold text-sm text-ink-black dark:text-white">{c.name}</div>
                    <div className="text-xs font-bold text-gray-500 dark:text-gray-400">{c.ref_key}</div>
                  </div>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <button
                      onClick={() => togglePromote(c)}
                      title={c.user_id ? '내 라이브러리에서 해제' : '내 라이브러리에 등록하면 다른 작품에서도 쓸 수 있어요'}
                      className={`p-1 rounded-lg transition-colors ${c.user_id ? 'text-yellow-500 hover:text-yellow-600' : 'text-gray-300 dark:text-gray-600 hover:text-yellow-400'}`}
                    >
                      <Star size={14} fill={c.user_id ? 'currentColor' : 'none'} />
                    </button>
                    <button
                      onClick={() => editingChar?.id === c.id ? setEditingChar(null) : openCharEditor(c)}
                      className="flex items-center gap-1 px-2.5 py-1 text-xs font-bold text-purple-600 dark:text-purple-400 bg-purple-50 dark:bg-purple-900/30 border border-purple-200 dark:border-purple-700 hover:bg-purple-100 dark:hover:bg-purple-900/50 rounded-lg transition-colors"
                    >
                      <Edit3 size={12} /> 편집
                    </button>
                    <button
                      onClick={() => unlinkCharacter(c.id)}
                      title="이 작품에서 빼기"
                      className="flex items-center gap-1 px-2 py-1 text-xs font-bold text-gray-400 dark:text-gray-500 hover:text-red-500 dark:hover:text-red-400 rounded-lg transition-colors"
                    >
                      <Unlink size={12} /> 연결 해제
                    </button>
                    {c.is_photo_real && (
                      <div className="text-xs font-bold px-2 py-0.5 rounded-full bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400">
                        {c.is_animal ? '캐릭터' : '사진'}
                      </div>
                    )}
                    <div className={`text-xs font-bold px-2 py-0.5 rounded-full ${c.status === 'approved' ? 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400' : 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-500'}`}>
                      {c.status}
                    </div>
                  </div>
                </div>

                {/* 캐릭터 편집 폼 */}
                {editingChar?.id === c.id && (
                  <div className="mt-3 p-3 bg-purple-50/50 dark:bg-purple-900/10 border border-purple-200 dark:border-purple-800 rounded-lg space-y-3">
                    <div>
                      <label className="text-[10px] font-bold text-gray-500 dark:text-gray-400">이름</label>
                      <input
                        type="text"
                        value={editingChar.name}
                        onChange={e => updateCharField('name', e.target.value)}
                        className="w-full mt-0.5 px-2 py-1.5 text-xs font-bold rounded-lg border border-border dark:border-zinc-600 bg-white dark:bg-zinc-800 text-ink-black dark:text-white"
                      />
                    </div>
                    {/* C: 동물/마스코트/캐릭터 체크박스 */}
                    <label className="flex items-center gap-2 text-[10px] text-gray-600 dark:text-gray-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={editingChar.is_animal || false}
                        onChange={e => updateCharField('is_animal', e.target.checked)}
                        className="rounded border-gray-300 dark:border-zinc-600"
                      />
                      <span className="font-bold">{editingChar.is_photo_real ? '마스코트·캐릭터' : '동물 캐릭터'}</span>
                      <span className="font-normal text-gray-400 dark:text-gray-500">
                        {editingChar.is_photo_real ? '(사람이 아닌 경우 — 성별·나이대 숨김)' : '(사진 분석 시 동물용 프롬프트 사용)'}
                      </span>
                    </label>

                    {/* D: 사진·이미지 캐릭터 토글 — 사진 업로드보다 위에 배치 (동의 먼저 체크) */}
                    <label className="flex items-center gap-2 text-[10px] text-gray-600 dark:text-gray-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={editingChar.is_photo_real || false}
                        onChange={e => updateCharField('is_photo_real', e.target.checked)}
                        className="rounded border-gray-300 dark:border-zinc-600"
                      />
                      <span className="font-bold text-blue-600 dark:text-blue-400">사진·이미지로 캐릭터 만들기</span>
                      <span className="font-normal text-gray-400 dark:text-gray-500">(사진 속 인물·캐릭터가 웹툰에 등장)</span>
                    </label>
                    {editingChar.is_photo_real && (
                      <div className="space-y-2 pl-5">
                        {!(editingChar.reference_photos?.length > 0) && ( // 사진이 이미 있으면 숨김 — 교체는 아래 교체용 체크로
                          <PhotoConsent checked={editingChar.consent_given || false} onChange={v => updateCharField('consent_given', v)} />
                        )}
                        {!editingChar.consent_given && (
                          <p className="text-[10px] text-red-500 dark:text-red-400 font-bold">동의 체크 후 사진을 업로드할 수 있습니다</p>
                        )}
                        <p className="text-[10px] text-blue-500 dark:text-blue-400">
                          사진 1~3장을 업로드하세요 (정면 필수·전신 권장). 시트 생성 없이 사진이 곧 참조입니다.
                        </p>
                      </div>
                    )}

                    {/* 사진 업로드 — 동의 체크 후에만 활성화 (225: 외형 읽기도 동일) */}
                    <div className="space-y-1.5">
                      <label className="text-[10px] font-bold text-gray-500 dark:text-gray-400">
                        참고 사진 <span className="font-normal">(1~3장 — 외형을 자동으로 읽어옵니다)</span>
                      </label>
                      {!editingChar.is_photo_real && !(editingChar.reference_photos?.length > 0) && (
                        <PhotoConsent checked={photoReadConsent} onChange={setPhotoReadConsent} disabled={uploadingCharPhoto} />
                      )}
                      {(editingChar.is_photo_real ? !editingChar.consent_given : (!photoReadConsent && !(editingChar.reference_photos?.length > 0))) ? (
                        <div className="flex items-center gap-2 px-3 py-2 border border-dashed border-gray-300 dark:border-zinc-600 rounded-lg opacity-50">
                          <Camera size={12} className="text-gray-400" />
                          <span className="text-xs font-bold text-gray-400 dark:text-gray-500">
                            사진 동의를 먼저 체크하세요
                          </span>
                        </div>
                      ) : editingChar.reference_photos?.length > 0 ? (
                        <div className="space-y-2">
                          <div className="flex items-center gap-2">
                            {editingChar.reference_photos.map((url, idx) => (
                              <div key={idx} className="cursor-pointer" onClick={() => setLightbox({ url: imageUrl(url), label: `참고 사진 ${idx + 1}` })}>
                                <img src={imageUrl(url)} alt={`ref ${idx + 1}`} className="w-12 h-12 object-cover rounded-lg border border-purple-300 dark:border-purple-700" />
                              </div>
                            ))}
                            <button
                              onClick={() => deleteCharPhotos(c.id)}
                              className="flex items-center gap-1 px-2 py-1 text-[10px] font-bold text-red-500 hover:text-red-600 dark:text-red-400 border border-red-200 dark:border-red-800 rounded-lg hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors"
                            >
                              <X size={10} /> 삭제
                            </button>
                          </div>
                          {/* 참조 토글 — 실사 캐릭터는 사진이 곧 참조라 숨김 */}
                          {!editingChar.is_photo_real && <label className="flex items-center gap-2 text-[10px] text-gray-500 dark:text-gray-400 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={usePhotoReference}
                              onChange={e => setUsePhotoReference(e.target.checked)}
                              className="rounded border-gray-300 dark:border-zinc-600"
                            />
                            <span className="font-bold">사진을 참조 이미지로도 첨부</span>
                            <span className="font-normal">(실험 — 사진풍이 섞일 수 있음)</span>
                          </label>}
                        </div>
                      ) : (
                        <label className="flex items-center gap-2 px-3 py-2 border border-dashed border-purple-300 dark:border-purple-700 rounded-lg cursor-pointer hover:border-purple-500 dark:hover:border-purple-500 hover:bg-purple-50/50 dark:hover:bg-purple-900/10 transition-colors">
                          <Camera size={12} className="text-purple-500" />
                          <span className="text-xs font-bold text-purple-600 dark:text-purple-400">
                            {uploadingCharPhoto ? '업로드 + 분석 중...' : '사진에서 외형 읽기'}
                          </span>
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp,image/heic"
                            multiple
                            className="hidden"
                            disabled={uploadingCharPhoto}
                            onChange={(e) => {
                              const files = Array.from(e.target.files || []).slice(0, 3);
                              if (files.length) uploadCharPhotos(c.id, files);
                              e.target.value = '';
                            }}
                          />
                        </label>
                      )}
                      {/* B: 사진 업로드 에러 — 카드 내 표시 */}
                      {charPhotoError && (
                        <p className="text-[11px] font-bold text-red-500 dark:text-red-400 mt-1">
                          {charPhotoError}
                          <button onClick={() => setCharPhotoError('')} className="ml-2 text-red-400 hover:text-red-600"><X size={10} className="inline" /></button>
                        </p>
                      )}
                    </div>

                    {/* 사진 추출 안내 */}
                    {charPhotoExtracted && (
                      <div className="flex items-center gap-2 px-3 py-2 bg-purple-50 dark:bg-purple-900/20 border border-purple-200 dark:border-purple-800 rounded-lg">
                        <Sparkles size={12} className="text-purple-500 flex-shrink-0" />
                        <p className="text-[10px] font-bold text-purple-600 dark:text-purple-400">
                          사진에서 외형을 읽어왔어요. 확인 후 저장하세요
                        </p>
                        <button onClick={() => setCharPhotoExtracted(false)} className="ml-auto text-purple-400 hover:text-purple-600"><X size={12} /></button>
                      </div>
                    )}

                    {/* 사람 캐릭터: 구조화 필드 (사진 캐릭터도 분석 결과 한글 표시) */}
                    {!editingChar.is_animal && (
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="text-[10px] font-bold text-gray-500 dark:text-gray-400">성별</label>
                        <select value={editingChar.gender} onChange={e => updateCharField('gender', e.target.value)}
                          className="w-full mt-0.5 px-2 py-1.5 text-xs rounded-lg border border-border dark:border-zinc-600 bg-white dark:bg-zinc-800 text-ink-black dark:text-white">
                          <option value="">미지정</option>
                          <option value="male">남성</option>
                          <option value="female">여성</option>
                          <option value="androgynous">중성적</option>
                        </select>
                      </div>
                      <div>
                        <label className="text-[10px] font-bold text-gray-500 dark:text-gray-400">나이대</label>
                        <select value={editingChar.age_group} onChange={e => updateCharField('age_group', e.target.value)}
                          className="w-full mt-0.5 px-2 py-1.5 text-xs rounded-lg border border-border dark:border-zinc-600 bg-white dark:bg-zinc-800 text-ink-black dark:text-white">
                          <option value="">미지정</option>
                          <option value="child">어린이</option>
                          <option value="teen">청소년</option>
                          <option value="young_adult">청년</option>
                          <option value="adult">성인</option>
                          <option value="middle_aged">중년</option>
                          <option value="elderly">노년</option>
                        </select>
                      </div>
                      <div>
                        <label className="text-[10px] font-bold text-gray-500 dark:text-gray-400">헤어스타일</label>
                        <select value={editingChar.hair_style} onChange={e => updateCharField('hair_style', e.target.value)}
                          className="w-full mt-0.5 px-2 py-1.5 text-xs rounded-lg border border-border dark:border-zinc-600 bg-white dark:bg-zinc-800 text-ink-black dark:text-white">
                          <option value="">미지정</option>
                          <option value="short">숏컷</option>
                          <option value="medium">미디엄</option>
                          <option value="long">롱</option>
                          <option value="ponytail">포니테일</option>
                          <option value="twin_tails">트윈테일</option>
                          <option value="bob">보브컷</option>
                          <option value="curly">곱슬</option>
                          <option value="buzz">버즈컷</option>
                          <option value="bald">대머리</option>
                        </select>
                      </div>
                      <div>
                        <label className="text-[10px] font-bold text-gray-500 dark:text-gray-400">헤어컬러</label>
                        <select value={editingChar.hair_color} onChange={e => updateCharField('hair_color', e.target.value)}
                          className="w-full mt-0.5 px-2 py-1.5 text-xs rounded-lg border border-border dark:border-zinc-600 bg-white dark:bg-zinc-800 text-ink-black dark:text-white">
                          <option value="">미지정</option>
                          <option value="black">검정</option>
                          <option value="brown">갈색</option>
                          <option value="blonde">금발</option>
                          <option value="red">빨간색</option>
                          <option value="white">흰색</option>
                          <option value="silver">은색</option>
                          <option value="blue">파란색</option>
                          <option value="pink">분홍색</option>
                          <option value="purple">보라색</option>
                          <option value="green">초록색</option>
                        </select>
                      </div>
                      <div>
                        <label className="text-[10px] font-bold text-gray-500 dark:text-gray-400">체형</label>
                        <select value={editingChar.body_type} onChange={e => updateCharField('body_type', e.target.value)}
                          className="w-full mt-0.5 px-2 py-1.5 text-xs rounded-lg border border-border dark:border-zinc-600 bg-white dark:bg-zinc-800 text-ink-black dark:text-white">
                          <option value="">미지정</option>
                          <option value="slim">마른</option>
                          <option value="average">보통</option>
                          <option value="athletic">근육질</option>
                          <option value="chubby">통통</option>
                          <option value="large">큰 체형</option>
                          <option value="petite">작은 체형</option>
                        </select>
                      </div>
                      <div>
                        <label className="text-[10px] font-bold text-gray-500 dark:text-gray-400">분위기</label>
                        <select value={editingChar.mood} onChange={e => updateCharField('mood', e.target.value)}
                          className="w-full mt-0.5 px-2 py-1.5 text-xs rounded-lg border border-border dark:border-zinc-600 bg-white dark:bg-zinc-800 text-ink-black dark:text-white">
                          <option value="">미지정</option>
                          <option value="bright">밝은</option>
                          <option value="calm">차분한</option>
                          <option value="cold">차가운</option>
                          <option value="warm">따뜻한</option>
                          <option value="mysterious">신비로운</option>
                          <option value="tough">터프한</option>
                          <option value="cute">귀여운</option>
                          <option value="elegant">우아한</option>
                        </select>
                      </div>
                    </div>
                    )}
                    <div>
                      <label className="text-[10px] font-bold text-gray-500 dark:text-gray-400">
                        {editingChar.is_animal ? '외형 설명' : '고정 외형 메모'}
                      </label>
                      <textarea
                        value={editingChar.detail_notes}
                        onChange={e => updateCharField('detail_notes', e.target.value)}
                        placeholder="매 컷에서 반드시 유지할 특징 (예: 검은 뿔테 안경, 하늘색 스카프)"
                        rows={2}
                        className="w-full mt-0.5 px-2 py-1.5 text-xs rounded-lg border border-border dark:border-zinc-600 bg-white dark:bg-zinc-800 text-ink-black dark:text-white placeholder-gray-400 dark:placeholder-gray-500 resize-none"
                      />
                      <p className="text-[9px] text-gray-400 dark:text-gray-500 mt-0.5">이미지 생성에 반영됩니다</p>
                    </div>
                    <p className="text-[9px] text-purple-500 dark:text-purple-400">이름은 이 캐릭터가 연결된 모든 작품에 반영됩니다</p>
                    {editingChar.is_photo_real && (
                      <PhotoConsent checked={replaceConsent} onChange={setReplaceConsent} label="새 사진도 본인 또는 동의받은 사람의 사진입니다" />
                    )}
                    <div className="flex gap-2">
                      <button onClick={saveCharConditions} disabled={savingChar || (editingChar.is_photo_real && !editingChar.consent_given)}
                        className="flex-1 px-3 py-1.5 text-xs font-bold bg-purple-600 text-white rounded-full hover:bg-purple-700 transition-colors disabled:opacity-50">
                        {savingChar ? '저장 중...' : '저장'}
                      </button>
                      {editingChar.is_photo_real ? (
                        <label
                          title={replaceConsent ? '' : '사진 교체 전 위 동의를 체크해 주세요'}
                          className={`flex-1 flex items-center justify-center px-3 py-1.5 text-xs font-bold bg-blue-600 text-white rounded-full transition-colors ${replaceConsent ? 'hover:bg-blue-700 cursor-pointer' : 'opacity-50 cursor-not-allowed'}`}>
                          사진 교체
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            multiple
                            disabled={!replaceConsent}
                            className="hidden"
                            onChange={async (e) => {
                              const files = Array.from(e.target.files || []).slice(0, 3);
                              if (!files.length) return;
                              try {
                                const fd = new FormData();
                                for (const f of files) fd.append('files', f);
                                const { data } = await api.post(`/characters/${c.id}/photos/replace?consent_given=${replaceConsent}`, fd, { headers: { 'Content-Type': 'multipart/form-data' } });
                                setEditingChar(prev => ({ ...prev, reference_photos: data.reference_photos || [] }));
                                setReplaceConsent(false); // 다음 교체 때 다시 묻기
                                setCacheBuster(Date.now());
                              } catch (err) {
                                setCharPhotoError(err.response?.data?.detail || err.message);
                              }
                              e.target.value = '';
                            }}
                          />
                        </label>
                      ) : (
                        <button onClick={() => saveAndRegenerate(c.id)} disabled={savingChar || !!job}
                          className="flex-1 px-3 py-1.5 text-xs font-bold bg-comic-orange text-white rounded-full hover:bg-orange-600 transition-colors disabled:opacity-50">
                          조건 저장 + 재생성 (2패킷)
                        </button>
                      )}
                      <button onClick={() => setEditingChar(null)}
                        className="px-3 py-1.5 text-xs font-bold text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300 transition-colors">
                        취소
                      </button>
                    </div>
                  </div>
                )}

                {/* 사진 캐릭터: 사진 미업로드 안내 */}
                {c.is_photo_real && (!c.reference_photos || c.reference_photos.length === 0) && (
                  <div className="mt-2 px-3 py-2 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 rounded-lg">
                    <p className="text-[11px] font-bold text-amber-600 dark:text-amber-400">
                      사진 없음 — 카드를 눌러 동의 체크 후 사진을 업로드하세요.
                    </p>
                  </div>
                )}
                {/* 실사 캐릭터: 시트 대신 참고 사진(첫 장 = 정면) */}
                {c.is_photo_real && c.reference_photos?.length > 0 && (
                  <div className="flex gap-2 mt-2 overflow-x-auto">
                    {c.reference_photos.map((url, idx) => {
                      const label = idx === 0 ? '정면' : `사진 ${idx + 1}`;
                      return (
                        <div key={idx} className="flex-shrink-0 cursor-pointer" onClick={() => setLightbox({ url: imageUrl(url), label: `${c.name} — ${label}` })}>
                          <img
                            src={imageUrl(url)}
                            alt={label}
                            className="w-20 h-20 object-cover rounded-lg border border-blue-300 dark:border-blue-700 hover:ring-2 hover:ring-blue-400 transition-all"
                          />
                          <div className="text-[10px] text-center text-gray-500 dark:text-gray-400 mt-1">{label}</div>
                        </div>
                      );
                    })}
                  </div>
                )}
                {!c.is_photo_real && c.images && c.images.length > 0 && (() => {
                  const LABEL_MAP = { '정면': '정면', 'expressions': '표정 시트', 'smile': '😊', 'angry': '😠', 'front': '정면' };
                  const displayLabel = (img) => LABEL_MAP[img.label] || LABEL_MAP[img.type] || img.label || img.type;
                  // (103) 정면 → 표정 시트 순서 보장
                  const IMG_ORDER = { front: 0, '정면': 0, expressions: 1 };
                  const sorted = [...c.images].sort((a, b) => (IMG_ORDER[a.type] ?? 9) - (IMG_ORDER[b.type] ?? 9));
                  return (
                    <div className="flex gap-2 mt-2 overflow-x-auto">
                      {sorted.map((img, idx) => (
                        <div key={idx} className="flex-shrink-0 cursor-pointer" onClick={() => setLightbox({ url: imageUrl(img.url), label: `${c.name} — ${displayLabel(img)}` })}>
                          <img
                            src={imageUrl(img.url)}
                            alt={displayLabel(img)}
                            className={`${img.type === 'expressions' ? 'w-40 h-20' : 'w-20 h-20'} object-cover rounded-lg border border-border dark:border-zinc-600 hover:ring-2 hover:ring-purple-400 transition-all`}
                          />
                          <div className="text-[10px] text-center text-gray-500 dark:text-gray-400 mt-1">{displayLabel(img)}</div>
                        </div>
                      ))}
                    </div>
                  );
                })()}
              </div>
            ))}
          </div>
        ) : (
          hasStyle && (
            <p className="text-sm font-bold text-gray-400 dark:text-zinc-500">
              {scriptChars.length > 0
                ? `대본 등장인물(${scriptChars.map((sc) => sc.name || sc.ref_key).join(', ')})의 모습을 정해주세요 — 불러오기 / 자동 생성 / 사진`
                : '대본 등장인물의 모습을 정해주세요 — 불러오기 / 자동 생성 / 사진'}
            </p>
          )
        )}
      </div>

      {/* 장소 — 간소화: 새 에피소드는 안내만, 기존 에피소드는 읽기 전용 요약 */}
      {/* 광고 purpose: 장소는 콘티 자동 시 AI가 설정 → 숨김 */}
      {!isAdPurpose && <div className="glass-card p-6">
        <h2 className="text-lg font-bold font-serif text-ink-black dark:text-white flex items-center gap-2 mb-3">
          <MapPin size={20} className="text-emerald-500" /> 장소
        </h2>
        {!hasLocations ? (
          <p className="text-sm text-gray-500 dark:text-gray-400">
            장소는 다음 단계(<strong>콘티&장소</strong>)에서 정리해요
          </p>
        ) : (
          <div className="space-y-2">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {locations.map((l) => (
                <div key={l.id} className="flex items-center gap-3 p-3 border border-border dark:border-zinc-700 rounded-xl bg-white/50 dark:bg-zinc-800/50">
                  {(l.image_url || l.images?.[0]?.url || l.converted_photo_url || l.reference_photo_url) && (
                    <img src={imageUrl(l.image_url || l.images?.[0]?.url || l.converted_photo_url || l.reference_photo_url)} alt={l.name} className="w-16 h-12 object-cover rounded-lg border border-border dark:border-zinc-600 flex-shrink-0" />
                  )}
                  <div className="min-w-0">
                    <div className="font-bold text-sm text-ink-black dark:text-white truncate">{l.name}</div>
                    <div className="text-xs text-gray-400 dark:text-gray-500">{l.ref_key}</div>
                  </div>
                </div>
              ))}
            </div>
            <p className="text-xs text-gray-400 dark:text-gray-500">
              장소 편집은 <strong>콘티&장소</strong> 단계에서 가능합니다
            </p>
          </div>
        )}
      </div>}

      {/* 제품 자산 — story: 기존 위치 (장소 뒤) */}
      {!isAdPurpose && renderProductSection()}

      {/* 참고 광고 — 광고 purpose만 */}
      {renderRefAdsSection()}

      {/* ── 제품 추가/편집 모달 ── */}
      {productModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50" onClick={closeProductModal}>
          <div className="bg-white dark:bg-zinc-900 rounded-2xl border-2 border-border dark:border-zinc-700 shadow-2xl w-full max-w-md max-h-[85vh] overflow-y-auto mx-4" onClick={e => e.stopPropagation()}>
            {/* 헤더 */}
            <div className="flex items-center justify-between px-5 py-4 border-b border-border dark:border-zinc-700">
              <h3 className="font-bold font-serif text-ink-black dark:text-white flex items-center gap-2">
                <Package size={18} className="text-amber-500" /> {productModal.productId ? '제품 편집' : '제품 추가'}
              </h3>
              <button onClick={closeProductModal} className="p-1 hover:bg-gray-100 dark:hover:bg-zinc-800 rounded-lg"><X size={18} className="text-gray-500" /></button>
            </div>

            <div className="p-5 space-y-4">
              {/* 사진 업로드 */}
              <div>
                <label className="text-xs font-bold text-gray-600 dark:text-gray-400 mb-1 block">제품 사진 (필수)</label>
                <p className="text-[10px] text-gray-400 dark:text-gray-500 mb-2">흰 배경이면 더 좋아요</p>
                <div className="flex items-center gap-3">
                  {modalPhotoPreview ? (
                    <img src={modalPhotoPreview} alt="제품" className="w-20 h-20 object-contain rounded-lg border border-border dark:border-zinc-700 bg-[url('data:image/svg+xml,<svg xmlns=%22http://www.w3.org/2000/svg%22 width=%228%22 height=%228%22><rect width=%224%22 height=%224%22 fill=%22%23ccc%22/><rect x=%224%22 y=%224%22 width=%224%22 height=%224%22 fill=%22%23ccc%22/></svg>')]" />
                  ) : (
                    <div className="w-20 h-20 border-2 border-dashed border-gray-300 dark:border-zinc-600 rounded-lg flex items-center justify-center">
                      <Upload size={20} className="text-gray-400" />
                    </div>
                  )}
                  <label className="cursor-pointer px-3 py-2 text-xs font-bold text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-700 rounded-lg hover:bg-amber-100 dark:hover:bg-amber-900/40 transition-colors">
                    {modalPhotoPreview ? '변경' : '사진 선택'}
                    <input type="file" accept="image/*" className="hidden" onChange={(e) => {
                      const f = e.target.files[0];
                      if (f) { setModalProductPhoto(f); setModalPhotoPreview(URL.createObjectURL(f)); }
                    }} />
                  </label>
                </div>
              </div>

              {/* 들고 사진 (선택) */}
              <div>
                <label className="text-xs font-bold text-gray-600 dark:text-gray-400 mb-1 block">들고 찍은 사진 (선택)</label>
                <p className="text-[10px] text-gray-400 dark:text-gray-500 mb-2">크기를 자동으로 맞춰요</p>
                <div className="flex items-center gap-3">
                  {modalHoldingPreview ? (
                    <img src={modalHoldingPreview} alt="들고 사진" className="w-20 h-20 object-cover rounded-lg border border-border dark:border-zinc-700" />
                  ) : (
                    <div className="w-20 h-20 border-2 border-dashed border-gray-200 dark:border-zinc-700 rounded-lg flex items-center justify-center">
                      <span className="text-[10px] text-gray-300 dark:text-gray-600">선택</span>
                    </div>
                  )}
                  <label className="cursor-pointer px-3 py-2 text-xs font-bold text-gray-500 dark:text-gray-400 bg-gray-50 dark:bg-zinc-800 border border-border dark:border-zinc-700 rounded-lg hover:bg-gray-100 dark:hover:bg-zinc-700 transition-colors">
                    {modalHoldingPreview ? '변경' : '사진 선택'}
                    <input type="file" accept="image/*" className="hidden" onChange={(e) => {
                      const f = e.target.files[0];
                      if (f) { setModalHoldingPhoto(f); setModalHoldingPreview(URL.createObjectURL(f)); }
                    }} />
                  </label>
                </div>
              </div>

              {/* 분석 버튼 */}
              {productModal.step === 'upload' && (
                <button
                  onClick={handleModalAnalyze}
                  disabled={analyzing || (!modalProductPhoto && !modalPhotoPreview)}
                  className="w-full flex items-center justify-center gap-2 px-4 py-3 bg-amber-500 text-white rounded-xl text-sm font-bold hover:bg-amber-600 disabled:opacity-50 transition-colors"
                >
                  {analyzing ? <><RefreshCw size={14} className="animate-spin" /> 분석 중...</> : <><Sparkles size={14} /> 분석</>}
                </button>
              )}

              {/* 분석 결과 폼 */}
              {productModal.step === 'result' && (
                <div className="space-y-3 border-t border-border dark:border-zinc-700 pt-4">
                  <div>
                    <label className="text-xs font-bold text-gray-600 dark:text-gray-400 mb-1 block">제품명</label>
                    <input
                      type="text" value={modalForm.name} onChange={e => setModalForm(p => ({ ...p, name: e.target.value }))}
                      className="w-full px-3 py-2 border-2 border-border dark:border-zinc-700 rounded-lg bg-white dark:bg-zinc-800 text-sm font-bold text-ink-black dark:text-white focus:border-amber-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-gray-600 dark:text-gray-400 mb-1 block">한글 이름</label>
                    <input
                      type="text" value={modalForm.name_ko} onChange={e => setModalForm(p => ({ ...p, name_ko: e.target.value }))}
                      className="w-full px-3 py-2 border-2 border-border dark:border-zinc-700 rounded-lg bg-white dark:bg-zinc-800 text-sm font-bold text-ink-black dark:text-white focus:border-amber-500 focus:outline-none"
                      placeholder="한글 제품명"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-gray-600 dark:text-gray-400 mb-1 block">색상</label>
                    <input
                      type="text" value={modalForm.colors} onChange={e => setModalForm(p => ({ ...p, colors: e.target.value }))}
                      className="w-full px-3 py-2 border-2 border-border dark:border-zinc-700 rounded-lg bg-white dark:bg-zinc-800 text-sm text-ink-black dark:text-white focus:border-amber-500 focus:outline-none"
                      placeholder="green, white, silver"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-gray-600 dark:text-gray-400 mb-1 block">라벨 글자</label>
                    <p className="text-[10px] text-gray-400 dark:text-gray-500 mb-1">이 글자가 그림에 그대로 들어가요</p>
                    <textarea
                      value={modalForm.label_text} onChange={e => setModalForm(p => ({ ...p, label_text: e.target.value }))}
                      rows={2}
                      className="w-full px-3 py-2 border-2 border-border dark:border-zinc-700 rounded-lg bg-white dark:bg-zinc-800 text-sm text-ink-black dark:text-white focus:border-amber-500 focus:outline-none resize-none"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-gray-600 dark:text-gray-400 mb-1 block">형태</label>
                    <div className="flex flex-wrap gap-1.5">
                      {SHAPE_CHIPS.map(s => (
                        <button key={s.key}
                          onClick={() => setModalForm(p => ({ ...p, shape: s.key }))}
                          className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition-colors ${modalForm.shape === s.key ? 'bg-amber-500 text-white' : 'bg-gray-100 dark:bg-zinc-800 text-gray-600 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-zinc-700'}`}
                        >{s.label}</button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <label className="text-xs font-bold text-gray-600 dark:text-gray-400 mb-1 block">
                      크기
                      {productModal.sizeRatio > 0 && (
                        <span className="ml-2 text-[10px] font-normal text-blue-500">손 길이의 {productModal.sizeRatio}배</span>
                      )}
                    </label>
                    <div className="flex flex-wrap gap-1.5">
                      {SIZE_CHIPS.map(s => (
                        <button key={s.key}
                          onClick={() => setModalForm(p => ({ ...p, size_hint: s.key }))}
                          className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition-colors ${modalForm.size_hint === s.key ? 'bg-blue-500 text-white' : 'bg-gray-100 dark:bg-zinc-800 text-gray-600 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-zinc-700'}`}
                        >{s.label}</button>
                      ))}
                    </div>
                  </div>

                  {/* 저장 / 재분석 */}
                  <div className="flex gap-2 pt-2">
                    <button
                      onClick={() => setProductModal(prev => ({ ...prev, step: 'upload' }))}
                      className="flex-1 px-3 py-2.5 text-xs font-bold text-gray-500 dark:text-gray-400 border border-border dark:border-zinc-700 rounded-xl hover:bg-gray-50 dark:hover:bg-zinc-800"
                    >다시 분석</button>
                    <button
                      onClick={handleModalSave}
                      disabled={!modalForm.name.trim()}
                      className="flex-1 px-3 py-2.5 text-xs font-bold text-white bg-amber-500 rounded-xl hover:bg-amber-600 disabled:opacity-50 transition-colors"
                    >저장</button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {error && (
        <div className="flex items-start gap-2 p-3 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-xl">
          <AlertTriangle size={16} className="text-red-500 mt-0.5 flex-shrink-0" />
          <div className="flex-1">
            <p className="text-sm font-bold text-red-600 dark:text-red-400">{error}</p>
          </div>
          <button onClick={() => setError('')} className="text-red-400 hover:text-red-600 dark:hover:text-red-300 flex-shrink-0"><X size={14} /></button>
        </div>
      )}

      {canApprove && (
        <button
          onClick={handleApprove}
          disabled={approving}
          className="flex items-center gap-1.5 px-5 py-2.5 bg-green-600 dark:bg-green-600 text-white rounded-full text-sm font-bold hover:bg-green-700 hover:-translate-y-0.5 transition-all shadow-sm disabled:opacity-50"
        >
          <Check size={14} /> {approving ? '승인 중...' : purpose === 'onecut_ad' ? '승인하고 STEP 3 완성으로 →' : ['instatoon_ad', 'brand_series'].includes(purpose) ? '승인하고 STEP 4 완성으로 →' : '승인하고 STEP 4 콘티·장소로 →'}
        </button>
      )}

      {/* Lightbox modal */}
      {lightbox && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70" onClick={() => setLightbox(null)}>
          <div className="relative max-w-3xl max-h-[90vh] p-2" onClick={(e) => e.stopPropagation()}>
            <button onClick={() => setLightbox(null)} className="absolute -top-3 -right-3 bg-white dark:bg-zinc-800 rounded-full p-1 shadow-lg z-10 hover:bg-gray-100 dark:hover:bg-zinc-700">
              <X size={18} />
            </button>
            <img src={lightbox.url} alt={lightbox.label} className="max-w-full max-h-[85vh] rounded-xl shadow-2xl" />
            <div className="text-center text-white text-sm font-bold mt-2">{lightbox.label}</div>
          </div>
        </div>
      )}

      {/* 토스트 — z-[80]: 모달(z-50) 위에 표시 */}
      {toast && (
        <div className="fixed bottom-24 left-1/2 -translate-x-1/2 z-[80] px-5 py-2.5 bg-green-600 text-white text-sm font-bold rounded-full shadow-lg animate-pulse pointer-events-none">
          {toast}
        </div>
      )}

      {/* P3: 캐릭터 피커 모달 */}
      {showPicker && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50" onClick={() => { setShowPicker(false); setMappingState(null); setReplaceState(null); }}>
          <div className="bg-white dark:bg-zinc-900 rounded-2xl border-2 border-border dark:border-zinc-700 shadow-2xl w-full max-w-lg max-h-[80vh] flex flex-col" onClick={e => e.stopPropagation()}>
            {/* 헤더 */}
            <div className="flex items-center justify-between px-5 py-4 border-b border-border dark:border-zinc-700">
              <div>
                <h3 className="font-bold font-serif text-ink-black dark:text-white flex items-center gap-2">
                  <Library size={18} className="text-purple-500" /> 캐릭터 불러오기
                </h3>
                {styles?.preset_key && (
                  <p className="text-[11px] text-gray-400 dark:text-gray-500 mt-0.5 ml-7">그림체: {styleKo(styles.preset_key)}</p>
                )}
              </div>
              <button onClick={() => { setShowPicker(false); setMappingState(null); setReplaceState(null); }} className="p-1 hover:bg-gray-100 dark:hover:bg-zinc-800 rounded-lg">
                <X size={18} className="text-gray-500" />
              </button>
            </div>

            {/* ref_key 매핑 드롭다운 */}
            {mappingState && (
              <div className="mx-4 mt-3 p-4 bg-purple-50 dark:bg-purple-900/20 border border-purple-200 dark:border-purple-800 rounded-xl">
                <p className="text-sm font-bold text-purple-700 dark:text-purple-300 mb-2">
                  &ldquo;{mappingState.characterName}&rdquo;을 대본의 어느 인물로 쓸까요?
                </p>
                <select
                  value={mappingChoice}
                  onChange={(e) => setMappingChoice(e.target.value)}
                  className="w-full px-3 py-2 border border-purple-300 dark:border-purple-700 rounded-lg bg-white dark:bg-zinc-800 text-sm font-bold text-ink-black dark:text-white mb-3"
                >
                  {mappingState.candidates.map(k => (
                    <option key={k} value={k}>{k}</option>
                  ))}
                </select>
                <div className="flex gap-2">
                  <button onClick={() => setMappingState(null)} className="px-3 py-1.5 text-xs font-bold text-gray-500 dark:text-gray-400 border border-border dark:border-zinc-700 rounded-lg">취소</button>
                  <button onClick={confirmMapping} className="px-3 py-1.5 text-xs font-bold text-white bg-purple-600 rounded-lg hover:bg-purple-700">확인</button>
                </div>
              </div>
            )}

            {/* (98) 그림체 불일치 확인 */}
            {styleConfirm && (
              <div className="mx-4 mt-3 p-4 bg-orange-50 dark:bg-orange-900/20 border border-orange-200 dark:border-orange-800 rounded-xl">
                <p className="text-sm font-bold text-orange-700 dark:text-orange-300 mb-2">
                  그림체가 조금 달라질 수 있어요
                </p>
                <p className="text-xs text-orange-600 dark:text-orange-400 mb-3">
                  현재 스타일과 다른 그림체({styleKo(styleConfirm.charStyle)})로 만든 캐릭터입니다.
                </p>
                <div className="flex gap-2">
                  <button onClick={() => setStyleConfirm(null)} className="px-3 py-1.5 text-xs font-bold text-gray-500 dark:text-gray-400 border border-border dark:border-zinc-700 rounded-lg">취소</button>
                  <button onClick={() => linkCharacter(styleConfirm.charId, styleConfirm.overrideRefKey)} className="px-3 py-1.5 text-xs font-bold text-white bg-orange-500 rounded-lg hover:bg-orange-600">그래도 바꾸기</button>
                </div>
              </div>
            )}

            {/* 교체 선택 (brand_series 2명 상한) */}
            {replaceState && (
              <div className="mx-4 mt-3 p-4 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 rounded-xl">
                <p className="text-sm font-bold text-amber-700 dark:text-amber-300 mb-2">
                  누구와 바꿀까요? &ldquo;{replaceState.newCharName}&rdquo;(으)로 교체합니다.
                </p>
                <div className="flex flex-col gap-2">
                  {replaceState.existing.map(ex => (
                    <button key={ex.id}
                      onClick={async () => {
                        try {
                          await api.delete(`/projects/${projectId}/episodes/${episodeId}/characters/${ex.id}/link?force=true`);
                          setReplaceState(null);
                          await linkCharacter(replaceState.newCharId);
                        } catch (err2) { setPickerError(err2.response?.data?.detail || err2.message); }
                      }}
                      className="px-3 py-2 text-xs font-bold text-amber-800 dark:text-amber-200 bg-amber-100 dark:bg-amber-900/40 rounded-lg hover:bg-amber-200 dark:hover:bg-amber-900/60 transition-colors"
                    >
                      {ex.name} 교체
                    </button>
                  ))}
                  <button onClick={() => setReplaceState(null)} className="px-3 py-1.5 text-xs font-bold text-gray-500 dark:text-gray-400">취소</button>
                </div>
              </div>
            )}

            {/* 탭 */}
            {!mappingState && !replaceState && (() => {
              const styleName = styles?.preset_key
                ? styleKo(styles.preset_key)
                : '';
              return (
              <div className="flex border-b border-border dark:border-zinc-700">
                <button
                  onClick={() => setPickerTab('project')}
                  className={`flex-1 py-2.5 text-xs font-bold transition-colors ${pickerTab === 'project' ? 'text-purple-600 dark:text-purple-400 border-b-2 border-purple-600 dark:border-purple-400' : 'text-gray-500 dark:text-gray-400 hover:text-gray-700'}`}
                >
                  이 작품 ({projectChars.length})
                </button>
                <button
                  onClick={() => setPickerTab('library')}
                  className={`flex-1 py-2.5 text-xs font-bold transition-colors ${pickerTab === 'library' ? 'text-yellow-600 dark:text-yellow-400 border-b-2 border-yellow-600 dark:border-yellow-400' : 'text-gray-500 dark:text-gray-400 hover:text-gray-700'}`}
                >
                  <span className="inline-flex items-center gap-1"><Star size={12} /> 내 캐릭터 ({libraryChars.length})</span>
                </button>
                {isAdPurpose && (
                  <button
                    onClick={() => setPickerTab('preset')}
                    className={`flex-1 py-2.5 text-xs font-bold transition-colors ${pickerTab === 'preset' ? 'text-orange-600 dark:text-orange-400 border-b-2 border-orange-600 dark:border-orange-400' : 'text-gray-500 dark:text-gray-400 hover:text-gray-700'}`}
                  >
                    프리셋 ({presetChars.length})
                  </button>
                )}
              </div>
              );
            })()}

            {/* 에러 메시지 */}
            {pickerError && !pickerError.startsWith('__other_style_count__') && (
              <div className="mx-4 mt-3 px-3 py-2 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg text-red-600 dark:text-red-400 text-xs font-bold">
                {pickerError}
              </div>
            )}

            {/* 목록 */}
            {!mappingState && !replaceState && (
            <div className="flex-1 overflow-y-auto p-4">
              {pickerLoading ? (
                <p className="text-center text-sm text-gray-400 dark:text-gray-500 py-8">불러오는 중...</p>
              ) : (
                <>
                  {pickerTab === 'project' && projectChars.length === 0 && (
                    <div className="text-center py-8">
                      <p className="text-sm text-gray-400 dark:text-gray-500">
                        {styleKo(styles?.preset_key)} 캐릭터가 아직 없어요
                      </p>
                      <p className="text-xs text-gray-400 dark:text-gray-500 mt-1">
                        새로 만들거나 다른 스타일을 선택하세요
                        {pickerError?.startsWith('__other_style_count__') && (
                          <span className="text-purple-500 dark:text-purple-400"> (다른 스타일 캐릭터 {pickerError.replace('__other_style_count__', '')}개)</span>
                        )}
                      </p>
                    </div>
                  )}
                  {pickerTab === 'library' && libraryChars.length === 0 && (
                    <div className="text-center py-8">
                      <p className="text-sm text-gray-400 dark:text-gray-500">{isAdPurpose ? '다른 작품에서 만든 캐릭터가 없어요.' : '내 라이브러리에 캐릭터가 없습니다.'}</p>
                      <p className="text-xs text-gray-400 dark:text-gray-500 mt-1">{isAdPurpose ? '다른 작품에서 캐릭터를 먼저 만들어 보세요.' : '캐릭터 카드의 ⭐ 버튼으로 등록할 수 있어요.'}</p>
                    </div>
                  )}
                  {pickerTab === 'preset' && presetChars.length === 0 && (
                    <div className="text-center py-8">
                      <p className="text-sm text-gray-400 dark:text-gray-500">프리셋 캐릭터가 없어요.</p>
                    </div>
                  )}
                  <div className="grid grid-cols-2 gap-3">
                    {(pickerTab === 'project' ? projectChars : pickerTab === 'library' ? libraryChars : presetChars).map(c => (
                      <div
                        key={c.id}
                        className="relative flex flex-col items-center gap-2 p-3 border-2 rounded-xl bg-white/50 dark:bg-zinc-800/50 hover:-translate-y-0.5 transition-all cursor-pointer border-border dark:border-zinc-700 hover:border-purple-400 dark:hover:border-purple-500"
                        onClick={() => linkCharacter(c.id)}
                      >
                        {pickerTab === 'project' && c.episode_count === 0 && (
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              if (window.confirm(`'${c.name || c.ref_key}'을(를) 완전히 삭제합니다. 이미지 파일도 함께 삭제되며 되돌릴 수 없습니다.`)) {
                                deleteCharacter(c.id).then(() => {
                                  setProjectChars(prev => prev.filter(pc => pc.id !== c.id));
                                });
                              }
                            }}
                            title="캐릭터 완전 삭제"
                            className="absolute top-1.5 right-1.5 p-1 text-gray-300 dark:text-gray-600 hover:text-red-500 dark:hover:text-red-400 rounded-lg hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors z-10"
                          >
                            <Trash2 size={12} />
                          </button>
                        )}
                        {c.front_image_url ? (
                          <img src={imageUrl(c.front_image_url)} alt={c.name} className="w-16 h-16 object-cover rounded-lg border border-border dark:border-zinc-600"
                            onError={e => { e.target.style.display = 'none'; e.target.nextElementSibling && (e.target.nextElementSibling.style.display = 'flex'); }} />
                        ) : null}
                        <div className={`w-16 h-16 rounded-lg bg-gray-100 dark:bg-zinc-700 items-center justify-center ${c.front_image_url ? 'hidden' : 'flex'}`}>
                          <Users size={20} className="text-gray-300 dark:text-gray-600" />
                        </div>
                        <div className="text-center w-full">
                          <div className="font-bold text-sm text-ink-black dark:text-white truncate">
                            {c.name || c.ref_key}
                          </div>
                          <div className="flex items-center justify-center gap-1 flex-wrap mt-0.5">
                            {c.is_photo_real && (
                              <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-blue-100 text-blue-600 dark:bg-blue-900/30 dark:text-blue-400">{c.is_animal ? '캐릭터' : '사진'}</span>
                            )}
                            {c.is_preset && (
                              <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-400">프리셋</span>
                            )}
                            {c.style && (
                              <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-purple-50 text-purple-500 dark:bg-purple-900/20 dark:text-purple-400">{styleKo(c.style)}</span>
                            )}
                          </div>
                          {pickerTab === 'library' && c.project_title && (
                            <div className="text-[9px] text-gray-400 dark:text-gray-500 truncate mt-0.5">{c.project_title}</div>
                          )}
                          {c.episode_count != null && (
                            <div className="text-[10px] text-gray-400 dark:text-gray-500">{c.episode_count}개 작품에서 사용 중</div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// ── 연출 강도 선택 ──
const DRAMA_LEVELS = [
  { value: 'light', label: '담백', desc: '효과 없이 깔끔' },
  { value: 'normal', label: '보통', desc: '감정에 맞는 효과 2~3개' },
  { value: 'strong', label: '과장', desc: '집중선·과장 포즈까지' },
];

function DramaLevelSelector({ projectId, episodeId, gateStatus, onRefresh }) {
  const isAd = gateStatus?.is_ad ?? false;
  const current = gateStatus?.drama_level || (isAd ? 'light' : 'normal');
  const [saving, setSaving] = useState(false);

  const set = async (level) => {
    if (saving || level === current) return;
    setSaving(true);
    try {
      await api.post(`/projects/${projectId}/episodes/${episodeId}/drama-level`, { drama_level: level });
      await onRefresh();
    } catch (err) {
      setToast(err.response?.data?.detail || '저장하지 못했어요'); setTimeout(() => setToast(''), 4000);;
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="glass-card p-6">
      <h2 className="text-lg font-bold font-serif text-ink-black dark:text-white flex items-center gap-2 mb-1">
        <Sparkles size={20} className="text-amber-500" />
        연출 강도
      </h2>
      <p className="text-xs text-gray-500 dark:text-gray-400 mb-4 break-keep">
        감정·행동에 맞는 만화 효과(반짝이·집중선·땀방울 등)를 모델이 직접 그려요
      </p>
      <div className="flex gap-2">
        {DRAMA_LEVELS.map(({ value, label, desc }) => {
          const selected = current === value;
          return (
            <button
              key={value}
              onClick={() => set(value)}
              disabled={saving}
              className={`flex-1 flex flex-col items-center gap-1 px-3 py-3 rounded-xl text-sm font-bold border-2 transition-all
                ${selected
                  ? 'bg-amber-50 dark:bg-amber-900/20 border-amber-500 text-amber-600 dark:text-amber-400'
                  : 'bg-white dark:bg-zinc-800 border-border dark:border-zinc-700 text-gray-500 dark:text-gray-400 hover:border-amber-400 dark:hover:border-amber-500'}
                ${saving ? 'opacity-60' : 'cursor-pointer'}`}
            >
              <span>{label}</span>
              <span className="text-[10px] font-normal text-gray-400 dark:text-gray-500 break-keep">{desc}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
