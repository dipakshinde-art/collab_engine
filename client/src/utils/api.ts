import axios from 'axios';

// The access token lives ONLY here — never in localStorage, never in a readable cookie.
// XSS cannot steal what JavaScript cannot see.
let _token: string | null = null;

export const setAccessToken = (t: string | null) => { _token = t; };
export const getAccessToken = () => _token;

const api = axios.create({ withCredentials: true }); // withCredentials sends the httpOnly cookie

// Attach in-memory access token to every request
api.interceptors.request.use((config) => {
  if (_token) config.headers['Authorization'] = `Bearer ${_token}`;
  return config;
});

// Deduplicate concurrent refresh calls — only one in-flight at a time
let refreshing: Promise<string | null> | null = null;

api.interceptors.response.use(
  (res) => res,
  async (error) => {
    const original = error.config;
    if (error.response?.status === 401 && !original._retry) {
      original._retry = true;

      if (!refreshing) {
        // Use plain axios here (not api) to avoid triggering this interceptor again
        refreshing = axios
          .post('/api/auth/refresh', {}, { withCredentials: true })
          .then(({ data }) => { setAccessToken(data.token); return data.token as string; })
          .catch(() => { setAccessToken(null); return null; })
          .finally(() => { refreshing = null; });
      }

      const newToken = await refreshing;
      if (newToken) {
        original.headers['Authorization'] = `Bearer ${newToken}`;
        return api(original);
      }

      // Refresh failed — session is dead, send to login
      window.location.href = '/login';
    }
    return Promise.reject(error);
  }
);

export default api;
