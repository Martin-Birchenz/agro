import { useEffect, useState } from "react";
import { wakeServer } from "../services/api";
import { Link } from "react-router-dom";
import { Mail } from "lucide-react";
import BrandLogo from "../components/BrandLogo";
import Notice from "../components/ui/Notice";
import { forgotPassword } from "../services/auth.service";

export default function ForgotPassword() {
  useEffect(() => {
    wakeServer();
  }, []);
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      await forgotPassword(email.trim());
      setSent(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="login-screen">
      <form className="login-card" onSubmit={submit}>
        <div style={{ marginBottom: "1.5rem" }}>
          <BrandLogo variant="dark" size="md" />
        </div>
        <h1 style={{ fontSize: "1.25rem", fontWeight: 700, marginBottom: "0.25rem" }}>Recuperar contraseña</h1>
        {sent ? (
          <>
            <Notice type="success">
              Si el email está registrado, te enviamos un enlace para elegir una nueva contraseña. Vale por 1 hora.
            </Notice>
            <p className="field-hint" style={{ marginBottom: "1rem" }}>
              ¿No llega? Revisá el correo no deseado o pedile al propietario del campo que te genere un enlace desde «Equipo y permisos».
            </p>
          </>
        ) : (
          <>
            <p style={{ color: "var(--text-muted)", fontSize: "0.875rem", marginBottom: "1.25rem" }}>
              Escribí tu email y te mandamos un enlace para elegir una nueva.
            </p>
            <Notice type="error">{error}</Notice>
            <div className="form-field">
              <label htmlFor="email">Email</label>
              <input id="email" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
            <button type="submit" className="btn btn-primary" disabled={loading} style={{ width: "100%" }}>
              <Mail size={16} /> {loading ? "Enviando…" : "Enviar enlace"}
            </button>
          </>
        )}
        <p style={{ marginTop: "1rem", textAlign: "center", fontSize: "0.88rem" }}>
          <Link to="/login">Volver a ingresar</Link>
        </p>
      </form>
    </div>
  );
}
