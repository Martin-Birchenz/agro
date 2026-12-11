import { useState } from "react";
import { Copy, MessageCircle } from "lucide-react";

const dt = (v) => (v ? new Date(v).toLocaleString("es-AR", { dateStyle: "short", timeStyle: "short" }) : "—");

/** Enlace de un solo uso para compartir: copiar o mandar por WhatsApp. */
export default function LinkBox({ link, name, mailSent, purpose }) {
  const [copied, setCopied] = useState(false);
  const text =
    purpose === "ACTIVACION"
      ? `Hola ${name}, te di acceso a Agro Gestión. Entrá a este enlace para elegir tu contraseña: ${link.url}`
      : `Hola ${name}, entrá a este enlace para elegir una nueva contraseña de Agro Gestión: ${link.url}`;
  return (
    <div className="link-box">
      <p style={{ fontSize: "0.88rem", marginBottom: "0.5rem" }}>
        {mailSent ? "Le enviamos el enlace por mail. También podés compartirlo vos:" : "Compartile este enlace (es personal y se usa una sola vez):"}
      </p>
      <input readOnly value={link.url} onFocus={(e) => e.target.select()} aria-label="Enlace" />
      <p className="field-hint" style={{ margin: "0.35rem 0 0.6rem" }}>
        Vence el {dt(link.expiresAt)}.
      </p>
      <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(link.url);
              setCopied(true);
            } catch {
              setCopied(false);
            }
          }}
        >
          <Copy size={13} /> {copied ? "Copiado" : "Copiar enlace"}
        </button>
        <a className="btn btn-secondary btn-sm" href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer">
          <MessageCircle size={13} /> Enviar por WhatsApp
        </a>
      </div>
    </div>
  );
}

