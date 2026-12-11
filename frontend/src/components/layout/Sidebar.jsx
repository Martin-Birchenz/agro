import { NavLink, Link } from "react-router-dom";
import {
  Beef,
  Sprout,
  Package,
  Calculator,
  MapPin,
  Sparkles,
  CalendarDays,
  Wheat,
  Map as MapIcon,
  CalendarRange,
  ChartLine,
  TrendingUp,
  LayoutDashboard,
  ClipboardList,
  ListChecks,
  Users,
  ShieldCheck,
  Wallet,
  Building2,
} from "lucide-react";
import BrandLogo from "../BrandLogo";
import { useAuth } from "../../context/AuthContext";

export default function Sidebar({ open = false, onNavigate }) {
  const { manageableClients, user } = useAuth();
  const linkStyle = ({ isActive }) => ({
    display: "flex",
    alignItems: "center",
    gap: "0.65rem",
    padding: "0.6rem 0.85rem",
    borderRadius: "8px",
    textDecoration: "none",
    fontSize: "0.86rem",
    fontWeight: isActive ? "700" : "500",
    color: isActive ? "#132116" : "#c5d1c8",
    backgroundColor: isActive ? "#e8f0ea" : "transparent",
    transition: "all 0.16s ease",
  });

  const sectionTitleStyle = {
    fontSize: "0.68rem",
    textTransform: "uppercase",
    letterSpacing: "0.08em",
    color: "#738778",
    marginBottom: "0.4rem",
    paddingLeft: "0.65rem",
    fontWeight: "700",
  };

  return (
    <aside
      className={`app-sidebar ${open ? "is-open" : ""}`}
      onClick={(e) => e.target.closest("a") && onNavigate?.()}
      style={{
        width: "248px",
        minHeight: "100vh",
        backgroundColor: "#132116",
        borderRight: "1px solid #243e2b",
        padding: "1.4rem 0.95rem",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        boxSizing: "border-box",
      }}
    >
      <div style={{ display: "flex", flexDirection: "column", gap: "1.75rem" }}>
        <div style={{ paddingLeft: "0.35rem" }}>
          <BrandLogo variant="light" size="md" />
        </div>

        <nav
          style={{ display: "flex", flexDirection: "column", gap: "1.35rem" }}
        >
          {/* SEGUIMIENTO */}
          <div>
            <div style={sectionTitleStyle}>Seguimiento</div>
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: "0.25rem",
              }}
            >
              <NavLink to="/resumen" style={linkStyle}>
                <LayoutDashboard size={17} />
                <span>Resumen</span>
              </NavLink>
              <NavLink to="/actividad" style={linkStyle}>
                <CalendarDays size={17} />
                <span>Actividad Diaria</span>
              </NavLink>
              <NavLink to="/recorridas" style={linkStyle}>
                <ClipboardList size={17} />
                <span>Recorridas</span>
              </NavLink>
              <NavLink to="/tareas" style={linkStyle}>
                <ListChecks size={17} />
                <span>Tareas</span>
              </NavLink>
            </div>
          </div>

          {/* GANADERÍA */}
          <div>
            <div style={sectionTitleStyle}>Ganadería</div>
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: "0.25rem",
              }}
            >
              <NavLink to="/rodeo" style={linkStyle}>
                <Users size={17} />
                <span>Rodeo y Lotes</span>
              </NavLink>
              <NavLink to="/alimentacion" style={linkStyle}>
                <Wheat size={17} />
                <span>Alimentación</span>
              </NavLink>
              <NavLink to="/produccion" style={linkStyle}>
                <TrendingUp size={17} />
                <span>Recría y Feedlot</span>
              </NavLink>
              <NavLink to="/mapa" style={linkStyle}>
                <MapIcon size={17} />
                <span>Mapa del campo</span>
              </NavLink>
              <NavLink to="/pastoreo" style={linkStyle}>
                <CalendarRange size={17} />
                <span>Pastoreo y rotaciones</span>
              </NavLink>
              <NavLink to="/potreros" style={linkStyle}>
                <MapPin size={17} />
                <span>Potreros</span>
              </NavLink>
              <NavLink to="/forraje" style={linkStyle}>
                <Sprout size={17} />
                <span>Cadena forrajera</span>
              </NavLink>
              <NavLink to="/proyeccion" style={linkStyle}>
                <ChartLine size={17} />
                <span>Proyección del rodeo</span>
              </NavLink>
              <NavLink to="/animales" style={linkStyle}>
                <Beef size={17} />
                <span>Hacienda y Balanza</span>
              </NavLink>
              <NavLink to="/calculadoras" style={linkStyle}>
                <Calculator size={17} />
                <span>Calculadoras Zootécnicas</span>
              </NavLink>
            </div>
          </div>

          {/* AGRICULTURA */}
          <div>
            <div style={sectionTitleStyle}>Agricultura</div>
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: "0.25rem",
              }}
            >
              <NavLink to="/agricultura" style={linkStyle}>
                <Sprout size={17} />
                <span>Lotes y Campañas</span>
              </NavLink>
            </div>
          </div>

          {/* ADMINISTRACIÓN */}
          <div>
            <div style={sectionTitleStyle}>Administración</div>
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: "0.25rem",
              }}
            >
              <NavLink to="/finanzas" style={linkStyle}>
                <Wallet size={17} />
                <span>Finanzas</span>
              </NavLink>
              <NavLink to="/stock" style={linkStyle}>
                <Package size={17} />
                <span>Galpón e Insumos</span>
              </NavLink>
              {manageableClients.length > 0 && (
                <NavLink to="/equipo" style={linkStyle}>
                  <ShieldCheck size={17} />
                  <span>Equipo y campos</span>
                </NavLink>
              )}
              {user?.isPlatformAdmin && (
                <NavLink to="/plataforma" style={linkStyle}>
                  <Building2 size={17} />
                  <span>Plataforma</span>
                </NavLink>
              )}
            </div>
          </div>
        </nav>
      </div>

      {/* Acceso rápido a la página comercial /promo */}
      <div
        style={{
          paddingTop: "1rem",
          borderTop: "1px solid #243e2b",
        }}
      >
        <Link
          to="/promo"
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: "0.45rem",
            padding: "0.55rem 0.75rem",
            borderRadius: "8px",
            backgroundColor: "#1a2e1f",
            border: "1px solid #2d4c35",
            color: "#d4a373",
            textDecoration: "none",
            fontSize: "0.78rem",
            fontWeight: 600,
          }}
        >
          <Sparkles size={14} />
          <span>Ver Página Comercial</span>
        </Link>
      </div>
    </aside>
  );
}
