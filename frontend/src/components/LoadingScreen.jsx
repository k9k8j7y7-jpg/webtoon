import BrandLogo from './BrandLogo';

// 로그인 확인 중 전체 화면 로딩(187) — 로고 + 문구
export default function LoadingScreen() {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center gap-3 bg-transparent">
      <BrandLogo size={56} className="animate-pulse" />
      <p className="text-sm font-bold text-gray-400 dark:text-zinc-500">로딩 중...</p>
    </div>
  );
}
