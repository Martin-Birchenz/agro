import { lazy, Suspense } from "react";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import ServerWakeBanner from "./components/ServerWakeBanner";
import { AuthProvider } from "./context/AuthContext";
import { FarmProvider } from "./context/FarmContext";
import RequireAuth from "./components/auth/RequireAuth";
import MainLayout from "./components/layout/MainLayout";
import LoginPage from "./pages/LoginPage";
import PaddockManager from "./pages/PaddockManager";
import HerdGroups from "./pages/HerdGroups";
import DailyActivity from "./pages/DailyActivity";
import Visits from "./pages/Visits";
import VisitEditor from "./pages/VisitEditor";
import Tasks from "./pages/Tasks";
import AnimalFiche from "./pages/AnimalFiche";
import ZootechnicsDashboard from "./pages/ZootechnicsDashboard";
import StockManager from "./pages/StockManager";
import AgricultureManager from "./pages/AgricultureManager";

// Páginas pesadas (gráficos, página comercial) se cargan bajo demanda
const FarmSummary = lazy(() => import("./pages/FarmSummary"));
const PromoLanding = lazy(() => import("./pages/PromoLanding"));
const Production = lazy(() => import("./pages/Production"));
const Feeding = lazy(() => import("./pages/Feeding"));
const FarmMap = lazy(() => import("./pages/FarmMap"));
const Grazing = lazy(() => import("./pages/Grazing"));
const ForageChain = lazy(() => import("./pages/ForageChain"));
const HerdProjection = lazy(() => import("./pages/HerdProjection"));
const Team = lazy(() => import("./pages/Team"));
const Finance = lazy(() => import("./pages/Finance"));
const Platform = lazy(() => import("./pages/Platform"));
const Account = lazy(() => import("./pages/Account"));
const ForgotPassword = lazy(() => import("./pages/ForgotPassword"));
const ResetPassword = lazy(() => import("./pages/ResetPassword"));

const pageFallback = <div className="card">Cargando…</div>;

export default function App() {
  return (
    <AuthProvider>
      <FarmProvider>
        <ServerWakeBanner />
        <BrowserRouter>
          <Routes>
            {/* Públicas */}
            <Route path="/promo" element={<Suspense fallback={pageFallback}><PromoLanding /></Suspense>} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/recuperar" element={<Suspense fallback={pageFallback}><ForgotPassword /></Suspense>} />
            <Route path="/restablecer" element={<Suspense fallback={pageFallback}><ResetPassword /></Suspense>} />

            {/* Sistema (requiere sesión) */}
            <Route
              path="/"
              element={
                <RequireAuth>
                  <MainLayout />
                </RequireAuth>
              }
            >
              <Route index element={<Navigate to="/resumen" replace />} />

              {/* Seguimiento */}
              <Route path="resumen" element={<Suspense fallback={pageFallback}><FarmSummary /></Suspense>} />
              <Route path="actividad" element={<DailyActivity />} />
              <Route path="recorridas" element={<Visits />} />
              <Route path="recorridas/nueva" element={<VisitEditor key="nueva" />} />
              <Route path="recorridas/:id" element={<VisitEditor />} />
              <Route path="tareas" element={<Tasks />} />

              {/* Ganadería */}
              <Route path="rodeo" element={<HerdGroups />} />
              <Route path="potreros" element={<PaddockManager />} />
              <Route path="mapa" element={<Suspense fallback={pageFallback}><FarmMap /></Suspense>} />
              <Route path="pastoreo" element={<Suspense fallback={pageFallback}><Grazing /></Suspense>} />
              <Route path="forraje" element={<Suspense fallback={pageFallback}><ForageChain /></Suspense>} />
              <Route path="proyeccion" element={<Suspense fallback={pageFallback}><HerdProjection /></Suspense>} />
              <Route path="equipo" element={<Suspense fallback={pageFallback}><Team /></Suspense>} />
              <Route path="finanzas" element={<Suspense fallback={pageFallback}><Finance /></Suspense>} />
              <Route path="plataforma" element={<Suspense fallback={pageFallback}><Platform /></Suspense>} />
              <Route path="cuenta" element={<Suspense fallback={pageFallback}><Account /></Suspense>} />
              <Route path="alimentacion" element={<Suspense fallback={pageFallback}><Feeding /></Suspense>} />
              <Route path="produccion" element={<Suspense fallback={pageFallback}><Production /></Suspense>} />
              <Route path="animales" element={<AnimalFiche />} />
              <Route path="calculadoras" element={<ZootechnicsDashboard />} />
              {/* /laboratorio duplicaba tres calculadoras de /calculadoras */}
              <Route path="laboratorio" element={<Navigate to="/calculadoras" replace />} />

              {/* Agricultura */}
              <Route path="agricultura" element={<AgricultureManager />} />

              {/* Administración */}
              <Route path="stock" element={<StockManager />} />
            </Route>

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </FarmProvider>
    </AuthProvider>
  );
}
