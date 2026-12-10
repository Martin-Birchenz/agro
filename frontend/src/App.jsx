import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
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
import PromoLanding from "./pages/PromoLanding";

export default function App() {
  return (
    <AuthProvider>
      <FarmProvider>
        <BrowserRouter>
          <Routes>
            {/* Públicas */}
            <Route path="/promo" element={<PromoLanding />} />
            <Route path="/login" element={<LoginPage />} />

            {/* Sistema (requiere sesión) */}
            <Route
              path="/"
              element={
                <RequireAuth>
                  <MainLayout />
                </RequireAuth>
              }
            >
              <Route index element={<Navigate to="/potreros" replace />} />

              {/* Seguimiento */}
              <Route path="actividad" element={<DailyActivity />} />
              <Route path="recorridas" element={<Visits />} />
              <Route path="recorridas/nueva" element={<VisitEditor key="nueva" />} />
              <Route path="recorridas/:id" element={<VisitEditor />} />
              <Route path="tareas" element={<Tasks />} />

              {/* Ganadería */}
              <Route path="rodeo" element={<HerdGroups />} />
              <Route path="potreros" element={<PaddockManager />} />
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
