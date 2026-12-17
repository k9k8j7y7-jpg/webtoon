import { useState, useEffect, useCallback } from 'react';
import { useNavigate, NavLink, Routes, Route } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import api from '../api/client';
import AdminUnpublish from '../components/AdminUnpublish';

/* ── 통계 카드 ────────────────────────────────── */
function StatCard({ label, value, unit }) {
  return (
    <div className="bg-[#1a1a2e] border border-white/10 rounded-xl p-6 flex flex-col gap-2">
      <span className="text-sm text-gray-400">{label}</span>
      <span className="text-3xl font-bold text-white">
        {value?.toLocaleString() ?? '—'}
        {unit && <span className="text-lg text-gray-400 ml-1">{unit}</span>}
      </span>
    </div>
  );
}

/* ── 대시보드 ─────────────────────────────────── */
function DashboardTab() {
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.get('/admin/stats')
      .then(({ data }) => setStats(data))
      .catch(err => console.error(err))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <div className="text-gray-400 py-12 text-center">로딩 중...</div>;
  if (!stats) return <div className="text-red-400 py-12 text-center">통계 로드 실패</div>;

  return (
    <div>
      <h2 className="text-xl font-bold text-white mb-6">운영 대시보드</h2>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        <StatCard label="전체 회원" value={stats.total_users} unit="명" />
        <StatCard label="오늘 가입" value={stats.today_signups} unit="명" />
        <StatCard label="오늘 이미지 생성" value={stats.today_generations} unit="건" />
        <StatCard label="패킷 판매 누계" value={stats.total_revenue} unit="원" />
        <StatCard label="갤러리 조회수 (전체)" value={stats.today_gallery_views} unit="회" />
      </div>
    </div>
  );
}

/* ── 갤러리 관리 ──────────────────────────────── */
const CATEGORY_OPTIONS = [
  { value: 'short', label: '단편' },
  { value: 'series', label: '연작' },
  { value: 'ad', label: '광고' },
];

const PURPOSE_BADGES = {
  story:        { label: '이야기', color: 'bg-blue-500/20 text-blue-400' },
  onecut_ad:    { label: '한 컷',  color: 'bg-comic-orange/20 text-orange-400' },
  instatoon_ad: { label: '인스타툰', color: 'bg-purple-500/20 text-purple-400' },
  brand_series: { label: '연재',   color: 'bg-cyan-500/20 text-cyan-400' },
  detail_page:  { label: '상세페이지', color: 'bg-emerald-500/20 text-emerald-400' },
};

const PURPOSE_FILTER_CHIPS = [
  { key: 'all', label: '전체' },
  { key: 'onecut_ad', label: '한 컷' },
  { key: 'instatoon_ad', label: '인스타툰' },
  { key: 'brand_series', label: '연재' },
  { key: 'detail_page', label: '상세페이지' },
  { key: 'story', label: '이야기' },
  { key: 'example', label: '예시만' },
  { key: 'public', label: '공개만' },
];

const GATE_LABELS = { gate1: 'G1', gate2: 'G2', gate3: 'G3', gate4: 'G4', gate5: 'G5' };

function GateStatusBadges({ gateStatus }) {
  if (!gateStatus) return <span className="text-gray-600">—</span>;
  return (
    <div className="flex gap-1">
      {Object.entries(GATE_LABELS).map(([key, label]) => {
        const status = gateStatus[key];
        const color = status === 'completed' ? 'bg-green-500/20 text-green-400'
          : status === 'in_progress' ? 'bg-yellow-500/20 text-yellow-400'
          : 'bg-gray-700/30 text-gray-600';
        return (
          <span key={key} className={`text-[10px] px-1.5 py-0.5 rounded font-mono ${color}`}>
            {label}
          </span>
        );
      })}
    </div>
  );
}

function GalleryTab() {
  const [episodes, setEpisodes] = useState([]);
  const [projects, setProjects] = useState([]);
  const [filterProjectId, setFilterProjectId] = useState('');
  const [purposeFilter, setPurposeFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [copiedId, setCopiedId] = useState(null);
  const [editingTitleId, setEditingTitleId] = useState(null);
  const [editingTitleValue, setEditingTitleValue] = useState('');

  const fetchEpisodes = useCallback(() => {
    const params = filterProjectId ? { project_id: filterProjectId } : {};
    api.get('/admin/episodes', { params })
      .then(({ data }) => setEpisodes(data))
      .catch(err => console.error(err))
      .finally(() => setLoading(false));
  }, [filterProjectId]);

  useEffect(() => {
    api.get('/admin/projects')
      .then(({ data }) => setProjects(data))
      .catch(err => console.error(err));
  }, []);

  useEffect(() => {
    setLoading(true);
    fetchEpisodes();
  }, [fetchEpisodes]);

  const handleToggle = async (ep) => {
    const newFeatured = !ep.featured;
    try {
      const { data } = await api.post(`/admin/episodes/${ep.id}/featured`, {
        featured: newFeatured,
        showcase_category: newFeatured ? (ep.showcase_category || null) : ep.showcase_category,
      });
      setEpisodes(prev => prev.map(e => e.id === ep.id ? { ...e, ...data } : e));
    } catch (err) {
      alert('변경 실패: ' + (err.response?.data?.detail || err.message));
    }
  };

  const handleCategoryChange = async (ep, category) => {
    try {
      const { data } = await api.post(`/admin/episodes/${ep.id}/featured`, {
        featured: ep.featured,
        showcase_category: category,
      });
      setEpisodes(prev => prev.map(e => e.id === ep.id ? { ...e, ...data } : e));
    } catch (err) {
      alert('변경 실패: ' + (err.response?.data?.detail || err.message));
    }
  };

  const handleExampleToggle = async (ep) => {
    const newExample = !ep.is_example;
    try {
      const { data } = await api.post(`/admin/episodes/${ep.id}/example`, { is_example: newExample });
      setEpisodes(prev => prev.map(e => e.id === ep.id ? { ...e, ...data } : e));
    } catch (err) {
      alert('변경 실패: ' + (err.response?.data?.detail || err.message));
    }
  };

  const copyUrl = (shareToken) => {
    const url = `${window.location.origin}/WEBTOON/view/${shareToken}`;
    navigator.clipboard.writeText(url).then(() => {
      setCopiedId(shareToken);
      setTimeout(() => setCopiedId(null), 2000);
    });
  };

  const startEditTitle = (ep) => {
    setEditingTitleId(ep.id);
    setEditingTitleValue(ep.title);
  };

  const saveTitle = async (epId) => {
    const title = editingTitleValue.trim();
    if (!title || title.length > 100) {
      alert(!title ? '제목을 입력하세요' : '제목은 100자 이내로 입력하세요');
      return;
    }
    try {
      const { data } = await api.post(`/admin/episodes/${epId}/title`, { title });
      setEpisodes(prev => prev.map(e => e.id === epId ? { ...e, title: data.title } : e));
      setEditingTitleId(null);
    } catch (err) {
      alert('변경 실패: ' + (err.response?.data?.detail || err.message));
    }
  };

  const cancelEditTitle = () => setEditingTitleId(null);

  const filtered = episodes.filter(ep => {
    if (purposeFilter === 'example') return ep.is_example;
    if (purposeFilter === 'public') return ep.is_public;
    if (purposeFilter !== 'all') return ep.purpose === purposeFilter;
    return true;
  });

  if (loading) return <div className="text-gray-400 py-12 text-center">로딩 중...</div>;

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h2 className="text-xl font-bold text-white">갤러리 노출 관리</h2>
        <select
          value={filterProjectId}
          onChange={e => setFilterProjectId(e.target.value)}
          className="bg-[#1a1a2e] border border-white/10 rounded-lg px-3 py-2 text-sm text-gray-300 focus:outline-none focus:border-cyan-500/50"
        >
          <option value="">전체 프로젝트</option>
          {projects.map(p => (
            <option key={p.id} value={p.id}>{p.title}</option>
          ))}
        </select>
      </div>
      {/* 종류 필터 칩 */}
      <div className="flex gap-1.5 mb-4 flex-wrap">
        {PURPOSE_FILTER_CHIPS.map(c => (
          <button key={c.key} onClick={() => setPurposeFilter(c.key)}
            className={`px-2.5 py-1 rounded-full text-[11px] font-bold transition-colors ${
              purposeFilter === c.key ? 'bg-cyan-500 text-white' : 'bg-white/5 text-gray-400 hover:bg-white/10'
            }`}>{c.label}</button>
        ))}
      </div>

      <div className="bg-[#1a1a2e] border border-white/10 rounded-xl overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-white/10 text-gray-400">
              <th className="text-left px-4 py-3 font-medium">ID</th>
              <th className="text-left px-4 py-3 font-medium">제목</th>
              <th className="text-left px-4 py-3 font-medium">종류</th>
              <th className="text-left px-4 py-3 font-medium">소유자</th>
              <th className="text-left px-4 py-3 font-medium">게이트</th>
              <th className="text-center px-4 py-3 font-medium">랜딩 추천</th>
              <th className="text-center px-4 py-3 font-medium">예시</th>
              <th className="text-left px-4 py-3 font-medium">카테고리</th>
              <th className="text-right px-4 py-3 font-medium">조회</th>
              <th className="text-right px-4 py-3 font-medium">좋아요</th>
              <th className="text-center px-4 py-3 font-medium">URL</th>
              <th className="text-center px-4 py-3 font-medium">운영 조치</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map(ep => {
              const pb = PURPOSE_BADGES[ep.purpose] || PURPOSE_BADGES.story;
              const seriesLabel = ep.project_kind === 'series' ? `${ep.project_title} · ` : '';
              return (
              <tr key={ep.id} className="border-b border-white/5 hover:bg-white/[0.02] transition-colors">
                <td className="px-4 py-3 text-gray-500 font-mono text-xs">{ep.id}</td>
                <td className="px-4 py-3 max-w-[200px]">
                  {editingTitleId === ep.id ? (
                    <input
                      autoFocus
                      value={editingTitleValue}
                      onChange={e => setEditingTitleValue(e.target.value)}
                      onKeyDown={e => { if (e.key === 'Enter') saveTitle(ep.id); if (e.key === 'Escape') cancelEditTitle(); }}
                      onBlur={() => saveTitle(ep.id)}
                      maxLength={100}
                      className="w-full bg-[#0d0d1a] border border-cyan-500/50 rounded px-2 py-0.5 text-white text-sm focus:outline-none"
                    />
                  ) : (
                    <span onClick={() => startEditTitle(ep)} className="text-white truncate block cursor-pointer hover:text-cyan-300 transition-colors" title="클릭하여 편집">
                      {seriesLabel}{ep.title}
                    </span>
                  )}
                </td>
                <td className="px-4 py-3">
                  <span className={`px-1.5 py-0.5 text-[10px] rounded font-bold ${pb.color}`}>{pb.label}</span>
                  {ep.is_example && <span className="ml-1 px-1.5 py-0.5 text-[10px] rounded bg-amber-500/20 text-amber-400 font-bold">예시</span>}
                </td>
                <td className="px-4 py-3 text-gray-400 text-xs truncate max-w-[100px]">{ep.owner_nickname}</td>
                <td className="px-4 py-3"><GateStatusBadges gateStatus={ep.gate_status} /></td>
                <td className="px-4 py-3 text-center">
                  <button
                    onClick={() => handleToggle(ep)}
                    className={`w-10 h-5 rounded-full relative transition-colors ${
                      ep.featured ? 'bg-cyan-500' : 'bg-gray-700'
                    }`}
                  >
                    <span className={`absolute top-0.5 w-4 h-4 rounded-full bg-white transition-transform ${
                      ep.featured ? 'left-5' : 'left-0.5'
                    }`} />
                  </button>
                  <div className={`text-[10px] mt-0.5 ${ep.is_public ? 'text-emerald-400' : 'text-gray-600'}`}>
                    {ep.is_public ? '작가 공개' : '비공개'}
                  </div>
                </td>
                <td className="px-4 py-3 text-center">
                  <button
                    onClick={() => handleExampleToggle(ep)}
                    disabled={!ep.is_public && !ep.is_example}
                    className={`w-10 h-5 rounded-full relative transition-colors ${
                      ep.is_example ? 'bg-amber-500'
                        : !ep.is_public ? 'bg-gray-800 opacity-40 cursor-not-allowed'
                        : 'bg-gray-700'
                    }`}
                  >
                    <span className={`absolute top-0.5 w-4 h-4 rounded-full bg-white transition-transform ${
                      ep.is_example ? 'left-5' : 'left-0.5'
                    }`} />
                  </button>
                  {!ep.is_public && !ep.is_example && <div className="text-[10px] mt-0.5 text-gray-500">공개 후 가능</div>}
                  {ep.brief_public && <div className="text-[10px] mt-0.5 text-purple-400">브리프 공개</div>}
                </td>
                <td className="px-4 py-3">
                  <select
                    value={ep.showcase_category || 'short'}
                    onChange={e => handleCategoryChange(ep, e.target.value)}
                    disabled={!ep.featured}
                    className={`bg-transparent border rounded px-2 py-1 text-xs focus:outline-none ${
                      ep.featured
                        ? 'border-white/20 text-gray-300 hover:border-cyan-500/50'
                        : 'border-white/5 text-gray-600 cursor-not-allowed'
                    }`}
                  >
                    {CATEGORY_OPTIONS.map(opt => (
                      <option key={opt.value} value={opt.value}>{opt.label}</option>
                    ))}
                  </select>
                </td>
                <td className="px-4 py-3 text-right text-gray-400 font-mono">{ep.view_count}</td>
                <td className="px-4 py-3 text-right text-gray-400 font-mono">{ep.like_count}</td>
                <td className="px-4 py-3 text-center">
                  {ep.share_token ? (
                    <button
                      onClick={() => copyUrl(ep.share_token)}
                      className="text-xs text-cyan-400 hover:text-cyan-300 transition-colors"
                    >
                      {copiedId === ep.share_token ? '복사됨!' : '복사'}
                    </button>
                  ) : (
                    <span className="text-gray-600 text-xs">—</span>
                  )}
                </td>
                <td className="px-4 py-3 text-center">
                  <AdminUnpublish
                    episodeId={ep.id}
                    isPublic={ep.is_public}
                    locked={ep.admin_locked}
                    ownerIsAdmin={ep.owner_is_admin}
                    onChanged={(data) => setEpisodes(prev => prev.map(e => e.id === ep.id ? { ...e, ...data } : e))}
                  />
                </td>
              </tr>
              );
            })}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={12} className="px-4 py-12 text-center text-gray-500">
                  에피소드가 없습니다
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/* ── 패킷 운영 ────────────────────────────────── */
function PacketsTab() {
  const [users, setUsers] = useState([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [selectedUser, setSelectedUser] = useState(null);
  const [grantAmount, setGrantAmount] = useState('');
  const [grantMemo, setGrantMemo] = useState('');
  const [grantBusy, setGrantBusy] = useState(false);

  // 주문 관련
  const [orders, setOrders] = useState([]);
  const [orderFilter, setOrderFilter] = useState('');
  const [pendingCount, setPendingCount] = useState(0);
  const [ordersLoading, setOrdersLoading] = useState(true);
  const [tab, setTab] = useState('users'); // 'users' | 'orders'

  const fetchUsers = useCallback(() => {
    const params = search ? { search } : {};
    api.get('/admin/users', { params })
      .then(({ data }) => setUsers(data))
      .catch(err => console.error(err))
      .finally(() => setLoading(false));
  }, [search]);

  const fetchOrders = useCallback(() => {
    const params = orderFilter ? { status_filter: orderFilter } : {};
    api.get('/admin/orders', { params })
      .then(({ data }) => {
        setOrders(data.orders);
        setPendingCount(data.pending_count);
      })
      .catch(err => console.error(err))
      .finally(() => setOrdersLoading(false));
  }, [orderFilter]);

  useEffect(() => { setLoading(true); fetchUsers(); }, [fetchUsers]);
  useEffect(() => { setOrdersLoading(true); fetchOrders(); }, [fetchOrders]);

  const handleGrant = async () => {
    const amount = parseInt(grantAmount);
    if (!amount || !selectedUser) return;
    setGrantBusy(true);
    try {
      const { data } = await api.post('/admin/packets/grant', {
        user_id: selectedUser.id,
        amount,
        memo: grantMemo,
      });
      alert(`${amount > 0 ? '지급' : '차감'} 완료. 잔량: ${data.balance}`);
      setGrantAmount('');
      setGrantMemo('');
      setSelectedUser(null);
      fetchUsers();
    } catch (err) {
      alert('실패: ' + (err.response?.data?.detail || err.message));
    } finally {
      setGrantBusy(false);
    }
  };

  const handleExpirePending = async () => {
    if (!confirm(`30분 지난 pending 주문을 취소(cancelled) 처리합니다. (대기 전체 ${pendingCount}건)`)) return;
    try {
      const { data } = await api.post('/admin/orders/expire-pending');
      alert(`${data.expired_count}건 취소 처리됨`);
      fetchOrders();
    } catch (err) {
      alert('실패: ' + (err.response?.data?.detail || err.message));
    }
  };

  const STATUS_LABELS = { pending: '대기', paid: '완료', failed: '실패', cancelled: '취소' };
  const STATUS_COLORS = {
    pending: 'text-yellow-400',
    paid: 'text-green-400',
    failed: 'text-red-400',
    cancelled: 'text-gray-500',
  };

  return (
    <div>
      <h2 className="text-xl font-bold text-white mb-6">패킷 운영</h2>

      {/* 탭 전환 */}
      <div className="flex gap-2 mb-6">
        <button onClick={() => setTab('users')}
          className={`px-4 py-2 rounded-lg text-sm transition-colors ${tab === 'users' ? 'bg-cyan-500/20 text-cyan-300' : 'text-gray-400 hover:bg-white/5'}`}>
          회원 관리
        </button>
        <button onClick={() => setTab('orders')}
          className={`px-4 py-2 rounded-lg text-sm transition-colors ${tab === 'orders' ? 'bg-cyan-500/20 text-cyan-300' : 'text-gray-400 hover:bg-white/5'}`}>
          주문 목록 {pendingCount > 0 && <span className="ml-1 text-yellow-400">({pendingCount})</span>}
        </button>
      </div>

      {tab === 'users' && (
        <>
          {/* 패킷 지급/차감 모달 */}
          {selectedUser && (
            <div className="bg-[#1e1e3a] border border-cyan-500/30 rounded-xl p-5 mb-6">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-white font-semibold">
                  {selectedUser.display_name} ({selectedUser.email}) — 잔량 {selectedUser.balance}
                </h3>
                <button onClick={() => setSelectedUser(null)} className="text-gray-500 hover:text-white">✕</button>
              </div>
              <div className="flex gap-3 items-end">
                <div>
                  <label className="block text-xs text-gray-400 mb-1">수량 (양수=지급, 음수=차감)</label>
                  <input type="number" value={grantAmount} onChange={e => setGrantAmount(e.target.value)}
                    className="bg-[#12122a] border border-white/10 rounded-lg px-3 py-2 text-white text-sm w-32 focus:outline-none focus:border-cyan-500/50"
                    placeholder="예: 100" />
                </div>
                <div className="flex-1">
                  <label className="block text-xs text-gray-400 mb-1">사유</label>
                  <input type="text" value={grantMemo} onChange={e => setGrantMemo(e.target.value)}
                    className="bg-[#12122a] border border-white/10 rounded-lg px-3 py-2 text-white text-sm w-full focus:outline-none focus:border-cyan-500/50"
                    placeholder="사유 입력" />
                </div>
                <button onClick={handleGrant} disabled={grantBusy || !grantAmount}
                  className="px-5 py-2 bg-cyan-600 hover:bg-cyan-500 disabled:bg-gray-700 text-white rounded-lg text-sm transition-colors">
                  {grantBusy ? '처리 중...' : '적용'}
                </button>
              </div>
            </div>
          )}

          {/* 검색 */}
          <div className="mb-4">
            <input type="text" value={search} onChange={e => setSearch(e.target.value)}
              placeholder="닉네임 또는 이메일 검색..."
              className="bg-[#1a1a2e] border border-white/10 rounded-lg px-4 py-2 text-sm text-gray-300 w-64 focus:outline-none focus:border-cyan-500/50" />
          </div>

          {/* 회원 테이블 */}
          <div className="bg-[#1a1a2e] border border-white/10 rounded-xl overflow-hidden">
            {loading ? <div className="text-gray-400 py-12 text-center">로딩 중...</div> : (
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-white/10 text-gray-400">
                    <th className="text-left px-4 py-3 font-medium">ID</th>
                    <th className="text-left px-4 py-3 font-medium">닉네임</th>
                    <th className="text-left px-4 py-3 font-medium">이메일</th>
                    <th className="text-left px-4 py-3 font-medium">로그인</th>
                    <th className="text-left px-4 py-3 font-medium">가입일</th>
                    <th className="text-right px-4 py-3 font-medium">잔량</th>
                    <th className="text-center px-4 py-3 font-medium">패킷</th>
                  </tr>
                </thead>
                <tbody>
                  {users.map(u => (
                    <tr key={u.id} className="border-b border-white/5 hover:bg-white/[0.02] transition-colors">
                      <td className="px-4 py-3 text-gray-500 font-mono text-xs">{u.id}</td>
                      <td className="px-4 py-3 text-white">{u.display_name || '—'}</td>
                      <td className="px-4 py-3 text-gray-400 text-xs">{u.email || '—'}</td>
                      <td className="px-4 py-3 text-gray-400 text-xs">{u.provider}</td>
                      <td className="px-4 py-3 text-gray-500 text-xs">{u.created_at?.split('T')[0]}</td>
                      <td className="px-4 py-3 text-right text-white font-mono">{u.balance}</td>
                      <td className="px-4 py-3 text-center">
                        <button onClick={() => setSelectedUser(u)}
                          className="text-xs text-cyan-400 hover:text-cyan-300 transition-colors">
                          지급/차감
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </>
      )}

      {tab === 'orders' && (
        <>
          <div className="flex items-center gap-4 mb-4">
            <select value={orderFilter} onChange={e => setOrderFilter(e.target.value)}
              className="bg-[#1a1a2e] border border-white/10 rounded-lg px-3 py-2 text-sm text-gray-300 focus:outline-none focus:border-cyan-500/50">
              <option value="">전체</option>
              <option value="pending">대기</option>
              <option value="paid">완료</option>
              <option value="failed">실패</option>
              <option value="cancelled">취소</option>
            </select>
            {pendingCount > 0 && (
              <button onClick={handleExpirePending}
                className="px-4 py-2 bg-red-600/20 hover:bg-red-600/30 text-red-400 rounded-lg text-sm border border-red-500/30 transition-colors">
                30분 지난 pending 취소 ({pendingCount}건)
              </button>
            )}
          </div>

          <div className="bg-[#1a1a2e] border border-white/10 rounded-xl overflow-hidden">
            {ordersLoading ? <div className="text-gray-400 py-12 text-center">로딩 중...</div> : (
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-white/10 text-gray-400">
                    <th className="text-left px-4 py-3 font-medium">주문ID</th>
                    <th className="text-left px-4 py-3 font-medium">회원</th>
                    <th className="text-left px-4 py-3 font-medium">상품</th>
                    <th className="text-right px-4 py-3 font-medium">금액</th>
                    <th className="text-right px-4 py-3 font-medium">패킷</th>
                    <th className="text-center px-4 py-3 font-medium">상태</th>
                    <th className="text-left px-4 py-3 font-medium">일시</th>
                  </tr>
                </thead>
                <tbody>
                  {orders.map(o => (
                    <tr key={o.id} className="border-b border-white/5 hover:bg-white/[0.02] transition-colors">
                      <td className="px-4 py-3 text-gray-500 font-mono text-[11px]">{o.order_id}</td>
                      <td className="px-4 py-3 text-gray-300 text-xs">{o.user_name}</td>
                      <td className="px-4 py-3 text-gray-400 text-xs">{o.product_code}</td>
                      <td className="px-4 py-3 text-right text-white font-mono">{o.amount?.toLocaleString()}</td>
                      <td className="px-4 py-3 text-right text-gray-400 font-mono">{o.packet_delta}</td>
                      <td className={`px-4 py-3 text-center text-xs font-semibold ${STATUS_COLORS[o.status]}`}>
                        {STATUS_LABELS[o.status] || o.status}
                      </td>
                      <td className="px-4 py-3 text-gray-500 text-xs">
                        {(o.paid_at || o.created_at)?.replace('T', ' ').slice(0, 16)}
                      </td>
                    </tr>
                  ))}
                  {orders.length === 0 && (
                    <tr><td colSpan={7} className="px-4 py-12 text-center text-gray-500">주문 없음</td></tr>
                  )}
                </tbody>
              </table>
            )}
          </div>
        </>
      )}
    </div>
  );
}

/* ── 공지 관리 ────────────────────────────────── */
const NOTICE_TYPES = [
  { value: 'info', label: '안내', color: 'text-blue-400' },
  { value: 'warning', label: '경고', color: 'text-amber-400' },
  { value: 'maintenance', label: '점검', color: 'text-purple-400' },
  { value: 'update', label: '업데이트', color: 'text-emerald-400' },
];

const EMPTY_FORM = { title: '', body: '', notice_type: 'info', is_active: true, starts_at: '', ends_at: '' };

// datetime-local(로컬) → UTC ISO string
function localToUtc(localStr) {
  if (!localStr) return null;
  return new Date(localStr).toISOString();
}
// UTC ISO string → datetime-local(로컬) 형식
function utcToLocal(utcStr) {
  if (!utcStr) return '';
  const d = new Date(utcStr.endsWith('Z') ? utcStr : utcStr + 'Z');
  const off = d.getTimezoneOffset();
  const local = new Date(d.getTime() - off * 60000);
  return local.toISOString().slice(0, 16);
}
// UTC ISO string → 로컬 날짜 표시
function utcToLocalDate(utcStr) {
  if (!utcStr) return '—';
  const d = new Date(utcStr.endsWith('Z') ? utcStr : utcStr + 'Z');
  return d.toLocaleDateString('ko-KR');
}

function NoticesTab() {
  const [notices, setNotices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [editingId, setEditingId] = useState(null); // null=목록, 'new'=등록, 숫자=수정
  const [form, setForm] = useState(EMPTY_FORM);
  const [busy, setBusy] = useState(false);

  const fetchNotices = useCallback(() => {
    api.get('/admin/notices')
      .then(({ data }) => setNotices(data))
      .catch(err => console.error(err))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { fetchNotices(); }, [fetchNotices]);

  const openCreate = () => {
    setForm(EMPTY_FORM);
    setEditingId('new');
  };

  const openEdit = (n) => {
    setForm({
      title: n.title,
      body: n.body || '',
      notice_type: n.notice_type,
      is_active: n.is_active,
      starts_at: utcToLocal(n.starts_at),
      ends_at: utcToLocal(n.ends_at),
    });
    setEditingId(n.id);
  };

  const handleSave = async () => {
    if (!form.title.trim()) { alert('제목을 입력하세요'); return; }
    setBusy(true);
    try {
      const payload = {
        ...form,
        starts_at: localToUtc(form.starts_at),
        ends_at: localToUtc(form.ends_at),
      };
      if (editingId === 'new') {
        await api.post('/admin/notices', payload);
      } else {
        await api.post(`/admin/notices/${editingId}`, payload);
      }
      setEditingId(null);
      fetchNotices();
    } catch (err) {
      alert('저장 실패: ' + (err.response?.data?.detail || err.message));
    } finally {
      setBusy(false);
    }
  };

  const handleToggleActive = async (n) => {
    const newActive = !n.is_active;
    if (newActive) {
      if (!confirm('이 공지를 활성화하면 기존 활성 공지는 자동 비활성됩니다.')) return;
    }
    try {
      await api.post(`/admin/notices/${n.id}`, { is_active: newActive });
      fetchNotices();
    } catch (err) {
      alert('변경 실패: ' + (err.response?.data?.detail || err.message));
    }
  };

  if (loading) return <div className="text-gray-400 py-12 text-center">로딩 중...</div>;

  // 등록/수정 폼
  if (editingId !== null) {
    return (
      <div>
        <div className="flex items-center justify-between mb-6">
          <h2 className="text-xl font-bold text-white">
            {editingId === 'new' ? '공지 등록' : '공지 수정'}
          </h2>
          <button onClick={() => setEditingId(null)} className="text-gray-400 hover:text-white text-sm">← 목록으로</button>
        </div>
        <div className="bg-[#1a1a2e] border border-white/10 rounded-xl p-6 max-w-2xl space-y-4">
          <div>
            <label className="block text-xs text-gray-400 mb-1">제목 *</label>
            <input type="text" value={form.title} onChange={e => setForm(f => ({ ...f, title: e.target.value }))}
              className="bg-[#12122a] border border-white/10 rounded-lg px-3 py-2 text-white text-sm w-full focus:outline-none focus:border-cyan-500/50" />
          </div>
          <div>
            <label className="block text-xs text-gray-400 mb-1">본문</label>
            <textarea value={form.body} onChange={e => setForm(f => ({ ...f, body: e.target.value }))} rows={3}
              className="bg-[#12122a] border border-white/10 rounded-lg px-3 py-2 text-white text-sm w-full focus:outline-none focus:border-cyan-500/50 resize-y" />
          </div>
          <div className="flex gap-4">
            <div>
              <label className="block text-xs text-gray-400 mb-1">유형</label>
              <select value={form.notice_type} onChange={e => setForm(f => ({ ...f, notice_type: e.target.value }))}
                className="bg-[#12122a] border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-cyan-500/50">
                {NOTICE_TYPES.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
              </select>
            </div>
            <div className="flex items-end gap-2">
              <label className="flex items-center gap-2 text-sm text-gray-300 cursor-pointer">
                <input type="checkbox" checked={form.is_active} onChange={e => setForm(f => ({ ...f, is_active: e.target.checked }))}
                  className="rounded" />
                활성
              </label>
              {form.is_active && (
                <span className="text-xs text-yellow-400">* 기존 활성 공지 자동 비활성</span>
              )}
            </div>
          </div>
          <div className="flex gap-4">
            <div>
              <label className="block text-xs text-gray-400 mb-1">시작일시</label>
              <input type="datetime-local" value={form.starts_at} onChange={e => setForm(f => ({ ...f, starts_at: e.target.value }))}
                className="bg-[#12122a] border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-cyan-500/50" />
            </div>
            <div>
              <label className="block text-xs text-gray-400 mb-1">종료일시 (비워두면 무기한)</label>
              <input type="datetime-local" value={form.ends_at} onChange={e => setForm(f => ({ ...f, ends_at: e.target.value }))}
                className="bg-[#12122a] border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-cyan-500/50" />
            </div>
          </div>
          <div className="pt-2">
            <button onClick={handleSave} disabled={busy}
              className="px-6 py-2 bg-cyan-600 hover:bg-cyan-500 disabled:bg-gray-700 text-white rounded-lg text-sm transition-colors">
              {busy ? '저장 중...' : '저장'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // 목록
  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h2 className="text-xl font-bold text-white">공지 관리</h2>
        <button onClick={openCreate}
          className="px-4 py-2 bg-cyan-600 hover:bg-cyan-500 text-white rounded-lg text-sm transition-colors">
          + 새 공지
        </button>
      </div>

      <div className="bg-[#1a1a2e] border border-white/10 rounded-xl overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-white/10 text-gray-400">
              <th className="text-left px-4 py-3 font-medium">ID</th>
              <th className="text-left px-4 py-3 font-medium">제목</th>
              <th className="text-center px-4 py-3 font-medium">유형</th>
              <th className="text-center px-4 py-3 font-medium">활성</th>
              <th className="text-left px-4 py-3 font-medium">기간</th>
              <th className="text-center px-4 py-3 font-medium">관리</th>
            </tr>
          </thead>
          <tbody>
            {notices.map(n => {
              const typeInfo = NOTICE_TYPES.find(t => t.value === n.notice_type) || NOTICE_TYPES[0];
              return (
                <tr key={n.id} className="border-b border-white/5 hover:bg-white/[0.02] transition-colors">
                  <td className="px-4 py-3 text-gray-500 font-mono text-xs">{n.id}</td>
                  <td className="px-4 py-3 text-white max-w-[300px]">
                    <div className="truncate">{n.title}</div>
                    {n.body && <div className="text-xs text-gray-500 truncate">{n.body}</div>}
                  </td>
                  <td className={`px-4 py-3 text-center text-xs font-semibold ${typeInfo.color}`}>
                    {typeInfo.label}
                  </td>
                  <td className="px-4 py-3 text-center">
                    <button onClick={() => handleToggleActive(n)}
                      className={`w-10 h-5 rounded-full relative transition-colors ${
                        n.is_active ? 'bg-cyan-500' : 'bg-gray-700'
                      }`}>
                      <span className={`absolute top-0.5 w-4 h-4 rounded-full bg-white transition-transform ${
                        n.is_active ? 'left-5' : 'left-0.5'
                      }`} />
                    </button>
                  </td>
                  <td className="px-4 py-3 text-gray-500 text-xs">
                    {utcToLocalDate(n.starts_at)}
                    {n.ends_at ? ` ~ ${utcToLocalDate(n.ends_at)}` : ' ~ 무기한'}
                  </td>
                  <td className="px-4 py-3 text-center">
                    <button onClick={() => openEdit(n)}
                      className="text-xs text-cyan-400 hover:text-cyan-300 transition-colors">
                      수정
                    </button>
                  </td>
                </tr>
              );
            })}
            {notices.length === 0 && (
              <tr><td colSpan={6} className="px-4 py-12 text-center text-gray-500">등록된 공지 없음</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/* ── 상품 관리 ────────────────────────────────── */
function ProductsTab() {
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState({});
  const [busy, setBusy] = useState(false);

  const fetchProducts = useCallback(() => {
    api.get('/admin/products')
      .then(({ data }) => setProducts(data))
      .catch(err => console.error(err))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { fetchProducts(); }, [fetchProducts]);

  const openEdit = (p) => {
    setForm({ name: p.name, packets: p.packets, price: p.price, is_visible: p.is_visible, sort_order: p.sort_order });
    setEditingId(p.id);
  };

  const handleSave = async () => {
    setBusy(true);
    try {
      await api.post(`/admin/products/${editingId}`, form);
      setEditingId(null);
      fetchProducts();
    } catch (err) {
      alert('저장 실패: ' + (err.response?.data?.detail || err.message));
    } finally {
      setBusy(false);
    }
  };

  const handleToggleVisible = async (p) => {
    try {
      await api.post(`/admin/products/${p.id}`, { is_visible: !p.is_visible });
      fetchProducts();
    } catch (err) {
      alert('변경 실패: ' + (err.response?.data?.detail || err.message));
    }
  };

  if (loading) return <div className="text-gray-400 py-12 text-center">로딩 중...</div>;

  // 수정 폼
  if (editingId !== null) {
    return (
      <div>
        <div className="flex items-center justify-between mb-6">
          <h2 className="text-xl font-bold text-white">상품 수정</h2>
          <button onClick={() => setEditingId(null)} className="text-gray-400 hover:text-white text-sm">← 목록으로</button>
        </div>
        <div className="bg-[#1a1a2e] border border-white/10 rounded-xl p-6 max-w-lg space-y-4">
          <div>
            <label className="block text-xs text-gray-400 mb-1">상품명</label>
            <input type="text" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
              className="bg-[#12122a] border border-white/10 rounded-lg px-3 py-2 text-white text-sm w-full focus:outline-none focus:border-cyan-500/50" />
          </div>
          <div className="flex gap-4">
            <div>
              <label className="block text-xs text-gray-400 mb-1">패킷 수</label>
              <input type="number" value={form.packets} onChange={e => setForm(f => ({ ...f, packets: parseInt(e.target.value) || 0 }))}
                className="bg-[#12122a] border border-white/10 rounded-lg px-3 py-2 text-white text-sm w-32 focus:outline-none focus:border-cyan-500/50" />
            </div>
            <div>
              <label className="block text-xs text-gray-400 mb-1">가격 (원)</label>
              <input type="number" value={form.price} onChange={e => setForm(f => ({ ...f, price: parseInt(e.target.value) || 0 }))}
                className="bg-[#12122a] border border-white/10 rounded-lg px-3 py-2 text-white text-sm w-32 focus:outline-none focus:border-cyan-500/50" />
            </div>
            <div>
              <label className="block text-xs text-gray-400 mb-1">정렬</label>
              <input type="number" value={form.sort_order} onChange={e => setForm(f => ({ ...f, sort_order: parseInt(e.target.value) || 0 }))}
                className="bg-[#12122a] border border-white/10 rounded-lg px-3 py-2 text-white text-sm w-20 focus:outline-none focus:border-cyan-500/50" />
            </div>
          </div>
          <div className="flex items-center gap-2">
            <label className="flex items-center gap-2 text-sm text-gray-300 cursor-pointer">
              <input type="checkbox" checked={form.is_visible} onChange={e => setForm(f => ({ ...f, is_visible: e.target.checked }))}
                className="rounded" />
              결제 페이지 노출
            </label>
          </div>
          <div className="pt-2">
            <button onClick={handleSave} disabled={busy}
              className="px-6 py-2 bg-cyan-600 hover:bg-cyan-500 disabled:bg-gray-700 text-white rounded-lg text-sm transition-colors">
              {busy ? '저장 중...' : '저장'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // 목록
  return (
    <div>
      <h2 className="text-xl font-bold text-white mb-6">상품·가격 관리</h2>
      <div className="bg-[#1a1a2e] border border-white/10 rounded-xl overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-white/10 text-gray-400">
              <th className="text-left px-4 py-3 font-medium">코드</th>
              <th className="text-left px-4 py-3 font-medium">상품명</th>
              <th className="text-right px-4 py-3 font-medium">패킷</th>
              <th className="text-right px-4 py-3 font-medium">가격</th>
              <th className="text-center px-4 py-3 font-medium">노출</th>
              <th className="text-center px-4 py-3 font-medium">정렬</th>
              <th className="text-center px-4 py-3 font-medium">관리</th>
            </tr>
          </thead>
          <tbody>
            {products.map(p => (
              <tr key={p.id} className="border-b border-white/5 hover:bg-white/[0.02] transition-colors">
                <td className="px-4 py-3 text-gray-400 font-mono text-xs">{p.code}</td>
                <td className="px-4 py-3 text-white">{p.name}</td>
                <td className="px-4 py-3 text-right text-white font-mono">{p.packets}</td>
                <td className="px-4 py-3 text-right text-white font-mono">{p.price?.toLocaleString()}원</td>
                <td className="px-4 py-3 text-center">
                  <button onClick={() => handleToggleVisible(p)}
                    className={`w-10 h-5 rounded-full relative transition-colors ${
                      p.is_visible ? 'bg-cyan-500' : 'bg-gray-700'
                    }`}>
                    <span className={`absolute top-0.5 w-4 h-4 rounded-full bg-white transition-transform ${
                      p.is_visible ? 'left-5' : 'left-0.5'
                    }`} />
                  </button>
                </td>
                <td className="px-4 py-3 text-center text-gray-400 font-mono">{p.sort_order}</td>
                <td className="px-4 py-3 text-center">
                  <button onClick={() => openEdit(p)}
                    className="text-xs text-cyan-400 hover:text-cyan-300 transition-colors">수정</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/* ── 문의 관리 ────────────────────────────────── */

const INQ_PERIOD = [
  { key: 'all', label: '전체' }, { key: '1w', label: '1주' },
  { key: '1m', label: '1달' }, { key: '3m', label: '3달' },
];
const INQ_CATEGORY = [
  { key: '', label: '전체' }, { key: 'bug', label: '버그' },
  { key: 'howto', label: '사용법' }, { key: 'payment', label: '결제' },
  { key: 'feature', label: '기능' }, { key: 'other', label: '기타' },
];
const INQ_STATUS = [
  { key: '', label: '전체' }, { key: 'received', label: '접수' },
  { key: 'checking', label: '확인 중' }, { key: 'answered', label: '답변' },
  { key: 'closed', label: '종료' },
];
const INQ_STATUS_COLORS = {
  received: 'bg-yellow-600', checking: 'bg-blue-600',
  answered: 'bg-green-600', closed: 'bg-gray-600',
};

function InquiriesTab() {
  const [data, setData] = useState({ inquiries: [], unanswered_count: 0 });
  const [period, setPeriod] = useState('all');
  const [category, setCategory] = useState('');
  const [status, setStatus] = useState('');
  const [selected, setSelected] = useState(null); // 상세
  const [messages, setMessages] = useState([]);
  const [reply, setReply] = useState('');
  const [sending, setSending] = useState(false);
  const [loading, setLoading] = useState(true);

  const fetchList = useCallback(async () => {
    setLoading(true);
    const params = { period };
    if (category) params.category = category;
    if (status) params.status = status;
    const { data: d } = await api.get('/admin/inquiries', { params });
    setData(d);
    setLoading(false);
  }, [period, category, status]);

  useEffect(() => { fetchList(); }, [fetchList]);

  const openDetail = async (inq) => {
    setSelected(inq);
    setReply('');
    const { data: d } = await api.get(`/admin/inquiries/${inq.id}`);
    setMessages(d.messages || []);
  };

  const handleReply = async () => {
    if (!reply.trim() || sending) return;
    setSending(true);
    await api.post(`/inquiries/${selected.id}/messages`, { body: reply.trim() });
    setReply('');
    setSending(false);
    // 새로고침
    const { data: d } = await api.get(`/admin/inquiries/${selected.id}`);
    setMessages(d.messages || []);
    setSelected(prev => ({ ...prev, status: d.status, status_label: d.status_label }));
    fetchList();
  };

  const changeStatus = async (newStatus) => {
    await api.post(`/admin/inquiries/${selected.id}/status`, { status: newStatus });
    setSelected(prev => ({ ...prev, status: newStatus }));
    fetchList();
  };

  const fmtDate = (iso) => {
    if (!iso) return '';
    const d = new Date(iso);
    return `${d.getMonth()+1}/${d.getDate()} ${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`;
  };

  if (selected) {
    return (
      <div>
        <button onClick={() => setSelected(null)} className="text-sm text-cyan-400 hover:text-cyan-300 mb-4">← 목록으로</button>
        <div className="bg-[#1a1a2e] border border-white/10 rounded-xl p-6 mb-4">
          <div className="flex items-center gap-2 mb-2">
            <span className={`px-2 py-0.5 text-[10px] font-bold text-white rounded-full ${INQ_STATUS_COLORS[selected.status] || 'bg-gray-600'}`}>{selected.status_label}</span>
            <span className="text-xs text-gray-400">{selected.category_label}</span>
            <span className="text-xs text-gray-500">{fmtDate(selected.created_at)}</span>
            <span className="text-xs text-gray-600">user #{selected.user_id}</span>
          </div>
          <h3 className="text-lg font-bold text-white mb-2">{selected.title}</h3>
          <p className="text-sm text-gray-300 whitespace-pre-wrap">{selected.content}</p>
          {selected.attachments?.length > 0 && (
            <div className="flex gap-2 mt-3">
              {selected.attachments.map((url, i) => (
                <a key={i} href={url.startsWith('/storage') ? `/WEBTOON${url}` : url} target="_blank" rel="noopener noreferrer">
                  <img src={url.startsWith('/storage') ? `/WEBTOON${url}` : url} alt="" className="w-24 h-24 object-cover rounded border border-white/10" />
                </a>
              ))}
            </div>
          )}
          {selected.device_info && (
            <div className="mt-3 text-[10px] text-gray-500">
              {selected.device_info.device_type} · {selected.device_info.screen_width}px · {(selected.device_info.ua || '').slice(0, 80)}
            </div>
          )}
          {selected.episode_id && (
            <a href={`/WEBTOON/projects/0/episodes/${selected.episode_id}/workflow`} target="_blank" rel="noopener noreferrer" className="inline-block mt-2 text-xs text-cyan-400 hover:underline">
              관련 에피소드 #{selected.episode_id} →
            </a>
          )}
        </div>

        {/* 상태 변경 */}
        <div className="flex gap-2 mb-4">
          {['received', 'checking', 'answered', 'closed'].map(s => (
            <button key={s} onClick={() => changeStatus(s)} disabled={selected.status === s}
              className={`px-3 py-1 text-xs font-bold rounded-full border transition-colors ${selected.status === s ? 'border-cyan-500 text-cyan-300 bg-cyan-500/20' : 'border-white/10 text-gray-400 hover:text-white hover:border-white/30'}`}
            >
              {INQ_STATUS.find(x => x.key === s)?.label || s}
            </button>
          ))}
        </div>

        {/* 메시지 */}
        <div className="space-y-2 mb-4 max-h-[400px] overflow-y-auto">
          {messages.map(msg => (
            <div key={msg.id} className={`rounded-xl px-4 py-3 ${msg.is_admin ? 'bg-cyan-900/20 border border-cyan-800/30' : 'bg-[#1a1a2e] border border-white/10'}`}>
              <div className="flex items-center gap-2 mb-1">
                <span className={`text-[10px] font-bold ${msg.is_admin ? 'text-cyan-400' : 'text-gray-400'}`}>{msg.is_admin ? '관리자' : '사용자'}</span>
                <span className="text-[10px] text-gray-500">{fmtDate(msg.created_at)}</span>
              </div>
              <p className="text-sm text-gray-200 whitespace-pre-wrap">{msg.body}</p>
            </div>
          ))}
        </div>

        {/* 답변 입력 */}
        <div className="flex gap-2">
          <textarea value={reply} onChange={e => setReply(e.target.value)} placeholder="답변을 입력하세요" rows={2}
            className="flex-1 px-4 py-2 bg-[#1a1a2e] border border-white/10 rounded-xl text-sm text-white placeholder-gray-500 focus:outline-none focus:border-cyan-500 resize-none"
          />
          <button onClick={handleReply} disabled={sending || !reply.trim()}
            className="px-4 py-2 bg-cyan-600 hover:bg-cyan-500 text-white text-sm font-bold rounded-xl disabled:opacity-50 shrink-0"
          >
            {sending ? '전송 중…' : '답변'}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h2 className="text-xl font-bold text-white">문의 관리</h2>
        {data.unanswered_count > 0 && (
          <span className="px-3 py-1 text-xs font-bold bg-red-600 text-white rounded-full">미답변 {data.unanswered_count}건</span>
        )}
      </div>

      {/* 필터 */}
      <div className="flex flex-wrap gap-2 mb-4">
        {INQ_PERIOD.map(o => (
          <button key={o.key} onClick={() => setPeriod(o.key)}
            className={`px-2.5 py-1 text-[11px] font-bold rounded-full border transition-colors ${period === o.key ? 'border-cyan-500 text-cyan-300 bg-cyan-500/20' : 'border-white/10 text-gray-400 hover:text-white'}`}
          >{o.label}</button>
        ))}
        <select value={category} onChange={e => setCategory(e.target.value)}
          className="px-2.5 py-1 text-[11px] font-bold border border-white/10 rounded-full bg-transparent text-gray-400 focus:outline-none"
        >{INQ_CATEGORY.map(o => <option key={o.key} value={o.key}>{o.label}</option>)}</select>
        <select value={status} onChange={e => setStatus(e.target.value)}
          className="px-2.5 py-1 text-[11px] font-bold border border-white/10 rounded-full bg-transparent text-gray-400 focus:outline-none"
        >{INQ_STATUS.map(o => <option key={o.key} value={o.key}>{o.label}</option>)}</select>
      </div>

      {/* 목록 */}
      {loading ? (
        <div className="text-gray-500 text-sm py-8 text-center">로딩 중…</div>
      ) : data.inquiries.length === 0 ? (
        <div className="text-gray-500 text-sm py-8 text-center">문의가 없습니다</div>
      ) : (
        <div className="space-y-1">
          {data.inquiries.map(inq => (
            <button key={inq.id} onClick={() => openDetail(inq)}
              className="w-full text-left bg-[#1a1a2e] hover:bg-[#22224a] border border-white/10 rounded-xl px-4 py-3 flex items-center gap-3 transition-colors"
            >
              <span className={`w-2 h-2 rounded-full shrink-0 ${INQ_STATUS_COLORS[inq.status] || 'bg-gray-600'}`} />
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 text-[10px] text-gray-500 mb-0.5">
                  <span>{inq.category_label}</span>
                  <span>{fmtDate(inq.created_at)}</span>
                  <span>user #{inq.user_id}</span>
                </div>
                <p className="text-sm font-bold text-white truncate">{inq.title}</p>
              </div>
              <span className={`px-2 py-0.5 text-[10px] font-bold text-white rounded-full shrink-0 ${INQ_STATUS_COLORS[inq.status] || 'bg-gray-600'}`}>
                {inq.status_label}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/* ── 신고 관리 (댓글 단위) ─────────────────────── */
const REPORT_FILTERS = [
  { value: 'open', label: '처리 대기' },
  { value: 'resolved', label: '숨김 처리' },
  { value: 'dismissed', label: '무시' },
  { value: 'all', label: '전체' },
];
const REPORT_STATUS_LABEL = { open: '대기', resolved: '숨김', dismissed: '무시' };

// (222) 작품 신고 — 작품 단위 묶음. 비공개 전환은 갤러리 관리와 같은 AdminUnpublish
function EpisodeReportsSection({ filter }) {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState(null);

  const load = useCallback(() => {
    setError('');
    api.get('/admin/episode-reports', { params: { status: filter } })
      .then(({ data }) => setRows(data))
      .catch(err => { console.error(err); setRows([]); setError('작품 신고를 불러오지 못했어요'); });
  }, [filter]);

  useEffect(() => { setRows(null); load(); }, [load]);

  const dismiss = async (row) => {
    setBusyId(row.episode_id);
    setError('');
    try {
      await api.post(`/admin/episode-reports/${row.episode_id}/dismiss`);
      load();
    } catch (err) {
      setError('처리 실패: ' + (err.response?.data?.detail || err.message));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section data-testid="episode-reports" className="mb-10">
      <h3 className="text-base font-bold text-white mb-3">작품 신고</h3>
      {error && <p className="text-xs text-red-400 mb-2">{error}</p>}
      {rows === null ? (
        <p className="text-gray-500 text-sm">불러오는 중…</p>
      ) : rows.length === 0 ? (
        <p className="text-gray-500 text-sm py-12 text-center bg-[#1a1a2e] rounded-xl border border-white/10">신고가 없습니다</p>
      ) : (
        <div className="space-y-3">
          {rows.map(row => (
            <div key={row.episode_id} data-testid={`episode-report-${row.episode_id}`} className="bg-[#1a1a2e] border border-white/10 rounded-xl p-4 flex flex-col sm:flex-row gap-4">
              <div className="flex-1 min-w-0 space-y-2">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="px-2 py-0.5 rounded bg-red-500/20 text-red-300 font-bold">신고 {row.count}</span>
                  {Object.entries(row.reasons).map(([reason, n]) => (
                    <span key={reason} className="px-2 py-0.5 rounded bg-white/5 text-gray-300">{reason} {n}</span>
                  ))}
                  <span className="text-gray-500">{REPORT_STATUS_LABEL[row.status] || row.status}</span>
                  {row.deleted ? <span className="text-gray-500">· 삭제된 작품</span>
                    : !row.is_public && <span className="text-gray-500">· 비공개</span>}
                </div>
                <p className="text-sm text-white break-words">
                  {row.title || `ep${row.episode_id}`}
                  {row.is_public && row.share_token && (
                    <a href={`/WEBTOON/view/${row.share_token}`} target="_blank" rel="noreferrer" className="ml-2 text-xs text-cyan-400 hover:underline">보기</a>
                  )}
                </p>
                <div className="text-xs text-gray-500 flex flex-wrap gap-x-3">
                  <span>작가: {row.owner.nickname || '(닉네임 없음)'} #{row.owner.id}</span>
                  <span>최근 신고: {row.last_reported_at ? new Date(`${row.last_reported_at}Z`).toLocaleString('ko-KR') : '-'}</span>
                </div>
              </div>
              <div className="flex flex-wrap sm:flex-col items-end sm:items-center gap-2 shrink-0">
                {!row.deleted && (
                  <AdminUnpublish episodeId={row.episode_id} isPublic={row.is_public} locked={row.admin_locked}
                    ownerIsAdmin={row.owner.is_admin} onChanged={load} />
                )}
                {row.status === 'open' && (
                  <button onClick={() => dismiss(row)} disabled={busyId === row.episode_id}
                    className="px-4 py-2 sm:py-1.5 rounded-lg text-xs font-bold bg-white/5 text-gray-300 hover:bg-white/10 disabled:opacity-50">
                    무시
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

function ReportsTab() {
  const [filter, setFilter] = useState('open');
  const [rows, setRows] = useState(null);
  const [busyId, setBusyId] = useState(null);

  const load = useCallback(() => {
    setRows(null);
    api.get('/admin/reports', { params: { status: filter } })
      .then(({ data }) => setRows(data))
      .catch(err => { console.error(err); setRows([]); });
  }, [filter]);

  useEffect(() => { load(); }, [load]);

  const resolve = async (row, action) => {
    if (action === 'delete' && !window.confirm('이 댓글을 숨길까요? 뷰어에서 "삭제된 댓글"로 바뀝니다.')) return;
    setBusyId(row.comment_id);
    try {
      await api.post(`/admin/reports/${row.comment_id}/resolve`, { action });
      load();
    } catch (err) {
      alert('처리 실패: ' + (err.response?.data?.detail || err.message));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2 mb-6">
        <h2 className="text-xl font-bold text-white">신고</h2>
        <div className="flex flex-wrap gap-1">
          {REPORT_FILTERS.map(f => (
            <button
              key={f.value}
              onClick={() => setFilter(f.value)}
              className={`px-3 py-2 sm:py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                filter === f.value ? 'bg-cyan-500/20 text-cyan-300' : 'text-gray-400 hover:bg-white/5'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      <EpisodeReportsSection filter={filter} />

      <h3 className="text-base font-bold text-white mb-3">댓글 신고</h3>
      {rows === null ? (
        <p className="text-gray-500 text-sm">불러오는 중…</p>
      ) : rows.length === 0 ? (
        <p className="text-gray-500 text-sm py-12 text-center bg-[#1a1a2e] rounded-xl border border-white/10">신고가 없습니다</p>
      ) : (
        <div className="space-y-3">
          {rows.map(row => (
            <div key={row.comment_id} className="bg-[#1a1a2e] border border-white/10 rounded-xl p-4 flex flex-col sm:flex-row gap-4">
              <div className="flex-1 min-w-0 space-y-2">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="px-2 py-0.5 rounded bg-red-500/20 text-red-300 font-bold">신고 {row.count}</span>
                  {Object.entries(row.reasons).map(([reason, n]) => (
                    <span key={reason} className="px-2 py-0.5 rounded bg-white/5 text-gray-300">{reason} {n}</span>
                  ))}
                  <span className="text-gray-500">{REPORT_STATUS_LABEL[row.status] || row.status}</span>
                  {row.comment_status !== 'visible' && (
                    <span className="text-gray-500">· 댓글 {row.comment_status === 'hidden' ? '숨김됨' : '삭제됨'}</span>
                  )}
                </div>
                <p className={`text-sm whitespace-pre-wrap break-words ${row.comment_status === 'visible' ? 'text-white' : 'text-gray-500 line-through'}`}>
                  {row.body}
                </p>
                <div className="text-xs text-gray-500 flex flex-wrap gap-x-3">
                  <span>작성자: {row.writer.nickname || '(닉네임 없음)'} #{row.writer.id}{row.writer.email ? ` · ${row.writer.email}` : ''}</span>
                  <span>
                    작품: {row.episode.title || `ep${row.episode.id}`}
                    {row.episode.share_token && (
                      <a href={`/WEBTOON/view/${row.episode.share_token}#comment-${row.comment_id}`} target="_blank" rel="noreferrer" className="ml-1 text-cyan-400 hover:underline">보기</a>
                    )}
                  </span>
                  <span>최근 신고: {row.last_reported_at ? new Date(`${row.last_reported_at}Z`).toLocaleString('ko-KR') : '-'}</span>
                </div>
              </div>
              {row.status === 'open' && (
                <div className="flex sm:flex-col gap-2 shrink-0">
                  {row.comment_status === 'visible' && (
                    <button
                      onClick={() => resolve(row, 'delete')}
                      disabled={busyId === row.comment_id}
                      className="px-4 py-2 sm:py-1.5 rounded-lg text-xs font-bold bg-red-500/20 text-red-300 hover:bg-red-500/30 disabled:opacity-50"
                    >
                      숨기기
                    </button>
                  )}
                  <button
                    onClick={() => resolve(row, 'dismiss')}
                    disabled={busyId === row.comment_id}
                    className="px-4 py-2 sm:py-1.5 rounded-lg text-xs font-bold bg-white/5 text-gray-300 hover:bg-white/10 disabled:opacity-50"
                  >
                    무시
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ── 통계 상세 ────────────────────────────────── */
const STATS_SUB_TABS = [
  { key: 'money', label: '돈' },
  { key: 'people', label: '사람' },
  { key: 'quality', label: '품질' },
  { key: 'status', label: '상태' },
];

const RANGE_CHIPS = [
  { key: 'today', label: '오늘' },
  { key: '7d', label: '7일' },
  { key: '30d', label: '30일' },
  { key: 'all', label: '전체' },
];

function krw(n) {
  if (n == null) return '—';
  return `\u20A9${Number(n).toLocaleString()}`;
}
function pct(n) {
  if (n == null) return '—';
  return `${Number(n).toFixed(1)}%`;
}

function StatsCard({ label, value, badge }) {
  return (
    <div className="bg-[#1a1a2e] border border-white/10 rounded-xl p-5 flex flex-col gap-1.5">
      <span className="text-xs text-gray-400">{label}</span>
      <span className="text-2xl font-bold text-white leading-tight">
        {value ?? '—'}
        {badge && <span className="ml-2 px-1.5 py-0.5 text-[10px] rounded bg-amber-500/20 text-amber-400 font-bold align-middle">{badge}</span>}
      </span>
    </div>
  );
}

function fmtDateLabel(raw) {
  if (!raw) return '';
  // "2026-11-14" → "11-14"
  const parts = String(raw).split('-');
  return parts.length >= 3 ? `${parts[1]}-${parts[2]}` : raw;
}

function CssBarChart({ rows, labelKey, bars }) {
  if (!rows?.length) return <p className="text-gray-500 text-sm py-6 text-center">데이터 없음</p>;
  const maxVal = Math.max(...rows.flatMap(r => bars.map(b => Number(r[b.key]) || 0)), 1);
  return (
    <div className="space-y-1.5 max-h-[360px] overflow-y-auto pr-1">
      {rows.map((r, i) => (
        <div key={i} className="flex items-center gap-2 text-xs">
          <span className="w-12 shrink-0 text-gray-400 text-right font-mono">{fmtDateLabel(r[labelKey])}</span>
          <div className="flex-1 flex flex-col gap-0.5">
            {bars.map(b => {
              const v = Number(r[b.key]) || 0;
              const w = (v / maxVal) * 100;
              return (
                <div key={b.key} className="flex items-center gap-1">
                  <div className={`h-3 rounded-sm ${b.color} ${v === 0 ? 'opacity-20' : ''}`} style={{ width: `${Math.max(w, 0.5)}%` }} />
                  <span className="text-gray-500 text-[10px]">{v.toLocaleString()}</span>
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

function MoneySubTab() {
  const [range, setRange] = useState('30d');
  const [measuredOnly, setMeasuredOnly] = useState(false);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    const qs = `range=${range}${measuredOnly ? '&measured_only=true' : ''}`;
    api.get(`/admin/stats/money?${qs}`)
      .then(({ data: d }) => setData(d))
      .catch(err => console.error(err))
      .finally(() => setLoading(false));
  }, [range, measuredOnly]);

  const costSource = data?.cost?.source;
  const sourceBadge = costSource === 'mixed' ? '혼합 (실측+추정)'
    : costSource === 'estimated' ? '추정'
    : costSource === 'measured' ? '실측' : null;

  return (
    <div className="space-y-6">
      {/* Period chips + measured-only toggle */}
      <div className="flex items-center gap-3 flex-wrap">
        <div className="flex gap-1.5">
          {RANGE_CHIPS.map(c => (
            <button key={c.key} onClick={() => setRange(c.key)}
              className={`px-3 py-1.5 rounded-full text-xs font-bold transition-colors ${
                range === c.key ? 'bg-cyan-500 text-white' : 'bg-white/5 text-gray-400 hover:bg-white/10'
              }`}>{c.label}</button>
          ))}
        </div>
        <label className="flex items-center gap-1.5 text-xs text-gray-400 cursor-pointer select-none">
          <input type="checkbox" checked={measuredOnly} onChange={e => setMeasuredOnly(e.target.checked)}
            className="rounded border-gray-600 bg-transparent text-cyan-500 focus:ring-cyan-500/30 w-3.5 h-3.5" />
          실측만 (기록 시작 11-19 이후)
        </label>
      </div>

      {loading ? <div className="text-gray-400 py-12 text-center">로딩 중...</div> : !data ? <div className="text-red-400 py-12 text-center">로드 실패</div> : (
        <>
          {/* 6 stat cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <StatsCard label="매출" value={krw(data.revenue?.total_krw)} />
            <StatsCard label="사용 패킷" value={data.packets?.used?.toLocaleString()} />
            <div className="bg-[#1a1a2e] border border-white/10 rounded-xl p-5 flex flex-col gap-1.5">
              <span className="text-xs text-gray-400">API 원가
                {sourceBadge && <span className={`ml-1.5 px-1.5 py-0.5 text-[10px] rounded font-bold align-middle ${
                  costSource === 'measured' ? 'bg-green-500/20 text-green-400'
                  : costSource === 'estimated' ? 'bg-amber-500/20 text-amber-400'
                  : 'bg-blue-500/20 text-blue-400'
                }`}>{sourceBadge}</span>}
              </span>
              <span className="text-2xl font-bold text-white leading-tight">{krw(data.cost?.total_krw)}</span>
              {costSource === 'mixed' && data.cost?.measured_krw != null && data.cost?.estimated_krw != null && (
                <span className="text-[11px] text-gray-500">실측 {krw(data.cost.measured_krw)} + 추정 {krw(data.cost.estimated_krw)}</span>
              )}
            </div>
            <StatsCard label="패킷당 원가" value={krw(data.per_packet_cost_krw)} />
            <div className="bg-[#1a1a2e] border border-white/10 rounded-xl p-5 flex flex-col gap-1.5">
              <span className="text-xs text-gray-400">마진율</span>
              <span className="text-2xl font-bold text-white leading-tight">{pct(data.margin_pct)}</span>
              {data.margin_note && <span className="text-[11px] text-gray-500">{data.margin_note}</span>}
            </div>
            <StatsCard label="패킷 부채" value={krw(data.packets?.balance_total != null && data.avg_sell_price_krw != null
              ? data.packets.balance_total * data.avg_sell_price_krw : null)} />
          </div>

          {/* Purpose table */}
          {data.by_purpose?.length > 0 && (
            <div>
              <h3 className="text-sm font-semibold text-gray-300 mb-2">용도별</h3>
              <div className="bg-[#1a1a2e] border border-white/10 rounded-xl overflow-hidden">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-white/10 text-gray-400">
                      <th className="text-left px-4 py-2 font-medium">용도</th>
                      <th className="text-right px-4 py-2 font-medium">건수</th>
                      <th className="text-right px-4 py-2 font-medium">회원</th>
                      <th className="text-right px-4 py-2 font-medium">패킷</th>
                      <th className="text-right px-4 py-2 font-medium">원가</th>
                      <th className="text-right px-4 py-2 font-medium">패킷당</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.by_purpose.map(r => (
                      <tr key={r.purpose_key ?? r.purpose} className="border-b border-white/5 hover:bg-white/[0.02]" data-testid={`money-purpose-${r.purpose_key ?? r.purpose}`}>
                        <td className="px-4 py-2 text-white">{r.purpose}</td>
                        <td className="px-4 py-2 text-right text-gray-300 font-mono">{r.count?.toLocaleString()}</td>
                        <td className="px-4 py-2 text-right text-gray-300 font-mono">{r.users ?? '—'}</td>
                        <td className="px-4 py-2 text-right text-gray-300 font-mono">{r.packets == null ? '—' : r.packets.toLocaleString()}</td>
                        <td className="px-4 py-2 text-right text-gray-300 font-mono">{krw(r.cost_krw)}</td>
                        <td className="px-4 py-2 text-right text-gray-300 font-mono">{krw(r.per_packet_cost_krw)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Daily chart */}
          {data.daily?.length > 0 && (
            <div>
              <h3 className="text-sm font-semibold text-gray-300 mb-2">일별 추이</h3>
              <div className="bg-[#1a1a2e] border border-white/10 rounded-xl p-4">
                <div className="flex gap-4 text-[10px] text-gray-400 mb-3">
                  <span className="flex items-center gap-1"><span className="w-3 h-2 rounded-sm bg-blue-500 inline-block" /> 매출</span>
                  <span className="flex items-center gap-1"><span className="w-3 h-2 rounded-sm bg-red-500 inline-block" /> 실측 원가</span>
                  <span className="flex items-center gap-1"><span className="w-3 h-2 rounded-sm bg-amber-500 inline-block" /> 추정 원가</span>
                </div>
                <CssBarChart rows={data.daily} labelKey="date"
                  bars={[
                    { key: 'revenue_krw', color: 'bg-blue-500' },
                    { key: 'cost_krw', color: 'bg-red-500' },
                    { key: 'estimated_cost_krw', color: 'bg-amber-500' },
                  ]}
                />
              </div>
            </div>
          )}

          {/* Provider cost table */}
          {data.by_provider?.length > 0 && (
            <div>
              <h3 className="text-sm font-semibold text-gray-300 mb-2">제공사별 원가</h3>
              <div className="bg-[#1a1a2e] border border-white/10 rounded-xl overflow-hidden">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-white/10 text-gray-400">
                      <th className="text-left px-4 py-2 font-medium">제공사</th>
                      <th className="text-right px-4 py-2 font-medium">건수</th>
                      <th className="text-right px-4 py-2 font-medium">회원</th>
                      <th className="text-right px-4 py-2 font-medium">원가</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.by_provider.map(r => (
                      <tr key={r.provider} className="border-b border-white/5 hover:bg-white/[0.02]">
                        <td className="px-4 py-2 text-white">{r.provider}</td>
                        <td className="px-4 py-2 text-right text-gray-300 font-mono">{r.count?.toLocaleString()}</td>
                        <td className="px-4 py-2 text-right text-gray-300 font-mono">{r.users ?? '—'}</td>
                        <td className="px-4 py-2 text-right text-gray-300 font-mono">{krw(r.cost_krw)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function PeopleSubTab() {
  const [range, setRange] = useState('30d');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    api.get(`/admin/stats/people?range=${range}`)
      .then(({ data: d }) => setData(d))
      .catch(err => console.error(err))
      .finally(() => setLoading(false));
  }, [range]);

  return (
    <div className="space-y-6">
      <div className="flex gap-1.5">
        {RANGE_CHIPS.map(c => (
          <button key={c.key} onClick={() => setRange(c.key)}
            className={`px-3 py-1.5 rounded-full text-xs font-bold transition-colors ${
              range === c.key ? 'bg-cyan-500 text-white' : 'bg-white/5 text-gray-400 hover:bg-white/10'
            }`}>{c.label}</button>
        ))}
      </div>

      {loading ? <div className="text-gray-400 py-12 text-center">로딩 중...</div> : !data ? <div className="text-red-400 py-12 text-center">로드 실패</div> : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-[#1a1a2e] border border-white/10 rounded-xl p-5 flex flex-col gap-1.5">
              <span className="text-xs text-gray-400">가입자</span>
              <span className="text-2xl font-bold text-white leading-tight">{data.period_signups?.toLocaleString() ?? '—'}</span>
              {range !== 'all' && <span className="text-[11px] text-gray-500">전체 {data.total_users?.toLocaleString()}</span>}
            </div>
            <StatsCard label="활성" value={data.active_users?.toLocaleString()} />
            <div className="bg-[#1a1a2e] border border-white/10 rounded-xl p-5 flex flex-col gap-1.5">
              <span className="text-xs text-gray-400">결제 전환율</span>
              <span className="text-2xl font-bold text-white leading-tight">{pct(data.paid_conversion_rate)}</span>
              <span className="text-[11px] text-gray-500">결제자 {data.paying_users ?? 0} / 전체 {data.total_users ?? 0}</span>
            </div>
            <div className="bg-[#1a1a2e] border border-white/10 rounded-xl p-5 flex flex-col gap-1.5">
              <span className="text-xs text-gray-400">환영만 이탈율</span>
              <span className="text-2xl font-bold text-white leading-tight">{pct(data.welcome_only_churn_rate)}</span>
              <span className="text-[11px] text-gray-500">이탈 {data.welcome_churned ?? 0} / 환영 {data.welcome_total ?? 0}</span>
            </div>
          </div>

          {/* Daily signups chart */}
          {data.daily_signups?.length > 0 && (
            <div>
              <h3 className="text-sm font-semibold text-gray-300 mb-2">일별 가입</h3>
              <div className="bg-[#1a1a2e] border border-white/10 rounded-xl p-4">
                <CssBarChart rows={data.daily_signups} labelKey="date"
                  bars={[{ key: 'count', color: 'bg-cyan-500' }]}
                />
              </div>
            </div>
          )}

          {/* Top users table */}
          {data.top_users?.length > 0 && (
            <div>
              <h3 className="text-sm font-semibold text-gray-300 mb-2">상위 사용자</h3>
              <div className="bg-[#1a1a2e] border border-white/10 rounded-xl overflow-hidden">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-white/10 text-gray-400">
                      <th className="text-center px-3 py-2 font-medium w-10">#</th>
                      <th className="text-left px-4 py-2 font-medium">닉네임</th>
                      <th className="text-right px-4 py-2 font-medium">사용 패킷</th>
                      <th className="text-right px-4 py-2 font-medium">결제액</th>
                      <th className="text-left px-4 py-2 font-medium">마지막 활동</th>
                      <th className="text-center px-3 py-2 font-medium"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.top_users.map((u, i) => (
                      <tr key={u.user_id || i} className="border-b border-white/5 hover:bg-white/[0.02]">
                        <td className="px-3 py-2 text-center text-gray-500 font-mono">{i + 1}</td>
                        <td className="px-4 py-2 text-white">{u.nickname || '—'}</td>
                        <td className="px-4 py-2 text-right text-gray-300 font-mono">{u.packets_used?.toLocaleString()}</td>
                        <td className="px-4 py-2 text-right text-gray-300 font-mono">{krw(u.paid_krw)}</td>
                        <td className="px-4 py-2 text-gray-400 text-xs">{u.last_active?.split('T')[0] || '—'}</td>
                        <td className="px-3 py-2 text-center">
                          {u.is_test && <span className="px-1.5 py-0.5 text-[10px] rounded bg-purple-500/20 text-purple-400 font-bold">테스트</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function QualitySubTab() {
  const [range, setRange] = useState('30d');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    api.get(`/admin/stats/quality?range=${range}`)
      .then(({ data: d }) => setData(d))
      .catch(err => console.error(err))
      .finally(() => setLoading(false));
  }, [range]);

  return (
    <div className="space-y-6">
      <div className="flex gap-1.5">
        {RANGE_CHIPS.map(c => (
          <button key={c.key} onClick={() => setRange(c.key)}
            className={`px-3 py-1.5 rounded-full text-xs font-bold transition-colors ${
              range === c.key ? 'bg-cyan-500 text-white' : 'bg-white/5 text-gray-400 hover:bg-white/10'
            }`}>{c.label}</button>
        ))}
      </div>

      {loading ? <div className="text-gray-400 py-12 text-center">로딩 중...</div> : !data ? <div className="text-red-400 py-12 text-center">로드 실패</div> : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-[#1a1a2e] border border-white/10 rounded-xl p-5 flex flex-col gap-1.5">
              <span className="text-xs text-gray-400">평균 생성 시간 <span className="text-gray-600 text-[10px]">{data.avg_generation_note}</span></span>
              <span className="text-2xl font-bold text-white leading-tight">{data.avg_generation_sec != null ? `${Number(data.avg_generation_sec).toFixed(1)}초` : '—'}</span>
            </div>
            <StatsCard label="카피 신고 건수" value={data.copy_report_count?.toLocaleString()} />
            <div className="bg-[#1a1a2e] border border-white/10 rounded-xl p-5 flex flex-col gap-1.5">
              <span className="text-xs text-gray-400">모션 성공률</span>
              <span className="text-2xl font-bold text-white leading-tight">{data.motion?.total > 0 ? pct(data.motion.success_rate) : '—'}</span>
              {data.motion?.total > 0 && <span className="text-[11px] text-gray-500">{data.motion.success}/{data.motion.total}</span>}
            </div>
            <div className="bg-[#1a1a2e] border border-white/10 rounded-xl p-5 flex flex-col gap-1.5">
              <span className="text-xs text-gray-400">상세페이지 경고</span>
              <span className="text-2xl font-bold text-white leading-tight">{pct(data.detail_warnings?.rate)}</span>
              <span className="text-[11px] text-gray-500">{data.detail_warnings?.warned ?? 0}/{data.detail_warnings?.total ?? 0}</span>
            </div>
          </div>

          {/* Purpose quality table */}
          {data.by_purpose?.length > 0 && (
            <div>
              <h3 className="text-sm font-semibold text-gray-300 mb-2">트랙별 품질 {data.failure_note && <span className="text-[10px] text-gray-500 font-normal ml-1">실패: {data.failure_note}</span>}</h3>
              <div className="bg-[#1a1a2e] border border-white/10 rounded-xl overflow-hidden overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-white/10 text-gray-400">
                      <th className="text-left px-4 py-2 font-medium">트랙</th>
                      <th className="text-right px-4 py-2 font-medium">성공</th>
                      <th className="text-right px-4 py-2 font-medium">실패</th>
                      <th className="text-right px-4 py-2 font-medium">실패율</th>
                      <th className="text-right px-4 py-2 font-medium">재생성율</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.by_purpose.map(r => (
                      <tr key={r.purpose} className="border-b border-white/5 hover:bg-white/[0.02]">
                        <td className="px-4 py-2 text-white">{r.purpose}</td>
                        <td className="px-4 py-2 text-right text-green-400 font-mono">{r.success?.toLocaleString()}</td>
                        <td className="px-4 py-2 text-right text-red-400 font-mono">{r.failed?.toLocaleString()}</td>
                        <td className="px-4 py-2 text-right text-gray-300 font-mono">{pct(r.failure_rate)}</td>
                        <td className="px-4 py-2 text-right text-gray-300 font-mono">{pct(r.regen_rate)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

const STATUS_CIRCLE = { ok: 'bg-green-500', warn: 'bg-yellow-500', fail: 'bg-red-500' };

function StatusSubTab() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [runBusy, setRunBusy] = useState(false);
  const [extConfirm, setExtConfirm] = useState(false);
  const [extBusy, setExtBusy] = useState(false);
  const [extResult, setExtResult] = useState(null);

  const fetchStatus = useCallback(() => {
    setLoading(true);
    api.get('/admin/stats/status')
      .then(({ data: d }) => setData(d))
      .catch(err => console.error(err))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { fetchStatus(); }, [fetchStatus]);

  const handleRun = async () => {
    setRunBusy(true);
    try {
      await api.post('/admin/stats/status/run');
      fetchStatus();
    } catch (err) {
      alert('점검 실패: ' + (err.response?.data?.detail || err.message));
    } finally {
      setRunBusy(false);
    }
  };

  const handleExtCheck = async () => {
    setExtBusy(true);
    setExtConfirm(false);
    try {
      const { data: d } = await api.post('/admin/stats/status/check-external');
      setExtResult(d);
    } catch (err) {
      alert('외부 모델 점검 실패: ' + (err.response?.data?.detail || err.message));
    } finally {
      setExtBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div className="text-xs text-gray-500">
          {data?.last_run && `마지막 점검: ${new Date(data.last_run).toLocaleString('ko-KR')}`}
        </div>
        <div className="flex items-center gap-2">
          {/* External model check with inline confirm */}
          {!extConfirm ? (
            <button onClick={() => setExtConfirm(true)} disabled={extBusy}
              className="px-3 py-2 bg-amber-600/80 hover:bg-amber-500 disabled:bg-gray-700 text-white rounded-lg text-sm transition-colors">
              {extBusy ? '점검 중...' : `외부 모델 점검 · 약 ${data?.ext_check_cost_krw ?? 1}원`}
            </button>
          ) : (
            <span className="flex items-center gap-1.5">
              <span className="text-xs text-amber-400">GPT+Gemini 호출, 약 {data?.ext_check_cost_krw ?? 1}원 소요</span>
              <button onClick={handleExtCheck}
                className="px-3 py-1.5 bg-amber-500 hover:bg-amber-400 text-white rounded-lg text-xs font-bold">실행</button>
              <button onClick={() => setExtConfirm(false)}
                className="px-2 py-1.5 bg-white/10 text-gray-400 rounded-lg text-xs">취소</button>
            </span>
          )}
          <button onClick={handleRun} disabled={runBusy || loading}
            className="px-4 py-2 bg-cyan-600 hover:bg-cyan-500 disabled:bg-gray-700 text-white rounded-lg text-sm transition-colors">
            {runBusy ? '점검 중...' : '지금 점검'}
          </button>
        </div>
      </div>

      {/* 야간 점검 봇 상태 카드 */}
      {data?.bot ? (
        <div className={`rounded-xl p-4 border ${
          data.bot.stale
            ? 'bg-red-900/30 border-red-500/50'
            : data.bot.fail > 0
              ? 'bg-red-900/20 border-red-500/30'
              : data.bot.warn > 0
                ? 'bg-yellow-900/20 border-yellow-500/30'
                : 'bg-green-900/20 border-green-500/30'
        }`}>
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold text-white">마지막 야간 점검</span>
              <span className="text-xs text-gray-400">
                {new Date(data.bot.run_at).toLocaleString('ko-KR')}
              </span>
            </div>
            <div className="flex items-center gap-2 text-xs">
              {data.bot.ok > 0 && <span className="text-green-400">정상 {data.bot.ok}</span>}
              {data.bot.warn > 0 && <span className="text-yellow-400">주의 {data.bot.warn}</span>}
              {data.bot.fail > 0 && <span className="text-red-400">심각 {data.bot.fail}</span>}
            </div>
          </div>
          {data.bot.stale && (
            <div className="mt-2 text-xs text-red-400 font-semibold">
              ⚠ 야간 점검 24시간 이상 없음 — 봇 cron 확인 필요
            </div>
          )}
        </div>
      ) : !loading && (
        <div className="rounded-xl p-4 border bg-gray-800/50 border-white/10">
          <span className="text-sm text-gray-500">야간 점검 기록 없음</span>
        </div>
      )}

      {/* External check results */}
      {extResult && (
        <div className="bg-[#1a1a2e] border border-white/10 rounded-xl p-4">
          <div className="flex items-center gap-2 mb-3">
            <h3 className="text-sm font-semibold text-gray-300">외부 모델 점검 결과</h3>
            <span className={`px-1.5 py-0.5 text-[10px] rounded font-bold ${extResult.all_ok ? 'bg-green-500/20 text-green-400' : 'bg-red-500/20 text-red-400'}`}>
              {extResult.all_ok ? '전체 정상' : '이상 있음'}
            </span>
            {extResult.total_cost_krw > 0 && (
              <span className="text-[10px] text-gray-500">비용 {krw(extResult.total_cost_krw)}</span>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {extResult.results?.map((r, i) => (
              <div key={i} className="flex items-center gap-2 text-sm">
                <span className={`w-2.5 h-2.5 rounded-full ${r.status === 'ok' ? 'bg-green-500' : 'bg-red-500'}`} />
                <span className="text-white">{r.name}</span>
                {r.ms != null && <span className="text-gray-500 text-xs">{r.ms}ms</span>}
                {r.detail && <span className="text-red-400 text-xs truncate">{r.detail}</span>}
              </div>
            ))}
          </div>
        </div>
      )}

      {loading ? <div className="text-gray-400 py-12 text-center">로딩 중...</div> : !data ? <div className="text-red-400 py-12 text-center">로드 실패</div> : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {data.checks?.map((c, i) => (
            <div key={c.key || i} className="bg-[#1a1a2e] border border-white/10 rounded-xl p-4 flex items-start gap-3">
              <span className={`w-3 h-3 rounded-full shrink-0 mt-0.5 ${STATUS_CIRCLE[c.status] || 'bg-gray-500'}`} />
              <div className="flex-1 min-w-0">
                <div className="text-sm font-semibold text-white">{c.label || c.key}</div>
                {c.desc && <div className="text-[11px] text-gray-500">{c.desc}</div>}
                <div className="text-lg font-bold text-white mt-0.5">{c.value ?? '—'}</div>
                {c.detail && <div className="text-xs text-gray-400 mt-1 break-words">{c.detail}</div>}
              </div>
            </div>
          ))}
          {(!data.checks || data.checks.length === 0) && (
            <p className="text-gray-500 text-sm col-span-full text-center py-8">점검 항목 없음</p>
          )}
        </div>
      )}
    </div>
  );
}

function StatsTab() {
  const [sub, setSub] = useState('money');

  return (
    <div>
      <h2 className="text-xl font-bold text-white mb-6">운영 통계</h2>
      {/* Sub-tab chips */}
      <div className="flex gap-2 mb-6">
        {STATS_SUB_TABS.map(t => (
          <button key={t.key} onClick={() => setSub(t.key)}
            className={`px-4 py-2 rounded-lg text-sm transition-colors ${
              sub === t.key ? 'bg-cyan-500/20 text-cyan-300 font-semibold' : 'text-gray-400 hover:bg-white/5'
            }`}>{t.label}</button>
        ))}
      </div>
      {sub === 'money' && <MoneySubTab />}
      {sub === 'people' && <PeopleSubTab />}
      {sub === 'quality' && <QualitySubTab />}
      {sub === 'status' && <StatusSubTab />}
    </div>
  );
}

/* ── 메뉴 항목 ────────────────────────────────── */
const NAV_ITEMS = [
  { to: '/admin', label: '대시보드', end: true },
  { to: '/admin/gallery', label: '갤러리' },
  { to: '/admin/packets', label: '패킷' },
  { to: '/admin/stats', label: '통계' },
  { to: '/admin/notices', label: '공지' },
  { to: '/admin/products', label: '상품' },
  { to: '/admin/inquiries', label: '문의' },
  { to: '/admin/reports', label: '신고' },
];

/* ── 메인 레이아웃 ────────────────────────────── */
export default function AdminPage() {
  const { user, loading } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (!loading && (!user || !user.is_admin)) {
      navigate('/', { replace: true });
    }
  }, [user, loading, navigate]);

  if (loading) return null;
  if (!user || !user.is_admin) return null;

  return (
    <div className="min-h-screen bg-[#0f0f23] flex flex-col sm:flex-row">
      {/* 사이드바 — 폰은 위쪽 줄바꿈 메뉴 */}
      <aside className="sm:w-56 shrink-0 bg-[#12122a] border-b sm:border-b-0 sm:border-r border-white/10 p-3 sm:p-4 flex flex-wrap sm:flex-nowrap sm:flex-col gap-1">
        <div className="w-full text-lg font-bold text-cyan-400 mb-1 sm:mb-6 px-3">EziToon Admin</div>
        {NAV_ITEMS.map(item => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            className={({ isActive }) =>
              `px-3 py-2 rounded-lg text-sm transition-colors ${
                isActive
                  ? 'bg-cyan-500/20 text-cyan-300 font-semibold'
                  : 'text-gray-400 hover:bg-white/5 hover:text-white'
              }`
            }
          >
            {item.label}
          </NavLink>
        ))}
        <div className="sm:mt-auto sm:pt-4 sm:border-t border-white/10">
          <button
            onClick={() => navigate('/my')}
            className="w-full px-3 py-2 rounded-lg text-sm text-gray-500 hover:text-white hover:bg-white/5 text-left transition-colors"
          >
            ← 서비스로 돌아가기
          </button>
        </div>
      </aside>

      {/* 콘텐츠 영역 */}
      <main className="flex-1 min-w-0 p-4 sm:p-8 overflow-auto">
        <Routes>
          <Route index element={<DashboardTab />} />
          <Route path="gallery" element={<GalleryTab />} />
          <Route path="packets" element={<PacketsTab />} />
          <Route path="stats" element={<StatsTab />} />
          <Route path="notices" element={<NoticesTab />} />
          <Route path="products" element={<ProductsTab />} />
          <Route path="inquiries" element={<InquiriesTab />} />
          <Route path="reports" element={<ReportsTab />} />
        </Routes>
      </main>
    </div>
  );
}
