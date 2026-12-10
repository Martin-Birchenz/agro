import { useEffect, useState } from "react";
import { FileText, Paperclip } from "lucide-react";
import Modal from "../ui/Modal";
import Notice from "../ui/Notice";
import { listAttachments, getAttachmentObjectUrl } from "../../services/event.service";

/** Muestra los adjuntos de un evento (se descargan con la sesión del usuario). */
export default function AttachmentsModal({ eventId, title, onClose }) {
  const [items, setItems] = useState([]);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    const urls = [];
    (async () => {
      try {
        const list = await listAttachments(eventId);
        const withUrls = await Promise.all(
          list.map(async (a) => {
            const url = await getAttachmentObjectUrl(a.id);
            urls.push(url);
            return { ...a, url };
          }),
        );
        if (!cancelled) setItems(withUrls);
      } catch (err) {
        if (!cancelled) setError(err.message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
      urls.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [eventId]);

  return (
    <Modal title={title || "Adjuntos"} icon={Paperclip} onClose={onClose} wide>
      <Notice type="error">{error}</Notice>
      {loading && <p style={{ color: "var(--text-muted)" }}>Cargando adjuntos…</p>}
      <div className="thumb-grid">
        {items.map((a) =>
          a.mime_type.startsWith("image/") ? (
            <a key={a.id} href={a.url} target="_blank" rel="noreferrer" title={a.original_name}>
              <img src={a.url} alt={a.original_name} />
            </a>
          ) : (
            <a
              key={a.id}
              href={a.url}
              target="_blank"
              rel="noreferrer"
              className="card"
              style={{ display: "flex", alignItems: "center", gap: "0.5rem", margin: 0, fontSize: "0.85rem" }}
            >
              <FileText size={18} /> {a.original_name}
            </a>
          ),
        )}
      </div>
    </Modal>
  );
}
