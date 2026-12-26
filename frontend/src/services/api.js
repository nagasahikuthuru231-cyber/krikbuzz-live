import axios from 'axios';

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || '/api',
  timeout: 10000,
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('kb_token');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

api.interceptors.response.use(
  (res) => res,
  (err) => {
    if (err.response?.status === 401 && localStorage.getItem('kb_token')) {
      localStorage.removeItem('kb_token');
      window.dispatchEvent(new Event('kb:logout'));
    }
    return Promise.reject(err);
  },
);

export const errorMessage = (err) =>
  err.response?.data?.details?.[0]?.message ||
  err.response?.data?.error ||
  (err.code === 'ECONNABORTED' ? 'The server took too long to respond' : err.message) ||
  'Something went wrong';

export default api;
