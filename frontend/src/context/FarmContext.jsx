import { createContext, useContext, useMemo, useState } from "react";
import { useAuth } from "./AuthContext";

const FarmContext = createContext();
const STORAGE_KEY = "active_farm_id";

function readSavedFarmId() {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

/**
 * Establecimiento activo. La lista sale de la sesión: solo los
 * establecimientos a los que el usuario tiene acceso, con su rol en cada uno.
 */
export function FarmProvider({ children }) {
  const { farms, checking, refreshSession } = useAuth();
  const [selectedId, setSelectedId] = useState(readSavedFarmId);

  const activeFarm = useMemo(
    () => farms.find((f) => String(f.id) === String(selectedId)) || farms[0] || null,
    [farms, selectedId],
  );

  const changeFarm = (farmId) => {
    setSelectedId(String(farmId));
    try {
      localStorage.setItem(STORAGE_KEY, String(farmId));
    } catch {
      /* almacenamiento no disponible */
    }
  };

  const canWrite = activeFarm ? activeFarm.role !== "VIEWER" : false;

  return (
    <FarmContext.Provider
      value={{
        farms,
        activeFarm,
        changeFarm,
        canWrite,
        refreshFarms: refreshSession,
        loadingFarms: checking,
      }}
    >
      {children}
    </FarmContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useFarm() {
  const context = useContext(FarmContext);
  if (!context) {
    throw new Error("useFarm debe usarse dentro de un FarmProvider");
  }
  return context;
}
