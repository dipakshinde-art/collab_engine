import { createContext, useContext, useState, useEffect } from 'react';
import axios from 'axios';
import { setAccessToken } from '../utils/api';
import { getSocket } from '../hooks/useSocket';

export interface AuthUser {
  _id: string;
  displayName: string;
  email: string;
}

interface AuthCtx {
  user: AuthUser | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (email: string, password: string, displayName: string) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthCtx>({} as AuthCtx);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);

  // Called after every successful login / register / silent refresh
  const afterAuth = (token: string, authUser: AuthUser) => {
    setAccessToken(token);
    setUser(authUser);
    // Only store non-sensitive display info for the UI; real auth is in memory
    localStorage.setItem('user', JSON.stringify(authUser));
    getSocket().connect();
  };

  // On app load: try to restore session via the httpOnly refresh token cookie.
  // The browser sends it automatically — JS never sees it.
  useEffect(() => {
    axios
      .post('/api/auth/refresh', {}, { withCredentials: true })
      .then(({ data }) => afterAuth(data.token, data.user))
      .catch(() => {}) // no session — user will be sent to /login by ProtectedRoute
      .finally(() => setLoading(false));
  }, []);

  const login = async (email: string, password: string) => {
    const { data } = await axios.post('/api/auth/login', { email, password }, { withCredentials: true });
    afterAuth(data.token, data.user);
  };

  const register = async (email: string, password: string, displayName: string) => {
    const { data } = await axios.post('/api/auth/register', { email, password, displayName }, { withCredentials: true });
    afterAuth(data.token, data.user);
  };

  const logout = async () => {
    await axios.post('/api/auth/logout', {}, { withCredentials: true }).catch(() => {});
    setAccessToken(null);
    setUser(null);
    localStorage.removeItem('user');
    getSocket().disconnect();
  };

  return (
    <AuthContext.Provider value={{ user, loading, login, register, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
