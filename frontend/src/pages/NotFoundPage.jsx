import { Link } from 'react-router-dom';
import BrandLogo from '../components/BrandLogo';

// 없는 주소(187) — 기존엔 빈 화면
export default function NotFoundPage() {
  return (
    <div className="min-h-screen flex items-center justify-center p-4">
      <div className="glass-card !bg-white/80 dark:!bg-night-card/80 p-8 w-full max-w-md shadow-md text-center">
        <BrandLogo size={64} className="mx-auto mb-4" />
        <p className="text-4xl font-extrabold text-ink-black dark:text-white mb-2">404</p>
        <h1 className="text-lg font-bold text-ink-black dark:text-white mb-2">페이지를 찾을 수 없어요</h1>
        <p className="text-sm text-gray-500 dark:text-gray-400 mb-6">주소가 바뀌었거나 삭제된 페이지예요.</p>
        <Link
          to="/"
          className="inline-block px-6 py-2.5 bg-ink-black text-white dark:bg-white dark:text-ink-black rounded-full font-bold no-underline hover:bg-comic-blue dark:hover:bg-comic-orange transition-all"
        >
          홈으로
        </Link>
      </div>
    </div>
  );
}
