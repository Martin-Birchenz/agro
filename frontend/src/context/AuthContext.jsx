import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { tokenStorage, clearApiCache } from "../services/api";
import { offlineQueue } from "../utils/offlineQueue";
import { getMe, login as loginRequest } from "../services/auth.service";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [farms, setFarms] = useState([]);
  const [manageableClients, setManageableClients] = useState([]);
  const [organizations, setOrganizations] = useState([]);
  const [checking, setChecking] = useState(() => Boolean(tokenStorage.get()));

  const loadSession = useCallback(async () => {
    try {
      const me = await getMe();
      offlineQueue.setUser(me.user.id);
      setUser(me.user);
      setFarms(me.farms || []);
      setManageableClients(me.manageableClients || []);
      setOrganizations(me.organizations || []);
    } catch (err) {
      // Sin señal y sin copia guardada: no se cierra la sesión, solo no se puede verificar
      if (err.status !== undefined) tokenStorage.clear();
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
    clearApiCache();
    offlineQueue.setUser(null);
    setUser(null);
    setFarms([]);
    setManageableClients([]);
    setOrganizations([]);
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
      value={{ user, farms, manageableClients, organizations, checking, login, logout, refreshSession: loadSession }}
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
