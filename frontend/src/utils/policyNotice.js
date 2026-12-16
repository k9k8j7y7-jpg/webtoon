// 약관·방침 개정 공지 — siteInfo.policy_effective_date를 채워 배포하면 뜨고, 비어 있으면 안 뜬다.
// 시행일(한국 시간 0시)이 되면 자동으로 내려간다. 닫으면 그 날짜의 공지는 다시 안 뜬다(날짜가 바뀌면 다시 뜸).
export function getPolicyNotice(effectiveDate, now = Date.now()) {
  const date = (effectiveDate || '').trim();
  if (!date) return null;
  const m = date.match(/(\d{4})\D+(\d{1,2})\D+(\d{1,2})/);
  if (m && now >= Date.UTC(+m[1], m[2] - 1, +m[3]) - 9 * 60 * 60 * 1000) return null;
  return {
    id: `policy-${date}`,
    title: `이용약관·개인정보처리방침이 ${date}부터 바뀌어요`,
    notice_type: 'info',
    link: '/terms',
  };
}
