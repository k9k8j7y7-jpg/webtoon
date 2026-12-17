/**
 * siteInfo.js — 사업자 정보 단일 상수
 *
 * 랜딩 푸터 + Layout 공통 푸터에서 참조.
 * 도도가 실제 값으로 채운 뒤 배포.
 */
const SITE_INFO = {
  serviceName: 'EziToon',
  companyName: '(준비 중)',        // 상호(법인명)
  ceo: '(준비 중)',               // 대표자
  bizNo: '(준비 중)',             // 사업자등록번호
  salesNo: '(준비 중)',           // 통신판매업 신고번호
  address: '(준비 중)',           // 주소
  phone: '(준비 중)',             // 전화번호
  email: 'k9k8j7y7@naver.com',  // 문의 이메일
  policy_effective_date: '',     // 방침 시행일 = 약관 개정 시행일(예: '2027년 1월 5일'). 채워 배포하면 개정 공지 배너가 바로 뜸 → 시행 7일 전까지 채울 것. 비우면 방침은 "미정" 표시, 약관 부칙 개정 문구·배너는 숨김
};

export default SITE_INFO;
