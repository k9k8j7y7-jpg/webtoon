import { BrowserRouter, Routes, Route, Navigate, Outlet, useLocation, useSearchParams } from 'react-router-dom';
import { useEffect } from 'react';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import api from './api/client';
import { ThemeProvider } from './contexts/ThemeContext';
import Layout from './components/Layout';
import LoginPage from './pages/LoginPage';
import DashboardPage from './pages/DashboardPage';
import MyWorksPage from './pages/MyWorksPage';
import MySeriesPage from './pages/MySeriesPage';
import ProjectPage from './pages/ProjectPage';
import WorkflowPage from './pages/WorkflowPage';
import SeriesPage from './pages/SeriesPage';
import BubbleTestPage from './pages/BubbleTestPage';
import OAuthCallbackPage from './pages/OAuthCallbackPage';
import PrivacyPage from './pages/PrivacyPage';
import TermsPage from './pages/TermsPage';
import FaqPage from './pages/FaqPage';
import PacketsPage from './pages/PacketsPage';
import MarketingListPage from './pages/MarketingListPage';
import MarketingNewPage from './pages/MarketingNewPage';
import MarketingReportPage from './pages/MarketingReportPage';
import LandingPage from './pages/LandingPage';
import ViewerPage from './pages/ViewerPage';
import AdminPage from './pages/AdminPage';
import InquiryListPage from './pages/InquiryListPage';
import InquiryNewPage from './pages/InquiryNewPage';
import InquiryDetailPage from './pages/InquiryDetailPage';
import SettingsPage from './pages/SettingsPage';
import WithdrawPage from './pages/WithdrawPage';
import AuthorPage from './pages/AuthorPage';
import SubscriptionsPage from './pages/SubscriptionsPage';
import NotificationsPage from './pages/NotificationsPage';
import QuickPage from './pages/QuickPage';
import NotFoundPage from './pages/NotFoundPage';
import LoadingScreen from './components/LoadingScreen';
import SiteFooter from './components/SiteFooter';

// (219) Layout·랜딩 밖 화면용 껍데기 — 본문이 짧아도 푸터가 첫 화면 바닥에 보이게(index.css .site-shell-body)
function FooterShell({ dark = false, footerClass = '' }) {
  return (
    <div className="min-h-screen flex flex-col">
      <div className="site-shell-body flex-1 flex flex-col"><Outlet /></div>
      <SiteFooter dark={dark} className={footerClass} />
    </div>
  );
}

function ProtectedRoute({ children }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <LoadingScreen />;
  if (!user) return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  return children;
}

// 푸시 알림 탭 → ?n={notification_id} → 자동 읽음 처리 후 쿼리만 제거(해시 유지)
// user 로딩 완료 후 실행 — /view 등 비보호 라우트에서도 동작
function useAutoReadNotification() {
  const [params, setParams] = useSearchParams();
  const { user } = useAuth();
  const nId = params.get('n');
  useEffect(() => {
    if (!nId || !user) return;
    api.post(`/notifications/${nId}/read`).then(() => {
      window.dispatchEvent(new Event('notifications:refresh'));
    }).catch(() => {});
    setParams((prev) => { prev.delete('n'); return prev; }, { replace: true });
  }, [user, nId]); // eslint-disable-line react-hooks/exhaustive-deps
}

function AppRoutes() {
  const { user, loading } = useAuth();
  useAutoReadNotification();

  if (loading) return null;

  return (
    <Routes>
      <Route path="/bubble-test" element={<BubbleTestPage />} />

      <Route element={<FooterShell />}>
        <Route path="/login" element={user ? <Navigate to="/my" replace /> : <LoginPage />} />
        <Route path="/login/callback/:provider" element={<OAuthCallbackPage />} />
        <Route path="/privacy" element={<PrivacyPage />} />
        <Route path="/terms" element={<TermsPage />} />
        <Route path="/faq" element={<FaqPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>

      {/* 테마와 무관하게 항상 어두운 화면 */}
      <Route element={<FooterShell dark />}>
        <Route path="/view/:shareToken" element={<ViewerPage />} />
        <Route path="/u/:nickname" element={<AuthorPage />} />
        <Route path="/admin/*" element={<AdminPage />} />
      </Route>

      {/* 랜딩 = 로그인 여부와 무관한 공개 홈(추천·전체 갤러리). 내 작품 대시보드는 /my */}
      <Route path="/" element={<LandingPage />} />

      {/* 빠른 컷은 하단 고정 버튼이 있어 푸터 아래 여백을 더 둔다 */}
      <Route element={<FooterShell dark footerClass="pb-32" />}>
        <Route path="/quick" element={<ProtectedRoute><QuickPage /></ProtectedRoute>} />
      </Route>

      <Route element={<ProtectedRoute><Layout /></ProtectedRoute>}>
        <Route path="/my" element={<MyWorksPage />} />
        <Route path="/my/series/:projectId" element={<MySeriesPage />} />
        <Route path="/projects" element={<DashboardPage />} />
        <Route path="/subscriptions" element={<SubscriptionsPage />} />
        <Route path="/notifications" element={<NotificationsPage />} />
        <Route path="/projects/:projectId" element={<ProjectPage />} />
        <Route path="/projects/:projectId/episodes/:episodeId/workflow" element={<WorkflowPage />} />
        <Route path="/projects/:projectId/series/:seriesId" element={<SeriesPage />} />
        <Route path="/packets" element={<PacketsPage />} />
        <Route path="/marketing" element={<MarketingListPage />} />
        <Route path="/marketing/new" element={<MarketingNewPage />} />
        <Route path="/marketing/:reportId" element={<MarketingReportPage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="/settings/withdraw" element={<WithdrawPage />} />
        <Route path="/inquiries" element={<InquiryListPage />} />
        <Route path="/inquiries/new" element={<InquiryNewPage />} />
        <Route path="/inquiries/:inquiryId" element={<InquiryDetailPage />} />
      </Route>
    </Routes>
  );
}

export default function App() {
  return (
    <BrowserRouter basename="/WEBTOON">
      <ThemeProvider>
        <AuthProvider>
          <AppRoutes />
        </AuthProvider>
      </ThemeProvider>
    </BrowserRouter>
  );
}
