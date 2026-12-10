import { useState, useEffect, useCallback } from "react";
import {
  getPaddocksList,
  getPaddockMetrics,
  getPaddockMovements,
  moveAnimalPaddock,
} from "../services/paddock.service";
import { getZootechnicalAlerts } from "../services/alert.service";
import { useFarm } from "../context/FarmContext";
import Notice from "../components/ui/Notice";
import PaddockFormModal from "../components/PaddockFormModal";
import { Link } from "react-router-dom";
import {
  AlertTriangle,
  ArrowRightLeft,
  CheckCircle2,
  History,
  Map as MapIcon,
  Pencil,
  Plus,
} from "lucide-react";
import { PADDOCK_TYPE_LABELS, RESOURCE_LABELS } from "../constants/grazing";

export default function PaddockManager() {
  const { activeFarm, canWrite } = useFarm();
  const farmId = activeFarm?.id;

  const [paddocks, setPaddocks] = useState([]);
  const [currentPaddockId, setCurrentPaddockId] = useState(null);
  const [data, setData] = useState(null);
  const [movements, setMovements] = useState([]);
  const [alertsData, setAlertsData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [transferTarget, setTransferTarget] = useState("");
  const [transferMessage, setTransferMessage] = useState(null);
  const [movingId, setMovingId] = useState(null);

  // Estado para el modal de nuevo potrero
  const [paddockModal, setPaddockModal] = useState(null); // {} alta · { paddock } edición

  // Potreros del establecimiento activo
  const loadPaddocks = useCallback(
    async (selectId = null) => {
      if (!farmId) return;
      try {
        const list = (await getPaddocksList(farmId)) || [];
        setPaddocks(list);
        setCurrentPaddockId((current) => {
          if (selectId) return selectId;
          return list.some((p) => p.id === current) ? current : (list[0]?.id ?? null);
        });
      } catch (err) {
        setError(err.message);
      }
    },
    [farmId],
  );

  const loadMetrics = useCallback(async (id) => {
    try {
      setLoading(true);
      setError(null);
      const [result, history] = await Promise.all([
        getPaddockMetrics(id),
        getPaddockMovements(id),
      ]);
      setData(result);
      setMovements(history || []);
    } catch (err) {
      setError(err.message);
      setData(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    setData(null);
    setTransferMessage(null);
    loadPaddocks();
    if (farmId) {
      getZootechnicalAlerts(farmId)
        .then((res) => setAlertsData(res))
        .catch(() => setAlertsData(null));
    }
  }, [farmId, loadPaddocks]);

  useEffect(() => {
    if (currentPaddockId) loadMetrics(currentPaddockId);
  }, [currentPaddockId, loadMetrics]);

  // Destino elegido, o por defecto el primer potrero distinto del actual
  const destinationOptions = paddocks.filter((p) => p.id !== currentPaddockId);
  const effectiveTarget = destinationOptions.some((p) => String(p.id) === transferTarget)
    ? transferTarget
    : String(destinationOptions[0]?.id ?? "");

  const handleTransfer = async (animal) => {
    if (!effectiveTarget) return;
    try {
      setMovingId(animal.animalId);
      setTransferMessage(null);
      setError(null);
      await moveAnimalPaddock(animal.animalId, Number(effectiveTarget));
      const target = paddocks.find((p) => p.id === Number(effectiveTarget));
      setTransferMessage(`Caravana ${animal.rfidTag} trasladada a ${target?.name ?? "destino"}.`);
      await Promise.all([loadMetrics(currentPaddockId), loadPaddocks()]);
    } catch (err) {
      setError(`No se pudo trasladar el animal: ${err.message}`);
    } finally {
      setMovingId(null);
    }
  };

  return (
    <div>
      {/* Cabecera y acciones */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: "1.5rem",
          flexWrap: "wrap",
          gap: "1rem",
        }}
      >
        <div>
          <h1 style={{ fontSize: "1.5rem", fontWeight: 700 }}>
            Potreros
          </h1>
          <p style={{ color: "var(--text-muted)", fontSize: "0.9rem" }}>
            {activeFarm?.name} · {paddocks.length} potrero(s)
          </p>
        </div>

        <div style={{ display: "flex", gap: "0.5rem", alignItems: "center" }}>
          {/* Selector dinámico de potreros */}
          {paddocks.map((p) => (
            <button
              key={p.id}
              onClick={() => setCurrentPaddockId(p.id)}
              className={`badge ${currentPaddockId === p.id ? "badge-green" : ""}`}
              style={{
                padding: "0.5rem 1rem",
                cursor: "pointer",
                border: "1px solid var(--border-color)",
              }}
            >
              {p.name}
            </button>
          ))}

          {canWrite && (
          <button
            onClick={() => setPaddockModal({})}
            style={{
              display: "flex",
              alignItems: "center",
              gap: "0.3rem",
              backgroundColor: "var(--agro-green)",
              color: "#fff",
              border: "none",
              padding: "0.5rem 0.9rem",
              borderRadius: "6px",
              cursor: "pointer",
              fontWeight: 600,
              fontSize: "0.85rem",
            }}
          >
            <Plus size={16} /> Nuevo Potrero
          </button>
          )}
        </div>
      </div>

      <Notice type="success" onClose={() => setTransferMessage(null)}>
        {transferMessage}
      </Notice>
      <Notice type="error" onClose={() => setError(null)}>
        {error}
      </Notice>

      {paddocks.length === 0 && !loading && (
        <div className="card" style={{ color: "var(--text-muted)" }}>
          Este establecimiento todavía no tiene potreros cargados.
          {canWrite && " Creá el primero con «Nuevo Potrero»."}
        </div>
      )}

      {currentPaddockId && (() => {
        const current = paddocks.find((p) => p.id === currentPaddockId);
        if (!current) return null;
        return (
          <div className="card" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "0.75rem", padding: "0.85rem 1.1rem" }}>
            <div style={{ fontSize: "0.9rem" }}>
              <strong>{current.name}</strong>
              <span className="field-hint">
                {" "}· {PADDOCK_TYPE_LABELS[current.paddock_type]}
                {current.parent_name ? ` de ${current.parent_name}` : ""} · {Number(current.surface_ha).toLocaleString("es-AR")} ha
                {current.resource_type ? ` · ${current.resource_detail || RESOURCE_LABELS[current.resource_type]}` : ""}
                {current.target_rest_days ? ` · descanso objetivo ${current.target_rest_days} días` : ""}
                {current.has_geometry ? "" : " · sin dibujar en el mapa"}
              </span>
            </div>
            <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
              <Link to={`/pastoreo?potrero=${current.id}`} className="btn btn-secondary btn-sm">
                <History size={13} /> Historial de uso
              </Link>
              <Link to="/mapa" className="btn btn-secondary btn-sm">
                <MapIcon size={13} /> Mapa
              </Link>
              {canWrite && (
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setPaddockModal({ paddock: current })}>
                  <Pencil size={13} /> Editar datos
                </button>
              )}
            </div>
          </div>
        );
      })()}

      {/* Alertas Tempranas */}
      {alertsData && (
        <div style={{ marginBottom: "1.5rem" }}>
          {alertsData.totalAlerts === 0 ? (
            <div
              className="card"
              style={{
                display: "flex",
                alignItems: "center",
                gap: "0.75rem",
                borderLeft: "4px solid var(--agro-green)",
                backgroundColor: "var(--agro-green-soft)",
                padding: "1rem",
              }}
            >
              <CheckCircle2 size={20} color="var(--agro-green-dark)" />
              <span
                style={{
                  fontSize: "0.9rem",
                  color: "var(--agro-green-dark)",
                  fontWeight: 600,
                }}
              >
                Rodeo en condiciones óptimas: Sin animales en peso de faena
                inmediata ni desvíos de GDPV.
              </span>
            </div>
          ) : (
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: "0.75rem",
              }}
            >
              {alertsData.readyForSale.items.map((item) => (
                <div
                  key={item.animalId}
                  className="card"
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "0.75rem",
                    borderLeft: "4px solid var(--agro-amber)",
                    backgroundColor: "var(--agro-amber-soft)",
                    padding: "1rem",
                  }}
                >
                  <AlertTriangle size={20} color="var(--agro-amber)" />
                  <div style={{ fontSize: "0.9rem" }}>
                    <strong>Alerta Faena (Caravana {item.rfidTag}):</strong>{" "}
                    {item.currentWeight} kg alcanzados en {item.paddock}.{" "}
                    {item.reason}.
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {loading && <div className="card">Cargando métricas de pastoreo...</div>}
      {data && !loading && (
        <>
          <div className="grid-metrics">
            <div className="metric-card">
              <div className="metric-label">Cabezas y Peso Vivo</div>
              <div className="metric-value">{data.rodeo.totalCabezas} cab</div>
              <div className="metric-sub">
                Promedio: {data.rodeo.pesoPromedioKg} kg
              </div>
            </div>

            <div className="metric-card">
              <div className="metric-label">Carga Animal Instantánea</div>
              <div className="metric-value">
                {data.rodeo.cargaActualEvHa} EV/ha
              </div>
              <div className="metric-sub">
                Total: {data.rodeo.evTotal} Equivalencias Vaca
              </div>
            </div>

            <div className="metric-card">
              <div className="metric-label">Demanda de Materia Seca</div>
              <div className="metric-value">
                {data.demandaAlimenticia?.cmsLoteKgDia ?? 0} kg/día
              </div>
              <div className="metric-sub">
                Reserva 90d: {data.demandaAlimenticia?.reserva90DiasTnMs ?? 0}{" "}
                tn MS
              </div>
            </div>

            <div
              className="metric-card"
              style={{ borderLeft: "4px solid var(--agro-green)" }}
            >
              <div className="metric-label">Boyero Eléctrico</div>
              <div
                className="metric-value"
                style={{ color: "var(--agro-green)" }}
              >
                {data.pastoreoRotativo?.superficieFranjaDiariaM2 ?? 0} m²
              </div>
              <div className="metric-sub">
                Equivalente a{" "}
                {data.pastoreoRotativo?.superficieFranjaDiariaHa ?? 0} ha/día
              </div>
            </div>
          </div>

          {/* Tabla de Hacienda y Reasignación */}
          <div className="card">
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                marginBottom: "1rem",
              }}
            >
              <h3 style={{ fontSize: "1.1rem", fontWeight: 600 }}>
                Hacienda Asignada a {data.potrero.nombre}
              </h3>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "0.5rem",
                  fontSize: "0.85rem",
                }}
              >
                {canWrite && paddocks.length > 1 && (
                  <>
                    <span>Trasladar a:</span>
                    <select
                      value={effectiveTarget}
                      onChange={(e) => setTransferTarget(e.target.value)}
                      style={{ padding: "0.3rem 0.6rem" }}
                    >
                      {destinationOptions.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                    </select>
                  </>
                )}
              </div>
            </div>

            {data.lotes?.length > 0 && (
              <div style={{ marginBottom: "1rem" }}>
                {data.lotes.map((l) => (
                  <div key={l.groupId} className="stock-line">
                    <span>
                      <strong>{l.nombre}</strong> <span className="badge badge-blue">Lote</span>
                    </span>
                    <span>
                      <strong>{l.cabezas}</strong> cab. · {l.ev} EV
                    </span>
                  </div>
                ))}
                <p className="field-hint" style={{ marginTop: "0.4rem" }}>
                  Los lotes se mueven desde «Rodeo y lotes».
                </p>
              </div>
            )}

            {data.hacienda.length === 0 ? (
              <p style={{ color: "var(--text-muted)", fontSize: "0.9rem" }}>
                {data.lotes?.length > 0
                  ? "No hay animales con caravana individual en este potrero."
                  : "No hay animales asignados a este potrero actualmente."}
              </p>
            ) : (
              <div className="table-responsive">
                <table>
                  <thead>
                    <tr>
                      <th>Caravana RFID</th>
                      <th>Categoría</th>
                      <th>Último peso</th>
                      {canWrite && paddocks.length > 1 && <th>Acción</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {data.hacienda.map((animal) => (
                      <tr key={animal.animalId}>
                        <td style={{ fontFamily: "monospace" }}>{animal.rfidTag}</td>
                        <td>{animal.categoria}</td>
                        <td>
                          {animal.ultimoPesoKg !== null ? (
                            <strong>{animal.ultimoPesoKg} kg</strong>
                          ) : (
                            <span className="badge badge-amber">Sin pesaje</span>
                          )}
                        </td>
                        {canWrite && paddocks.length > 1 && (
                          <td>
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              disabled={movingId !== null}
                              onClick={() => handleTransfer(animal)}
                            >
                              <ArrowRightLeft size={14} />
                              {movingId === animal.animalId ? "Trasladando…" : "Trasladar"}
                            </button>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="card">
            <h3 style={{ fontSize: "1.1rem", fontWeight: 600, marginBottom: "1rem" }}>
              Historial de ocupación
            </h3>
            {movements.length === 0 ? (
              <p style={{ color: "var(--text-muted)", fontSize: "0.9rem" }}>
                Sin movimientos registrados para este potrero.
              </p>
            ) : (
              <div className="table-responsive">
                <table>
                  <thead>
                    <tr>
                      <th>Fecha</th>
                      <th>Movimiento</th>
                      <th>Hacienda</th>
                      <th>Origen → Destino</th>
                      <th>Registrado por</th>
                    </tr>
                  </thead>
                  <tbody>
                    {movements.map((m) => (
                      <tr key={m.id}>
                        <td>{new Date(m.moved_at).toLocaleString("es-AR")}</td>
                        <td>
                          <span className={`badge ${m.direction === "ENTRADA" ? "badge-green" : "badge-amber"}`}>
                            {m.direction === "ENTRADA" ? "Entrada" : "Salida"}
                          </span>
                        </td>
                        <td>
                          {m.group_name ? (
                            <span>
                              {m.group_name} ({m.quantity} cab.)
                            </span>
                          ) : (
                            <span style={{ fontFamily: "monospace" }}>{m.rfid_tag}</span>
                          )}
                        </td>
                        <td>
                          {m.event_type === "INGRESO" ? "Ingreso" : (m.from_paddock ?? "Sin potrero")} →{" "}
                          {m.to_paddock ?? "Egreso"}
                        </td>
                        <td>{m.created_by_name ?? m.notes ?? "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}

      {paddockModal && (
        <PaddockFormModal
          farmId={farmId}
          paddock={paddockModal.paddock ?? null}
          parents={paddocks.filter((p) => p.paddock_type === "POTRERO")}
          onClose={() => setPaddockModal(null)}
          onSaved={async () => {
            await loadPaddocks(paddockModal.paddock?.id ?? null);
            if (paddockModal.paddock) loadMetrics(paddockModal.paddock.id);
          }}
        />
      )}
    </div>
  );
}
