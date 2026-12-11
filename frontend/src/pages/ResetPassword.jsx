import { useEffect, useState } from "react";
import { wakeServer } from "../services/api";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { KeyRound } from "lucide-react";
import BrandLogo from "../components/BrandLogo";
import Notice from "../components/ui/Notice";
import PasswordFields from "../components/PasswordFields";
import { passwordProblem } from "../utils/password";
import { inspectResetToken, resetPassword } from "../services/auth.service";
import { useAuth } from "../context/AuthContext";

export default function ResetPassword() {
  useEffect(() => {
    wakeServer();
  }, []);
  const [params] = useSearchParams();
  const token = params.get("token") ?? "";
  const navigate = useNavigate();
  const { login, logout } = useAuth();
  const [info, setInfo] = useState(null);
  const [invalid, setInvalid] = useState(null);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    // Abrir un enlace con otra sesión abierta: se cierra para no mezclar cuentas
    logout();
    inspectResetToken(token)
      .then(setInfo)
      .catch((err) => setInvalid(err.message));
  }, [token, logout]);

  const submit = async (e) => {
    e.preventDefault();
    if (passwordProblem(password) || password !== confirm) return;
    setSaving(true);
    setError(null);
    try {
      await resetPassword(token, password);
      await login(info.email, password);
      navigate("/resumen", { replace: true });
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  };

  return (
    <div className="login-screen">
      <form className="login-card" onSubmit={submit}>
        <div style={{ marginBottom: "1.5rem" }}>
          <BrandLogo variant="dark" size="md" />
        </div>
        {invalid ? (
          <>
            <Notice type="error">{invalid}</Notice>
            <p style={{ textAlign: "center", fontSize: "0.88rem" }}>
              <Link to="/recuperar">Pedir un enlace nuevo</Link>
            </p>
          </>
        ) : !info ? (
          <p className="field-hint">Verificando el enlace…</p>
        ) : (
          <>
            <h1 style={{ fontSize: "1.25rem", fontWeight: 700, marginBottom: "0.25rem" }}>
              {info.purpose === "ACTIVACION" ? `Hola, ${info.fullName}` : "Elegí una nueva contraseña"}
            </h1>
            <p style={{ color: "var(--text-muted)", fontSize: "0.875rem", marginBottom: "1.25rem" }}>
              {info.purpose === "ACTIVACION" ? "Elegí tu contraseña para entrar a Agro Gestión." : "Para"} <strong>{info.email}</strong>
            </p>
            <Notice type="error">{error}</Notice>
            <PasswordFields value={password} onChange={setPassword} confirm={confirm} onConfirmChange={setConfirm} />
            <button type="submit" className="btn btn-primary" disabled={saving || Boolean(passwordProblem(password)) || password !== confirm} style={{ width: "100%" }}>
              <KeyRound size={16} /> {saving ? "Guardando…" : "Guardar e ingresar"}
            </button>
          </>
        )}
      </form>
    </div>
  );
}
