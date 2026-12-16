import { Link } from 'react-router-dom';
import SITE_INFO from '../config/siteInfo';

/**
 * (219) 공통 푸터 — 사업자 정보 + 약관·방침·FAQ. 값은 siteInfo.js 단일 상수.
 * dark: 뷰어·작가 페이지·빠른 컷·관리자처럼 테마와 무관하게 항상 어두운 화면용.
 * 랜딩은 자체 큰 푸터(같은 siteInfo)를 쓴다.
 */
export default function SiteFooter({ dark = false, className = '' }) {
  const shell = dark
    ? 'border-white/10 bg-[#060913] text-gray-500'
    : 'border-border dark:border-night-border bg-gray-50 dark:bg-night-bg/60 text-gray-400 dark:text-gray-500';
  const name = dark ? 'text-gray-400' : 'text-gray-500 dark:text-gray-400';
  const link = dark ? 'hover:text-gray-300' : 'hover:text-gray-600 dark:hover:text-gray-300';
  return (
    <footer data-testid="site-footer" className={`border-t py-8 ${shell} ${className}`}>
      <div className="max-w-7xl mx-auto px-4 flex flex-col sm:flex-row justify-between items-center sm:items-start gap-4 text-xs text-center sm:text-left">
        <div className="flex flex-col items-center sm:items-start gap-0.5 break-keep">
          <span className={`font-bold ${name}`}>{SITE_INFO.serviceName}</span>
          <span>{SITE_INFO.companyName} | 대표 {SITE_INFO.ceo} | 사업자등록번호 {SITE_INFO.bizNo}</span>
          <span>통신판매업 {SITE_INFO.salesNo} | {SITE_INFO.address}</span>
          <span>전화 {SITE_INFO.phone} | {SITE_INFO.email}</span>
        </div>
        <div className="flex gap-4 font-medium shrink-0">
          <Link to="/terms" className={`transition-colors ${link}`}>이용약관</Link>
          <Link to="/privacy" className={`transition-colors ${link}`}>개인정보처리방침</Link>
          <Link to="/faq" className={`transition-colors ${link}`}>FAQ</Link>
        </div>
      </div>
    </footer>
  );
}
