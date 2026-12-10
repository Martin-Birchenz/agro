import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { tokenStorage } from "../services/api";
import { getMe, login as loginRequest } from "../services/auth.service";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [farms, setFarms] = useState([]);
  const [checking, setChecking] = useState(() => Boolean(tokenStorage.get()));

  const loadSession = useCallback(async () => {
    try {
      const me = await getMe();
      setUser(me.user);
      setFarms(me.farms || []);
    } catch {
      tokenStorage.clear();
      setUser(null);
      setFarms([]);
    } finally {
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    if (tokenStorage.get()) loadSession();
  }, [loadSession]);

  const logout = useCallback(() => {
    tokenStorage.clear();
    setUser(null);
    setFarms([]);
  }, []);

  useEffect(() => {
    window.addEventListener("agro:unauthorized", logout);
    return () => window.removeEventListener("agro:unauthorized", logout);
  }, [logout]);

  const login = async (email, password) => {
    const { token } = await loginRequest(email, password);
    tokenStorage.set(token);
    setChecking(true);
    await loadSession();
  };

  return (
    <AuthContext.Provider
      value={{ user, farms, checking, login, logout, refreshSession: loadSession }}
    >
      {children}
    </AuthContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth debe usarse dentro de un AuthProvider");
  return context;
}
