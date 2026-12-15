import { BrowserRouter, Routes, Route, Navigate, useLocation, useSearchParams } from 'react-router-dom';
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
      <Route path="/login" element={user ? <Navigate to="/my" replace /> : <LoginPage />} />
      <Route path="/login/callback/:provider" element={<OAuthCallbackPage />} />
      <Route path="/bubble-test" element={<BubbleTestPage />} />
      <Route path="/privacy" element={<PrivacyPage />} />
      <Route path="/terms" element={<TermsPage />} />
      <Route path="/faq" element={<FaqPage />} />
      <Route path="/view/:shareToken" element={<ViewerPage />} />
      <Route path="/u/:nickname" element={<AuthorPage />} />
      <Route path="/admin/*" element={<AdminPage />} />

      {/* 랜딩 = 로그인 여부와 무관한 공개 홈(추천·전체 갤러리). 내 작품 대시보드는 /my */}
      <Route path="/" element={<LandingPage />} />

      <Route path="/quick" element={<ProtectedRoute><QuickPage /></ProtectedRoute>} />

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

      <Route path="*" element={<NotFoundPage />} />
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
