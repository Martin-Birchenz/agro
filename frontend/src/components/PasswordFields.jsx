import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { passwordProblem } from "../utils/password";

export default function PasswordFields({ value, onChange, confirm, onConfirmChange, label = "Nueva contraseña" }) {
  const [show, setShow] = useState(false);
  const problem = value ? passwordProblem(value) : null;
  const mismatch = confirm && value !== confirm;
  return (
    <>
      <div className="form-field">
        <label htmlFor="new-password">{label}</label>
        <div style={{ display: "flex", gap: "0.4rem" }}>
          <input
            id="new-password"
            type={show ? "text" : "password"}
            autoComplete="new-password"
            required
            value={value}
            onChange={(e) => onChange(e.target.value)}
            style={{ flex: 1 }}
          />
          <button type="button" className="btn btn-secondary" onClick={() => setShow(!show)} aria-label={show ? "Ocultar contraseña" : "Mostrar contraseña"}>
            {show ? <EyeOff size={15} /> : <Eye size={15} />}
          </button>
        </div>
        <span className="field-hint" style={problem ? { color: "var(--danger)" } : undefined}>
          {problem ?? "Mínimo 8 caracteres, con letras y números."}
        </span>
      </div>
      <div className="form-field">
        <label htmlFor="confirm-password">Repetí la contraseña</label>
        <input
          id="confirm-password"
          type={show ? "text" : "password"}
          autoComplete="new-password"
          required
          value={confirm}
          onChange={(e) => onConfirmChange(e.target.value)}
        />
        {mismatch && (
          <span className="field-hint" style={{ color: "var(--danger)" }}>
            No coincide
          </span>
        )}
      </div>
    </>
  );
}
