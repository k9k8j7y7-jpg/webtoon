import { useEffect, useRef, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import api from '../api/client';
import { NAVER_STATE_KEY } from '../utils/oauthState';

export default function OAuthCallbackPage() {
  const { provider } = useParams();
  const navigate = useNavigate();
  const { login } = useAuth();
  const [error, setError] = useState('');
  const startedRef = useRef(false);

  useEffect(() => {
    // StrictMode 이중 실행 방지: 코드·state는 1회용
    if (startedRef.current) return;
    startedRef.current = true;
    const params = new URLSearchParams(window.location.search);
    const code = params.get('code');

    if (!code) {
      setError('인증 코드가 없습니다. 다시 로그인해주세요.');
      return;
    }

    const redirectTo = sessionStorage.getItem('login_redirect') || '/my';
    sessionStorage.removeItem('login_redirect');

    // (217) 로그인 화면 동의 체크(이 기기 기억) — 서버는 가입 로그에 consent=1/0 기록
    const body = { code, consent: localStorage.getItem('signup_consent') === '1' };
    if (provider === 'naver') {
      // URL state와 로그인 화면이 저장한 state를 함께 보냄 → 서버가 대조(불일치 400)
      body.state = params.get('state') || '';
      body.expected_state = sessionStorage.getItem(NAVER_STATE_KEY) || '';
      sessionStorage.removeItem(NAVER_STATE_KEY);
    }

    api.post(`/auth/${provider}/callback`, body)
      .then(({ data }) => {
        if (data.welcome_packets) {
          sessionStorage.setItem('welcome_packets', String(data.welcome_packets));
        }
        return login(data.access_token);
      })
      .then(() => navigate(redirectTo, { replace: true }))
      .catch((err) => {
        const msg = err.response?.data?.detail || '로그인에 실패했습니다.';
        setError(msg);
      });
  }, [provider, navigate, login]);

  if (error) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4">
        <div className="bg-white/80 dark:bg-surface-dark/80 backdrop-blur-sm border-2 border-border dark:border-zinc-800 rounded-2xl shadow-md p-8 w-full max-w-md text-center">
          <div className="text-red-500 text-4xl mb-4">!</div>
          <h2 className="text-lg font-bold text-ink-black dark:text-white mb-2">로그인 실패</h2>
          <p className="text-sm text-gray-500 dark:text-gray-400 mb-6">{error}</p>
          <a
            href="/WEBTOON/login"
            className="inline-block px-6 py-2.5 bg-ink-black text-white dark:bg-white dark:text-ink-black rounded-full font-bold hover:bg-comic-blue dark:hover:bg-comic-orange transition-all"
          >
            다시 로그인
          </a>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center">
      <div className="text-center">
        <div className="animate-spin w-8 h-8 border-4 border-comic-orange border-t-transparent rounded-full mx-auto mb-4" />
        <p className="text-gray-500 dark:text-gray-400 font-bold">로그인 처리 중...</p>
      </div>
    </div>
  );
}
