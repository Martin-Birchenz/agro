import { useState } from "react";
import { Table2, BarChart3 } from "lucide-react";

/**
 * Tarjeta de gráfico con su vista en tabla (equivalente accesible).
 * `table` es { columns: [..], rows: [[..]] }.
 */
export default function ChartCard({ title, subtitle, caption, table, children }) {
  const [showTable, setShowTable] = useState(false);
  return (
    <section className="card">
      <div style={{ display: "flex", justifyContent: "space-between", gap: "1rem", alignItems: "flex-start" }}>
        <div>
          <h3 style={{ fontSize: "1.05rem", fontWeight: 700 }}>{title}</h3>
          {subtitle && <p className="field-hint">{subtitle}</p>}
        </div>
        {table && (
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => setShowTable((v) => !v)}
            aria-pressed={showTable}
          >
            {showTable ? <BarChart3 size={14} /> : <Table2 size={14} />}
            {showTable ? "Ver gráfico" : "Ver tabla"}
          </button>
        )}
      </div>
      <div style={{ marginTop: "1rem" }}>
        {showTable && table ? (
          <div className="table-responsive">
            <table>
              <thead>
                <tr>
                  {table.columns.map((c, i) => (
                    <th key={c} style={i > 0 ? { textAlign: "right" } : undefined}>
                      {c}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {table.rows.map((row) => (
                  <tr key={row[0]}>
                    {row.map((cell, i) => (
                      <td key={i} style={i > 0 ? { textAlign: "right", fontVariantNumeric: "tabular-nums" } : undefined}>
                        {cell}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          children
        )}
      </div>
      {caption && (
        <p className="field-hint" style={{ marginTop: "0.6rem" }}>
          {caption}
        </p>
      )}
    </section>
  );
}
