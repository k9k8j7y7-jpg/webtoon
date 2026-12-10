import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { BarChart3, Plus, ChevronRight, Loader2 } from 'lucide-react';
import api from '../api/client';
import { useAuth } from '../contexts/AuthContext';
import { KIND_LABEL } from '../utils/marketingLabels';

const STATUS_LABEL = { draft: '입력 중', queued: '분석 중', running: '분석 중', done: '', failed: '분석 실패' };

export default function MarketingListPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  const load = () => {
    setError('');
    api.get('/marketing/reports')
      .then(({ data }) => setData(data))
      .catch((err) => setError(err.response?.data?.detail || '리포트를 불러오지 못했어요'));
  };
  useEffect(() => { if (user?.features?.marketing) load(); }, [user]);

  if (user && !user.features?.marketing) {
    return <div className="max-w-2xl mx-auto glass-card p-8 text-center text-sm text-gray-500 dark:text-gray-400">아직 준비 중인 기능이에요</div>;
  }

  return (
    <div className="max-w-2xl mx-auto space-y-4" data-testid="marketing-list">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl font-bold text-ink-black dark:text-white flex items-center gap-2">
            <BarChart3 size={20} className="text-comic-orange" /> 내 마케팅
          </h1>
          <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5 break-keep">손님이 왜 사는지 분석하고, 뭘 만들지 제시해드려요</p>
        </div>
        <button
          type="button"
          onClick={() => navigate('/marketing/new')}
          data-testid="marketing-new-btn"
          className="shrink-0 flex items-center gap-1 px-4 py-2 rounded-full bg-comic-orange text-white text-sm font-bold hover:opacity-90"
        >
          <Plus size={16} /> 새 리포트
        </button>
      </div>

      {error && (
        <div className="glass-card p-4 text-sm text-red-500 dark:text-red-400 flex items-center justify-between gap-2">
          <span>{error}</span>
          <button type="button" onClick={load} className="text-xs font-bold underline">다시 시도</button>
        </div>
      )}

      {!data && !error && (
        <div className="py-16 text-center text-gray-400"><Loader2 className="inline animate-spin" size={20} /></div>
      )}

      {data && data.reports.length === 0 && (
        <div className="glass-card p-8 text-center space-y-2">
          <p className="font-bold text-ink-black dark:text-white">아직 리포트가 없어요</p>
          <p className="text-xs text-gray-500 dark:text-gray-400 break-keep">제품이나 가게 이름과 한 줄 설명만 있으면 돼요 · 첫 리포트는 무료예요</p>
        </div>
      )}

      {data && data.reports.map((r) => (
        <button
          key={r.id}
          type="button"
          onClick={() => navigate(`/marketing/${r.id}`)}
          className="w-full glass-card p-4 text-left flex items-center gap-3 hover:border-comic-orange transition-colors"
        >
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2">
              <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-comic-orange/15 text-comic-orange">{KIND_LABEL[r.kind] || r.kind}</span>
              <p className="font-bold text-sm text-ink-black dark:text-white truncate">{r.name}</p>
            </div>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
              {r.created_at ? new Date(r.created_at).toLocaleDateString('ko-KR') : ''}
              {STATUS_LABEL[r.status] ? ` · ${STATUS_LABEL[r.status]}` : ` · 진행 ${r.progress.made}/${r.progress.total}`}
            </p>
          </div>
          <ChevronRight size={18} className="text-gray-400 shrink-0" />
        </button>
      ))}
    </div>
  );
}
