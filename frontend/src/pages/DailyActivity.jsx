import { useCallback, useEffect, useMemo, useState } from "react";
import { Ban, CalendarPlus, Paperclip, RefreshCw } from "lucide-react";
import { useFarm } from "../context/FarmContext";
import { listEvents, voidEvent } from "../services/event.service";
import { getGroups } from "../services/herd.service";
import EventFormModal from "../components/events/EventFormModal";
import AttachmentsModal from "../components/events/AttachmentsModal";
import Notice from "../components/ui/Notice";
import { EVENT_TYPES, SOURCE_LABELS, describeEvent } from "../constants/eventTypes";
import { formatDayHeading, localDateValue } from "../utils/format";

const FILTER_GROUPS = [
  { label: "Hacienda", types: ["NACIMIENTO", "MUERTE", "INGRESO", "EGRESO", "CAMBIO_LOTE", "DESTETE", "CAMBIO_CATEGORIA", "RECUENTO"] },
  { label: "Potreros", types: ["CAMBIO_POTRERO", "APERTURA_PARCELA", "CIERRE_PARCELA", "NUEVO_POTRERO"] },
  { label: "Sanidad", types: ["TRATAMIENTO"] },
  { label: "Alimentación", types: ["MIXER"] },
  { label: "Lluvias", types: ["LLUVIA"] },
  { label: "Pesajes", types: ["PESAJE"] },
  { label: "Novedades", types: ["NOVEDAD"] },
];

const daysAgo = (n) => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return localDateValue(d);
};

export default function DailyActivity() {
  const { activeFarm, canWrite } = useFarm();
  const farmId = activeFarm?.id;

  const [from, setFrom] = useState(() => daysAgo(30));
  const [to, setTo] = useState(() => localDateValue());
  const [filterGroup, setFilterGroup] = useState(null);
  const [groupId, setGroupId] = useState("");
  const [includeVoided, setIncludeVoided] = useState(false);

  const [events, setEvents] = useState([]);
  const [nextBeforeId, setNextBeforeId] = useState(null);
  const [groups, setGroups] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [message, setMessage] = useState(null);
  const [showForm, setShowForm] = useState(false);
  const [attachmentsOf, setAttachmentsOf] = useState(null);

  const params = useMemo(
    () => ({
      farmId,
      // Inicio del día "desde" y fin del día "hasta", en hora local
      from: from ? new Date(`${from}T00:00:00`).toISOString() : undefined,
      to: to ? new Date(new Date(`${to}T00:00:00`).getTime() + 86400000).toISOString() : undefined,
      types: filterGroup ? FILTER_GROUPS[filterGroup].types.join(",") : undefined,
      groupId: groupId || undefined,
      includeVoided: includeVoided ? "true" : undefined,
      limit: 50,
    }),
    [farmId, from, to, filterGroup, groupId, includeVoided],
  );

  const load = useCallback(
    async (beforeId = null) => {
      if (!farmId) return;
      try {
        setLoading(true);
        setError(null);
        const data = await listEvents({ ...params, ...(beforeId ? { beforeId } : {}) });
        setEvents((prev) => (beforeId ? [...prev, ...data.items] : data.items));
        setNextBeforeId(data.nextBeforeId);
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    },
    [farmId, params],
  );

  useEffect(() => {
    load();
  }, [load]);

  // Al enviarse lo cargado sin conexión, la bitácora se actualiza sola
  useEffect(() => {
    const refresh = () => {
      setMessage(null);
      load();
    };
    window.addEventListener("agro:synced", refresh);
    return () => window.removeEventListener("agro:synced", refresh);
  }, [load]);

  useEffect(() => {
    if (farmId) getGroups(farmId).then(setGroups).catch(() => setGroups([]));
  }, [farmId]);

  const handleVoid = async (event) => {
    const reason = window.prompt(
      `Motivo para anular «${EVENT_TYPES[event.event_type].label}» (queda en la bitácora, pero deja de contar):`,
    );
    if (!reason || reason.trim().length < 3) return;
    try {
      await voidEvent(event.id, reason.trim());
      setMessage("Evento anulado.");
      load();
    } catch (err) {
      setError(err.message);
    }
  };

  // Agrupar por día local
  const byDay = useMemo(() => {
    const map = new Map();
    for (const e of events) {
      const key = localDateValue(new Date(e.occurred_at));
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(e);
    }
    return [...map.entries()];
  }, [events]);

  return (
    <div>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: "1.25rem",
          flexWrap: "wrap",
          gap: "1rem",
        }}
      >
        <div>
          <h1 style={{ fontSize: "1.5rem", fontWeight: 700 }}>Actividad diaria</h1>
          <p style={{ color: "var(--text-muted)", fontSize: "0.9rem" }}>
            Bitácora de {activeFarm?.name}: hacienda, sanidad, potreros, lluvias y novedades
          </p>
        </div>
        <div style={{ display: "flex", gap: "0.5rem" }}>
          <button type="button" className="btn btn-secondary" onClick={() => load()}>
            <RefreshCw size={15} /> Actualizar
          </button>
          {canWrite && (
            <button type="button" className="btn btn-primary" onClick={() => setShowForm(true)}>
              <CalendarPlus size={16} /> Registrar evento
            </button>
          )}
        </div>
      </div>

      <div className="card" style={{ padding: "1rem 1.25rem" }}>
        <div style={{ display: "flex", flexWrap: "wrap", gap: "1rem", alignItems: "flex-end" }}>
          <div className="form-field" style={{ marginBottom: 0 }}>
            <label>Desde</label>
            <input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} />
          </div>
          <div className="form-field" style={{ marginBottom: 0 }}>
            <label>Hasta</label>
            <input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} />
          </div>
          <div className="form-field" style={{ marginBottom: 0 }}>
            <label>Lote</label>
            <select value={groupId} onChange={(e) => setGroupId(e.target.value)}>
              <option value="">Todos</option>
              {groups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
          </div>
          <label style={{ display: "flex", alignItems: "center", gap: "0.4rem", fontSize: "0.85rem" }}>
            <input
              type="checkbox"
              checked={includeVoided}
              onChange={(e) => setIncludeVoided(e.target.checked)}
            />
            Incluir anulados
          </label>
        </div>
        <div className="chip-group" style={{ marginTop: "0.85rem" }}>
          <button type="button" className="chip" aria-pressed={filterGroup === null} onClick={() => setFilterGroup(null)}>
            Todo
          </button>
          {FILTER_GROUPS.map((g, i) => (
            <button
              key={g.label}
              type="button"
              className="chip"
              aria-pressed={filterGroup === i}
              onClick={() => setFilterGroup(i)}
            >
              {g.label}
            </button>
          ))}
        </div>
      </div>

      <Notice type="success" onClose={() => setMessage(null)}>
        {message}
      </Notice>
      <Notice type="error" onClose={() => setError(null)}>
        {error}
      </Notice>

      {!loading && events.length === 0 && (
        <div className="card" style={{ color: "var(--text-muted)" }}>
          No hay eventos en el período seleccionado.
          {canWrite && " Registrá el primero con «Registrar evento»."}
        </div>
      )}

      {byDay.map(([day, items]) => (
        <section key={day}>
          <h2 className="timeline-day">{formatDayHeading(`${day}T12:00:00`)}</h2>
          {items.map((e) => {
            const type = EVENT_TYPES[e.event_type];
            const Icon = type.icon;
            return (
              <article key={e.id} className={`timeline-item ${e.is_voided ? "is-voided" : ""}`}>
                <div className={`timeline-icon tone-${type.tone}`}>
                  <Icon size={18} />
                </div>
                <div className="timeline-body">
                  <div className="timeline-title">
                    {type.label}
                    {e.is_voided ? (
                      <span className="badge badge-red" style={{ marginLeft: "0.5rem" }} title={e.voided_reason}>
                        Anulado
                      </span>
                    ) : null}
                  </div>
                  <div className="timeline-summary">{describeEvent(e)}</div>
                  {e.description && e.event_type !== "PESAJE" && (
                    <div style={{ fontSize: "0.85rem", color: "var(--text-muted)", marginTop: "0.2rem" }}>
                      {e.description}
                    </div>
                  )}
                  <div className="timeline-meta">
                    <span>
                      {new Date(e.occurred_at).toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit" })}
                    </span>
                    <span>· {e.created_by_name ?? SOURCE_LABELS[e.source]}</span>
                    {e.created_by_name && e.source !== "WEB" && <span>· {SOURCE_LABELS[e.source]}</span>}
                    {e.is_voided ? <span>· Motivo: {e.voided_reason}</span> : null}
                  </div>
                </div>
                <div className="timeline-actions">
                  {e.attachments_count > 0 && (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => setAttachmentsOf(e)}
                      title="Ver adjuntos"
                    >
                      <Paperclip size={13} /> {e.attachments_count}
                    </button>
                  )}
                  {canWrite && !e.is_voided && e.source === "WEB" && !type.system && !(e.animal_id && e.event_type === "INGRESO") && (
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      onClick={() => handleVoid(e)}
                      title="Anular evento"
                    >
                      <Ban size={13} />
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </section>
      ))}

      {loading && <div className="card">Cargando bitácora…</div>}
      {nextBeforeId && !loading && (
        <div style={{ textAlign: "center", marginTop: "1rem" }}>
          <button type="button" className="btn btn-secondary" onClick={() => load(nextBeforeId)}>
            Cargar más
          </button>
        </div>
      )}

      {showForm && (
        <EventFormModal
          farmId={farmId}
          onClose={() => setShowForm(false)}
          onCreated={(created) => {
            setMessage(
              created?.queued
                ? `Sin conexión: el registro quedó guardado en este equipo y se envía solo cuando vuelva la señal.${created.droppedFiles ? " Los adjuntos no se guardaron: sumalos cuando tengas señal." : ""}`
                : "Evento registrado.",
            );
            if (!created?.queued) load();
          }}
        />
      )}
      {attachmentsOf && (
        <AttachmentsModal
          eventId={attachmentsOf.id}
          title={`Adjuntos · ${EVENT_TYPES[attachmentsOf.event_type].label}`}
          onClose={() => setAttachmentsOf(null)}
        />
      )}
    </div>
  );
}
