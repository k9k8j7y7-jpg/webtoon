import { forwardRef, useCallback, useLayoutEffect, useRef } from 'react';

/**
 * 긴 글 칸 자동 높이(지시서-마케팅-보완1 204).
 * 내용에 맞춰 minRows~maxRows 줄 사이로 늘어나고, maxRows를 넘으면 스크롤.
 * value가 바뀔 때(붙여넣기·프리필 포함)마다 다시 잰다.
 */
const AutoTextarea = forwardRef(function AutoTextarea({ minRows = 4, maxRows = 12, value, className = '', style, ...rest }, outerRef) {
  const innerRef = useRef(null);

  const setRef = useCallback((el) => {
    innerRef.current = el;
    if (typeof outerRef === 'function') outerRef(el);
    else if (outerRef) outerRef.current = el;
  }, [outerRef]);

  const resize = useCallback(() => {
    const el = innerRef.current;
    if (!el) return;
    const cs = window.getComputedStyle(el);
    const lh = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.5 || 20;
    const pad = (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0);
    const border = (parseFloat(cs.borderTopWidth) || 0) + (parseFloat(cs.borderBottomWidth) || 0);
    const minH = lh * minRows + pad + border;
    const maxH = lh * maxRows + pad + border;
    el.style.height = 'auto';
    const want = el.scrollHeight + border;
    el.style.height = `${Math.min(Math.max(want, minH), maxH)}px`;
    el.style.overflowY = want > maxH ? 'auto' : 'hidden';
  }, [minRows, maxRows]);

  useLayoutEffect(() => { resize(); }, [value, resize]);
  useLayoutEffect(() => {
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, [resize]);

  return (
    <textarea
      ref={setRef}
      rows={minRows}
      value={value}
      className={`resize-none ${className}`}
      style={style}
      {...rest}
    />
  );
});

export default AutoTextarea;
