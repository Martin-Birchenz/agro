import { useCallback, useEffect, useState } from "react";
import { CloudOff, RefreshCw, TriangleAlert, Trash2 } from "lucide-react";
import { offlineQueue, syncQueue } from "../utils/offlineQueue";
import { sendEvent } from "../services/event.service";
import Modal from "./ui/Modal";

const dt = (v) => new Date(v).toLocaleString("es-AR", { dateStyle: "short", timeStyle: "short" });

/**
 * Aviso de conexión y de registros guardados en el teléfono. Envía los
 * pendientes al volver la señal, al abrir la app y cada 30 segundos.
 */
export default function OfflineBanner() {
  const [online, setOnline] = useState(() => navigator.onLine);
  const [items, setItems] = useState(() => offlineQueue.list());
  const [syncing, setSyncing] = useState(false);
  const [justSent, setJustSent] = useState(0);
  const [showRejected, setShowRejected] = useState(false);

  const pending = items.filter((i) => i.status === "PENDIENTE");
  const rejected = items.filter((i) => i.status === "RECHAZADO");

  const sync = useCallback(async () => {
    if (offlineQueue.list().every((i) => i.status !== "PENDIENTE")) return;
    setSyncing(true);
    try {
      const sent = await syncQueue(sendEvent);
      if (sent > 0) {
        setJustSent(sent);
        window.dispatchEvent(new Event("agro:synced"));
      }
    } finally {
      setSyncing(false);
    }
  }, []);

  useEffect(() => offlineQueue.subscribe(setItems), []);

  useEffect(() => {
    const up = () => {
      setOnline(true);
      sync();
    };
    const down = () => setOnline(false);
    window.addEventListener("online", up);
    window.addEventListener("offline", down);
    sync();
    const timer = setInterval(() => navigator.onLine && sync(), 30000);
    return () => {
      window.removeEventListener("online", up);
      window.removeEventListener("offline", down);
      clearInterval(timer);
    };
  }, [sync]);

  useEffect(() => {
    if (!justSent) return undefined;
    const t = setTimeout(() => setJustSent(0), 6000);
    return () => clearTimeout(t);
  }, [justSent]);

  if (online && pending.length === 0 && rejected.length === 0 && !justSent) return null;

  return (
    <>
      <div className={`offline-banner${online ? " is-online" : ""}`} role="status">
        <span style={{ display: "flex", alignItems: "center", gap: "0.45rem" }}>
          {!online && <CloudOff size={16} />}
          {!online
            ? `Sin conexión. Podés seguir cargando actividad: se guarda en este equipo${pending.length ? ` (${pending.length} pendiente${pending.length === 1 ? "" : "s"})` : ""}.`
            : pending.length
              ? `Hay ${pending.length} registro${pending.length === 1 ? "" : "s"} guardado${pending.length === 1 ? "" : "s"} en este equipo para enviar.`
              : justSent
                ? `Se enviaron ${justSent} registro${justSent === 1 ? "" : "s"} cargado${justSent === 1 ? "" : "s"} sin conexión.`
                : ""}
          {rejected.length > 0 && (
            <button type="button" className="link-button" onClick={() => setShowRejected(true)}>
              <TriangleAlert size={13} style={{ verticalAlign: "-2px" }} /> {rejected.length} no se {rejected.length === 1 ? "pudo" : "pudieron"} guardar
            </button>
          )}
        </span>
        {online && pending.length > 0 && (
          <button type="button" className="btn btn-secondary btn-sm" onClick={sync} disabled={syncing}>
            <RefreshCw size={13} /> {syncing ? "Enviando…" : "Enviar ahora"}
          </button>
        )}
      </div>
      {showRejected && (
        <Modal title="Registros que el sistema no aceptó" icon={TriangleAlert} onClose={() => setShowRejected(false)}>
          <p className="field-hint" style={{ marginBottom: "0.5rem" }}>
            Se cargaron sin conexión y, al enviarlos, el sistema los rechazó (por ejemplo, el lote ya no tenía esas cabezas). Revisalos y cargalos de nuevo si corresponde.
          </p>
          {rejected.map((i) => (
            <div key={i.clientId} className="offline-item">
              <div>
                <strong>{i.label}</strong> · {dt(i.payload.occurredAt)}
                {i.payload.quantity ? ` · ${i.payload.quantity} cab.` : ""}
                {i.payload.description ? ` · ${i.payload.description}` : ""}
                <div style={{ color: "var(--danger)" }}>{i.error}</div>
              </div>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => offlineQueue.remove(i.clientId)}>
                <Trash2 size={13} /> Descartar
              </button>
            </div>
          ))}
          {rejected.length === 0 && <p>No quedan registros para revisar.</p>}
        </Modal>
      )}
    </>
  );
}
