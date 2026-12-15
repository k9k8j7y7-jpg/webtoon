import { useEffect, useState } from 'react';
import BrandLogo from '../components/BrandLogo';
import { Link, useLocation } from 'react-router-dom';
import { NAVER_STATE_KEY, makeOAuthState } from '../utils/oauthState';

const API_BASE = import.meta.env.VITE_API_URL || '/WEBTOON';

// 각 소셜 로그인 authorize URL 생성
function getOAuthUrl(provider, naverState) {
  const redirectUri = `${window.location.origin}${API_BASE}/login/callback/${provider}`;

  switch (provider) {
    case 'google':
      return (
        'https://accounts.google.com/o/oauth2/v2/auth?' +
        new URLSearchParams({
          client_id: '1053245765681-71q13teq6gr4b508kg2opojvfc9688ll.apps.googleusercontent.com',
          redirect_uri: redirectUri,
          response_type: 'code',
          scope: 'openid email profile',
        })
      );
    case 'kakao':
      return (
        'https://kauth.kakao.com/oauth/authorize?' +
        new URLSearchParams({
          client_id: '1316c318e09c0f8c8a39cb445d549fd5',
          redirect_uri: redirectUri,
          response_type: 'code',
        })
      );
    case 'naver':
      return (
        'https://nid.naver.com/oauth2.0/authorize?' +
        new URLSearchParams({
          client_id: '7g4chvn9py7SOHj_tXUu',
          redirect_uri: redirectUri,
          response_type: 'code',
          state: naverState,
        })
      );
    default:
      return '#';
  }
}

const providers = [
  {
    id: 'kakao',
    name: '카카오로 시작하기',
    bg: 'bg-[#FEE500]',
    text: 'text-[#191919]',
    hoverBg: 'hover:bg-[#F5DC00]',
    icon: (
      <svg viewBox="0 0 24 24" className="w-5 h-5" fill="#191919">
        <path d="M12 3C6.48 3 2 6.54 2 10.84c0 2.77 1.86 5.21 4.66 6.6l-1.2 4.37c-.1.38.33.68.65.46l5.1-3.36c.26.02.52.03.79.03 5.52 0 10-3.54 10-7.9S17.52 3 12 3z" />
      </svg>
    ),
  },
  {
    id: 'google',
    name: 'Google로 시작하기',
    bg: 'bg-white',
    text: 'text-gray-700',
    hoverBg: 'hover:bg-gray-50',
    border: 'border-2 border-gray-200',
    icon: (
      <svg viewBox="0 0 24 24" className="w-5 h-5">
        <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z" />
        <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
        <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
        <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
      </svg>
    ),
  },
  {
    id: 'naver',
    name: '네이버로 시작하기',
    bg: 'bg-[#03C75A]',
    text: 'text-white',
    hoverBg: 'hover:bg-[#02b351]',
    icon: (
      <svg viewBox="0 0 24 24" className="w-5 h-5" fill="white">
        <path d="M16.27 3v8.42L7.73 3H3v18h4.73v-8.42L16.27 21H21V3z" />
      </svg>
    ),
  },
];

// (217) 만 14세 이상 + 약관·방침 동의 — 체크는 이 기기에 기억(OAuthCallbackPage가 consent로 서버에 전달)
const CONSENT_KEY = 'signup_consent'; // OAuthCallbackPage와 같은 키

export default function LoginPage() {
  const location = useLocation();
  const [naverState] = useState(makeOAuthState);
  const [consent, setConsent] = useState(() => localStorage.getItem(CONSENT_KEY) === '1');
  const toggleConsent = (v) => {
    setConsent(v);
    if (v) localStorage.setItem(CONSENT_KEY, '1'); else localStorage.removeItem(CONSENT_KEY);
  };
  useEffect(() => {
    sessionStorage.setItem(NAVER_STATE_KEY, naverState);
  }, [naverState]);
  useEffect(() => {
    const from = location.state?.from;
    if (from && from !== '/' && from !== '/login') {
      sessionStorage.setItem('login_redirect', from);
    }
  }, [location.state]);

  return (
    <div className="min-h-screen bg-transparent flex items-center justify-center p-4">
      <div className="glass-card !bg-white/80 dark:!bg-night-card/80 p-8 w-full max-w-md shadow-md">
        <div className="text-center mb-8">
          <Link to="/" className="inline-block no-underline">
            <div className="inline-flex items-center justify-center w-16 h-16 mb-4">
              <BrandLogo size={64} />
            </div>
            <h1 className="text-2xl font-bold font-serif text-ink-black dark:text-white">EziToon</h1>
          </Link>
          <p className="text-gray-500 dark:text-gray-400 mt-1">AI 웹툰 생성 서비스</p>
        </div>

        <label className="flex items-start gap-2.5 mb-4 p-3 rounded-xl bg-gray-50 dark:bg-white/5 border border-border dark:border-white/10 cursor-pointer select-none" data-testid="login-consent">
          <input type="checkbox" checked={consent} onChange={(e) => toggleConsent(e.target.checked)}
            className="mt-0.5 w-4 h-4 shrink-0 accent-comic-orange" data-testid="login-consent-check" />
          <span className="text-sm text-gray-700 dark:text-gray-200 break-keep">
            만 14세 이상이고 <Link to="/terms" className="underline font-bold hover:text-comic-orange">이용약관</Link>·<Link to="/privacy" className="underline font-bold hover:text-comic-orange">개인정보처리방침</Link>에 동의해요
          </span>
        </label>

        <div className="space-y-3">
          {providers.map((p) => (
            <a
              key={p.id}
              href={consent ? getOAuthUrl(p.id, naverState) : undefined}
              aria-disabled={!consent}
              data-testid={`login-${p.id}`}
              onClick={(e) => { if (!consent) e.preventDefault(); }}
              className={`flex items-center justify-center gap-3 w-full py-3 rounded-xl font-bold text-sm transition-all shadow-sm ${p.bg} ${p.text} ${p.border || ''} ${consent ? `hover:-translate-y-0.5 ${p.hoverBg} cursor-pointer` : 'opacity-40 cursor-not-allowed'}`}
            >
              {p.icon}
              {p.name}
            </a>
          ))}
        </div>

        <div className="mt-6 pt-6 border-t-2 border-border dark:border-white/10">
          <p className="text-xs text-gray-400 dark:text-zinc-500 text-center">
            {consent ? '' : '위 항목에 체크하면 로그인할 수 있어요 · '}<Link to="/faq" className="underline hover:text-comic-orange">FAQ</Link>
          </p>
        </div>
      </div>
    </div>
  );
}
