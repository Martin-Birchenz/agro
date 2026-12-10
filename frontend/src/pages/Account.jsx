import { useState } from "react";
import { KeyRound } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { changePassword } from "../services/auth.service";
import { tokenStorage } from "../services/api";
import Notice from "../components/ui/Notice";
import PasswordFields from "../components/PasswordFields";
import { passwordProblem } from "../utils/password";

export default function Account() {
  const { user, refreshSession } = useAuth();
  const [current, setCurrent] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState(null);
  const [message, setMessage] = useState(null);
  const [saving, setSaving] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (passwordProblem(password) || password !== confirm) return;
    setSaving(true);
    setError(null);
    try {
      const { token } = await changePassword(current, password);
      tokenStorage.set(token);
      await refreshSession();
      setMessage("Contraseña actualizada. Las sesiones abiertas en otros equipos se cerraron.");
      setCurrent("");
      setPassword("");
      setConfirm("");
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ maxWidth: 520 }}>
      <h1 style={{ fontSize: "1.5rem", fontWeight: 700 }}>Mi cuenta</h1>
      <p style={{ color: "var(--text-muted)", fontSize: "0.9rem", marginBottom: "1.25rem" }}>
        {user?.fullName} · {user?.email}
      </p>
      {user?.mustChangePassword && <Notice type="warning">Antes de seguir, elegí una contraseña propia.</Notice>}
      <form className="card" onSubmit={submit}>
        <h3 style={{ fontSize: "1.05rem", fontWeight: 700, marginBottom: "0.75rem" }}>Cambiar contraseña</h3>
        <Notice type="success" onClose={() => setMessage(null)}>
          {message}
        </Notice>
        <Notice type="error">{error}</Notice>
        <div className="form-field">
          <label htmlFor="current-password">Contraseña actual</label>
          <input id="current-password" type="password" autoComplete="current-password" required value={current} onChange={(e) => setCurrent(e.target.value)} />
        </div>
        <PasswordFields value={password} onChange={setPassword} confirm={confirm} onConfirmChange={setConfirm} />
        <div className="form-actions">
          <button type="submit" className="btn btn-primary" disabled={saving || Boolean(passwordProblem(password)) || password !== confirm}>
            <KeyRound size={15} /> {saving ? "Guardando…" : "Guardar contraseña"}
          </button>
        </div>
      </form>
    </div>
  );
}
