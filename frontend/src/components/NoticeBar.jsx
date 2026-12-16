import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { X, Info, AlertTriangle, Wrench, Megaphone } from 'lucide-react';
import api from '../api/client';
import SITE_INFO from '../config/siteInfo';
import { getPolicyNotice } from '../utils/policyNotice';

const ICONS = {
  info: Info,
  warning: AlertTriangle,
  maintenance: Wrench,
  update: Megaphone,
};

const STYLES = {
  info: 'bg-comic-blue/10 border-comic-blue/30 text-comic-blue',
  warning: 'bg-amber-50 border-amber-300 text-amber-700 dark:bg-amber-900/20 dark:text-amber-400',
  maintenance: 'bg-purple-50 border-purple-300 text-purple-700 dark:bg-purple-900/20 dark:text-purple-400',
  update: 'bg-emerald-50 border-emerald-300 text-emerald-700 dark:bg-emerald-900/20 dark:text-emerald-400',
};

// 닫은 공지 — 쉼표로 여러 개 기억(예전 값은 번호 하나). 하나만 기억하면 다른 공지를 닫을 때 먼저 닫은 공지가 되살아난다
const DISMISSED_KEY = 'dismissed_notice_id';
const readDismissed = () => (localStorage.getItem(DISMISSED_KEY) || '').split(',').filter(Boolean);

export default function NoticeBar() {
  const [notice, setNotice] = useState(null); // 관리자 공지(서버)
  const [dismissed, setDismissed] = useState(readDismissed);

  useEffect(() => {
    api.get('/notices/active').then(({ data }) => {
      if (!data) return;
      // (111) 시행일 + 30일 경과 자동 숨김
      if (data.created_at) {
        const age = Date.now() - new Date(data.created_at).getTime();
        if (age > 30 * 24 * 60 * 60 * 1000) return;
      }
      setNotice(data);
    }).catch(() => {});
  }, []);

  const visible = [getPolicyNotice(SITE_INFO.policy_effective_date), notice]
    .filter((n) => n && !dismissed.includes(String(n.id)));

  const handleDismiss = (id) => {
    const next = [...new Set([...readDismissed(), String(id)])].slice(-10);
    localStorage.setItem(DISMISSED_KEY, next.join(','));
    setDismissed(next);
  };

  return visible.map((n) => <Bar key={n.id} notice={n} onDismiss={() => handleDismiss(n.id)} />);
}

function Bar({ notice, onDismiss }) {
  const Icon = ICONS[notice.notice_type] || Info;
  const style = STYLES[notice.notice_type] || STYLES.info;

  return (
    <div data-testid="notice-bar" className={`border-b px-4 py-2 flex items-center justify-center gap-2 text-sm font-bold ${style}`}>
      <Icon size={16} className="shrink-0" />
      <span className="break-keep">
        {notice.title}
        {notice.link && <> · <Link to={notice.link} className="underline underline-offset-2 whitespace-nowrap">보기</Link></>}
      </span>
      {notice.body && <span className="font-normal hidden md:inline">— {notice.body}</span>}
      <button onClick={onDismiss} aria-label="공지 닫기" className="ml-2 p-0.5 rounded hover:bg-black/10 transition-colors shrink-0">
        <X size={14} />
      </button>
    </div>
  );
}
