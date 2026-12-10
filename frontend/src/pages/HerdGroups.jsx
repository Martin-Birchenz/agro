import { useCallback, useEffect, useMemo, useState } from "react";
import { CalendarPlus, MapPin, Plus, Users, ArrowRightLeft, ClipboardList } from "lucide-react";
import { useFarm } from "../context/FarmContext";
import { getGroups, createGroup, getCategories } from "../services/herd.service";
import { getPaddocksList } from "../services/paddock.service";
import EventFormModal from "../components/events/EventFormModal";
import Modal from "../components/ui/Modal";
import Notice from "../components/ui/Notice";
import { PURPOSE_LABELS } from "../constants/eventTypes";
import { formatInt } from "../utils/format";

const STOCK_GROUP_LABELS = {
  VACA_MADRE: "Vacas madre",
  REPOSICION: "Reposición",
  CUT: "CUT",
  CRIA_AL_PIE: "Crías al pie",
  RECRIA: "Recría",
  ENGORDE: "Engorde",
  TORO: "Toros",
  OTRO: "Otros",
};

const EMPTY_GROUP = { name: "", purpose: "CRIA", paddockId: "", notes: "" };

export default function HerdGroups() {
  const { activeFarm, canWrite } = useFarm();
  const farmId = activeFarm?.id;

  const [groups, setGroups] = useState([]);
  const [paddocks, setPaddocks] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [message, setMessage] = useState(null);
  const [eventForm, setEventForm] = useState(null); // { eventType, groupId }
  const [showGroupForm, setShowGroupForm] = useState(false);
  const [groupForm, setGroupForm] = useState(EMPTY_GROUP);
  const [groupError, setGroupError] = useState(null);
  const [savingGroup, setSavingGroup] = useState(false);

  const load = useCallback(async () => {
    if (!farmId) return;
    try {
      setLoading(true);
      setError(null);
      const [g, p, c] = await Promise.all([getGroups(farmId), getPaddocksList(farmId), getCategories()]);
      setGroups(g || []);
      setPaddocks(p || []);
      setCategories(c || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [farmId]);

  useEffect(() => {
    load();
  }, [load]);

  // Stock del establecimiento por categoría (suma de lotes)
  const byCategory = useMemo(() => {
    const totals = new Map();
    for (const g of groups) {
      for (const s of g.stock) totals.set(s.categoryId, (totals.get(s.categoryId) ?? 0) + s.heads);
    }
    return categories
      .filter((c) => totals.has(c.id))
      .map((c) => ({ ...c, heads: totals.get(c.id) }));
  }, [groups, categories]);

  const totals = useMemo(() => {
    const heads = groups.reduce((acc, g) => acc + g.totalHeads, 0);
    const ev = groups.reduce((acc, g) => acc + g.totalEv, 0);
    const bySummary = {};
    for (const c of byCategory) bySummary[c.stock_group] = (bySummary[c.stock_group] ?? 0) + c.heads;
    return { heads, ev, bySummary };
  }, [groups, byCategory]);

  const tagged = paddocks.reduce((acc, p) => acc + Number(p.head_count || 0), 0);

  const handleCreateGroup = async (e) => {
    e.preventDefault();
    setSavingGroup(true);
    setGroupError(null);
    try {
      await createGroup({
        farmId,
        name: groupForm.name.trim(),
        purpose: groupForm.purpose,
        paddockId: groupForm.paddockId ? Number(groupForm.paddockId) : null,
        notes: groupForm.notes.trim() || null,
      });
      setShowGroupForm(false);
      setGroupForm(EMPTY_GROUP);
      setMessage(`Lote «${groupForm.name.trim()}» creado. Cargá su hacienda con un evento de ingreso o un recuento.`);
      load();
    } catch (err) {
      setGroupError(err.message);
    } finally {
      setSavingGroup(false);
    }
  };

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
          <h1 style={{ fontSize: "1.5rem", fontWeight: 700 }}>Rodeo y lotes</h1>
          <p style={{ color: "var(--text-muted)", fontSize: "0.9rem" }}>
            Stock de hacienda por lote y categoría en {activeFarm?.name}
          </p>
        </div>
        {canWrite && (
          <div style={{ display: "flex", gap: "0.5rem" }}>
            <button type="button" className="btn btn-secondary" onClick={() => setShowGroupForm(true)}>
              <Plus size={16} /> Nuevo lote
            </button>
            <button type="button" className="btn btn-primary" onClick={() => setEventForm({})}>
              <CalendarPlus size={16} /> Registrar evento
            </button>
          </div>
        )}
      </div>

      <Notice type="success" onClose={() => setMessage(null)}>
        {message}
      </Notice>
      <Notice type="error" onClose={() => setError(null)}>
        {error}
      </Notice>

      <div className="grid-metrics">
        <div className="metric-card">
          <div className="metric-label">Cabezas en lotes</div>
          <div className="metric-value">{formatInt(totals.heads)}</div>
          <div className="metric-sub">
            {groups.length} lote(s) activo(s) · {totals.ev.toLocaleString("es-AR", { maximumFractionDigits: 1 })} EV
          </div>
        </div>
        <div className="metric-card">
          <div className="metric-label">Vacas madre</div>
          <div className="metric-value">{formatInt(totals.bySummary.VACA_MADRE)}</div>
          <div className="metric-sub">Reposición: {formatInt(totals.bySummary.REPOSICION)}</div>
        </div>
        <div className="metric-card">
          <div className="metric-label">Crías al pie</div>
          <div className="metric-value">{formatInt(totals.bySummary.CRIA_AL_PIE)}</div>
          <div className="metric-sub">Recría: {formatInt(totals.bySummary.RECRIA)}</div>
        </div>
        <div className="metric-card">
          <div className="metric-label">Engorde y toros</div>
          <div className="metric-value">{formatInt((totals.bySummary.ENGORDE ?? 0) + (totals.bySummary.TORO ?? 0))}</div>
          <div className="metric-sub">
            Engorde {formatInt(totals.bySummary.ENGORDE)} · Toros {formatInt(totals.bySummary.TORO)}
          </div>
        </div>
      </div>

      {tagged > 0 && (
        <p style={{ fontSize: "0.85rem", color: "var(--text-muted)", marginBottom: "1rem" }}>
          Además hay {tagged} animal(es) con caravana individual en potreros (ver «Hacienda y Balanza»); no se
          suman al stock de los lotes.
        </p>
      )}

      {!loading && groups.length === 0 && (
        <div className="card" style={{ color: "var(--text-muted)" }}>
          Todavía no hay lotes en este establecimiento.
          {canWrite && " Creá el primero (por ejemplo «Rodeo de cría» o «Recría machos») con «Nuevo lote»."}
        </div>
      )}

      <div className="group-grid">
        {groups.map((g) => (
          <div key={g.id} className="group-card">
            <div style={{ display: "flex", justifyContent: "space-between", gap: "0.5rem" }}>
              <div>
                <div style={{ fontWeight: 700, fontSize: "1rem" }}>{g.name}</div>
                <div style={{ fontSize: "0.8rem", color: "var(--text-muted)", display: "flex", gap: "0.3rem", alignItems: "center" }}>
                  <MapPin size={13} /> {g.paddock_name ?? "Sin potrero asignado"}
                </div>
              </div>
              <span className="badge badge-green" style={{ alignSelf: "flex-start" }}>
                {PURPOSE_LABELS[g.purpose]}
              </span>
            </div>

            <div>
              {g.stock.length === 0 ? (
                <p style={{ fontSize: "0.85rem", color: "var(--text-muted)" }}>Sin hacienda registrada.</p>
              ) : (
                g.stock.map((s) => (
                  <div key={s.categoryId} className="stock-line">
                    <span>{s.categoryName}</span>
                    <strong>{formatInt(s.heads)}</strong>
                  </div>
                ))
              )}
            </div>

            <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.85rem" }}>
              <span style={{ display: "flex", alignItems: "center", gap: "0.3rem" }}>
                <Users size={14} /> <strong>{formatInt(g.totalHeads)}</strong> cab.
              </span>
              <span style={{ color: "var(--text-muted)" }}>{g.totalEv} EV</span>
            </div>

            {canWrite && (
              <div style={{ display: "flex", gap: "0.4rem", flexWrap: "wrap" }}>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setEventForm({ groupId: g.id })}
                >
                  <CalendarPlus size={13} /> Evento
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setEventForm({ groupId: g.id, eventType: "CAMBIO_POTRERO" })}
                >
                  <ArrowRightLeft size={13} /> Mover
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setEventForm({ groupId: g.id, eventType: "RECUENTO" })}
                >
                  <ClipboardList size={13} /> Recuento
                </button>
              </div>
            )}
          </div>
        ))}
      </div>

      {byCategory.length > 0 && (
        <div className="card">
          <h3 style={{ fontSize: "1.1rem", fontWeight: 600, marginBottom: "1rem" }}>Stock por categoría</h3>
          <div className="table-responsive">
            <table>
              <thead>
                <tr>
                  <th>Categoría</th>
                  <th>Grupo</th>
                  <th style={{ textAlign: "right" }}>Cabezas</th>
                  <th style={{ textAlign: "right" }}>EV</th>
                </tr>
              </thead>
              <tbody>
                {byCategory.map((c) => (
                  <tr key={c.id}>
                    <td>{c.name}</td>
                    <td>{STOCK_GROUP_LABELS[c.stock_group]}</td>
                    <td style={{ textAlign: "right" }}>
                      <strong>{formatInt(c.heads)}</strong>
                    </td>
                    <td style={{ textAlign: "right" }}>
                      {(c.heads * Number(c.ev_coefficient)).toLocaleString("es-AR", { maximumFractionDigits: 1 })}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {eventForm && (
        <EventFormModal
          farmId={farmId}
          initial={eventForm}
          onClose={() => setEventForm(null)}
          onCreated={() => {
            setMessage("Evento registrado.");
            load();
          }}
        />
      )}

      {showGroupForm && (
        <Modal title="Nuevo lote" icon={Users} onClose={() => setShowGroupForm(false)}>
          <form onSubmit={handleCreateGroup}>
            <Notice type="error">{groupError}</Notice>
            <div className="form-field">
              <label>Nombre *</label>
              <input
                required
                maxLength={100}
                value={groupForm.name}
                onChange={(e) => setGroupForm({ ...groupForm, name: e.target.value })}
                placeholder="Ej.: Rodeo de cría, Recría machos"
              />
            </div>
            <div className="form-grid">
              <div className="form-field">
                <label>Destino</label>
                <select
                  value={groupForm.purpose}
                  onChange={(e) => setGroupForm({ ...groupForm, purpose: e.target.value })}
                >
                  {Object.entries(PURPOSE_LABELS).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="form-field">
                <label>Potrero</label>
                <select
                  value={groupForm.paddockId}
                  onChange={(e) => setGroupForm({ ...groupForm, paddockId: e.target.value })}
                >
                  <option value="">Sin asignar</option>
                  {paddocks.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="form-field">
              <label>Notas</label>
              <textarea
                rows={2}
                maxLength={500}
                value={groupForm.notes}
                onChange={(e) => setGroupForm({ ...groupForm, notes: e.target.value })}
              />
            </div>
            <div className="form-actions">
              <button type="button" className="btn btn-secondary" onClick={() => setShowGroupForm(false)}>
                Cancelar
              </button>
              <button type="submit" className="btn btn-primary" disabled={savingGroup}>
                {savingGroup ? "Guardando…" : "Crear lote"}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
