import { Link, Navigate, Outlet, useLocation } from "react-router-dom";
import { useState } from "react";
import { Home, LogOut, Menu, Plus } from "lucide-react";
import FarmModal from "../team/FarmModal";
import Sidebar from "./Sidebar";
import FarmSelector from "../FarmSelector.jsx";
import OfflineBanner from "../OfflineBanner";
import { offlineQueue } from "../../utils/offlineQueue";
import { useAuth } from "../../context/AuthContext";
import { useFarm } from "../../context/FarmContext";

const ROLE_LABEL = {
  OWNER: "Propietario",
  ADVISOR: "Veterinario / Asesor",
  MANAGER: "Encargado",
  VIEWER: "Solo lectura",
};

// Pantallas que funcionan aunque todavía no haya ningún establecimiento
const FARMLESS_PATHS = ["/equipo", "/cuenta", "/plataforma"];

export default function MainLayout() {
  const { user, logout, manageableClients, organizations, refreshSession } = useAuth();
  const { activeFarm } = useFarm();
  const [menuOpen, setMenuOpen] = useState(false);
  const [creatingFarm, setCreatingFarm] = useState(false);
  const location = useLocation();

  // Alta hecha por el propietario: primero elige su contraseña
  if (user?.mustChangePassword && location.pathname !== "/cuenta") return <Navigate to="/cuenta" replace />;

  return (
    <div className="app-container">
      <Sidebar open={menuOpen} onNavigate={() => setMenuOpen(false)} />
      {menuOpen && <div className="sidebar-backdrop" onClick={() => setMenuOpen(false)} />}
      <div className="main-content">
        <header className="topbar">
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", minWidth: 0 }}>
            <button
              type="button"
              className="icon-button mobile-only"
              onClick={() => setMenuOpen(true)}
              aria-label="Abrir menú"
            >
              <Menu size={22} />
            </button>
            <FarmSelector />
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: "0.85rem" }}>
            <div className="hide-mobile" style={{ textAlign: "right", lineHeight: 1.25 }}>
              <Link to="/cuenta" title="Mi cuenta" style={{ fontSize: "0.85rem", fontWeight: 600, color: "inherit", textDecoration: "none" }}>
                {user?.fullName}
              </Link>
              {activeFarm?.role && (
                <div style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>
                  {ROLE_LABEL[activeFarm.role] ?? activeFarm.role}
                </div>
              )}
            </div>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => {
                const pending = offlineQueue.list().filter((i) => i.status === "PENDIENTE").length;
                if (pending && !window.confirm(`Hay ${pending} registro(s) sin enviar. Se van a enviar cuando vuelvas a ingresar con este usuario en este equipo. ¿Salir igual?`)) return;
                logout();
              }}
            >
              <LogOut size={14} /> Salir
            </button>
          </div>
        </header>
        <OfflineBanner />
        <main className="content-body">
          {activeFarm || FARMLESS_PATHS.some((p) => location.pathname.startsWith(p)) ? (
            <Outlet />
          ) : manageableClients.length > 0 ? (
            <div className="card welcome-card">
              <Home size={28} aria-hidden="true" />
              <h2>¡Bienvenido{user?.fullName ? `, ${user.fullName.split(" ")[0]}` : ""}!</h2>
              <p>
                Para empezar, cargá tu primer establecimiento
                {organizations[0]?.name ? ` de ${organizations[0].name}` : ""}. Después vas a poder sumar más campos y
                darle acceso a tu equipo desde <Link to="/equipo">Equipo y campos</Link>.
              </p>
              <button type="button" className="btn btn-primary" onClick={() => setCreatingFarm(true)}>
                <Plus size={16} /> Crear mi primer establecimiento
              </button>
            </div>
          ) : (
            <div className="card">
              Tu usuario todavía no tiene establecimientos asignados. Pedile acceso al
              propietario de la cuenta.
            </div>
          )}
          {creatingFarm && (
            <FarmModal clientId={manageableClients[0]} onClose={() => setCreatingFarm(false)} onSaved={() => refreshSession()} />
          )}
        </main>
      </div>
    </div>
  );
}
