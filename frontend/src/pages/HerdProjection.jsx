import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BarChart, Bar, Cell, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, ReferenceLine } from "recharts";
import { Plus, RotateCcw, Save, Star, Trash2, TrendingUp } from "lucide-react";
import { useFarm } from "../context/FarmContext";
import { listScenarios, previewProjection, createScenario, updateScenario, deleteScenario } from "../services/forage.service";
import Notice from "../components/ui/Notice";
import ChartCard from "../components/ui/ChartCard";
import { StatTile, ChartTooltip, ChartLegend } from "../components/ui/ChartParts";
import { STOCK_SERIES, MONTHS, monthLabel } from "../constants/charts";
import { SERIES, GRID, AXIS_TEXT, SURFACE } from "../constants/chartColors";
import { formatInt } from "../utils/format";

const EST_OPACITY = 0.45;
const REAL_COLOR = "#5a665d";
const GROUP_LABELS = {
  VACA_MADRE: "Vacas madre",
  CUT: "Vacas CUT y vacías",
  REPOSICION: "Vaquillonas de reposición",
  CRIA_AL_PIE: "Terneros al pie",
  RECRIA: "Recría",
  ENGORDE: "Engorde",
  TORO: "Toros",
  OTRO: "Otros",
};
const int = (n) => formatInt(Math.round(n ?? 0));

const toRow = (m, kind) => {
  const row = { month: m.month, kind, total: Math.round(m.total) };
  for (const s of STOCK_SERIES) row[s.key] = Math.round(s.groups.reduce((a, g) => a + (m.groups[g] ?? 0), 0));
  return row;
};

function NumberField({ label, value, onChange, min, max, step = 1, suffix, disabled, hint }) {
  return (
    <div className="form-field">
      <label>{label}</label>
      <div style={{ display: "flex", alignItems: "center", gap: "0.4rem" }}>
        <input type="number" min={min} max={max} step={step} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value === "" ? "" : Number(e.target.value))} />
        {suffix && <span className="field-hint" style={{ whiteSpace: "nowrap" }}>{suffix}</span>}
      </div>
      {hint && <span className="field-hint">{hint}</span>}
    </div>
  );
}

function MovementsEditor({ title, items, onChange, withSex, disabled, startMonth }) {
  const update = (i, patch) => onChange(items.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  return (
    <div className="form-field">
      <label>{title}</label>
      {items.length === 0 && <span className="field-hint">Ninguna.</span>}
      {items.map((it, i) => (
        <div key={i} style={{ display: "grid", gridTemplateColumns: withSex ? "130px 1fr 110px 90px 36px" : "130px 1fr 90px 36px", gap: "0.4rem", marginBottom: "0.35rem" }}>
          <input type="month" value={it.month} disabled={disabled} onChange={(e) => update(i, { month: e.target.value })} aria-label="Mes" />
          <select value={it.group} disabled={disabled} onChange={(e) => update(i, { group: e.target.value })} aria-label="Categoría">
            {Object.entries(GROUP_LABELS)
              .filter(([g]) => g !== "CRIA_AL_PIE")
              .map(([g, l]) => (
                <option key={g} value={g}>
                  {l}
                </option>
              ))}
          </select>
          {withSex && (
            <select value={it.sex ?? "MACHO"} disabled={disabled} onChange={(e) => update(i, { sex: e.target.value })} aria-label="Sexo">
              <option value="MACHO">Machos</option>
              <option value="HEMBRA">Hembras</option>
            </select>
          )}
          <input type="number" min="1" value={it.heads} disabled={disabled} onChange={(e) => update(i, { heads: Number(e.target.value) })} aria-label="Cabezas" placeholder="Cab." />
          <button type="button" className="icon-button" disabled={disabled} onClick={() => onChange(items.filter((_, j) => j !== i))} aria-label="Quitar">
            <Trash2 size={15} />
          </button>
        </div>
      ))}
      {!disabled && (
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          style={{ alignSelf: "flex-start" }}
          onClick={() => onChange([...items, { month: startMonth, group: "RECRIA", heads: 10, ...(withSex ? { sex: "MACHO", ageMonths: 8 } : {}) }])}
        >
          <Plus size={13} /> Agregar
        </button>
      )}
    </div>
  );
}

export default function HerdProjection() {
  const { activeFarm, canWrite } = useFarm();
  const farmId = activeFarm?.id;
  const [scenarios, setScenarios] = useState([]);
  const [defaults, setDefaults] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const [params, setParams] = useState(null);
  const [savedParams, setSavedParams] = useState(null);
  const [result, setResult] = useState(null);
  const [compareId, setCompareId] = useState("");
  const [compare, setCompare] = useState(null);
  const [error, setError] = useState(null);
  const [message, setMessage] = useState(null);
  const timer = useRef(null);

  const loadScenarios = useCallback(
    async (selectId) => {
      if (!farmId) return;
      try {
        const data = await listScenarios(farmId);
        setScenarios(data.scenarios);
        setDefaults(data.defaults);
        const chosen = data.scenarios.find((s) => s.id === selectId) ?? data.scenarios.find((s) => s.is_default) ?? null;
        setSelectedId(chosen?.id ?? null);
        setParams(chosen?.params ?? data.defaults);
        setSavedParams(chosen?.params ?? data.defaults);
      } catch (err) {
        setError(err.message);
      }
    },
    [farmId],
  );

  useEffect(() => {
    loadScenarios();
  }, [loadScenarios]);

  // Recalcula con los parámetros en edición (sin guardar)
  useEffect(() => {
    if (!params || !farmId) return undefined;
    const clean = Object.fromEntries(Object.entries(params).filter(([, v]) => v !== ""));
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      previewProjection(farmId, clean)
        .then((r) => {
          setResult(r);
          setError(null);
        })
        .catch((err) => setError(err.message));
    }, 350);
    return () => clearTimeout(timer.current);
  }, [params, farmId]);

  useEffect(() => {
    if (!compareId || !farmId) return undefined;
    let alive = true;
    const sc = scenarios.find((s) => s.id === Number(compareId));
    if (!sc) return undefined;
    previewProjection(farmId, { ...sc.params, horizonMonths: params?.horizonMonths ?? sc.params.horizonMonths })
      .then((r) => alive && setCompare({ name: sc.name, result: r }))
      .catch((err) => alive && setError(err.message));
    return () => {
      alive = false;
    };
  }, [compareId, scenarios, farmId, params?.horizonMonths]);

  const dirty = JSON.stringify(params) !== JSON.stringify(savedParams);
  const set = (key) => (value) => setParams((p) => ({ ...p, [key]: value }));
  const selected = scenarios.find((s) => s.id === selectedId);
  const currentName = selected?.name ?? "Valores de referencia";

  const rows = useMemo(() => {
    if (!result) return [];
    const past = result.history.slice(0, -1).map((m) => toRow(m, "real"));
    return [...past, toRow(result.start, "hoy"), ...result.months.map((m) => toRow(m, "est"))];
  }, [result]);

  const compareRows = useMemo(() => {
    if (!result) return [];
    const map = new Map();
    for (const m of result.history.slice(0, -1)) map.set(m.month, { month: m.month, real: Math.round(m.total) });
    map.set(result.start.month, { month: result.start.month, real: Math.round(result.start.total), a: Math.round(result.start.total), b: compare ? Math.round(result.start.total) : undefined });
    for (const m of result.months) map.set(m.month, { ...(map.get(m.month) ?? { month: m.month }), a: Math.round(m.total) });
    if (compare) for (const m of compare.result.months) if (map.has(m.month)) map.get(m.month).b = Math.round(m.total);
    return [...map.values()];
  }, [result, compare]);

  const save = async (asNew) => {
    const clean = Object.fromEntries(Object.entries(params).filter(([, v]) => v !== ""));
    try {
      if (asNew || !selected) {
        const name = window.prompt("Nombre del escenario:", selected ? `${selected.name} (copia)` : "Escenario base");
        if (!name || name.trim().length < 2) return;
        const r = await createScenario({ farmId, name: name.trim(), params: clean });
        setMessage("Escenario guardado.");
        await loadScenarios(r.id);
      } else {
        await updateScenario(selected.id, { farmId, name: selected.name, params: clean, isDefault: selected.is_default });
        setMessage("Escenario actualizado.");
        await loadScenarios(selected.id);
      }
    } catch (err) {
      setError(err.message);
    }
  };

  if (!params || !defaults) {
    return <p style={{ color: "var(--text-muted)" }}>{error ?? "Cargando…"}</p>;
  }

  const last = result?.months.at(-1);
  const startMonth = result?.start.month ?? "";
  const nextMonth = result?.months[0]?.month ?? startMonth;
  const t = result?.totals ?? {};

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: "1rem", marginBottom: "1.25rem" }}>
        <div>
          <h1 style={{ fontSize: "1.5rem", fontWeight: 700 }}>Proyección del rodeo</h1>
          <p style={{ color: "var(--text-muted)", fontSize: "0.9rem" }}>
            Evolución estimada del stock de {activeFarm?.name} a partir del stock real de hoy
          </p>
        </div>
        <div style={{ display: "flex", gap: "0.5rem", alignItems: "center", flexWrap: "wrap" }}>
          <select
            value={selectedId ?? ""}
            onChange={(e) => {
              const sc = scenarios.find((s) => s.id === Number(e.target.value));
              setSelectedId(sc?.id ?? null);
              setParams(sc?.params ?? defaults);
              setSavedParams(sc?.params ?? defaults);
            }}
            aria-label="Escenario"
          >
            {scenarios.length === 0 && <option value="">Valores de referencia</option>}
            {scenarios.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
                {s.is_default ? " (principal)" : ""}
              </option>
            ))}
          </select>
          {dirty && <span className="badge badge-amber">Sin guardar</span>}
          {canWrite && (
            <>
              <button type="button" className="btn btn-primary btn-sm" disabled={!dirty && Boolean(selected)} onClick={() => save(false)}>
                <Save size={14} /> Guardar
              </button>
              {selected && (
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => save(true)}>
                  Guardar como…
                </button>
              )}
            </>
          )}
        </div>
      </div>

      <Notice type="success" onClose={() => setMessage(null)}>
        {message}
      </Notice>
      <Notice type="error" onClose={() => setError(null)}>
        {error}
      </Notice>

      {result && (
        <div className="stat-grid" style={{ marginBottom: "1rem" }}>
          <StatTile label="Stock hoy" value={int(result.start.total)} sub="Real · lotes y caravana" />
          <StatTile label={`Stock en ${monthLabel(last.month)}`} value={int(last.total)} sub={`Estimado · ${last.total >= result.start.total ? "+" : ""}${int(last.total - result.start.total)} cab.`} />
          <StatTile label="Nacimientos" value={int(t.births)} sub={`Estimado · ${result.months.length} meses`} />
          <StatTile label="Destetes" value={int(t.weaned)} sub="Estimado" />
          <StatTile label="Ventas" value={int(t.sales)} sub="Estimado" />
          <StatTile label="Muertes" value={int(t.deaths)} sub={`Estimado · compras ${int(t.purchases)}`} />
        </div>
      )}

      {result && (
        <ChartCard
          title="Stock por categoría, real y proyectado"
          subtitle="Cabezas a fin de cada mes. A la izquierda de «Hoy», stock real de los lotes; a la derecha, estimación del escenario."
          caption="El historial real se reconstruye con la hacienda por lotes; la proyección parte de lotes más hacienda con caravana."
          table={{
            columns: ["Mes", "Dato", ...STOCK_SERIES.map((s) => s.label), "Total"],
            rows: rows.map((r) => [monthLabel(r.month), r.kind === "est" ? "Estimado" : "Real", ...STOCK_SERIES.map((s) => int(r[s.key])), int(r.total)]),
          }}
        >
          <ChartLegend
            items={[
              ...STOCK_SERIES.map((s, i) => ({ label: s.label, color: SERIES[i] })),
              { label: "Estimado (barras claras)", color: SERIES[0], opacity: EST_OPACITY },
            ]}
          />
          <ResponsiveContainer width="100%" height={320}>
            <BarChart data={rows} margin={{ top: 18, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke={GRID} />
              <XAxis dataKey="month" tickFormatter={monthLabel} tick={{ fill: AXIS_TEXT, fontSize: 12 }} axisLine={{ stroke: GRID }} tickLine={false} minTickGap={8} />
              <YAxis allowDecimals={false} tick={{ fill: AXIS_TEXT, fontSize: 12 }} axisLine={false} tickLine={false} width={48} />
              <Tooltip
                content={<ChartTooltip formatLabel={monthLabel} note={(row) => (row?.kind === "est" ? "Estimado" : "Real")} />}
                cursor={{ fill: "rgba(19,33,22,0.04)" }}
              />
              <ReferenceLine x={startMonth} stroke="#132116" strokeDasharray="4 4" label={{ value: "Hoy", position: "top", fill: "#132116", fontSize: 12, fontWeight: 700 }} />
              {STOCK_SERIES.map((s, i) => (
                <Bar key={s.key} dataKey={s.key} name={s.label} stackId="stock" fill={SERIES[i]} stroke={SURFACE} strokeWidth={1.5} maxBarSize={22} radius={i === STOCK_SERIES.length - 1 ? [4, 4, 0, 0] : 0} isAnimationActive={false}>
                  {rows.map((r) => (
                    <Cell key={r.month} fillOpacity={r.kind === "est" ? EST_OPACITY : 1} />
                  ))}
                </Bar>
              ))}
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>
      )}

      <section className="card">
        <h3 style={{ fontSize: "1.05rem", fontWeight: 700, marginBottom: "0.25rem" }}>Supuestos del escenario «{currentName}»</h3>
        <p className="field-hint" style={{ marginBottom: "1rem" }}>
          Cada cambio recalcula la proyección al instante. Guardalo para usarlo también en la cadena forrajera.
        </p>
        <div className="params-grid">
          <fieldset>
            <legend>Servicio y preñez</legend>
            <div className="form-field">
              <label>Inicio del servicio</label>
              <select value={params.serviceStartMonth} onChange={(e) => set("serviceStartMonth")(Number(e.target.value))}>
                {MONTHS.map((m, i) => (
                  <option key={m} value={i + 1}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
            <NumberField label="Duración del servicio" value={params.serviceMonths} onChange={set("serviceMonths")} min={1} max={6} suffix="meses" />
            <NumberField label="Preñez al tacto" value={params.pregnancyRate} onChange={set("pregnancyRate")} min={0} max={100} suffix="%" />
            <NumberField label="Pérdidas de tacto a parto" value={params.gestationLoss} onChange={set("gestationLoss")} min={0} max={50} step={0.5} suffix="%" />
            <NumberField label="Mortandad de terneros al pie" value={params.calfMortality} onChange={set("calfMortality")} min={0} max={50} step={0.5} suffix="% hasta el destete" />
            <NumberField label="Edad al destete" value={params.weaningAgeMonths} onChange={set("weaningAgeMonths")} min={2} max={10} suffix="meses" />
          </fieldset>
          <fieldset>
            <legend>Reposición y refugo</legend>
            <NumberField label="Vaquillonas retenidas por año" value={params.replacementRate} onChange={set("replacementRate")} min={0} max={100} suffix="% de las vacas" />
            <NumberField label="Edad al primer servicio" value={params.heiferServiceAgeMonths} onChange={set("heiferServiceAgeMonths")} min={12} max={36} suffix="meses" />
            <NumberField label="Refugo (CUT)" value={params.cowCullRate} onChange={set("cowCullRate")} min={0} max={100} suffix="% de preñadas" hint="Se venden al destetar su último ternero." />
            <label style={{ display: "flex", gap: "0.4rem", alignItems: "center", fontSize: "0.88rem", marginBottom: "0.75rem" }}>
              <input type="checkbox" checked={params.sellEmptyCows} onChange={(e) => set("sellEmptyCows")(e.target.checked)} /> Vender las vacías
            </label>
            {params.sellEmptyCows && (
              <NumberField label="Venta de vacías" value={params.emptySaleDelayMonths} onChange={set("emptySaleDelayMonths")} min={0} max={12} suffix="meses después del servicio" />
            )}
          </fieldset>
          <fieldset>
            <legend>Ventas</legend>
            <NumberField label="Venta de machos" value={params.maleSaleAgeMonths} onChange={set("maleSaleAgeMonths")} min={2} max={36} suffix="meses de edad" />
            <NumberField label="Venta de hembras no retenidas" value={params.heiferSaleAgeMonths} onChange={set("heiferSaleAgeMonths")} min={2} max={36} suffix="meses de edad" />
            <NumberField label="Venta del engorde actual" value={params.fatteningSaleMonths} onChange={set("fatteningSaleMonths")} min={0} max={24} suffix="meses desde hoy" />
          </fieldset>
          <fieldset>
            <legend>Mortandad, toros y horizonte</legend>
            <NumberField label="Mortandad de adultos" value={params.adultMortality} onChange={set("adultMortality")} min={0} max={50} step={0.5} suffix="% anual" />
            <NumberField label="Mortandad de recría" value={params.youngMortality} onChange={set("youngMortality")} min={0} max={50} step={0.5} suffix="% anual" />
            <NumberField label="Toros" value={params.bullRatio} onChange={set("bullRatio")} min={0} max={20} step={0.5} suffix="cada 100 vientres" hint="Si faltan, se compran al iniciar el servicio." />
            <NumberField label="Horizonte" value={params.horizonMonths} onChange={set("horizonMonths")} min={6} max={60} suffix="meses" />
          </fieldset>
        </div>
        <div className="form-grid" style={{ marginTop: "0.5rem" }}>
          <MovementsEditor title="Compras planificadas" items={params.purchases ?? []} onChange={set("purchases")} withSex startMonth={nextMonth} />
          <MovementsEditor title="Ventas adicionales" items={params.extraSales ?? []} onChange={set("extraSales")} startMonth={nextMonth} />
        </div>
        <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap", marginTop: "0.5rem" }}>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setParams(savedParams)} disabled={!dirty}>
            <RotateCcw size={13} /> Deshacer cambios
          </button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setParams({ ...defaults, horizonMonths: params.horizonMonths })}>
            Valores de referencia
          </button>
          {canWrite && selected && !selected.is_default && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={async () => {
                try {
                  await updateScenario(selected.id, { farmId, name: selected.name, params: savedParams, isDefault: true });
                  setMessage(`«${selected.name}» es ahora el escenario principal: lo usa la cadena forrajera.`);
                  loadScenarios(selected.id);
                } catch (err) {
                  setError(err.message);
                }
              }}
            >
              <Star size={13} /> Usar como principal
            </button>
          )}
          {canWrite && selected && (
            <button
              type="button"
              className="btn btn-danger btn-sm"
              onClick={async () => {
                if (!window.confirm(`¿Eliminar el escenario «${selected.name}»?`)) return;
                try {
                  await deleteScenario(selected.id);
                  setMessage("Escenario eliminado.");
                  setCompareId("");
                  loadScenarios();
                } catch (err) {
                  setError(err.message);
                }
              }}
            >
              <Trash2 size={13} /> Eliminar
            </button>
          )}
        </div>
      </section>

      {result && (
        <ChartCard
          title="Comparar escenarios: stock total"
          subtitle="Cabezas totales a fin de cada mes"
          table={{
            columns: ["Mes", "Real", currentName, ...(compare ? [compare.name] : [])],
            rows: compareRows.map((r) => [monthLabel(r.month), r.real !== undefined ? int(r.real) : "—", r.a !== undefined ? int(r.a) : "—", ...(compare ? [r.b !== undefined ? int(r.b) : "—"] : [])]),
          }}
        >
          <div style={{ display: "flex", gap: "0.5rem", alignItems: "center", marginBottom: "0.5rem", flexWrap: "wrap" }}>
            <span className="field-hint">Comparar «{currentName}» con</span>
            <select value={compareId} onChange={(e) => (setCompareId(e.target.value), !e.target.value && setCompare(null))} aria-label="Escenario a comparar">
              <option value="">Ninguno</option>
              {scenarios
                .filter((s) => s.id !== selectedId)
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
            </select>
            {scenarios.length < 2 && <span className="field-hint">Guardá otro escenario para comparar.</span>}
          </div>
          <ChartLegend
            items={[
              { label: "Real", color: REAL_COLOR, line: true },
              { label: `${currentName}${dirty ? " (sin guardar)" : ""}`, color: SERIES[0], line: true },
              ...(compare ? [{ label: compare.name, color: SERIES[1], line: true }] : []),
            ]}
          />
          <ResponsiveContainer width="100%" height={260}>
            <LineChart data={compareRows} margin={{ top: 18, right: 16, left: 0, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke={GRID} />
              <XAxis dataKey="month" tickFormatter={monthLabel} tick={{ fill: AXIS_TEXT, fontSize: 12 }} axisLine={{ stroke: GRID }} tickLine={false} minTickGap={8} />
              <YAxis allowDecimals={false} tick={{ fill: AXIS_TEXT, fontSize: 12 }} axisLine={false} tickLine={false} width={48} domain={["auto", "auto"]} />
              <Tooltip content={<ChartTooltip formatLabel={monthLabel} />} />
              <ReferenceLine x={startMonth} stroke="#132116" strokeDasharray="4 4" label={{ value: "Hoy", position: "top", fill: "#132116", fontSize: 12, fontWeight: 700 }} />
              <Line type="linear" dataKey="real" name="Real" stroke={REAL_COLOR} strokeWidth={2} dot={false} isAnimationActive={false} connectNulls={false} />
              <Line type="linear" dataKey="a" name={currentName} stroke={SERIES[0]} strokeWidth={2} strokeDasharray="6 4" dot={false} isAnimationActive={false} />
              {compare && <Line type="linear" dataKey="b" name={compare.name} stroke={SERIES[1]} strokeWidth={2} strokeDasharray="2 4" dot={false} isAnimationActive={false} />}
            </LineChart>
          </ResponsiveContainer>
        </ChartCard>
      )}

      {result && (
        <div className="form-grid" style={{ alignItems: "start" }}>
          <section className="card">
            <h3 style={{ fontSize: "1.05rem", fontWeight: 700, marginBottom: "0.75rem" }}>Stock actual por categoría</h3>
            {result.stock.length === 0 ? (
              <p className="field-hint">No hay hacienda cargada.</p>
            ) : (
              <div className="table-responsive">
                <table>
                  <thead>
                    <tr>
                      <th>Categoría</th>
                      <th style={{ textAlign: "right" }}>Cabezas</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.stock.map((s) => (
                      <tr key={s.categoryId}>
                        <td>{s.categoryName}</td>
                        <td style={{ textAlign: "right" }}>{int(s.heads)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
          <ChartCard
            title="Movimientos estimados por mes"
            subtitle="Nacimientos, destetes, pases entre categorías, ventas, compras y muertes"
            table={{
              columns: ["Mes", "Nacim.", "Destetes", "A reposición", "A vacas", "A CUT", "Ventas", "Compras", "Muertes", "Total"],
              rows: result.months.map((m) => [
                monthLabel(m.month),
                int(m.events.births),
                int(m.events.weaned),
                int(m.events.toReplacement),
                int(m.events.toCows),
                int(m.events.toCut),
                int(m.events.sales),
                int(m.events.purchases),
                int(m.events.deaths),
                int(m.total),
              ]),
            }}
          >
            <ul className="plain-list">
              {result.months
                .filter((m) => m.events.births + m.events.weaned + m.events.sales + m.events.purchases + m.events.toCows >= 1)
                .slice(0, 12)
                .map((m) => (
                  <li key={m.month} style={{ justifyContent: "flex-start", gap: "0.75rem" }}>
                    <strong style={{ minWidth: 54 }}>{monthLabel(m.month)}</strong>
                    <span className="field-hint" style={{ color: "var(--text-main)" }}>
                      {[
                        m.events.births >= 1 && `${int(m.events.births)} nacimientos`,
                        m.events.weaned >= 1 && `${int(m.events.weaned)} destetes`,
                        m.events.toCows >= 1 && `${int(m.events.toCows)} vaquillonas entoradas`,
                        m.events.pregnant >= 1 && `${int(m.events.pregnant)} preñadas`,
                        m.events.sales >= 1 && `${int(m.events.sales)} ventas`,
                        m.events.purchases >= 1 && `${int(m.events.purchases)} compras`,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </li>
                ))}
            </ul>
            <p className="field-hint" style={{ marginTop: "0.6rem" }}>
              <TrendingUp size={12} style={{ verticalAlign: "-1px" }} /> Primeros 12 meses con movimientos; «Ver tabla» muestra todos.
            </p>
          </ChartCard>
        </div>
      )}
    </div>
  );
}
