import { Outlet, Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { LogOut, Sparkles, Package, HelpCircle, Menu, Sun, Moon, MessageSquare, FileText, UserCircle, Users, X } from 'lucide-react';
import { useState, useEffect, useRef } from 'react';
import useHeaderCounts from '../hooks/useHeaderCounts';
import NoticeBar from './NoticeBar';
import MobileDrawer from './MobileDrawer';
import NotificationBell from './NotificationBell';
import { useTheme } from '../contexts/ThemeContext';
import SITE_INFO from '../config/siteInfo';

export default function Layout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const { theme, toggleTheme } = useTheme();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [welcomeToast, setWelcomeToast] = useState(null);
  const helpRef = useRef(null);
  // 패킷 잔량 + 안 읽은 알림 수 (랜딩 헤더와 공용 훅)
  const { packets, unreadCount } = useHeaderCounts(user);
  // 이름 클릭 → 내 작가 페이지 (닉네임 없으면 설정에서 먼저 정하도록)
  const profilePath = user?.nickname ? `/u/${encodeURIComponent(user.nickname)}` : '/settings';

  // 패킷 부족 배너
  const [packetShortage, setPacketShortage] = useState(null);
  useEffect(() => {
    const handler = (e) => {
      setPacketShortage(e.detail);
    };
    window.addEventListener('packet-shortage', handler);
    return () => window.removeEventListener('packet-shortage', handler);
  }, []);

  // 환영 패킷 토스트
  useEffect(() => {
    const wp = sessionStorage.getItem('welcome_packets');
    if (wp) {
      sessionStorage.removeItem('welcome_packets');
      setWelcomeToast(`환영 패킷 ${wp}개를 드렸어요`);
      const t = setTimeout(() => setWelcomeToast(null), 5000);
      return () => clearTimeout(t);
    }
  }, []);

  // ? 드롭다운 바깥 클릭 닫기
  useEffect(() => {
    if (!helpOpen) return;
    const handler = (e) => { if (helpRef.current && !helpRef.current.contains(e.target)) setHelpOpen(false); };
    document.addEventListener('pointerdown', handler);
    return () => document.removeEventListener('pointerdown', handler);
  }, [helpOpen]);

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  return (
    <div className="min-h-screen bg-transparent">
      {welcomeToast && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-[60] bg-emerald-600 text-white px-6 py-3 rounded-full shadow-lg font-bold text-sm animate-bounce">
          🎉 {welcomeToast}
        </div>
      )}
      {packetShortage && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-[60] w-[90vw] max-w-md bg-red-600 text-white px-5 py-3 rounded-2xl shadow-lg flex items-center gap-3">
          <div className="flex-1 min-w-0">
            <p className="text-sm font-bold">{packetShortage.message}</p>
            <p className="text-xs opacity-80 mt-0.5">보유 {packetShortage.balance}패킷 / 필요 {packetShortage.needed}패킷</p>
          </div>
          <button
            onClick={() => {
              const returnTo = window.location.pathname.replace(/^\/WEBTOON/, '') + window.location.search;
              navigate(`/packets?returnTo=${encodeURIComponent(returnTo)}&needed=${packetShortage.needed - packetShortage.balance}`);
              setPacketShortage(null);
            }}
            className="shrink-0 px-4 py-1.5 bg-white text-red-600 text-xs font-black rounded-full hover:bg-red-50 transition-colors"
          >
            패킷 충전하기
          </button>
          <button onClick={() => setPacketShortage(null)} className="shrink-0 text-white/60 hover:text-white">
            <X size={16} />
          </button>
        </div>
      )}
      <NoticeBar />
      <header className="bg-white/75 dark:bg-night-bg/80 backdrop-blur-md border-b border-border dark:border-night-border sticky top-0 z-50 transition-colors duration-200">
        <div className="max-w-7xl mx-auto px-4 h-14 flex items-center justify-between">
          {/* 좌측: 모바일 ☰ + 로고 */}
          <div className="flex items-center gap-2">
            <button
              onClick={() => setDrawerOpen(true)}
              className="sm:hidden p-2 -ml-2 text-gray-500 dark:text-gray-400 hover:text-comic-orange transition-colors"
              style={{ width: 44, height: 44, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
            >
              <Menu size={22} />
            </button>
            <Link to="/" className="flex items-center gap-2 text-xl font-bold font-serif text-ink-black dark:text-transparent dark:bg-clip-text dark:bg-gradient-to-r dark:from-purple-500 dark:to-cyan-400 no-underline hover:text-comic-orange transition-colors">
              <Sparkles size={22} className="text-comic-blue dark:text-cyan-400" />
              EziToon
            </Link>
          </div>

          {/* 우측 */}
          <div className="flex items-center gap-2 md:gap-4">
            {/* 패킷 배지 */}
            {packets != null && (
              <Link to="/packets" className="flex items-center gap-1.5 text-xs md:text-sm font-bold text-gray-500 dark:text-gray-400 whitespace-nowrap hover:text-comic-orange transition-colors no-underline">
                <Package size={14} className="text-comic-orange shrink-0" />
                <span>{packets.balance}<span className="hidden md:inline"> 패킷</span></span>
              </Link>
            )}

            {/* PC: 다크/라이트 토글 */}
            <button onClick={toggleTheme} className="hidden sm:block p-1.5 text-gray-400 dark:text-zinc-400 hover:text-comic-orange rounded transition-colors shrink-0" title={theme === 'dark' ? '라이트 모드' : '다크 모드'}>
              {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
            </button>

            {/* PC: ? 도움말 드롭다운 */}
            <div className="relative hidden sm:block" ref={helpRef}>
              <button
                onClick={() => setHelpOpen(!helpOpen)}
                className="p-1.5 text-gray-400 hover:text-comic-orange rounded transition-colors shrink-0"
                title="도움말"
              >
                <HelpCircle size={18} />
              </button>
              {helpOpen && (
                <div className="absolute right-0 mt-2 w-44 bg-white dark:bg-night-card border border-border dark:border-night-border rounded-xl shadow-lg py-1 z-50">
                  <Link to="/faq" onClick={() => setHelpOpen(false)} className="flex items-center gap-2 px-4 py-2.5 text-sm font-bold text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-white/5 no-underline">
                    <HelpCircle size={14} className="text-gray-400" /> FAQ
                  </Link>
                  <Link to="/inquiries/new" onClick={() => setHelpOpen(false)} className="flex items-center gap-2 px-4 py-2.5 text-sm font-bold text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-white/5 no-underline">
                    <MessageSquare size={14} className="text-gray-400" /> 문의하기
                  </Link>
                  <Link to="/inquiries" onClick={() => setHelpOpen(false)} className="flex items-center gap-2 px-4 py-2.5 text-sm font-bold text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-white/5 no-underline">
                    <FileText size={14} className="text-gray-400" /> 내 문의 내역
                  </Link>
                </div>
              )}
            </div>

            {/* PC: 내 구독 (모바일은 ☰ 드로어) */}
            <Link to="/subscriptions" className="hidden sm:flex items-center gap-1 text-sm font-bold text-gray-500 dark:text-gray-400 whitespace-nowrap hover:text-comic-orange transition-colors no-underline shrink-0" title="내 구독">
              <Users size={16} className="shrink-0" />
              <span className="hidden md:inline">내 구독</span>
            </Link>

            {/* 🔔 알림센터 */}
            <NotificationBell unreadCount={unreadCount} />

            {/* PC: 프로필(→ 내 작가 페이지, 설정은 [프로필 편집]·☰) + 로그아웃 */}
            <Link to={profilePath} className="hidden sm:flex items-center gap-1 text-sm font-bold text-gray-600 dark:text-gray-300 whitespace-nowrap hover:text-comic-orange no-underline" title={user?.nickname ? '내 작가 페이지' : '설정 (닉네임 없음)'}>
              <UserCircle size={16} className="text-gray-400 shrink-0" />
              <span className="hidden md:inline">{user?.nickname || user?.display_name || user?.email}</span>
            </Link>
            <button onClick={handleLogout} className="hidden sm:block p-1.5 text-gray-400 hover:text-comic-orange rounded transition-colors shrink-0" title="로그아웃">
              <LogOut size={18} />
            </button>
          </div>
        </div>
      </header>

      <MobileDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        user={user}
        packets={packets}
        unreadCount={unreadCount}
        onLogout={handleLogout}
      />

      <main className="max-w-7xl mx-auto px-4 py-6">
        <Outlet />
      </main>

      {/* 공통 푸터 — 사업자 정보 + 약관·개인정보 */}
      <footer className="border-t border-border dark:border-night-border bg-gray-50 dark:bg-night-bg/60 py-8 mt-8">
        <div className="max-w-7xl mx-auto px-4 flex flex-col sm:flex-row justify-between items-center sm:items-start gap-4 text-xs text-gray-400 dark:text-gray-500">
          <div className="flex flex-col items-center sm:items-start gap-0.5">
            <span className="font-bold text-gray-500 dark:text-gray-400">{SITE_INFO.serviceName}</span>
            <span>{SITE_INFO.companyName} | 대표 {SITE_INFO.ceo} | 사업자등록번호 {SITE_INFO.bizNo}</span>
            <span>통신판매업 {SITE_INFO.salesNo} | {SITE_INFO.address}</span>
            <span>전화 {SITE_INFO.phone} | {SITE_INFO.email}</span>
          </div>
          <div className="flex gap-4 text-xs font-medium shrink-0">
            <Link to="/terms" className="hover:text-gray-600 dark:hover:text-gray-300 transition-colors">이용약관</Link>
            <Link to="/privacy" className="hover:text-gray-600 dark:hover:text-gray-300 transition-colors">개인정보처리방침</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
