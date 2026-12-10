import { useCallback, useEffect, useState } from "react";
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from "recharts";
import { Ban, Scale, TrendingUp } from "lucide-react";
import { useFarm } from "../context/FarmContext";
import {
  listProductionGroups,
  getProductionGroup,
  createGroupWeighing,
  voidGroupWeighing,
} from "../services/feeding.service";
import Modal from "../components/ui/Modal";
import Notice from "../components/ui/Notice";
import ChartCard from "../components/ui/ChartCard";
import { PURPOSE_LABELS } from "../constants/eventTypes";
import { SINGLE, GRID, AXIS_TEXT, SURFACE } from "../constants/chartColors";
import { localDateTimeValue } from "../utils/format";

const num = (n, d = 0) => (n === null || n === undefined ? "—" : Number(n).toLocaleString("es-AR", { maximumFractionDigits: d, minimumFractionDigits: 0 }));
const usd = (n) => (n === null || n === undefined ? "—" : `USD ${Number(n).toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
const day = (d) => new Date(d).toLocaleDateString("es-AR", { day: "2-digit", month: "2-digit", year: "2-digit" });

function Metric({ label, value, sub }) {
  return (
    <div>
      <div className="stat-label" style={{ fontSize: "0.75rem", color: "var(--text-muted)", fontWeight: 600 }}>
        {label}
      </div>
      <div style={{ fontSize: "1.1rem", fontWeight: 700 }}>{value}</div>
      {sub && <div className="field-hint">{sub}</div>}
    </div>
  );
}

function GroupDetail({ groupId, canWrite, onClose, onChanged }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [warning, setWarning] = useState(null);
  const [form, setForm] = useState({ weighedAt: localDateTimeValue(), headsWeighed: "", avgWeightKg: "", notes: "" });
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      setData(await getProductionGroup(groupId));
    } catch (err) {
      setError(err.message);
    }
  }, [groupId]);

  useEffect(() => {
    load();
  }, [load]);

  const submit = async (confirmImplausible = false) => {
    setSaving(true);
    setError(null);
    try {
      await createGroupWeighing(groupId, {
        weighedAt: new Date(form.weighedAt).toISOString(),
        headsWeighed: Number(form.headsWeighed),
        avgWeightKg: Number(form.avgWeightKg),
        notes: form.notes.trim() || null,
        confirmImplausible,
      });
      setWarning(null);
      setForm({ weighedAt: localDateTimeValue(), headsWeighed: "", avgWeightKg: "", notes: "" });
      await load();
      onChanged();
    } catch (err) {
      if (err.code === "IMPLAUSIBLE_WEIGHING") setWarning(err.message);
      else setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleVoid = async (w) => {
    const reason = window.prompt(`Motivo para anular la pesada de ${w.avg_weight_kg} kg promedio:`);
    if (!reason || reason.trim().length < 3) return;
    try {
      await voidGroupWeighing(w.id, reason.trim());
      await load();
      onChanged();
    } catch (err) {
      setError(err.message);
    }
  };

  const m = data?.metrics;
  const series = (data?.weighings ?? []).filter((w) => !w.is_voided).map((w) => ({ date: w.weighed_at, avg: Number(w.avg_weight_kg) }));

  return (
    <Modal title={data ? `Seguimiento · ${data.name}` : "Seguimiento del lote"} icon={TrendingUp} onClose={onClose} wide>
      <Notice type="error" onClose={() => setError(null)}>
        {error}
      </Notice>
      {!data ? (
        <p style={{ color: "var(--text-muted)" }}>Cargando…</p>
      ) : (
        <>
          <div className="form-grid" style={{ rowGap: "0.85rem", marginBottom: "1rem" }}>
            <Metric label="Cabezas" value={num(m.heads)} sub={data.stock.map((s) => `${s.categoryName}: ${s.heads}`).join(" · ")} />
            <Metric
              label="Ganancia diaria"
              value={m.gdpvKg === null ? "—" : `${num(m.gdpvKg, 3)} kg/día`}
              sub={m.daysBetweenWeighings ? `${num(m.gainPerHeadKg, 1)} kg en ${m.daysBetweenWeighings} días` : "Requiere dos pesadas"}
            />
            <Metric
              label="Conversión"
              value={m.conversion === null ? "—" : `${num(m.conversion, 2)} : 1`}
              sub={
                m.feedWindow
                  ? `kg MS por kg producido, ${m.feedWindow.days} días desde la pesada del ${day(m.feedWindow.from)}`
                  : m.daysOnFeed !== null
                    ? "Falta una pesada posterior al inicio de la ración"
                    : "Requiere alimento registrado y dos pesadas"
              }
            />
            <Metric label="Costo por kg producido" value={usd(m.costPerKgProducedUsd)} sub="Solo alimento" />
          </div>

          <ChartCard
            title="Evolución del peso promedio"
            subtitle="Kg por cabeza en cada pesada del lote"
            table={{ columns: ["Fecha", "Peso promedio (kg)"], rows: series.map((s) => [day(s.date), num(s.avg, 1)]) }}
          >
            {series.length < 2 ? (
              <p className="field-hint">Con dos pesadas o más se dibuja la evolución.</p>
            ) : (
              <ResponsiveContainer width="100%" height={220}>
                <LineChart data={series} margin={{ top: 12, right: 24, left: 0, bottom: 0 }}>
                  <CartesianGrid vertical={false} stroke={GRID} />
                  <XAxis dataKey="date" tickFormatter={day} tick={{ fill: AXIS_TEXT, fontSize: 12 }} axisLine={{ stroke: GRID }} tickLine={false} />
                  <YAxis domain={["auto", "auto"]} tick={{ fill: AXIS_TEXT, fontSize: 12 }} axisLine={false} tickLine={false} width={44} />
                  <Tooltip
                    content={({ active, payload }) =>
                      active && payload?.length ? (
                        <div className="chart-tooltip">
                          <strong>{day(payload[0].payload.date)}</strong>
                          <div>{num(payload[0].value, 1)} kg promedio</div>
                        </div>
                      ) : null
                    }
                  />
                  <Line
                    type="linear"
                    dataKey="avg"
                    stroke={SINGLE}
                    strokeWidth={2}
                    dot={{ r: 4, fill: SINGLE, stroke: SURFACE, strokeWidth: 2 }}
                    activeDot={{ r: 5, stroke: SURFACE, strokeWidth: 2 }}
                    isAnimationActive={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            )}
          </ChartCard>

          {canWrite && (
            <section className="card">
              <h3 style={{ fontSize: "1rem", fontWeight: 700, marginBottom: "0.75rem" }}>Registrar pesada del lote</h3>
              {warning && (
                <Notice type="warning">
                  <div>{warning}</div>
                  <div style={{ display: "flex", gap: "0.5rem", marginTop: "0.5rem" }}>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => setWarning(null)}>
                      Revisar datos
                    </button>
                    <button type="button" className="btn btn-primary btn-sm" onClick={() => submit(true)}>
                      Registrar igual
                    </button>
                  </div>
                </Notice>
              )}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  submit(false);
                }}
              >
                <div className="form-grid">
                  <div className="form-field">
                    <label>Fecha y hora *</label>
                    <input type="datetime-local" required max={localDateTimeValue()} value={form.weighedAt} onChange={(e) => setForm({ ...form, weighedAt: e.target.value })} />
                  </div>
                  <div className="form-field">
                    <label>Cabezas pesadas *</label>
                    <input type="number" required min="1" step="1" value={form.headsWeighed} placeholder={String(m.heads || "")} onChange={(e) => setForm({ ...form, headsWeighed: e.target.value })} />
                  </div>
                  <div className="form-field">
                    <label>Peso promedio (kg) *</label>
                    <input type="number" required min="15" max="1500" step="0.1" value={form.avgWeightKg} onChange={(e) => setForm({ ...form, avgWeightKg: e.target.value })} />
                  </div>
                  <div className="form-field">
                    <label>Observaciones</label>
                    <input value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
                  </div>
                </div>
                <div className="form-actions">
                  <button type="submit" className="btn btn-primary" disabled={saving}>
                    <Scale size={15} /> {saving ? "Guardando…" : "Registrar pesada"}
                  </button>
                </div>
              </form>
            </section>
          )}

          {data.weighings.length > 0 && (
            <section className="card">
              <h3 style={{ fontSize: "1rem", fontWeight: 700, marginBottom: "0.75rem" }}>Pesadas</h3>
              <div className="table-responsive">
                <table>
                  <thead>
                    <tr>
                      <th>Fecha</th>
                      <th style={{ textAlign: "right" }}>Cabezas</th>
                      <th style={{ textAlign: "right" }}>Peso promedio</th>
                      <th>Registró</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {[...data.weighings].reverse().map((w) => (
                      <tr key={w.id} className={w.is_voided ? "row-muted" : ""}>
                        <td>{new Date(w.weighed_at).toLocaleString("es-AR", { dateStyle: "short", timeStyle: "short" })}</td>
                        <td style={{ textAlign: "right" }}>{num(w.heads_weighed)}</td>
                        <td style={{ textAlign: "right" }}>{num(w.avg_weight_kg, 1)} kg</td>
                        <td>{w.created_by_name ?? "—"}</td>
                        <td style={{ textAlign: "right", textDecoration: "none" }}>
                          {w.is_voided ? (
                            <span className="badge badge-red" title={w.voided_reason}>Anulada</span>
                          ) : (
                            canWrite && (
                              <button type="button" className="btn btn-danger btn-sm" onClick={() => handleVoid(w)} title="Anular pesada">
                                <Ban size={13} />
                              </button>
                            )
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {data.deliveries.length > 0 && (
            <section className="card">
              <h3 style={{ fontSize: "1rem", fontWeight: 700, marginBottom: "0.75rem" }}>Alimento recibido</h3>
              <div className="table-responsive">
                <table>
                  <thead>
                    <tr>
                      <th>Fecha</th>
                      <th>Dieta</th>
                      <th style={{ textAlign: "right" }}>Kg tal cual</th>
                      <th style={{ textAlign: "right" }}>Kg MS</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.deliveries.map((d) => (
                      <tr key={`${d.feed_load_id}-${d.group_id}`}>
                        <td>{new Date(d.loaded_at).toLocaleDateString("es-AR")}</td>
                        <td>{d.diet_name}</td>
                        <td style={{ textAlign: "right" }}>{num(d.kg)}</td>
                        <td style={{ textAlign: "right" }}>
                          {d.dry_matter_percent === null ? "—" : num((Number(d.kg) * Number(d.dry_matter_percent)) / 100)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </>
      )}
    </Modal>
  );
}

export default function Production() {
  const { activeFarm, canWrite } = useFarm();
  const farmId = activeFarm?.id;
  const [groups, setGroups] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [selected, setSelected] = useState(null);

  const load = useCallback(async () => {
    if (!farmId) return;
    try {
      setGroups((await listProductionGroups(farmId)) || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [farmId]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div>
      <div style={{ marginBottom: "1.25rem" }}>
        <h1 style={{ fontSize: "1.5rem", fontWeight: 700 }}>Recría y feedlot</h1>
        <p style={{ color: "var(--text-muted)", fontSize: "0.9rem" }}>
          Ganancia de peso, consumo, conversión y costo de alimentación por lote en {activeFarm?.name}
        </p>
      </div>

      <Notice type="error" onClose={() => setError(null)}>
        {error}
      </Notice>

      {!loading && groups.length === 0 && (
        <div className="card" style={{ color: "var(--text-muted)" }}>
          No hay lotes de recría, engorde o feedlot. Creá uno en «Rodeo y lotes» con ese destino, o repartile alimento
          desde «Alimentación».
        </div>
      )}

      <div className="group-grid">
        {groups.map((g) => {
          const m = g.metrics;
          return (
            <button
              key={g.id}
              type="button"
              className="group-card"
              onClick={() => setSelected(g.id)}
              style={{ textAlign: "left", cursor: "pointer", font: "inherit", color: "inherit" }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", gap: "0.5rem" }}>
                <div>
                  <div style={{ fontWeight: 700 }}>{g.name}</div>
                  <div className="field-hint">
                    {g.paddock_name ?? "Sin potrero"}
                    {m.daysOnFeed !== null && (m.daysOnFeed === 0 ? " · ración desde hoy" : ` · ${m.daysOnFeed} ${m.daysOnFeed === 1 ? "día" : "días"} con ración`)}
                  </div>
                </div>
                <span className="badge badge-green" style={{ alignSelf: "flex-start" }}>
                  {PURPOSE_LABELS[g.purpose]}
                </span>
              </div>
              <div className="form-grid" style={{ rowGap: "0.6rem", gridTemplateColumns: "repeat(2, minmax(0, 1fr))" }}>
                <Metric label="Cabezas" value={num(m.heads)} />
                <Metric label="Último peso" value={m.lastWeighing ? `${num(m.lastWeighing.avgKg, 1)} kg` : "—"} sub={m.lastWeighing ? day(m.lastWeighing.date) : "Sin pesadas"} />
                <Metric label="Ganancia diaria" value={m.gdpvKg === null ? "—" : `${num(m.gdpvKg, 3)} kg`} />
                <Metric
                  label="Consumo MS (7 días)"
                  value={m.last7Days.msPerHeadDayKg === null ? "—" : `${num(m.last7Days.msPerHeadDayKg, 2)} kg/cab/día`}
                  sub={m.last7Days.msPercentOfLiveWeight !== null ? `${num(m.last7Days.msPercentOfLiveWeight, 2)} % del peso vivo` : undefined}
                />
                <Metric label="Conversión" value={m.conversion === null ? "—" : `${num(m.conversion, 2)} : 1`} />
                <Metric label="Costo / kg producido" value={usd(m.costPerKgProducedUsd)} />
              </div>
              <span className="field-hint">Tocá para ver la evolución y registrar pesadas.</span>
            </button>
          );
        })}
      </div>

      {selected && (
        <GroupDetail groupId={selected} canWrite={canWrite} onClose={() => setSelected(null)} onChanged={load} />
      )}
    </div>
  );
}
