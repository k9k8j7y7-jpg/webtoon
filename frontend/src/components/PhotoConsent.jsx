// (225) 사진 동의 체크 — 실사 캐릭터·사진에서 외형 읽기·상세페이지 실사 사진 공용. 서버도 consent_given 없으면 400
export default function PhotoConsent({ checked, onChange, disabled = false, className = '', label = '' }) {
  return (
    <label data-testid="photo-consent" className={`flex items-start gap-2 text-[11px] text-gray-600 dark:text-gray-300 cursor-pointer break-keep ${className}`}>
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        className="rounded border-blue-300 dark:border-blue-600 mt-0.5 shrink-0"
      />
      <span className="font-bold">{label || '본인 또는 동의받은 사람의 사진이며, 캐릭터·로고 이미지는 사용 권한을 보유하고 있습니다'}</span>
    </label>
  );
}
