import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api, tokenStore } from '../api/client';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(() => Boolean(tokenStore.get()));
  const queryClient = useQueryClient();

  const logout = useCallback(() => {
    tokenStore.clear();
    setUser(null);
    queryClient.clear();
  }, [queryClient]);

  // Restore the session on page load.
  useEffect(() => {
    if (!tokenStore.get()) return;
    api('/auth/me')
      .then(({ data }) => setUser(data))
      // Don't clear the token here: a real 401 already logs out via 'quell:unauthorized', while a
      // network error (API asleep on Render, request cancelled by navigation) must not end the session.
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    window.addEventListener('quell:unauthorized', logout);
    return () => window.removeEventListener('quell:unauthorized', logout);
  }, [logout]);

  const authenticate = async (path, body) => {
    const { data } = await api(path, { method: 'POST', body });
    tokenStore.set(data.token);
    setUser(data.user);
  };

  const value = {
    user,
    loading,
    isAdmin: user?.role === 'admin',
    login: (body) => authenticate('/auth/login', body),
    register: (body) => authenticate('/auth/register', body),
    logout,
  };
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
