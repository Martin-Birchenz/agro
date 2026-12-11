import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ComposedChart, Bar, Cell, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, ReferenceLine } from "recharts";
import { Copy, Pencil, Plus, Sprout, Trash2, TriangleAlert, Warehouse } from "lucide-react";
import { useFarm } from "../context/FarmContext";
import { getForageBudget, listCurves, createCurve, updateCurve, deleteCurve, createReservePlan, deleteReservePlan, listScenarios } from "../services/forage.service";
import { updatePaddock } from "../services/map.service";
import { getFarmPlots } from "../services/agriculture.service";
import Modal from "../components/ui/Modal";
import Notice from "../components/ui/Notice";
import ChartCard from "../components/ui/ChartCard";
import { StatTile, ChartTooltip, ChartLegend } from "../components/ui/ChartParts";
import { MONTHS, monthLabel } from "../constants/charts";
import { SERIES, GRID, AXIS_TEXT, SURFACE } from "../constants/chartColors";
import { RESOURCE_LABELS } from "../constants/grazing";

const tn = (kg) => (kg ?? 0) / 1000;
const fmtTn = (kg, d = 1) => tn(kg).toLocaleString("es-AR", { maximumFractionDigits: d, minimumFractionDigits: d });
const DEMAND_COLOR = "#132116";
const RESERVE_COLOR = "#5a665d";
const SURPLUS = SERIES[0];
const DEFICIT = SERIES[1];
const RESERVE_TYPES = { SILO: "Silo", ROLLO: "Rollos", GRANO: "Grano", HENO: "Heno / fardos", OTRO: "Otro" };
// Escala secuencial de un solo tono (azul), de claro a oscuro
const HEAT = ["#f1f6fd", "#d4e5fa", "#a9cbf4", "#78acec", "#4a8ee3", "#257de0", "#1b64be", "#134a8e"];
const heat = (v, max) => (v <= 0 ? "#f6f5f0" : HEAT[Math.min(HEAT.length - 1, Math.floor((v / Math.max(max, 1)) * (HEAT.length - 1) + 0.5))]);

function CurveModal({ farmId, curve, base, onClose, onSaved }) {
  const src = curve ?? base;
  const [name, setName] = useState(curve ? curve.name : base ? `${base.name} (propia)` : "");
  const [resourceType, setResourceType] = useState(src?.resource_type ?? "PASTURA");
  const [values, setValues] = useState((src?.monthly_growth ?? Array(12).fill(0)).map(String));
  const [notes, setNotes] = useState(curve?.notes ?? "");
  const [error, setError] = useState(null);
  const save = async (e) => {
    e.preventDefault();
    const payload = { farmId, name: name.trim(), resourceType, monthlyGrowth: values.map((v) => Number(v) || 0), notes: notes.trim() || null };
    try {
      if (curve) await updateCurve(curve.id, payload);
      else await createCurve(payload);
      onSaved();
      onClose();
    } catch (err) {
      setError(err.message);
    }
  };
  return (
    <Modal title={curve ? "Editar curva de crecimiento" : "Nueva curva de crecimiento"} icon={Sprout} onClose={onClose} wide>
      <form onSubmit={save}>
        <Notice type="error">{error}</Notice>
        <div className="form-grid">
          <div className="form-field">
            <label>Nombre *</label>
            <input required minLength={3} maxLength={100} value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="form-field">
            <label>Recurso *</label>
            <select value={resourceType} onChange={(e) => setResourceType(e.target.value)}>
              {Object.entries(RESOURCE_LABELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className="form-field">
          <label>Tasa de crecimiento (kg MS/ha/día)</label>
          <div className="month-inputs">
            {MONTHS.map((m, i) => (
              <label key={m}>
                <span>{m}</span>
                <input type="number" min="0" max="300" step="1" value={values[i]} onChange={(e) => setValues(values.map((v, j) => (j === i ? e.target.value : v)))} />
              </label>
            ))}
          </div>
        </div>
        <div className="form-field">
          <label>Observaciones</label>
          <input maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Ej.: medido con cortes en 2025" />
        </div>
        <div className="form-actions">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" className="btn btn-primary">
            Guardar curva
          </button>
        </div>
      </form>
    </Modal>
  );
}

function ReserveModal({ farmId, plots, months, onClose, onSaved }) {
  const [form, setForm] = useState({ name: "", reserveType: "SILO", availableMonth: months[1] ?? months[0], tn: "", plotId: "", notes: "" });
  const [error, setError] = useState(null);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const save = async (e) => {
    e.preventDefault();
    try {
      await createReservePlan({
        farmId,
        name: form.name.trim(),
        reserveType: form.reserveType,
        availableMonth: form.availableMonth,
        dmKg: Math.round(Number(form.tn) * 1000),
        plotId: form.plotId ? Number(form.plotId) : null,
        notes: form.notes.trim() || null,
      });
      onSaved();
      onClose();
    } catch (err) {
      setError(err.message);
    }
  };
  return (
    <Modal title="Planificar reserva" icon={Warehouse} onClose={onClose}>
      <form onSubmit={save}>
        <Notice type="error">{error}</Notice>
        <div className="form-field">
          <label>Nombre *</label>
          <input required minLength={3} maxLength={120} value={form.name} onChange={set("name")} placeholder="Ej.: Silo de maíz Lote 2" />
        </div>
        <div className="form-grid">
          <div className="form-field">
            <label>Tipo *</label>
            <select value={form.reserveType} onChange={set("reserveType")}>
              {Object.entries(RESERVE_TYPES).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </div>
          <div className="form-field">
            <label>Disponible desde *</label>
            <input type="month" required value={form.availableMonth} onChange={set("availableMonth")} />
          </div>
          <div className="form-field">
            <label>Materia seca (tn) *</label>
            <input type="number" required min="0.1" step="0.1" value={form.tn} onChange={set("tn")} />
            <span className="field-hint">Ej.: 25 ha × 40 tn verdes/ha × 35 % MS = 350 tn MS</span>
          </div>
          <div className="form-field">
            <label>Lote agrícola de origen</label>
            <select value={form.plotId} onChange={set("plotId")}>
              <option value="">Ninguno</option>
              {plots.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className="form-actions">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" className="btn btn-primary">
            Guardar
          </button>
        </div>
      </form>
    </Modal>
  );
}

export default function ForageChain() {
  const { activeFarm, canWrite } = useFarm();
  const farmId = activeFarm?.id;
  const [months, setMonths] = useState(12);
  const [scenarios, setScenarios] = useState([]);
  const [scenarioId, setScenarioId] = useState("");
  const [data, setData] = useState(null);
  const [curves, setCurves] = useState([]);
  const [plots, setPlots] = useState([]);
  const [modal, setModal] = useState(null);
  const [error, setError] = useState(null);
  const [message, setMessage] = useState(null);

  const load = useCallback(async () => {
    if (!farmId) return;
    try {
      const [b, c] = await Promise.all([getForageBudget(farmId, { months, scenarioId: scenarioId || undefined }), listCurves(farmId)]);
      setData(b);
      setCurves(c);
    } catch (err) {
      setError(err.message);
    }
  }, [farmId, months, scenarioId]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!farmId) return;
    listScenarios(farmId).then((s) => setScenarios(s.scenarios)).catch(() => {});
    getFarmPlots(farmId)
      .then((rows) => {
        // La API devuelve una fila por lote y campaña: un lote por id
        const unique = new Map((rows || []).map((r) => [r.plot_id ?? r.id, { id: r.plot_id ?? r.id, name: r.plot_name ?? r.name }]));
        setPlots([...unique.values()]);
      })
      .catch(() => {});
  }, [farmId]);

  // Recursos con más oferta primero; más de 4 se agrupan en "Otros" (máximo 5 series)
  const resources = useMemo(() => {
    if (!data) return [];
    const totals = {};
    for (const m of data.months) for (const [k, v] of Object.entries(m.supplyByResource)) totals[k] = (totals[k] ?? 0) + v;
    const sorted = Object.keys(totals).sort((a, b) => totals[b] - totals[a]);
    return sorted.length <= 5 ? sorted.map((k) => ({ key: k, label: RESOURCE_LABELS[k], members: [k] })) : [...sorted.slice(0, 4).map((k) => ({ key: k, label: RESOURCE_LABELS[k], members: [k] })), { key: "OTROS", label: "Otros recursos", members: sorted.slice(4) }];
  }, [data]);

  const rows = useMemo(
    () =>
      (data?.months ?? []).map((m) => {
        const row = { month: m.month, demand: tn(m.demand), balance: tn(m.balance), reservesLeft: tn(m.reservesLeft), uncovered: tn(m.uncovered) };
        for (const r of resources) row[r.key] = tn(r.members.reduce((a, k) => a + (m.supplyByResource[k] ?? 0), 0));
        return row;
      }),
    [data, resources],
  );

  if (!data) return <p style={{ color: "var(--text-muted)" }}>{error ?? "Cargando…"}</p>;

  const maxGrowth = Math.max(1, ...data.paddocks.flatMap((p) => p.monthly.map((x) => x.growth)));
  const t = data.totals;
  const tnFmt = (v) => `${Number(v).toLocaleString("es-AR", { maximumFractionDigits: 1 })} tn`;
  const ownCurves = curves.filter((c) => !c.isReference);
  const monthKeys = data.months.map((m) => m.month);

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: "1rem", marginBottom: "1.25rem" }}>
        <div>
          <h1 style={{ fontSize: "1.5rem", fontWeight: 700 }}>Cadena forrajera</h1>
          <p style={{ color: "var(--text-muted)", fontSize: "0.9rem" }}>Oferta de forraje, reservas y demanda del rodeo de {activeFarm?.name}, mes a mes</p>
        </div>
        <div style={{ display: "flex", gap: "0.5rem", alignItems: "center", flexWrap: "wrap" }}>
          <label className="field-hint" htmlFor="sc">
            Demanda según
          </label>
          <select id="sc" value={scenarioId} onChange={(e) => setScenarioId(e.target.value)}>
            <option value="">{scenarios.find((s) => s.is_default)?.name ?? "Escenario de referencia"} (principal)</option>
            {scenarios
              .filter((s) => !s.is_default)
              .map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
          </select>
          <div className="chip-group">
            {[12, 18, 24].map((n) => (
              <button key={n} type="button" className="chip" aria-pressed={months === n} onClick={() => setMonths(n)}>
                {n} meses
              </button>
            ))}
          </div>
        </div>
      </div>

      <Notice type="success" onClose={() => setMessage(null)}>
        {message}
      </Notice>
      <Notice type="error" onClose={() => setError(null)}>
        {error}
      </Notice>
      {data.excluded.length > 0 && (
        <Notice type="warning">
          {data.excluded.length === 1 ? "El potrero" : "Los potreros"} {data.excluded.map((p) => p.name).join(", ")} no {data.excluded.length === 1 ? "tiene" : "tienen"} recurso forrajero
          y no {data.excluded.length === 1 ? "suma" : "suman"} oferta. Cargalo en <Link to="/potreros">Potreros</Link> («Editar datos»).
        </Notice>
      )}

      <div className="stat-grid" style={{ marginBottom: "1rem" }}>
        <StatTile label="Oferta de forraje" value={tnFmt(tn(t.supply))} sub={`Estimada · ${months} meses`} />
        <StatTile label="Demanda del rodeo" value={tnFmt(tn(t.demand))} sub={`${data.intakeKgMsPerEvDay} kg MS por EV y día`} />
        <StatTile label="Reservas hoy" value={tnFmt(tn(data.reserves.totalDmKg))} sub="Real · galpón, en MS" />
        <StatTile label="Meses con déficit" value={t.deficitMonths} sub={t.deficitMonths ? "La oferta no alcanza" : "La oferta cubre todos los meses"} />
        <StatTile label="Déficit sin cubrir" value={tnFmt(tn(t.uncovered))} sub="Después de usar las reservas" />
      </div>

      <ChartCard
        title="Oferta y demanda de forraje por mes"
        subtitle="Toneladas de materia seca. Barras: oferta estimada por recurso. Línea: demanda del rodeo proyectado."
        caption="Oferta = tasa de crecimiento × días × superficie × eficiencia de cosecha de cada potrero. Las curvas son orientativas: ajustalas a tu campo."
        table={{
          columns: ["Mes", ...resources.map((r) => r.label), "Oferta", "Demanda", "Balance"],
          rows: data.months.map((m, i) => [monthLabel(m.month), ...resources.map((r) => fmtTn(rows[i][r.key] * 1000)), fmtTn(m.supply), fmtTn(m.demand), fmtTn(m.balance)]),
        }}
      >
        <ChartLegend items={[...resources.map((r, i) => ({ label: r.label, color: SERIES[i] })), { label: "Demanda", color: DEMAND_COLOR, line: true }]} />
        <ResponsiveContainer width="100%" height={300}>
          <ComposedChart data={rows} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke={GRID} />
            <XAxis dataKey="month" tickFormatter={monthLabel} tick={{ fill: AXIS_TEXT, fontSize: 12 }} axisLine={{ stroke: GRID }} tickLine={false} />
            <YAxis tick={{ fill: AXIS_TEXT, fontSize: 12 }} axisLine={false} tickLine={false} width={48} />
            <Tooltip content={<ChartTooltip formatLabel={monthLabel} formatValue={tnFmt} />} cursor={{ fill: "rgba(19,33,22,0.04)" }} />
            {resources.map((r, i) => (
              <Bar key={r.key} dataKey={r.key} name={r.label} stackId="supply" fill={SERIES[i]} stroke={SURFACE} strokeWidth={1.5} maxBarSize={28} radius={i === resources.length - 1 ? [4, 4, 0, 0] : 0} isAnimationActive={false} />
            ))}
            <Line type="linear" dataKey="demand" name="Demanda" stroke={DEMAND_COLOR} strokeWidth={2} dot={{ r: 3, fill: DEMAND_COLOR, stroke: SURFACE, strokeWidth: 2 }} isAnimationActive={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </ChartCard>

      <ChartCard
        title="Balance mensual y reservas"
        subtitle="Toneladas de MS. Barras: oferta menos demanda. Línea: reservas que quedan después de cubrir los déficits."
        caption="Los excedentes de un mes no se trasladan al siguiente: si sobra forraje, conviene reservarlo (rollos, silo) y cargarlo como reserva planificada."
        table={{
          columns: ["Mes", "Balance", "Reservas usadas", "Reservas restantes", "Sin cubrir"],
          rows: data.months.map((m) => [monthLabel(m.month), fmtTn(m.balance), fmtTn(m.reservesUsed), fmtTn(m.reservesLeft), fmtTn(m.uncovered)]),
        }}
      >
        <ChartLegend
          items={[
            { label: "Sobra forraje", color: SURPLUS },
            { label: "Falta forraje", color: DEFICIT },
            { label: "Reservas disponibles", color: RESERVE_COLOR, line: true },
          ]}
        />
        <ResponsiveContainer width="100%" height={260}>
          <ComposedChart data={rows} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke={GRID} />
            <XAxis dataKey="month" tickFormatter={monthLabel} tick={{ fill: AXIS_TEXT, fontSize: 12 }} axisLine={{ stroke: GRID }} tickLine={false} />
            <YAxis tick={{ fill: AXIS_TEXT, fontSize: 12 }} axisLine={false} tickLine={false} width={48} />
            <Tooltip content={<ChartTooltip formatLabel={monthLabel} formatValue={tnFmt} />} cursor={{ fill: "rgba(19,33,22,0.04)" }} />
            <ReferenceLine y={0} stroke="#c2c2c2" />
            <Bar dataKey="balance" name="Balance" maxBarSize={28} isAnimationActive={false}>
              {rows.map((r) => (
                <Cell key={r.month} fill={r.balance >= 0 ? SURPLUS : DEFICIT} />
              ))}
            </Bar>
            <Line type="stepAfter" dataKey="reservesLeft" name="Reservas disponibles" stroke={RESERVE_COLOR} strokeWidth={2} dot={false} isAnimationActive={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </ChartCard>

      <section className="card">
        <h3 style={{ fontSize: "1.05rem", fontWeight: 700 }}>Calendario de crecimiento por potrero</h3>
        <p className="field-hint" style={{ marginBottom: "0.75rem" }}>
          kg de MS por hectárea y por día según la curva de cada potrero. Más oscuro, más crecimiento.
        </p>
        {data.paddocks.length === 0 ? (
          <p style={{ color: "var(--text-muted)" }}>No hay potreros con recurso forrajero.</p>
        ) : (
          <div className="table-responsive">
            <table className="heat-table">
              <thead>
                <tr>
                  <th>Potrero</th>
                  <th>Curva</th>
                  {data.months.map((m) => (
                    <th key={m.month}>{monthLabel(m.month)}</th>
                  ))}
                  <th style={{ textAlign: "right" }}>tn MS</th>
                </tr>
              </thead>
              <tbody>
                {data.paddocks.map((p) => (
                  <tr key={p.id}>
                    <td>
                      <strong>{p.name}</strong>
                      <div className="field-hint">
                        {p.surfaceHa.toLocaleString("es-AR")} ha · {p.efficiency} % efic.
                      </div>
                    </td>
                    <td>
                      {canWrite ? (
                        <select
                          value={p.curveAssigned ? p.curveId : ""}
                          aria-label={`Curva de ${p.name}`}
                          onChange={async (e) => {
                            try {
                              await updatePaddock(p.id, { forageCurveId: e.target.value ? Number(e.target.value) : null });
                              load();
                            } catch (err) {
                              setError(err.message);
                            }
                          }}
                        >
                          <option value="">Referencia según el recurso{p.curveAssigned ? "" : ` (${p.curve.name})`}</option>
                          {curves.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}
                              {c.isReference ? "" : " (propia)"}
                            </option>
                          ))}
                        </select>
                      ) : (
                        p.curve.name
                      )}
                    </td>
                    {p.monthly.map((x) => {
                      const bg = heat(x.growth, maxGrowth);
                      const dark = HEAT.indexOf(bg) >= 4;
                      return (
                        <td key={x.month} className="heat-cell" style={{ background: bg, color: dark ? "#fff" : "var(--text-main)" }} title={`${p.name}, ${monthLabel(x.month)}: ${x.growth} kg MS/ha/día · ${fmtTn(x.dmKg)} tn MS`}>
                          {x.growth}
                        </td>
                      );
                    })}
                    <td style={{ textAlign: "right", fontWeight: 600 }}>{fmtTn(p.monthly.reduce((a, x) => a + x.dmKg, 0), 0)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <div className="form-grid" style={{ alignItems: "start" }}>
        <section className="card">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.5rem", marginBottom: "0.75rem" }}>
            <h3 style={{ fontSize: "1.05rem", fontWeight: 700 }}>Reservas</h3>
            {canWrite && (
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setModal({ type: "reserve" })}>
                <Plus size={13} /> Planificar reserva
              </button>
            )}
          </div>
          <div className="panel-subtitle">En el galpón hoy</div>
          {data.reserves.items.length === 0 ? (
            <p className="field-hint">No hay alimento con % de materia seca cargado en «Galpón e Insumos».</p>
          ) : (
            <ul className="plain-list" style={{ marginBottom: "0.75rem" }}>
              {data.reserves.items.map((r) => (
                <li key={r.id}>
                  <span>{r.name}</span>
                  <strong>{fmtTn(r.dmKg)} tn MS</strong>
                </li>
              ))}
            </ul>
          )}
          {data.reserves.skipped.length > 0 && (
            <p className="field-hint" style={{ marginBottom: "0.75rem" }}>
              <TriangleAlert size={12} style={{ verticalAlign: "-1px" }} /> Sin % MS o medidos en unidades (no suman): {data.reserves.skipped.join(", ")}.
            </p>
          )}
          <div className="panel-subtitle">Planificadas</div>
          {data.plannedReserves.length === 0 ? (
            <p className="field-hint">Cargá los silos, rollos o grano que vas a hacer y el mes en que estarán disponibles.</p>
          ) : (
            <ul className="plain-list">
              {data.plannedReserves.map((r) => (
                <li key={r.id}>
                  <span>
                    {r.name}
                    <span className="field-hint">
                      {" "}
                      · {RESERVE_TYPES[r.reserve_type]} · desde {monthLabel(r.available_month)}
                      {r.plot_name ? ` · ${r.plot_name}` : ""}
                    </span>
                  </span>
                  <span style={{ display: "flex", gap: "0.5rem", alignItems: "center" }}>
                    <strong>{fmtTn(r.dm_kg)} tn</strong>
                    {canWrite && (
                      <button
                        type="button"
                        className="icon-button"
                        aria-label={`Quitar ${r.name}`}
                        onClick={async () => {
                          if (!window.confirm(`¿Quitar la reserva «${r.name}»?`)) return;
                          try {
                            await deleteReservePlan(r.id);
                            load();
                          } catch (err) {
                            setError(err.message);
                          }
                        }}
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="card">
          <h3 style={{ fontSize: "1.05rem", fontWeight: 700, marginBottom: "0.25rem" }}>Curvas de crecimiento</h3>
          <p className="field-hint" style={{ marginBottom: "0.75rem" }}>
            Las de referencia son valores orientativos para la región pampeana. Copiá una y ajustala con tus mediciones.
          </p>
          <ul className="plain-list">
            {curves.map((c) => (
              <li key={c.id}>
                <span>
                  {c.name}
                  <span className="field-hint"> · {c.isReference ? "referencia" : "propia"}</span>
                  <span className="sparkbars" aria-hidden="true">
                    {c.monthly_growth.map((v, i) => (
                      <span key={i} style={{ height: `${Math.max(2, (v / maxGrowthOf(curves)) * 18)}px` }} />
                    ))}
                  </span>
                </span>
                {canWrite && (
                  <span style={{ display: "flex", gap: "0.35rem" }}>
                    {c.isReference ? (
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => setModal({ type: "curve", base: c })}>
                        <Copy size={13} /> Copiar
                      </button>
                    ) : (
                      <>
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setModal({ type: "curve", curve: c })}>
                          <Pencil size={13} />
                        </button>
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
                          aria-label={`Eliminar ${c.name}`}
                          onClick={async () => {
                            if (!window.confirm(`¿Eliminar la curva «${c.name}»? Los potreros que la usan vuelven a la de referencia.`)) return;
                            try {
                              await deleteCurve(c.id, farmId);
                              load();
                            } catch (err) {
                              setError(err.message);
                            }
                          }}
                        >
                          <Trash2 size={13} />
                        </button>
                      </>
                    )}
                  </span>
                )}
              </li>
            ))}
          </ul>
          {canWrite && ownCurves.length === 0 && (
            <button type="button" className="btn btn-secondary btn-sm" style={{ marginTop: "0.75rem" }} onClick={() => setModal({ type: "curve" })}>
              <Plus size={13} /> Nueva curva
            </button>
          )}
        </section>
      </div>

      {modal?.type === "curve" && (
        <CurveModal
          farmId={farmId}
          curve={modal.curve}
          base={modal.base}
          onClose={() => setModal(null)}
          onSaved={() => {
            setMessage("Curva guardada.");
            load();
          }}
        />
      )}
      {modal?.type === "reserve" && (
        <ReserveModal
          farmId={farmId}
          plots={plots}
          months={monthKeys}
          onClose={() => setModal(null)}
          onSaved={() => {
            setMessage("Reserva planificada.");
            load();
          }}
        />
      )}
    </div>
  );
}

function maxGrowthOf(curves) {
  return Math.max(1, ...curves.flatMap((c) => c.monthly_growth));
}
