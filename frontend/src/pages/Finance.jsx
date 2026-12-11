import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { BarChart, Bar, ComposedChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, ReferenceLine } from "recharts";
import { ArrowDownCircle, ArrowUpCircle, Ban, Beef, Check, Contact, DollarSign, PackagePlus, Pencil, Plus, Scale, Trash2, TriangleAlert } from "lucide-react";
import { useFarm } from "../context/FarmContext";
import {
  getCategories,
  listTransactions,
  payTransaction,
  voidTransaction,
  listCounterparties,
  deleteCounterparty,
  getExchangeRates,
  saveExchangeRate,
  getResults,
  getValuations,
  saveValuations,
} from "../services/finance.service";
import { getGrossMargins } from "../services/agriculture.service";
import Modal from "../components/ui/Modal";
import Notice from "../components/ui/Notice";
import ChartCard from "../components/ui/ChartCard";
import { StatTile, ChartTooltip, ChartLegend } from "../components/ui/ChartParts";
import TransactionModal from "../components/finance/TransactionModal";
import LivestockTradeModal from "../components/finance/LivestockTradeModal";
import SupplyPurchaseModal from "../components/finance/SupplyPurchaseModal";
import CounterpartyModal from "../components/finance/CounterpartyModal";
import { monthLabel } from "../constants/charts";
import { SERIES, SINGLE, GRID, AXIS_TEXT, SURFACE } from "../constants/chartColors";
import { CROP_LABELS, CAMPAIGN_STATUS } from "../constants/agriculture";
import { usd, money, signedUsd } from "../utils/money";
import { localDateValue } from "../utils/format";

const TABS = [
  ["movimientos", "Movimientos"],
  ["contactos", "Proveedores y clientes"],
  ["resultado", "Resultado"],
];
const ACTIVITY = { GANADERIA: "Ganadería", AGRICULTURA: "Agricultura", GENERAL: "General" };
const INCOME_COLOR = SERIES[0];
const EXPENSE_COLOR = SERIES[1];
const CUMULATIVE_COLOR = "#132116";
const d = (v) => (v ? new Date(`${String(v).slice(0, 10)}T12:00:00`).toLocaleDateString("es-AR", { day: "2-digit", month: "2-digit", year: "2-digit" }) : "—");

function periodOf(key, today = new Date()) {
  const y = today.getFullYear();
  const m = today.getMonth();
  const iso = (dt) => dt.toISOString().slice(0, 10);
  const end = iso(new Date(Date.UTC(y, m, today.getDate())));
  if (key === "mes") return { from: iso(new Date(Date.UTC(y, m, 1))), to: end };
  if (key === "3m") return { from: iso(new Date(Date.UTC(y, m - 2, 1))), to: end };
  if (key === "anio") return { from: `${y}-01-01`, to: `${y}-12-31` };
  const start = m >= 6 ? y : y - 1; // campaña julio a junio
  return { from: `${start}-07-01`, to: `${start + 1}-06-30` };
}
const PERIODS = [
  ["campania", "Campaña (jul-jun)"],
  ["anio", "Año"],
  ["3m", "Últimos 3 meses"],
  ["mes", "Este mes"],
];

function RateWidget({ farmId, canWrite }) {
  const [rate, setRate] = useState(null);
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState("");
  const load = useCallback(() => {
    getExchangeRates(farmId)
      .then((r) => setRate(r.current))
      .catch(() => setRate(null));
  }, [farmId]);
  useEffect(() => {
    load();
  }, [load]);
  if (editing) {
    return (
      <form
        style={{ display: "flex", gap: "0.4rem", alignItems: "center" }}
        onSubmit={async (e) => {
          e.preventDefault();
          await saveExchangeRate(farmId, localDateValue(), Number(value));
          setEditing(false);
          load();
        }}
      >
        <span className="field-hint">Dólar de hoy $</span>
        <input type="number" min="0.01" step="0.01" required autoFocus value={value} onChange={(e) => setValue(e.target.value)} style={{ width: 110 }} aria-label="Pesos por dólar" />
        <button type="submit" className="btn btn-primary btn-sm">
          Guardar
        </button>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setEditing(false)}>
          ✕
        </button>
      </form>
    );
  }
  return (
    <span className="rate-chip">
      <DollarSign size={14} /> {rate ? `$ ${rate.arsPerUsd.toLocaleString("es-AR")} por USD (${d(rate.rateDate)})` : "Sin tipo de cambio cargado"}
      {canWrite && (
        <button type="button" className="link-button" onClick={() => (setValue(rate ? String(rate.arsPerUsd) : ""), setEditing(true))}>
          {rate ? "actualizar" : "cargar"}
        </button>
      )}
    </span>
  );
}

// ---------------------------------------------------------------------------
function Movements({ farmId, canWrite, counterparties, reloadKey, onChanged, filterCp, setFilterCp }) {
  const [period, setPeriod] = useState("campania");
  const [filters, setFilters] = useState({ direction: "", activity: "", status: "" });
  const [rows, setRows] = useState([]);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    try {
      const p = periodOf(period);
      setRows((await listTransactions(farmId, { ...p, ...filters, counterpartyId: filterCp })) || []);
    } catch (err) {
      setError(err.message);
    }
  }, [farmId, period, filters, filterCp]);

  useEffect(() => {
    load();
  }, [load, reloadKey]);

  const totals = rows.reduce((a, r) => ({ ...a, [r.direction]: (a[r.direction] ?? 0) + Number(r.amount_usd) }), {});
  const cp = counterparties.find((c) => String(c.id) === String(filterCp));

  return (
    <section className="card">
      <div style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem", alignItems: "center", marginBottom: "0.75rem" }}>
        <div className="chip-group">
          {PERIODS.map(([k, l]) => (
            <button key={k} type="button" className="chip" aria-pressed={period === k} onClick={() => setPeriod(k)}>
              {l}
            </button>
          ))}
        </div>
        <select value={filters.direction} onChange={(e) => setFilters({ ...filters, direction: e.target.value })} aria-label="Tipo">
          <option value="">Ingresos y egresos</option>
          <option value="INGRESO">Solo ingresos</option>
          <option value="EGRESO">Solo egresos</option>
        </select>
        <select value={filters.activity} onChange={(e) => setFilters({ ...filters, activity: e.target.value })} aria-label="Actividad">
          <option value="">Todas las actividades</option>
          {Object.entries(ACTIVITY).map(([k, l]) => (
            <option key={k} value={k}>
              {l}
            </option>
          ))}
        </select>
        <select value={filters.status} onChange={(e) => setFilters({ ...filters, status: e.target.value })} aria-label="Estado">
          <option value="">Pagados y pendientes</option>
          <option value="PENDIENTE">Solo pendientes</option>
        </select>
        {cp && (
          <span className="badge badge-green">
            {cp.name}{" "}
            <button type="button" className="link-button" onClick={() => setFilterCp(null)} aria-label="Quitar filtro">
              ✕
            </button>
          </span>
        )}
      </div>
      <Notice type="error" onClose={() => setError(null)}>
        {error}
      </Notice>
      <p className="field-hint" style={{ marginBottom: "0.5rem" }}>
        {rows.length} movimientos · ingresos {usd(totals.INGRESO ?? 0)} · egresos {usd(totals.EGRESO ?? 0)}
      </p>
      {rows.length === 0 ? (
        <p style={{ color: "var(--text-muted)" }}>No hay movimientos en este período.</p>
      ) : (
        <div className="table-responsive">
          <table>
            <thead>
              <tr>
                <th>Fecha</th>
                <th>Concepto</th>
                <th>Contacto</th>
                <th>Actividad</th>
                <th style={{ textAlign: "right" }}>Importe</th>
                <th style={{ textAlign: "right" }}>USD</th>
                <th>Estado</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const overdue = r.status === "PENDIENTE" && r.due_date && r.due_date < localDateValue();
                return (
                  <tr key={r.id}>
                    <td>{d(r.tx_date)}</td>
                    <td>
                      <span style={{ display: "inline-flex", gap: "0.35rem", alignItems: "center" }}>
                        {r.direction === "INGRESO" ? <ArrowDownCircle size={14} color={INCOME_COLOR} aria-label="Ingreso" /> : <ArrowUpCircle size={14} color={EXPENSE_COLOR} aria-label="Egreso" />}
                        <strong>{r.category_label}</strong>
                      </span>
                      <div className="field-hint">
                        {[r.description, r.event_heads ? `${r.event_heads} cab.` : null, r.campaign_label, r.document_number].filter(Boolean).join(" · ")}
                      </div>
                    </td>
                    <td>{r.counterparty_name ?? "—"}</td>
                    <td>{ACTIVITY[r.activity]}</td>
                    <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>{money(r.currency, r.amount)}</td>
                    <td style={{ textAlign: "right", whiteSpace: "nowrap", fontWeight: 600 }}>{usd(r.amount_usd)}</td>
                    <td>
                      {r.status === "PAGADO" ? (
                        <span className="field-hint">{r.direction === "INGRESO" ? "Cobrado" : "Pagado"}</span>
                      ) : (
                        <span className={`badge ${overdue ? "badge-red" : "badge-amber"}`}>
                          {r.direction === "INGRESO" ? "A cobrar" : "A pagar"}
                          {r.due_date ? ` · vence ${d(r.due_date)}` : ""}
                        </span>
                      )}
                    </td>
                    <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                      {canWrite && r.status === "PENDIENTE" && (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          title={r.direction === "INGRESO" ? "Marcar cobrado" : "Marcar pagado"}
                          onClick={async () => {
                            try {
                              await payTransaction(r.id, localDateValue());
                              onChanged();
                            } catch (err) {
                              setError(err.message);
                            }
                          }}
                        >
                          <Check size={13} />
                        </button>
                      )}{" "}
                      {canWrite && (
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
                          title="Anular"
                          onClick={async () => {
                            const extra = r.event_id ? " También se anula el movimiento de hacienda." : r.stock_item_id ? " También sale del galpón lo que entró." : "";
                            const reason = window.prompt(`Motivo para anular «${r.category_label}» por ${money(r.currency, r.amount)}.${extra}`);
                            if (!reason || reason.trim().length < 3) return;
                            try {
                              await voidTransaction(r.id, reason.trim());
                              onChanged();
                            } catch (err) {
                              setError(err.message);
                            }
                          }}
                        >
                          <Ban size={13} />
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

// ---------------------------------------------------------------------------
function Contacts({ farmId, canWrite, counterparties, onChanged, onShowMovements }) {
  const [modal, setModal] = useState(null);
  const [error, setError] = useState(null);
  const owed = counterparties.reduce((a, c) => a + c.owed_usd, 0);
  const receivable = counterparties.reduce((a, c) => a + c.receivable_usd, 0);
  return (
    <section className="card">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "0.75rem", marginBottom: "0.75rem" }}>
        <p className="field-hint">
          Saldo pendiente: debés {usd(owed)} · te deben {usd(receivable)}
        </p>
        {canWrite && (
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setModal({})}>
            <Plus size={13} /> Nuevo contacto
          </button>
        )}
      </div>
      <Notice type="error" onClose={() => setError(null)}>
        {error}
      </Notice>
      {counterparties.length === 0 ? (
        <p style={{ color: "var(--text-muted)" }}>Todavía no hay proveedores ni clientes. Se pueden agregar también al cargar un movimiento.</p>
      ) : (
        <div className="table-responsive">
          <table>
            <thead>
              <tr>
                <th>Nombre</th>
                <th>Tipo</th>
                <th>Contacto</th>
                <th style={{ textAlign: "right" }}>Le debés</th>
                <th style={{ textAlign: "right" }}>Te debe</th>
                <th>Próximo vencimiento</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {counterparties.map((c) => (
                <tr key={c.id}>
                  <td>
                    <strong>{c.name}</strong>
                    {c.tax_id && <div className="field-hint">CUIT {c.tax_id}</div>}
                  </td>
                  <td>{{ PROVEEDOR: "Proveedor", CLIENTE: "Cliente", AMBOS: "Proveedor y cliente" }[c.kind]}</td>
                  <td className="field-hint">{[c.phone, c.email].filter(Boolean).join(" · ") || "—"}</td>
                  <td style={{ textAlign: "right" }}>{c.owed_usd ? usd(c.owed_usd) : "—"}</td>
                  <td style={{ textAlign: "right" }}>{c.receivable_usd ? usd(c.receivable_usd) : "—"}</td>
                  <td>{d(c.next_due)}</td>
                  <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => onShowMovements(c.id)} disabled={!c.movements}>
                      Movimientos
                    </button>{" "}
                    {canWrite && (
                      <>
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setModal({ counterparty: c })} aria-label={`Editar ${c.name}`}>
                          <Pencil size={13} />
                        </button>{" "}
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
                          aria-label={`Dar de baja ${c.name}`}
                          onClick={async () => {
                            if (!window.confirm(`¿Dar de baja a ${c.name}? Sus movimientos quedan registrados.`)) return;
                            try {
                              await deleteCounterparty(c.id, farmId);
                              onChanged();
                            } catch (err) {
                              setError(err.message);
                            }
                          }}
                        >
                          <Trash2 size={13} />
                        </button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {modal && <CounterpartyModal farmId={farmId} counterparty={modal.counterparty} onClose={() => setModal(null)} onSaved={onChanged} />}
    </section>
  );
}

// ---------------------------------------------------------------------------
function ValuationsModal({ farmId, onClose, onSaved }) {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => {
    getValuations(farmId)
      .then((v) => setRows(v.map((r) => ({ ...r, value: r.usdPerHead === null ? "" : String(r.usdPerHead) }))))
      .catch((err) => setError(err.message));
  }, [farmId]);
  const save = async () => {
    try {
      await saveValuations(
        farmId,
        rows.filter((r) => r.value !== "").map((r) => ({ categoryId: r.categoryId, usdPerHead: Number(r.value) })),
      );
      onSaved();
      onClose();
    } catch (err) {
      setError(err.message);
    }
  };
  return (
    <Modal title="Valor de la hacienda por categoría" icon={Scale} onClose={onClose} wide>
      <Notice type="error">{error}</Notice>
      <p className="field-hint" style={{ marginBottom: "0.75rem" }}>
        USD por cabeza, a precio de mercado. Se usa para valuar el stock al principio y al final del período (diferencia de inventario).
      </p>
      {!rows ? (
        <p className="field-hint">Cargando…</p>
      ) : (
        <div className="month-inputs" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(200px, 1fr))" }}>
          {rows.map((r, i) => (
            <label key={r.categoryId}>
              <span style={{ textTransform: "none" }}>{r.name}</span>
              <input type="number" min="0" step="1" value={r.value} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)))} />
            </label>
          ))}
        </div>
      )}
      <div className="form-actions">
        <button type="button" className="btn btn-secondary" onClick={onClose}>
          Cancelar
        </button>
        <button type="button" className="btn btn-primary" onClick={save} disabled={!rows}>
          Guardar valores
        </button>
      </div>
    </Modal>
  );
}

function Results({ farmId, canWrite, reloadKey }) {
  const [period, setPeriod] = useState("campania");
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [showValuations, setShowValuations] = useState(false);

  const load = useCallback(async () => {
    const p = periodOf(period);
    try {
      setData(await getResults(farmId, p.from, p.to));
    } catch (err) {
      setError(err.message);
    }
  }, [farmId, period]);

  useEffect(() => {
    load();
  }, [load, reloadKey]);

  const expenses = useMemo(() => (data?.byCategory ?? []).filter((c) => c.direction === "EGRESO").slice(0, 10), [data]);

  if (!data) return <p style={{ color: "var(--text-muted)" }}>{error ?? "Cargando…"}</p>;
  const lv = data.livestock;

  return (
    <>
      <div className="chip-group" style={{ marginBottom: "1rem" }}>
        {PERIODS.map(([k, l]) => (
          <button key={k} type="button" className="chip" aria-pressed={period === k} onClick={() => setPeriod(k)}>
            {l}
          </button>
        ))}
        <span className="field-hint" style={{ alignSelf: "center" }}>
          {d(data.period.from)} al {d(data.period.to)}
        </span>
      </div>
      <Notice type="error" onClose={() => setError(null)}>
        {error}
      </Notice>
      <div className="stat-grid" style={{ marginBottom: "1rem" }}>
        <StatTile label="Ingresos" value={usd(data.totals.incomeUsd)} sub="Registrados en el período" />
        <StatTile label="Egresos" value={usd(data.totals.expenseUsd)} sub="Registrados en el período" />
        <StatTile label="Resultado de caja" value={signedUsd(data.totals.netUsd)} sub="Ingresos − egresos" />
        <StatTile label="Margen ganadero" value={signedUsd(lv.marginUsd)} sub={lv.marginPerHaUsd !== null ? `${usd(lv.marginPerHaUsd)} por ha ganadera` : "Con diferencia de inventario"} />
        <StatTile label="A pagar" value={usd(data.pending.payableUsd)} sub={data.pending.payableOverdueUsd ? `${usd(data.pending.payableOverdueUsd)} vencido` : "Nada vencido"} />
        <StatTile label="A cobrar" value={usd(data.pending.receivableUsd)} sub={data.pending.receivableOverdueUsd ? `${usd(data.pending.receivableOverdueUsd)} vencido` : "Nada vencido"} />
      </div>

      <ChartCard
        title="Ingresos y egresos por mes"
        subtitle="USD. Barras: ingresos y egresos del mes. Línea: resultado acumulado del período."
        table={{
          columns: ["Mes", "Ingresos", "Egresos", "Resultado", "Acumulado"],
          rows: data.months.map((m) => [monthLabel(m.month), usd(m.incomeUsd), usd(m.expenseUsd), signedUsd(m.netUsd), signedUsd(m.cumulativeUsd)]),
        }}
      >
        <ChartLegend
          items={[
            { label: "Ingresos", color: INCOME_COLOR },
            { label: "Egresos", color: EXPENSE_COLOR },
            { label: "Resultado acumulado", color: CUMULATIVE_COLOR, line: true },
          ]}
        />
        <ResponsiveContainer width="100%" height={280}>
          <ComposedChart data={data.months} margin={{ top: 8, right: 8, left: 8, bottom: 0 }} barGap={2}>
            <CartesianGrid vertical={false} stroke={GRID} />
            <XAxis dataKey="month" tickFormatter={monthLabel} tick={{ fill: AXIS_TEXT, fontSize: 12 }} axisLine={{ stroke: GRID }} tickLine={false} />
            <YAxis tick={{ fill: AXIS_TEXT, fontSize: 12 }} axisLine={false} tickLine={false} width={64} tickFormatter={(v) => `${Math.round(v / 1000)}k`} />
            <Tooltip content={<ChartTooltip formatLabel={monthLabel} formatValue={(v) => usd(v)} />} cursor={{ fill: "rgba(19,33,22,0.04)" }} />
            <ReferenceLine y={0} stroke="#c2c2c2" />
            <Bar dataKey="incomeUsd" name="Ingresos" fill={INCOME_COLOR} maxBarSize={18} radius={[4, 4, 0, 0]} isAnimationActive={false} />
            <Bar dataKey="expenseUsd" name="Egresos" fill={EXPENSE_COLOR} maxBarSize={18} radius={[4, 4, 0, 0]} isAnimationActive={false} />
            <Line type="linear" dataKey="cumulativeUsd" name="Resultado acumulado" stroke={CUMULATIVE_COLOR} strokeWidth={2} dot={{ r: 3, fill: CUMULATIVE_COLOR, stroke: SURFACE, strokeWidth: 2 }} isAnimationActive={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </ChartCard>

      <div className="form-grid" style={{ alignItems: "start" }}>
        <section className="card">
          <div style={{ display: "flex", justifyContent: "space-between", gap: "0.5rem", alignItems: "flex-start" }}>
            <div>
              <h3 style={{ fontSize: "1.05rem", fontWeight: 700 }}>Margen ganadero</h3>
              <p className="field-hint">Ventas − compras − gastos de ganadería + diferencia de inventario</p>
            </div>
            {canWrite && (
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setShowValuations(true)}>
                <Scale size={13} /> Valores
              </button>
            )}
          </div>
          {lv.missingValuations.length > 0 && (
            <Notice type="warning">
              <TriangleAlert size={13} style={{ verticalAlign: "-2px" }} /> Falta el valor por cabeza de: {lv.missingValuations.join(", ")}. Sin eso la diferencia de inventario queda incompleta.
            </Notice>
          )}
          <table className="result-table">
            <tbody>
              <tr>
                <td>Ventas de hacienda</td>
                <td>{usd(lv.salesUsd)}</td>
              </tr>
              <tr>
                <td>Compras de hacienda</td>
                <td>− {usd(lv.purchasesUsd)}</td>
              </tr>
              <tr>
                <td>Gastos de ganadería</td>
                <td>− {usd(lv.expensesUsd)}</td>
              </tr>
              <tr>
                <td>
                  Diferencia de inventario
                  <div className="field-hint">
                    {usd(lv.inventoryStartUsd)} al inicio → {usd(lv.inventoryEndUsd)} al final
                  </div>
                </td>
                <td>{signedUsd(lv.inventoryChangeUsd)}</td>
              </tr>
              <tr className="result-total">
                <td>Margen bruto ganadero</td>
                <td>{signedUsd(lv.marginUsd)}</td>
              </tr>
            </tbody>
          </table>
          <p className="field-hint" style={{ marginTop: "0.5rem" }}>
            Los gastos generales (sueldos, impuestos, arrendamiento sin asignar) no entran en el margen: están en el resultado de caja.
          </p>
        </section>

        <ChartCard title="Egresos por categoría" subtitle="USD en el período (las 10 mayores)" table={{ columns: ["Categoría", "USD"], rows: expenses.map((c) => [c.label, usd(c.usd)]) }}>
          {expenses.length === 0 ? (
            <p className="field-hint">No hay egresos en el período.</p>
          ) : (
            <ResponsiveContainer width="100%" height={Math.max(140, expenses.length * 30)}>
              <BarChart data={expenses} layout="vertical" margin={{ top: 0, right: 56, left: 0, bottom: 0 }}>
                <XAxis type="number" hide />
                <YAxis type="category" dataKey="label" width={170} tick={{ fill: AXIS_TEXT, fontSize: 12 }} axisLine={false} tickLine={false} />
                <Tooltip content={<ChartTooltip formatValue={(v) => usd(v)} />} cursor={{ fill: "rgba(19,33,22,0.04)" }} />
                <Bar dataKey="usd" name="Egresos" fill={SINGLE} maxBarSize={18} radius={[0, 4, 4, 0]} isAnimationActive={false} label={{ position: "right", fill: AXIS_TEXT, fontSize: 11, formatter: (v) => `${Math.round(v / 100) / 10}k` }} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </ChartCard>
      </div>

      <section className="card">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.5rem", marginBottom: "0.75rem" }}>
          <h3 style={{ fontSize: "1.05rem", fontWeight: 700 }}>Margen por campaña agrícola</h3>
          <Link to="/agricultura" className="btn btn-secondary btn-sm">
            Ver agricultura
          </Link>
        </div>
        {data.agriculture.length === 0 ? (
          <p className="field-hint">No hay campañas cargadas.</p>
        ) : (
          <div className="table-responsive">
            <table>
              <thead>
                <tr>
                  <th>Lote y cultivo</th>
                  <th>Estado</th>
                  <th style={{ textAlign: "right" }}>Costo/ha</th>
                  <th style={{ textAlign: "right" }}>Rinde de indiferencia</th>
                  <th style={{ textAlign: "right" }}>Margen proyectado/ha</th>
                  <th style={{ textAlign: "right" }}>Margen real/ha</th>
                </tr>
              </thead>
              <tbody>
                {data.agriculture.map((c) => (
                  <tr key={c.campaign_id}>
                    <td>
                      <strong>{c.plot_name}</strong>
                      <div className="field-hint">
                        {CROP_LABELS[c.crop_type]} {c.season_year} · {Number(c.surface_ha).toLocaleString("es-AR")} ha
                      </div>
                    </td>
                    <td>
                      <span className={`badge ${CAMPAIGN_STATUS[c.campaign_status]?.badge ?? ""}`}>{CAMPAIGN_STATUS[c.campaign_status]?.label}</span>
                    </td>
                    <td style={{ textAlign: "right" }}>{usd(c.costPerHa)}</td>
                    <td style={{ textAlign: "right" }}>{c.breakEvenTnHa > 0 ? `${c.breakEvenTnHa.toLocaleString("es-AR")} tn/ha` : "—"}</td>
                    <td style={{ textAlign: "right" }}>{signedUsd(c.projected.marginHa)}</td>
                    <td style={{ textAlign: "right", fontWeight: 600 }}>{c.real ? signedUsd(c.real.marginHa) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      {showValuations && <ValuationsModal farmId={farmId} onClose={() => setShowValuations(false)} onSaved={load} />}
    </>
  );
}

// ---------------------------------------------------------------------------
export default function Finance() {
  const { activeFarm, canWrite } = useFarm();
  const farmId = activeFarm?.id;
  const [tab, setTab] = useState("movimientos");
  const [categories, setCategories] = useState(null);
  const [counterparties, setCounterparties] = useState([]);
  const [campaigns, setCampaigns] = useState([]);
  const [modal, setModal] = useState(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [filterCp, setFilterCp] = useState(null);
  const [message, setMessage] = useState(null);

  const loadCps = useCallback(() => {
    if (!farmId) return;
    listCounterparties(farmId).then((c) => setCounterparties(c || [])).catch(() => {});
  }, [farmId]);

  useEffect(() => {
    getCategories().then(setCategories).catch(() => {});
  }, []);
  useEffect(() => {
    loadCps();
    if (farmId)
      getGrossMargins(farmId)
        .then((m) => setCampaigns((m || []).map((c) => ({ id: c.campaign_id, label: `${c.plot_name} · ${CROP_LABELS[c.crop_type] ?? c.crop_type} ${c.season_year}` }))))
        .catch(() => {});
  }, [farmId, loadCps]);

  const changed = (msg) => {
    if (msg) setMessage(msg);
    setReloadKey((k) => k + 1);
    loadCps();
  };
  const common = { farmId, counterparties, onClose: () => setModal(null), onCounterpartyCreated: loadCps };

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: "1rem", marginBottom: "1rem" }}>
        <div>
          <h1 style={{ fontSize: "1.5rem", fontWeight: 700 }}>Finanzas</h1>
          <p style={{ color: "var(--text-muted)", fontSize: "0.9rem" }}>Gastos, ingresos, cuentas corrientes y resultado de {activeFarm?.name}</p>
        </div>
        <RateWidget farmId={farmId} canWrite={canWrite} />
      </div>

      {canWrite && categories && (
        <div className="chip-group" style={{ marginBottom: "1rem" }}>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setModal("gasto")}>
            <ArrowUpCircle size={14} /> Gasto
          </button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setModal("ingreso")}>
            <ArrowDownCircle size={14} /> Ingreso
          </button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setModal("venta")}>
            <Beef size={14} /> Venta de hacienda
          </button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setModal("compra")}>
            <Beef size={14} /> Compra de hacienda
          </button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setModal("insumos")}>
            <PackagePlus size={14} /> Compra de insumos
          </button>
        </div>
      )}

      <div className="chip-group" style={{ marginBottom: "1rem" }}>
        {TABS.map(([k, l]) => (
          <button key={k} type="button" className="chip" aria-pressed={tab === k} onClick={() => setTab(k)}>
            {k === "contactos" && <Contact size={13} />} {l}
          </button>
        ))}
      </div>

      <Notice type="success" onClose={() => setMessage(null)}>
        {message}
      </Notice>

      {farmId && tab === "movimientos" && (
        <Movements farmId={farmId} canWrite={canWrite} counterparties={counterparties} reloadKey={reloadKey} onChanged={() => changed()} filterCp={filterCp} setFilterCp={setFilterCp} />
      )}
      {farmId && tab === "contactos" && (
        <Contacts
          farmId={farmId}
          canWrite={canWrite}
          counterparties={counterparties}
          onChanged={() => changed()}
          onShowMovements={(id) => {
            setFilterCp(id);
            setTab("movimientos");
          }}
        />
      )}
      {farmId && tab === "resultado" && <Results farmId={farmId} canWrite={canWrite} reloadKey={reloadKey} />}

      {modal === "gasto" && <TransactionModal {...common} direction="EGRESO" categories={categories} campaigns={campaigns} onSaved={() => changed("Gasto registrado.")} />}
      {modal === "ingreso" && <TransactionModal {...common} direction="INGRESO" categories={categories} campaigns={campaigns} onSaved={() => changed("Ingreso registrado.")} />}
      {modal === "venta" && <LivestockTradeModal {...common} type="VENTA" onSaved={() => changed("Venta registrada: se dieron de baja las cabezas y se registró el ingreso.")} />}
      {modal === "compra" && <LivestockTradeModal {...common} type="COMPRA" onSaved={() => changed("Compra registrada: las cabezas entraron al lote.")} />}
      {modal === "insumos" && <SupplyPurchaseModal {...common} onSaved={() => changed("Compra registrada: los insumos entraron al galpón.")} />}
    </div>
  );
}
