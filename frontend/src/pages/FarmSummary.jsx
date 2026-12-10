import { useEffect, useMemo, useState } from "react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  LabelList,
} from "recharts";
import { useFarm } from "../context/FarmContext";
import { getFarmSummary } from "../services/summary.service";
import ChartCard from "../components/ui/ChartCard";
import Notice from "../components/ui/Notice";
import { SERIES, SINGLE, PREVIOUS, CURRENT, GRID, AXIS_TEXT, SURFACE } from "../constants/chartColors";
import { localDateValue, formatInt } from "../utils/format";

/** Series de la evolución: los grupos se pliegan en 5 para que se distingan. */
const EVOLUTION_SERIES = [
  { key: "vacas", label: "Vacas madre y CUT", groups: ["VACA_MADRE", "CUT"] },
  { key: "reposicion", label: "Reposición", groups: ["REPOSICION"] },
  { key: "crias", label: "Crías al pie", groups: ["CRIA_AL_PIE"] },
  { key: "recria", label: "Recría y engorde", groups: ["RECRIA", "ENGORDE"] },
  { key: "toros", label: "Toros y otros", groups: ["TORO", "OTRO"] },
];

const FLOW_ROWS = [
  ["nacimientos", "Nacimientos"],
  ["destetes", "Destetes"],
  ["muertes", "Muertes"],
  ["ingresos", "Ingresos"],
  ["ventas", "Ventas"],
];

const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const monthLabel = (key) => {
  const [y, m] = key.split("-");
  return `${MONTHS[Number(m) - 1]} ${y.slice(2)}`;
};
const fmtDay = (d) => {
  const [y, m, day] = d.split("-");
  return `${day}/${m}/${y}`;
};
const fmtPct = (v) => (v === null || v === undefined ? "—" : `${v.toLocaleString("es-AR")} %`);
const signed = (n) => (n > 0 ? `+${formatInt(n)}` : formatInt(n));

function periodFor(preset, custom) {
  const today = localDateValue();
  const year = Number(today.slice(0, 4));
  switch (preset) {
    case "anio":
      return { from: `${year}-01-01`, to: today };
    case "anio-anterior":
      return { from: `${year - 1}-01-01`, to: `${year - 1}-12-31` };
    case "custom":
      return custom;
    default:
      return { from: undefined, to: undefined }; // el servidor usa los últimos 12 meses
  }
}

function StatTile({ label, value, sub, delta }) {
  return (
    <div className="stat-tile">
      <div className="stat-label">{label}</div>
      <div className="stat-value">{value}</div>
      {delta !== undefined && delta !== null && <div className="stat-delta">{delta}</div>}
      {sub && <div className="stat-sub">{sub}</div>}
    </div>
  );
}

function ChartTooltip({ active, payload, label, formatLabel }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="chart-tooltip">
      <div style={{ fontWeight: 700, marginBottom: "0.25rem" }}>{formatLabel ? formatLabel(label) : label}</div>
      {payload
        .slice()
        .reverse()
        .map((p) => (
          <div key={p.dataKey}>
            <span className="swatch" style={{ background: p.color ?? p.fill }} />
            {p.name}: <strong>{formatInt(p.value)}</strong>
          </div>
        ))}
    </div>
  );
}

function Legend({ items }) {
  return (
    <div className="chart-legend">
      {items.map((i) => (
        <span key={i.label}>
          <span className="swatch" style={{ display: "inline-block", width: 10, height: 10, borderRadius: 3, background: i.color, marginRight: 6, verticalAlign: -1 }} />
          {i.label}
        </span>
      ))}
    </div>
  );
}

export default function FarmSummary() {
  const { activeFarm } = useFarm();
  const farmId = activeFarm?.id;
  const [preset, setPreset] = useState("12m");
  const [custom, setCustom] = useState(() => ({ from: `${localDateValue().slice(0, 4)}-01-01`, to: localDateValue() }));
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);

  const period = useMemo(() => periodFor(preset, custom), [preset, custom]);

  useEffect(() => {
    if (!farmId) return;
    let cancelled = false;
    setLoading(true);
    getFarmSummary(farmId, period.from, period.to)
      .then((res) => {
        if (!cancelled) {
          setData(res);
          setError(null);
        }
      })
      .catch((err) => !cancelled && setError(err.message))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [farmId, period]);

  const evolution = useMemo(
    () =>
      (data?.evolution ?? []).map((m) => ({
        month: m.month,
        total: m.total,
        ...Object.fromEntries(EVOLUTION_SERIES.map((s) => [s.key, s.groups.reduce((acc, g) => acc + (m.groups[g] ?? 0), 0)])),
      })),
    [data],
  );
  const flows = useMemo(
    () =>
      FLOW_ROWS.map(([key, label]) => ({
        label,
        anterior: data?.flows.previous[key] ?? 0,
        actual: data?.flows.current[key] ?? 0,
      })),
    [data],
  );

  if (!data && loading) return <div className="card">Calculando el resumen…</div>;

  const s = data?.stock;
  const g = s?.byStockGroup ?? {};
  const ch = s?.changeInPeriod ?? {};
  const ind = data?.indicators ?? {};
  const rep = s?.reproductive ?? {};
  const deltaText = (n) => (n ? `${signed(n)} en el período` : "Sin cambios en el período");
  const hasHistory = evolution.some((m) => m.total !== 0);
  const baseText =
    ind.baseReproductivaOrigen === "TACTO"
      ? `${formatInt(ind.baseReproductiva)} vacas entoradas (tacto)`
      : `${formatInt(ind.baseReproductiva)} vacas madre al inicio`;

  return (
    <div style={{ opacity: loading ? 0.6 : 1, transition: "opacity 0.15s" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", flexWrap: "wrap", gap: "1rem", marginBottom: "1.25rem" }}>
        <div>
          <h1 style={{ fontSize: "1.5rem", fontWeight: 700 }}>Resumen del establecimiento</h1>
          <p style={{ color: "var(--text-muted)", fontSize: "0.9rem" }}>
            {activeFarm?.name}
            {data && ` · período ${fmtDay(data.period.from)} al ${fmtDay(data.period.to)}`}
          </p>
        </div>
      </div>

      {/* Filtro único: acota todos los indicadores y gráficos */}
      <div style={{ display: "flex", flexWrap: "wrap", gap: "0.75rem", alignItems: "flex-end", marginBottom: "1.25rem" }}>
        <div className="chip-group">
          {[
            ["12m", "Últimos 12 meses"],
            ["anio", "Este año"],
            ["anio-anterior", "Año anterior"],
            ["custom", "Personalizado"],
          ].map(([key, label]) => (
            <button key={key} type="button" className="chip" aria-pressed={preset === key} onClick={() => setPreset(key)}>
              {label}
            </button>
          ))}
        </div>
        {preset === "custom" && (
          <>
            <div className="form-field" style={{ marginBottom: 0 }}>
              <label>Desde</label>
              <input type="date" value={custom.from} max={custom.to} onChange={(e) => setCustom({ ...custom, from: e.target.value })} />
            </div>
            <div className="form-field" style={{ marginBottom: 0 }}>
              <label>Hasta</label>
              <input type="date" value={custom.to} min={custom.from} onChange={(e) => setCustom({ ...custom, to: e.target.value })} />
            </div>
          </>
        )}
      </div>

      <Notice type="error" onClose={() => setError(null)}>
        {error}
      </Notice>

      {data && (
        <>
          {/* Cifra principal */}
          <div className="card" style={{ display: "flex", flexWrap: "wrap", gap: "2rem", alignItems: "center" }}>
            <div>
              <div className="stat-label" style={{ fontSize: "0.85rem", color: "var(--text-muted)", fontWeight: 600 }}>
                Hacienda total
              </div>
              <div className="hero-figure">{formatInt(s.totalHeads)}</div>
              <div className="stat-sub" style={{ color: "var(--text-muted)", fontSize: "0.85rem" }}>
                cabezas · {s.totalEv.toLocaleString("es-AR")} EV
                {ind.cargaEvHa !== null && ` · ${ind.cargaEvHa.toLocaleString("es-AR")} EV/ha sobre ${formatInt(ind.superficieGanaderaHa)} ha de potreros`}
              </div>
            </div>
            {s.taggedHeads > 0 && (
              <p className="field-hint" style={{ maxWidth: 380 }}>
                Incluye {formatInt(s.taggedHeads)} animal(es) con caravana individual. Las variaciones y la evolución se
                calculan con la actividad registrada en los lotes.
              </p>
            )}
          </div>

          <h2 className="section-title">Composición del rodeo</h2>
          <div className="stat-grid">
            <StatTile
              label="Vacas madre"
              value={formatInt(g.VACA_MADRE)}
              delta={deltaText(ch.VACA_MADRE)}
              sub={`Preñadas ${formatInt(rep.prenadas)} · servidas ${formatInt(rep.servidas)} · vacías ${formatInt(rep.vacias)}`}
            />
            <StatTile label="Reposición" value={formatInt(g.REPOSICION)} delta={deltaText(ch.REPOSICION)} sub="Vaquillonas" />
            <StatTile label="Vacas CUT" value={formatInt(g.CUT)} delta={deltaText(ch.CUT)} sub="Último ternero / refugo" />
            <StatTile label="Crías al pie" value={formatInt(g.CRIA_AL_PIE)} delta={deltaText(ch.CRIA_AL_PIE)} sub="Terneros sin destetar" />
            <StatTile label="Recría" value={formatInt(g.RECRIA)} delta={deltaText(ch.RECRIA)} sub="Destetados y novillitos" />
            <StatTile label="Engorde" value={formatInt(g.ENGORDE)} delta={deltaText(ch.ENGORDE)} sub="Novillos" />
            <StatTile label="Toros" value={formatInt(g.TORO)} delta={deltaText(ch.TORO)} />
          </div>

          <h2 className="section-title">Indicadores del período</h2>
          <div className="stat-grid">
            <StatTile
              label="Preñez al tacto"
              value={fmtPct(ind.prenezTacto)}
              sub={ind.tactoDiagnosticadas ? `${formatInt(ind.tactoDiagnosticadas)} vacas diagnosticadas` : "Sin tactos registrados en el período"}
            />
            <StatTile label="Vacas preñadas hoy" value={fmtPct(ind.prenezSobreVacasMadre)} sub="Sobre el total de vacas madre" />
            <StatTile label="Parición" value={fmtPct(ind.paricion)} sub={`Nacimientos sobre ${baseText}`} />
            <StatTile label="Destete" value={fmtPct(ind.destete)} sub={`Destetes sobre ${baseText}`} />
            <StatTile
              label="Mortandad"
              value={fmtPct(ind.mortandad)}
              sub={
                ind.mortandadCrias !== null
                  ? `Sobre el stock promedio · crías: ${fmtPct(ind.mortandadCrias)} de los nacimientos`
                  : "Sobre el stock promedio del período"
              }
            />
            <StatTile label="Reposición" value={fmtPct(ind.reposicion)} sub="Vaquillonas cada 100 vacas" />
            <StatTile
              label="Toros cada 100 vientres"
              value={ind.torosCada100Vientres === null ? "—" : ind.torosCada100Vientres.toLocaleString("es-AR")}
              sub="Vacas madre y CUT"
            />
            <StatTile
              label="Ganancia diaria promedio"
              value={ind.gdpvPromedioGramos === null ? "—" : `${formatInt(ind.gdpvPromedioGramos)} g/día`}
              sub={
                ind.pesajesConGdpv
                  ? `${formatInt(ind.pesajesConGdpv)} pesajes válidos (intervalos de 7 días o más)`
                  : "Sin pesajes comparables en el período"
              }
            />
          </div>

          <ChartCard
            title="Evolución del stock en lotes"
            subtitle="Cabezas al cierre de cada mes, por grupo de categorías"
            caption={hasHistory ? "Reconstruido con la actividad diaria de los lotes. No incluye la hacienda con caravana individual." : "Todavía no hay actividad registrada en los lotes para reconstruir la evolución."}
            table={{
              columns: ["Mes", ...EVOLUTION_SERIES.map((x) => x.label), "Total"],
              rows: evolution.map((m) => [monthLabel(m.month), ...EVOLUTION_SERIES.map((x) => formatInt(m[x.key])), formatInt(m.total)]),
            }}
          >
            <Legend items={EVOLUTION_SERIES.map((x, i) => ({ label: x.label, color: SERIES[i] }))} />
            <ResponsiveContainer width="100%" height={300}>
              <BarChart data={evolution} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke={GRID} />
                <XAxis dataKey="month" tickFormatter={monthLabel} tick={{ fill: AXIS_TEXT, fontSize: 12 }} axisLine={{ stroke: GRID }} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fill: AXIS_TEXT, fontSize: 12 }} axisLine={false} tickLine={false} width={48} />
                <Tooltip content={<ChartTooltip formatLabel={monthLabel} />} cursor={{ fill: "rgba(19,33,22,0.04)" }} />
                {EVOLUTION_SERIES.map((x, i) => (
                  <Bar
                    key={x.key}
                    dataKey={x.key}
                    name={x.label}
                    stackId="stock"
                    fill={SERIES[i]}
                    stroke={SURFACE}
                    strokeWidth={2}
                    maxBarSize={24}
                    radius={i === EVOLUTION_SERIES.length - 1 ? [4, 4, 0, 0] : 0}
                    isAnimationActive={false}
                  />
                ))}
              </BarChart>
            </ResponsiveContainer>
          </ChartCard>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(340px, 1fr))", gap: "0 1.5rem" }}>
            <ChartCard
              title="Stock actual por categoría"
              subtitle="Cabezas, de mayor a menor"
              table={{
                columns: ["Categoría", "En lotes", "Con caravana", "Total", "EV"],
                rows: s.byCategory.map((c) => [c.name, formatInt(c.inGroups), formatInt(c.tagged), formatInt(c.heads), c.ev.toLocaleString("es-AR")]),
              }}
            >
              {s.byCategory.length === 0 ? (
                <p className="field-hint">Sin hacienda registrada.</p>
              ) : (
                <ResponsiveContainer width="100%" height={Math.max(120, s.byCategory.length * 34 + 16)}>
                  <BarChart data={s.byCategory} layout="vertical" margin={{ top: 0, right: 48, left: 0, bottom: 0 }}>
                    <CartesianGrid horizontal={false} stroke={GRID} />
                    <XAxis type="number" hide allowDecimals={false} />
                    <YAxis type="category" dataKey="name" width={150} tick={{ fill: "#18221b", fontSize: 12 }} axisLine={false} tickLine={false} />
                    <Tooltip
                      cursor={{ fill: "rgba(19,33,22,0.04)" }}
                      content={({ active, payload }) =>
                        active && payload?.length ? (
                          <div className="chart-tooltip">
                            <strong>{payload[0].payload.name}</strong>
                            <div>{formatInt(payload[0].payload.heads)} cabezas · {payload[0].payload.ev.toLocaleString("es-AR")} EV</div>
                            {payload[0].payload.tagged > 0 && <div>{formatInt(payload[0].payload.tagged)} con caravana</div>}
                          </div>
                        ) : null
                      }
                    />
                    <Bar dataKey="heads" name="Cabezas" fill={SINGLE} maxBarSize={20} radius={[0, 4, 4, 0]} isAnimationActive={false}>
                      <LabelList dataKey="heads" position="right" formatter={formatInt} style={{ fill: "#18221b", fontSize: 12, fontWeight: 600 }} />
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              )}
            </ChartCard>

            <ChartCard
              title="Movimientos de hacienda"
              subtitle={`Período actual frente al anterior (${fmtDay(data.previousPeriod.from)} al ${fmtDay(data.previousPeriod.to)})`}
              table={{
                columns: ["Movimiento", "Período anterior", "Período actual", "Diferencia"],
                rows: flows.map((f) => [f.label, formatInt(f.anterior), formatInt(f.actual), signed(f.actual - f.anterior)]),
              }}
            >
              <Legend
                items={[
                  { label: "Período anterior", color: PREVIOUS },
                  { label: "Período actual", color: CURRENT },
                ]}
              />
              <ResponsiveContainer width="100%" height={260}>
                <BarChart data={flows} margin={{ top: 16, right: 8, left: 0, bottom: 0 }} barGap={2}>
                  <CartesianGrid vertical={false} stroke={GRID} />
                  <XAxis dataKey="label" tick={{ fill: AXIS_TEXT, fontSize: 12 }} axisLine={{ stroke: GRID }} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fill: AXIS_TEXT, fontSize: 12 }} axisLine={false} tickLine={false} width={44} />
                  <Tooltip content={<ChartTooltip />} cursor={{ fill: "rgba(19,33,22,0.04)" }} />
                  <Bar dataKey="anterior" name="Período anterior" fill={PREVIOUS} maxBarSize={22} radius={[4, 4, 0, 0]} isAnimationActive={false} />
                  <Bar dataKey="actual" name="Período actual" fill={CURRENT} maxBarSize={22} radius={[4, 4, 0, 0]} isAnimationActive={false}>
                    <LabelList dataKey="actual" position="top" formatter={(v) => (v ? formatInt(v) : "")} style={{ fill: "#18221b", fontSize: 11, fontWeight: 600 }} />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </ChartCard>
          </div>
        </>
      )}
    </div>
  );
}
