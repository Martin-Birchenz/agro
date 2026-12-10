/** Piezas compartidas de los gráficos: indicadores, tooltip y leyenda. */
import { formatInt } from "../../utils/format";

export function StatTile({ label, value, sub, delta }) {
  return (
    <div className="stat-tile">
      <div className="stat-label">{label}</div>
      <div className="stat-value">{value}</div>
      {delta !== undefined && delta !== null && <div className="stat-delta">{delta}</div>}
      {sub && <div className="stat-sub">{sub}</div>}
    </div>
  );
}

export function ChartTooltip({ active, payload, label, formatLabel, formatValue = formatInt, note }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="chart-tooltip">
      <div style={{ fontWeight: 700, marginBottom: "0.25rem" }}>{formatLabel ? formatLabel(label) : label}</div>
      {note && <div style={{ marginBottom: "0.25rem", opacity: 0.8 }}>{note(payload[0]?.payload)}</div>}
      {payload
        .slice()
        .reverse()
        .map((p) => (
          <div key={p.dataKey}>
            <span className="swatch" style={{ background: p.color ?? p.fill }} />
            {p.name}: <strong>{formatValue(p.value)}</strong>
          </div>
        ))}
    </div>
  );
}

export function ChartLegend({ items }) {
  return (
    <div className="chart-legend">
      {items.map((i) => (
        <span key={i.label}>
          <span
            className="swatch"
            style={{
              display: "inline-block",
              width: i.line ? 14 : 10,
              height: i.line ? 3 : 10,
              borderRadius: i.line ? 2 : 3,
              background: i.color,
              opacity: i.opacity ?? 1,
              marginRight: 6,
              verticalAlign: i.line ? 3 : -1,
              ...(i.style ?? {}),
            }}
          />
          {i.label}
        </span>
      ))}
    </div>
  );
}
