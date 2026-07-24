import { AmostrasUser } from './amostrasApi';

const TOKEN_KEY = 'labstock.amostras.token';
const USER_KEY = 'labstock.amostras.user';

export const getAmostrasToken = () => {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
};

export const setAmostrasToken = (token: string | null) => {
  try {
    if (!token) localStorage.removeItem(TOKEN_KEY);
    else localStorage.setItem(TOKEN_KEY, token);
  } catch {
    return;
  }
};

export const getAmostrasUser = (): AmostrasUser | null => {
  try {
    const raw = localStorage.getItem(USER_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as AmostrasUser;
  } catch {
    return null;
  }
};

export const setAmostrasUser = (user: AmostrasUser | null) => {
  try {
    if (!user) localStorage.removeItem(USER_KEY);
    else localStorage.setItem(USER_KEY, JSON.stringify(user));
  } catch {
    return;
  }
};

export const clearAmostrasSession = () => {
  setAmostrasToken(null);
  setAmostrasUser(null);
};

