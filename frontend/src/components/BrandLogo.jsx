// 이지툰 아이콘 로고(187) — 원본 scripts/build-icons.mjs → public/icons/logo-96.png
// 장식용(옆에 "EziToon" 글자가 있음) → alt 빈 값. 다크·라이트 공통(불투명 컬러 아이콘)
export default function BrandLogo({ size = 24, className = '' }) {
  return (
    <img
      src={`${import.meta.env.BASE_URL}icons/logo-96.png`}
      width={size}
      height={size}
      alt=""
      draggable={false}
      className={`inline-block shrink-0 select-none ${className}`}
      style={{ width: size, height: size }}
    />
  );
}
