// 탈퇴 완료 토스트(214-B) — WithdrawPage가 sessionStorage 표시 후 랜딩으로 이동. 8초
import { useEffect, useState } from 'react';

const KEY = 'withdrawn_toast'; // WithdrawPage WITHDRAWN_TOAST_KEY와 같은 값

export default function WithdrawnToast() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (!sessionStorage.getItem(KEY)) return undefined;
    sessionStorage.removeItem(KEY);
    setShow(true);
    const t = setTimeout(() => setShow(false), 8000);
    return () => clearTimeout(t);
  }, []);
  if (!show) return null;
  return (
    <div role="status" data-testid="withdrawn-toast"
      className="fixed top-4 left-1/2 -translate-x-1/2 z-[80] w-[90vw] max-w-md px-5 py-3 rounded-2xl shadow-lg bg-gray-900 text-white dark:bg-white dark:text-gray-900 text-sm font-bold break-keep">
      탈퇴가 완료됐어요. 카카오·네이버·구글 설정에서 EziToon 연결도 끊을 수 있어요
    </div>
  );
}
