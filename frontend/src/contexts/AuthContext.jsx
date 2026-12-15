import { createContext, useContext, useState, useEffect } from 'react';
import api from '../api/client';
import { autoResubscribe, unsubscribeOnLogout } from '../utils/push';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const token = localStorage.getItem('token');
    if (token) {
      api.get('/me')
        .then(({ data }) => setUser(data))
        .catch(() => localStorage.removeItem('token'))
        .finally(() => setLoading(false));
    } else {
      setLoading(false);
    }
  }, []);

  const login = (token) => {
    localStorage.setItem('token', token);
    return api.get('/me').then(({ data }) => {
      setUser(data);
      autoResubscribe(); // (155) 대기하지 않음 — 실패는 내부에서 로그만
      return data;
    });
  };

  // 이 기기의 웹푸시 구독을 먼저 지운다(토큰 필요) — 호출부는 await 후 이동
  // skipServer: 탈퇴 직후(토큰이 이미 401) — 서버 구독 행은 탈퇴 처리에서 지웠으니 브라우저 구독만 해제
  const logout = async ({ skipServer = false } = {}) => {
    await unsubscribeOnLogout({ skipServer });
    localStorage.removeItem('token');
    setUser(null);
  };

  // 프로필(닉네임·아바타) 저장 후 응답(/me 형태)으로 바로 갱신
  const updateUser = (data) => setUser(data);

  return (
    <AuthContext.Provider value={{ user, loading, login, logout, updateUser }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
