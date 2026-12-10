import { Outlet } from "react-router-dom";
import { LogOut } from "lucide-react";
import Sidebar from "./Sidebar";
import FarmSelector from "../FarmSelector.jsx";
import { useAuth } from "../../context/AuthContext";
import { useFarm } from "../../context/FarmContext";

const ROLE_LABEL = {
  OWNER: "Propietario",
  ADVISOR: "Veterinario / Asesor",
  MANAGER: "Encargado",
  VIEWER: "Solo lectura",
};

export default function MainLayout() {
  const { user, logout } = useAuth();
  const { activeFarm } = useFarm();

  return (
    <div className="app-container">
      <Sidebar />
      <div className="main-content">
        <header className="topbar">
          <FarmSelector />
          <div style={{ display: "flex", alignItems: "center", gap: "0.85rem" }}>
            <div style={{ textAlign: "right", lineHeight: 1.25 }}>
              <div style={{ fontSize: "0.85rem", fontWeight: 600 }}>{user?.fullName}</div>
              {activeFarm?.role && (
                <div style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>
                  {ROLE_LABEL[activeFarm.role] ?? activeFarm.role}
                </div>
              )}
            </div>
            <button type="button" className="btn btn-secondary btn-sm" onClick={logout}>
              <LogOut size={14} /> Salir
            </button>
          </div>
        </header>
        <main className="content-body">
          {activeFarm ? (
            <Outlet />
          ) : (
            <div className="card">
              Tu usuario todavía no tiene establecimientos asignados. Pedile acceso al
              propietario de la cuenta.
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
