// 네이버 OAuth state(CSRF 방지): 로그인 화면마다 난수 1개 → sessionStorage에 두고
// 콜백에서 URL state와 같이 서버로 보내 대조(불일치 400). 한 번 쓰면 지운다.
export const NAVER_STATE_KEY = 'naver_oauth_state';

export function makeOAuthState() {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}
