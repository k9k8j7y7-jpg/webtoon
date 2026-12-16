import axios from 'axios';

const API_BASE = import.meta.env.VITE_API_URL || '/WEBTOON';

const api = axios.create({
  baseURL: `${API_BASE}/api/v1`,
  headers: { 'Content-Type': 'application/json' },
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

api.interceptors.response.use(
  (res) => res,
  (err) => {
    // 앱 시작 시 /me 확인은 예외 — 만료 토큰이면 지우기만 하고 공개 페이지(랜딩·뷰어·작가)에 머문다.
    // 보호 페이지는 ProtectedRoute가 로그인으로 보낸다
    if (err.response?.status === 401 && err.config?.url === '/me') {
      localStorage.removeItem('token');
    } else if (err.response?.status === 401) {
      localStorage.removeItem('token');
      const path = window.location.pathname.replace(/^\/WEBTOON/, '') || '/';
      if (path !== '/' && path !== '/login') {
        sessionStorage.setItem('login_redirect', path);
      }
      window.location.href = '/WEBTOON/login';
    }
    if (err.response?.status === 402) {
      const d = err.response.data?.detail;
      if (d?.message) {
        window.dispatchEvent(new CustomEvent('packet-shortage', { detail: d }));
      }
    }
    return Promise.reject(err);
  }
);

export default api;

// job 저장소는 서버 메모리라 재시작되면 job이 사라진다(404) — 호출부는 err.jobLost로 판별
export const JOB_LOST_MESSAGE = '서버가 재시작되어 진행 상태를 확인할 수 없어요 — 생성된 컷을 다시 불러옵니다';

// (224) 안전 정책 차단이면 전용 안내 문장, 아니면 null — 작업 실패(err)·부분 실패(job.result의 항목) 공용
export const SAFETY_BLOCKED = 'safety_blocked';
export function safetyNotice(errOrJob) {
  if (errOrJob?.code === SAFETY_BLOCKED) return errOrJob.message;
  const d = errOrJob?.response?.data?.detail; // 작업이 아닌 바로 응답하는 API(400)
  if (typeof d === 'string' && d.startsWith('안전 정책에 걸려')) return d;
  const r = errOrJob?.result;
  const items = [...(r?.cuts || []), ...(r?.characters || []), ...(r?.locations || [])];
  return items.find((x) => x.error_code === SAFETY_BLOCKED)?.error || null;
}

// Job 폴링 헬퍼 — 안전장치 포함
export async function pollJob(jobId, onProgress, intervalMs = 2000) {
  const MAX_POLLS = 1800; // ~60분
  // 서버 재시작 대기(진행 중 작업 완료까지 수 분) 동안 연결 실패·502/503/504를 견디는 시간
  const TRANSIENT_BUDGET_MS = 5 * 60 * 1000;
  let polls = 0;
  let firstFailureAt = null;

  while (polls < MAX_POLLS) {
    try {
      const { data } = await api.get(`/jobs/${jobId}`, { timeout: 10000 });
      firstFailureAt = null; // 성공 시 리셋
      onProgress?.(data);
      if (data.status === 'completed' || data.status === 'completed_partial') return data;
      // (224) 서버가 화면용 문장으로 바꿔 준 안내. code=safety_blocked면 안전 정책 차단
      if (data.status === 'failed') throw Object.assign(new Error(data.error || '만들지 못했어요. 잠시 후 다시 시도해 주세요'), { code: data.error_code });
    } catch (err) {
      const status = err.response?.status;
      if (status === 404) throw Object.assign(new Error(JOB_LOST_MESSAGE), { jobLost: true });
      // 그 밖의 서버 응답 에러(4xx/5xx)는 즉시 전파. 게이트웨이 에러(재시작 중)는 재시도
      if (err.response && ![502, 503, 504].includes(status)) throw err;
      if (!err.response && !err.isAxiosError) throw err; // job failed 등 비네트워크 에러
      firstFailureAt ??= Date.now();
      if (Date.now() - firstFailureAt > TRANSIENT_BUDGET_MS) {
        throw new Error('네트워크 연결이 불안정합니다. 잠시 후 다시 시도해주세요.');
      }
    }
    polls++;
    await new Promise((r) => setTimeout(r, intervalMs));
  }
  throw new Error('작업 시간이 초과되었습니다. 페이지를 새로고침 후 확인해주세요.');
}
