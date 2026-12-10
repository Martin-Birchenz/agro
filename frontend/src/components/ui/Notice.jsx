import { AlertCircle, AlertTriangle, CheckCircle2, X } from "lucide-react";

const ICONS = {
  success: CheckCircle2,
  error: AlertCircle,
  warning: AlertTriangle,
};

/** Aviso en línea (reemplaza a los alert() del navegador). */
export default function Notice({ type = "success", children, onClose }) {
  if (!children) return null;
  const Icon = ICONS[type] ?? AlertCircle;
  return (
    <div className={`notice notice-${type}`} role={type === "error" ? "alert" : "status"}>
      <Icon size={18} style={{ flexShrink: 0, marginTop: 1 }} />
      <div>{children}</div>
      {onClose && (
        <button type="button" className="notice-close" onClick={onClose} aria-label="Cerrar">
          <X size={16} />
        </button>
      )}
    </div>
  );
}
