import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ClipboardList, FileDown, Plus } from "lucide-react";
import { useFarm } from "../context/FarmContext";
import { listVisits, getVisitPdf } from "../services/visit.service";
import Notice from "../components/ui/Notice";
import { formatInt } from "../utils/format";

export default function Visits() {
  const { activeFarm, canWrite } = useFarm();
  const farmId = activeFarm?.id;
  const [visits, setVisits] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!farmId) return;
    let cancelled = false;
    listVisits(farmId)
      .then((data) => !cancelled && setVisits(data || []))
      .catch((err) => !cancelled && setError(err.message))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [farmId]);

  const downloadPdf = async (visitId) => {
    try {
      await getVisitPdf(visitId, "download");
    } catch (err) {
      setError(err.message);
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
          <h1 style={{ fontSize: "1.5rem", fontWeight: 700 }}>Recorridas</h1>
          <p style={{ color: "var(--text-muted)", fontSize: "0.9rem" }}>
            Informes de visita a {activeFarm?.name}: stock, pastoreo, reservas, trabajos previstos y novedades
          </p>
        </div>
        {canWrite && (
          <Link to="/recorridas/nueva" className="btn btn-primary">
            <Plus size={16} /> Nueva recorrida
          </Link>
        )}
      </div>

      <Notice type="error" onClose={() => setError(null)}>
        {error}
      </Notice>

      {loading && <div className="card">Cargando recorridas…</div>}
      {!loading && visits.length === 0 && (
        <div className="card" style={{ color: "var(--text-muted)" }}>
          Todavía no hay recorridas registradas en este establecimiento.
        </div>
      )}

      {visits.length > 0 && (
        <div className="card">
          <div className="table-responsive">
            <table>
              <thead>
                <tr>
                  <th>Fecha</th>
                  <th>Recorrida por</th>
                  <th>Estado</th>
                  <th style={{ textAlign: "right" }}>Hacienda contada</th>
                  <th style={{ textAlign: "right" }}>Novedades</th>
                  <th style={{ textAlign: "right" }}>Trabajos / tareas abiertas</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {visits.map((v) => (
                  <tr key={v.id}>
                    <td>
                      <Link to={`/recorridas/${v.id}`} style={{ fontWeight: 700, color: "var(--forest-600)" }}>
                        {new Date(v.visited_at).toLocaleDateString("es-AR", { dateStyle: "medium" })}
                      </Link>
                    </td>
                    <td>{v.visitor_name ?? "—"}</td>
                    <td>
                      <span className={`badge ${v.status === "FINALIZADA" ? "badge-green" : "badge-amber"}`}>
                        {v.status === "FINALIZADA" ? "Finalizada" : "Borrador"}
                      </span>
                      {v.stock_applied_at && (
                        <span className="badge badge-blue" style={{ marginLeft: "0.35rem" }} title="Conteo aplicado como recuento">
                          <ClipboardList size={12} /> Recuento
                        </span>
                      )}
                    </td>
                    <td style={{ textAlign: "right" }}>{formatInt(v.stock_heads)} cab.</td>
                    <td style={{ textAlign: "right" }}>{v.novedades}</td>
                    <td style={{ textAlign: "right" }}>
                      {v.trabajos} / {v.tareas_abiertas}
                    </td>
                    <td style={{ textAlign: "right" }}>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => downloadPdf(v.id)}
                        title="Descargar PDF"
                      >
                        <FileDown size={14} /> PDF
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
