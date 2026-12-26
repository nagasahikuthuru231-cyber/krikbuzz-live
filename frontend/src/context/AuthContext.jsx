import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import api from '../services/api.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(Boolean(localStorage.getItem('kb_token')));

  useEffect(() => {
    if (!localStorage.getItem('kb_token')) return undefined;
    api.get('/auth/me')
      .then((res) => setUser(res.data.user))
      .catch(() => localStorage.removeItem('kb_token'))
      .finally(() => setLoading(false));
    return undefined;
  }, []);

  useEffect(() => {
    const onLogout = () => setUser(null);
    window.addEventListener('kb:logout', onLogout);
    return () => window.removeEventListener('kb:logout', onLogout);
  }, []);

  const persist = (data) => {
    localStorage.setItem('kb_token', data.token);
    setUser(data.user);
    return data.user;
  };

  const login = useCallback(async (email, password) => persist((await api.post('/auth/login', { email, password })).data), []);
  const signup = useCallback(async (payload) => persist((await api.post('/auth/signup', payload)).data), []);
  const logout = useCallback(() => {
    localStorage.removeItem('kb_token');
    setUser(null);
  }, []);

  const value = useMemo(
    () => ({ user, loading, login, signup, logout, isAdmin: user?.role === 'admin' }),
    [user, loading, login, signup, logout],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
