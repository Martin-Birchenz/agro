import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowRightLeft, CalendarRange, Check, History, Map as MapIcon, Plus, Table2, TriangleAlert, X } from "lucide-react";
import { useFarm } from "../context/FarmContext";
import {
  getGrazingStatus,
  getOccupancyCalendar,
  getPaddockHistory,
  estimateGrazing,
  listGrazingPlans,
  createGrazingPlan,
  updateGrazingPlan,
  cancelGrazingPlan,
  executeGrazingPlan,
} from "../services/map.service";
import { getGroups } from "../services/herd.service";
import Modal from "../components/ui/Modal";
import Notice from "../components/ui/Notice";
import { occupantsText, GRAZING_STATUS, PADDOCK_TYPE_LABELS, RESOURCE_LABELS } from "../constants/grazing";
import { SERIES } from "../constants/chartColors";
import { localDateValue } from "../utils/format";

const DAY = 86400000;
const OTHER_COLOR = "#8c968e";
const TABS = [
  ["estado", "Estado de los potreros"],
  ["calendario", "Calendario de ocupación"],
  ["rotaciones", "Rotaciones"],
];
const RANGES = [
  [90, "3 meses"],
  [180, "6 meses"],
  [365, "1 año"],
];
const n1 = (n, d = 1) => (n === null || n === undefined ? "—" : Number(n).toLocaleString("es-AR", { maximumFractionDigits: d }));
const dshort = (iso) => new Date(iso).toLocaleDateString("es-AR", { day: "2-digit", month: "2-digit", year: "2-digit" });
const dateOnly = (ymd) => new Date(`${ymd}T12:00:00`).toLocaleDateString("es-AR", { day: "2-digit", month: "2-digit", year: "2-digit" });

function StatusChip({ status }) {
  const meta = GRAZING_STATUS[status] ?? GRAZING_STATUS.SIN_REGISTRO;
  const Icon = meta.icon;
  return (
    <span className="status-chip">
      <span className="status-dot" style={{ background: meta.color }} />
      <Icon size={13} /> {meta.label}
    </span>
  );
}

// ---------------------------------------------------------------------------
function StatusTab({ paddocks, onOpen }) {
  if (paddocks.length === 0) {
    return <div className="card" style={{ color: "var(--text-muted)" }}>No hay potreros cargados.</div>;
  }
  const order = { LISTO: 0, OCUPADO: 1, DESCANSO: 2, SIN_REGISTRO: 3, VACIO: 4 };
  const sorted = [...paddocks].sort((a, b) => order[a.status] - order[b.status] || a.name.localeCompare(b.name));
  return (
    <div className="paddock-status-grid">
      {sorted.map((p) => {
        const meta = GRAZING_STATUS[p.status] ?? GRAZING_STATUS.SIN_REGISTRO;
        const parent = paddocks.find((x) => x.id === p.parentPaddockId);
        const restPct = p.targetRestDays && p.restDays !== null ? Math.min(100, (p.restDays / p.targetRestDays) * 100) : null;
        return (
          <button key={p.id} type="button" className="paddock-status-card" style={{ "--status-color": meta.color }} onClick={() => onOpen(p.id)}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: "0.5rem" }}>
              <div>
                <div style={{ fontWeight: 700 }}>{p.name}</div>
                <div className="field-hint">
                  {PADDOCK_TYPE_LABELS[p.paddockType]}
                  {parent ? ` de ${parent.name}` : ""} · {n1(p.surfaceHa)} ha
                  {p.resourceType ? ` · ${p.resourceDetail || RESOURCE_LABELS[p.resourceType]}` : ""}
                </div>
              </div>
            </div>
            <StatusChip status={p.status} />
            {p.status === "OCUPADO" && (
              <div style={{ fontSize: "0.86rem" }}>
                <strong>{occupantsText(p.occupants)}</strong> · {p.heads} cab. · {n1(p.evPerHa, 2)} EV/ha
                <div className="field-hint">
                  Hace {p.occupiedDays} días
                  {p.estimatedDaysLeft !== null && ` · forraje estimado para ${p.estimatedDaysLeft} días más`}
                </div>
              </div>
            )}
            {p.restDays !== null && (
              <div style={{ fontSize: "0.86rem" }}>
                {p.restDays} días de descanso{p.targetRestDays ? ` de ${p.targetRestDays}` : ""}
                {restPct !== null && (
                  <div className="rest-meter" role="img" aria-label={`${Math.round(restPct)} % del descanso objetivo`} style={{ marginTop: "0.35rem" }}>
                    <span style={{ width: `${restPct}%` }} />
                  </div>
                )}
              </div>
            )}
            {p.status === "SIN_REGISTRO" && <div className="field-hint">Todavía no hay traslados registrados.</div>}
          </button>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------------------
function CalendarTab({ farmId }) {
  const [days, setDays] = useState(180);
  const [data, setData] = useState(null);
  const [asTable, setAsTable] = useState(false);
  const [error, setError] = useState(null);
  const [hover, setHover] = useState(null);

  useEffect(() => {
    let alive = true;
    const to = new Date();
    const from = new Date(to.getTime() - days * DAY);
    getOccupancyCalendar(farmId, from.toISOString(), to.toISOString())
      .then((d) => alive && setData(d))
      .catch((err) => alive && setError(err.message));
    return () => {
      alive = false;
    };
  }, [farmId, days]);

  // Colores fijos por lote, en orden de id: el color sigue al lote, no a su posición
  const colors = useMemo(() => {
    const ids = [...new Set((data?.stays ?? []).filter((s) => s.kind === "GROUP").map((s) => s.entityId))].sort((a, b) => a - b);
    const map = new Map(ids.slice(0, SERIES.length).map((id, i) => [id, SERIES[i]]));
    return map;
  }, [data]);

  if (error) return <Notice type="error">{error}</Notice>;
  if (!data) return <p style={{ color: "var(--text-muted)" }}>Cargando…</p>;

  const from = new Date(data.from).getTime();
  const to = new Date(data.to).getTime();
  const span = to - from;
  const pos = (t) => ((Math.min(Math.max(t, from), to) - from) / span) * 100;
  const colorOf = (s) => (s.kind === "GROUP" ? colors.get(s.entityId) ?? OTHER_COLOR : OTHER_COLOR);
  const groupNames = new Map(data.stays.filter((s) => s.kind === "GROUP").map((s) => [s.entityId, s.name]));
  const hasOther = data.stays.some((s) => colorOf(s) === OTHER_COLOR);

  const ticks = [];
  const t0 = new Date(from);
  const cursor = new Date(t0.getFullYear(), t0.getMonth() + 1, 1);
  while (cursor.getTime() < to) {
    ticks.push(cursor.getTime());
    cursor.setMonth(cursor.getMonth() + (days > 200 ? 2 : 1));
  }

  return (
    <section className="card">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: "0.75rem", marginBottom: "0.75rem" }}>
        <div>
          <h3 style={{ fontSize: "1rem", fontWeight: 700 }}>Ocupación de potreros por lote</h3>
          <p className="field-hint">Cada barra es una estadía, desde que el lote entró hasta que salió.</p>
        </div>
        <div style={{ display: "flex", gap: "0.5rem", alignItems: "center" }}>
          <div className="chip-group">
            {RANGES.map(([d, label]) => (
              <button key={d} type="button" className="chip" aria-pressed={days === d} onClick={() => setDays(d)}>
                {label}
              </button>
            ))}
          </div>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setAsTable(!asTable)}>
            <Table2 size={14} /> {asTable ? "Ver calendario" : "Ver tabla"}
          </button>
        </div>
      </div>

      {data.stays.length === 0 ? (
        <p style={{ color: "var(--text-muted)" }}>No hubo hacienda en los potreros en este período.</p>
      ) : asTable ? (
        <div className="table-responsive">
          <table>
            <thead>
              <tr>
                <th>Potrero</th>
                <th>Lote</th>
                <th>Entrada</th>
                <th>Salida</th>
                <th style={{ textAlign: "right" }}>Días</th>
                <th style={{ textAlign: "right" }}>Cabezas</th>
              </tr>
            </thead>
            <tbody>
              {[...data.stays]
                .sort((a, b) => new Date(b.start) - new Date(a.start))
                .map((s, i) => (
                  <tr key={i}>
                    <td>{data.paddocks.find((p) => p.id === s.paddockId)?.name}</td>
                    <td>{s.name}</td>
                    <td>{dshort(s.start)}</td>
                    <td>{s.end ? dshort(s.end) : "Sigue"}</td>
                    <td style={{ textAlign: "right" }}>{n1(s.days)}</td>
                    <td style={{ textAlign: "right" }}>{s.heads}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      ) : (
        <>
          <div className="legend-row">
            {[...colors.entries()].map(([id, color]) => (
              <span key={id}>
                <span className="legend-swatch" style={{ background: color }} />
                {groupNames.get(id)}
              </span>
            ))}
            {hasOther && (
              <span>
                <span className="legend-swatch" style={{ background: OTHER_COLOR }} />
                Otros lotes y hacienda con caravana
              </span>
            )}
          </div>
          <div className="gantt-scroll">
            <div className="gantt gantt-inner">
              {data.paddocks.map((p) => {
                // Estadías simultáneas en el mismo potrero van en carriles para no taparse
                const lanes = [];
                const placed = data.stays
                  .filter((s) => s.paddockId === p.id)
                  .sort((a, b) => new Date(a.start) - new Date(b.start))
                  .map((s) => {
                    const start = new Date(s.start).getTime();
                    const end = s.end ? new Date(s.end).getTime() : to;
                    let lane = lanes.findIndex((busyUntil) => busyUntil <= start);
                    if (lane === -1) {
                      lane = lanes.length;
                      lanes.push(end);
                    } else lanes[lane] = end;
                    return { s, lane, start, end };
                  });
                const laneCount = Math.max(1, lanes.length);
                return (
                  <div key={p.id} className="gantt-row">
                    <div className={`gantt-name${p.parentPaddockId ? " is-parcel" : ""}`} title={p.name}>
                      {p.name}
                    </div>
                    <div className="gantt-track" style={{ height: 8 + laneCount * 20 }}>
                      {placed.map(({ s, lane, start, end }, i) => {
                        const right = pos(end);
                        const left = Math.min(pos(start), right - 0.6);
                        return (
                          <div
                            key={i}
                            className={`gantt-bar${s.end ? "" : " is-open"}`}
                            style={{ top: 6 + lane * 20, left: `${left}%`, width: `${Math.max(right - left, 0.6)}%`, background: colorOf(s) }}
                            onMouseEnter={() => setHover({ s, paddock: p.name })}
                            onMouseLeave={() => setHover(null)}
                            onClick={() => setHover({ s, paddock: p.name })}
                            aria-label={`${s.name} en ${p.name}: ${dshort(s.start)} a ${s.end ? dshort(s.end) : "hoy"}, ${n1(s.days)} días`}
                          />
                        );
                      })}
                    </div>
                  </div>
                );
              })}
              <div className="gantt-row" style={{ borderBottom: "none" }}>
                <div />
                <div className="gantt-axis">
                  {ticks.map((t) => (
                    <span key={t} className="gantt-tick" style={{ left: `${pos(t)}%` }}>
                      {new Date(t).toLocaleDateString("es-AR", { month: "short", year: "2-digit" })}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </div>
          {hover && (
            <div className="field-hint" style={{ marginTop: "0.5rem", color: "var(--text-main)" }}>
              <strong>{hover.s.kind === "ANIMAL" ? `Caravana ${hover.s.name}` : hover.s.name}</strong> en {hover.paddock}: {dshort(hover.s.start)} → {hover.s.end ? dshort(hover.s.end) : "hoy"} · {n1(hover.s.days)} días ·{" "}
              {hover.s.heads} cab.
            </div>
          )}
        </>
      )}
    </section>
  );
}

// ---------------------------------------------------------------------------
function PlanModal({ farmId, plan, groups, paddocks, onClose, onSaved }) {
  const [groupId, setGroupId] = useState(plan ? String(plan.group_id) : "");
  const [paddockId, setPaddockId] = useState(plan ? String(plan.paddock_id) : "");
  const [start, setStart] = useState(plan?.planned_start ?? localDateValue());
  const [daysCount, setDaysCount] = useState(plan ? String(plan.planned_days) : "");
  const [notes, setNotes] = useState(plan?.notes ?? "");
  const [estimate, setEstimate] = useState(null);
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!groupId || !paddockId) return undefined;
    let alive = true;
    estimateGrazing(groupId, paddockId)
      .then((e) => {
        if (!alive) return;
        setEstimate(e);
        setDaysCount((d) => (d === "" && e.estimatedDays ? String(Math.min(e.estimatedDays, 365)) : d));
      })
      .catch(() => alive && setEstimate(null));
    return () => {
      alive = false;
    };
  }, [groupId, paddockId]);

  const statusText = (p) => {
    const meta = GRAZING_STATUS[p.status]?.label ?? "";
    if (p.status === "OCUPADO") return `${meta} (${occupantsText(p.occupants)})`;
    if (p.restDays !== null) return `${meta}, ${p.restDays} d de descanso`;
    return meta;
  };

  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      if (plan) await updateGrazingPlan(plan.id, { paddockId: Number(paddockId), plannedStart: start, plannedDays: Number(daysCount), notes: notes.trim() || null });
      else await createGrazingPlan({ farmId, groupId: Number(groupId), paddockId: Number(paddockId), plannedStart: start, plannedDays: Number(daysCount), notes: notes.trim() || null });
      onSaved();
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title={plan ? "Editar rotación" : "Planificar rotación"} icon={CalendarRange} onClose={onClose}>
      <form onSubmit={save}>
        <Notice type="error">{error}</Notice>
        <div className="form-field">
          <label>Lote *</label>
          <select required disabled={Boolean(plan)} value={groupId} onChange={(e) => setGroupId(e.target.value)}>
            <option value="">Seleccionar…</option>
            {groups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name} ({g.totalHeads} cab.{g.paddock_name ? `, hoy en ${g.paddock_name}` : ""})
              </option>
            ))}
          </select>
        </div>
        <div className="form-field">
          <label>Potrero de destino *</label>
          <select required value={paddockId} onChange={(e) => { setPaddockId(e.target.value); setDaysCount(""); }}>
            <option value="">Seleccionar…</option>
            {paddocks.filter((p) => p.paddockType !== "CORRAL").map((p) => (
              <option key={p.id} value={p.id}>
                {p.parentPaddockId ? "↳ " : ""}
                {p.name} — {statusText(p)}
              </option>
            ))}
          </select>
        </div>
        <div className="form-grid">
          <div className="form-field">
            <label>Entrada *</label>
            <input type="date" required value={start} onChange={(e) => setStart(e.target.value)} />
          </div>
          <div className="form-field">
            <label>Días de ocupación *</label>
            <input type="number" required min="1" max="365" step="1" value={daysCount} onChange={(e) => setDaysCount(e.target.value)} />
          </div>
        </div>
        {estimate && (
          <p className="field-hint" style={{ marginBottom: "0.75rem" }}>
            {estimate.heads} cab. · {n1(estimate.ev)} EV · carga {n1(estimate.evPerHa, 2)} EV/ha. Forraje aprovechable {n1(estimate.usableForageKgMs, 0)} kg MS
            para {n1(estimate.demandKgMsDay, 0)} kg MS/día:{" "}
            <strong>{estimate.estimatedDays ? `alcanza para unos ${estimate.estimatedDays} días` : "sin datos de forraje"}</strong>.
          </p>
        )}
        <div className="form-field">
          <label>Observaciones</label>
          <input maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </div>
        <div className="form-actions">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving ? "Guardando…" : "Guardar"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function PlansTab({ farmId, canWrite, groups, paddocks, onChanged }) {
  const [plans, setPlans] = useState([]);
  const [showClosed, setShowClosed] = useState(false);
  const [modal, setModal] = useState(null);
  const [error, setError] = useState(null);
  const [message, setMessage] = useState(null);

  const load = useCallback(async () => {
    try {
      setPlans((await listGrazingPlans(farmId, showClosed)) || []);
    } catch (err) {
      setError(err.message);
    }
  }, [farmId, showClosed]);

  useEffect(() => {
    load();
  }, [load]);

  const act = async (fn, okMessage) => {
    try {
      await fn();
      setMessage(okMessage);
      load();
      onChanged();
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <section className="card">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "0.75rem", marginBottom: "0.75rem" }}>
        <label style={{ display: "flex", gap: "0.4rem", alignItems: "center", fontSize: "0.85rem" }}>
          <input type="checkbox" checked={showClosed} onChange={(e) => setShowClosed(e.target.checked)} /> Mostrar cumplidas y canceladas
        </label>
        {canWrite && (
          <button type="button" className="btn btn-primary" disabled={groups.length === 0} onClick={() => setModal({})}>
            <Plus size={16} /> Planificar rotación
          </button>
        )}
      </div>
      <Notice type="success" onClose={() => setMessage(null)}>
        {message}
      </Notice>
      <Notice type="error" onClose={() => setError(null)}>
        {error}
      </Notice>
      {plans.length === 0 ? (
        <p style={{ color: "var(--text-muted)" }}>No hay rotaciones planificadas.</p>
      ) : (
        <div className="table-responsive">
          <table>
            <thead>
              <tr>
                <th>Lote</th>
                <th>Potrero</th>
                <th>Entrada</th>
                <th>Salida prevista</th>
                <th style={{ textAlign: "right" }}>Días</th>
                <th>Avisos</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {plans.map((p) => (
                <tr key={p.id} className={p.status === "CANCELADA" ? "row-muted" : ""}>
                  <td>{p.group_name}</td>
                  <td>{p.paddock_name}</td>
                  <td>{dateOnly(p.planned_start)}</td>
                  <td>{dateOnly(p.planned_end)}</td>
                  <td style={{ textAlign: "right" }}>{p.planned_days}</td>
                  <td>
                    {p.warnings.map((w) => (
                      <div key={w} style={{ display: "flex", gap: "0.3rem", alignItems: "flex-start", fontSize: "0.82rem" }}>
                        <TriangleAlert size={13} style={{ flexShrink: 0, marginTop: 2, color: "var(--agro-amber)" }} /> {w}
                      </div>
                    ))}
                  </td>
                  <td style={{ textAlign: "right", whiteSpace: "nowrap", textDecoration: "none" }}>
                    {p.status === "CUMPLIDA" && <span className="badge badge-green">Cumplida {p.executed_at ? dshort(p.executed_at) : ""}</span>}
                    {p.status === "CANCELADA" && <span className="badge badge-amber">Cancelada</span>}
                    {p.status === "PLANIFICADA" && canWrite && (
                      <span style={{ display: "inline-flex", gap: "0.35rem" }}>
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          title="Registra el traslado del lote ahora"
                          onClick={() => window.confirm(`¿Mover ${p.group_name} a ${p.paddock_name} ahora?`) && act(() => executeGrazingPlan(p.id), `${p.group_name} trasladado a ${p.paddock_name}.`)}
                        >
                          <ArrowRightLeft size={13} /> Mover ahora
                        </button>
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setModal({ plan: p })}>
                          Editar
                        </button>
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
                          title="Cancelar rotación"
                          onClick={() => window.confirm("¿Cancelar esta rotación?") && act(() => cancelGrazingPlan(p.id), "Rotación cancelada.")}
                        >
                          <X size={13} />
                        </button>
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {modal && (
        <PlanModal
          farmId={farmId}
          plan={modal.plan}
          groups={groups}
          paddocks={paddocks}
          onClose={() => setModal(null)}
          onSaved={() => {
            setMessage(modal.plan ? "Rotación actualizada." : "Rotación planificada.");
            load();
          }}
        />
      )}
    </section>
  );
}

// ---------------------------------------------------------------------------
function HistoryModal({ paddockId, onClose }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => {
    getPaddockHistory(paddockId).then(setData).catch((err) => setError(err.message));
  }, [paddockId]);
  return (
    <Modal title={data ? `Historial · ${data.paddock.name}` : "Historial del potrero"} icon={History} onClose={onClose} wide>
      <Notice type="error">{error}</Notice>
      {!data ? (
        <p style={{ color: "var(--text-muted)" }}>Cargando…</p>
      ) : (
        <>
          <div className="form-grid" style={{ marginBottom: "1rem", rowGap: "0.6rem" }}>
            <div>
              <div className="panel-subtitle">Estado</div>
              <StatusChip status={data.status.status} />
            </div>
            <div>
              <div className="panel-subtitle">Ocupaciones registradas</div>
              <strong>{data.stays.length}</strong>
            </div>
            <div>
              <div className="panel-subtitle">Descanso promedio</div>
              <strong>{data.averageRestDays === null ? "—" : `${data.averageRestDays} días`}</strong>
              {data.paddock.targetRestDays && <span className="field-hint"> · objetivo {data.paddock.targetRestDays}</span>}
            </div>
          </div>
          {data.stays.length === 0 ? (
            <p style={{ color: "var(--text-muted)" }}>Todavía no hay traslados registrados en este potrero.</p>
          ) : (
            <div className="table-responsive">
              <table>
                <thead>
                  <tr>
                    <th>Entrada</th>
                    <th>Salida</th>
                    <th>Hacienda</th>
                    {data.stays.some((s) => s.paddockId !== data.paddock.id) && <th>Parcela</th>}
                    <th style={{ textAlign: "right" }}>Días</th>
                    <th style={{ textAlign: "right" }}>Cabezas</th>
                    <th style={{ textAlign: "right" }}>EV·día/ha</th>
                  </tr>
                </thead>
                <tbody>
                  {data.stays.map((s, i) => (
                    <tr key={i}>
                      <td>{dshort(s.start)}</td>
                      <td>{s.end ? dshort(s.end) : "Sigue"}</td>
                      <td>{s.kind === "ANIMAL" ? `Caravana ${s.name}` : s.name}</td>
                      {data.stays.some((x) => x.paddockId !== data.paddock.id) && <td>{s.paddockId === data.paddock.id ? "—" : s.paddockName}</td>}
                      <td style={{ textAlign: "right" }}>{n1(s.days)}</td>
                      <td style={{ textAlign: "right" }}>{s.heads}</td>
                      <td style={{ textAlign: "right" }}>{n1(s.evDaysPerHa)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="field-hint" style={{ marginTop: "0.75rem" }}>
            EV·día/ha: equivalentes vaca por días de ocupación, por hectárea. Mide cuánto se usó el potrero.
          </p>
        </>
      )}
    </Modal>
  );
}

// ---------------------------------------------------------------------------
export default function Grazing() {
  const { activeFarm, canWrite } = useFarm();
  const farmId = activeFarm?.id;
  const [params, setParams] = useSearchParams();
  const [tab, setTab] = useState("estado");
  const [paddocks, setPaddocks] = useState([]);
  const [groups, setGroups] = useState([]);
  const [error, setError] = useState(null);
  const historyId = params.get("potrero") ? Number(params.get("potrero")) : null;

  const load = useCallback(async () => {
    if (!farmId) return;
    try {
      const [s, g] = await Promise.all([getGrazingStatus(farmId), getGroups(farmId)]);
      setPaddocks(s || []);
      setGroups((g || []).filter((x) => x.totalHeads > 0));
    } catch (err) {
      setError(err.message);
    }
  }, [farmId]);

  useEffect(() => {
    load();
  }, [load]);

  const counts = Object.keys(GRAZING_STATUS)
    .map((k) => [k, paddocks.filter((p) => p.status === k).length])
    .filter(([, n]) => n > 0);

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: "1rem", marginBottom: "1.25rem" }}>
        <div>
          <h1 style={{ fontSize: "1.5rem", fontWeight: 700 }}>Pastoreo y rotaciones</h1>
          <p style={{ color: "var(--text-muted)", fontSize: "0.9rem" }}>Ocupación, descanso y planificación de los potreros de {activeFarm?.name}</p>
        </div>
        <Link to="/mapa" className="btn btn-secondary">
          <MapIcon size={16} /> Ver en el mapa
        </Link>
      </div>

      <div style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem 1.25rem", marginBottom: "1rem" }}>
        {counts.map(([k, n]) => (
          <span key={k}>
            <StatusChip status={k} /> <span className="legend-count">{n}</span>
          </span>
        ))}
      </div>

      <div className="chip-group" style={{ marginBottom: "1rem" }}>
        {TABS.map(([key, label]) => (
          <button key={key} type="button" className="chip" aria-pressed={tab === key} onClick={() => setTab(key)}>
            {label}
          </button>
        ))}
      </div>

      <Notice type="error" onClose={() => setError(null)}>
        {error}
      </Notice>

      {tab === "estado" && <StatusTab paddocks={paddocks} onOpen={(id) => setParams({ potrero: String(id) })} />}
      {tab === "calendario" && farmId && <CalendarTab key={farmId} farmId={farmId} />}
      {tab === "rotaciones" && farmId && (
        <PlansTab key={farmId} farmId={farmId} canWrite={canWrite} groups={groups} paddocks={paddocks} onChanged={load} />
      )}

      {historyId && <HistoryModal paddockId={historyId} onClose={() => setParams({})} />}
      {tab === "estado" && paddocks.some((p) => p.status === "LISTO") && (
        <p className="field-hint" style={{ marginTop: "1rem" }}>
          <Check size={13} style={{ verticalAlign: "-2px" }} /> «Listo para entrar» se marca cuando el potrero cumple su descanso objetivo.
        </p>
      )}
    </div>
  );
}
