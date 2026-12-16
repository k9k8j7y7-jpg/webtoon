import { Link } from 'react-router-dom';

// (226) 결과물 책임 안내 — 기획안·마케팅 리포트 만들기 버튼 아래 공용 1줄
export default function UsageNotice({ className = '' }) {
  return (
    <p data-testid="usage-notice" className={`text-[11px] text-center text-gray-400 dark:text-gray-500 break-keep ${className}`}>
      입력한 자료와 만들어진 광고의 사용 책임은 이용자에게 있어요 ·{' '}
      <Link to="/terms" target="_blank" rel="noreferrer" className="underline underline-offset-2 hover:text-gray-600 dark:hover:text-gray-300">이용약관 제7조</Link>
    </p>
  );
}
