import { useEffect, useState } from "react";
import { wakeServer } from "../services/api";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { LogIn } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import BrandLogo from "../components/BrandLogo";
import Notice from "../components/ui/Notice";

export default function LoginPage() {
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  // Despierta al servidor mientras la persona escribe sus datos
  useEffect(() => {
    wakeServer();
  }, []);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);

  const destination = location.state?.from?.pathname || "/resumen";
  if (user) return <Navigate to={destination} replace />;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      await login(email.trim(), password);
      navigate(destination, { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="login-screen">
      <form className="login-card" onSubmit={handleSubmit}>
        <div style={{ marginBottom: "1.5rem" }}>
          <BrandLogo variant="dark" size="md" />
        </div>
        <h1 style={{ fontSize: "1.25rem", fontWeight: 700, marginBottom: "0.25rem" }}>
          Ingresar
        </h1>
        <p style={{ color: "var(--text-muted)", fontSize: "0.875rem", marginBottom: "1.25rem" }}>
          Accedé a los establecimientos de tu organización.
        </p>

        <Notice type="error">{error}</Notice>

        <div className="form-field">
          <label htmlFor="email">Email</label>
          <input
            id="email"
            type="email"
            autoComplete="username"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>
        <div className="form-field">
          <label htmlFor="password">Contraseña</label>
          <input
            id="password"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>

        <button type="submit" className="btn btn-primary" disabled={loading} style={{ width: "100%" }}>
          <LogIn size={16} /> {loading ? "Ingresando…" : "Ingresar"}
        </button>
        <p style={{ marginTop: "1rem", textAlign: "center", fontSize: "0.88rem" }}>
          <Link to="/recuperar">¿Olvidaste tu contraseña?</Link>
        </p>
      </form>
    </div>
  );
}
