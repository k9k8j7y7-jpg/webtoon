// 패킷 차감 버튼의 인라인 확인 단계 (182 장면 고치기 · 196 캐릭터 자동 생성 공용)
// window.confirm 대신 버튼 아래에 "… 계속할까요? [아니요] [네, …]"를 띄운다.
export default function InlinePacketConfirm({
  message,
  confirmLabel,
  confirmIcon = null,
  onCancel,
  onConfirm,
  busy = false,
  busyLabel = '처리 중...',
  disabled = false,
  testId,
  className = 'mt-2',
}) {
  return (
    <div
      className={`${className} p-3 rounded-xl bg-amber-50 dark:bg-amber-900/20 border border-amber-300 dark:border-amber-700/60`}
      data-testid={testId}
    >
      <p className="text-sm font-bold text-amber-800 dark:text-amber-300 mb-2 break-keep">{message}</p>
      <div className="flex justify-end gap-2">
        <button
          type="button"
          onClick={onCancel}
          disabled={busy}
          className="px-4 py-2 text-sm font-bold text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-zinc-800 rounded-full disabled:opacity-50"
        >
          아니요
        </button>
        <button
          type="button"
          onClick={onConfirm}
          disabled={busy || disabled}
          className="flex items-center gap-1 px-4 py-2 bg-amber-500 text-white rounded-full text-sm font-bold hover:bg-amber-600 transition-all shadow-sm disabled:opacity-50"
        >
          {confirmIcon} {busy ? busyLabel : confirmLabel}
        </button>
      </div>
    </div>
  );
}
