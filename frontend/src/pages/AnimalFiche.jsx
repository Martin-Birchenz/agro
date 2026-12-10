import { useState } from "react";
import {
  getAnimalFiche,
  getCategories,
  registerAnimalManual,
  voidWeighing,
} from "../services/weighing.service";
import { getPaddocksList } from "../services/paddock.service";
import { downloadWeighingsCsv } from "../services/report.service";
import { useFarm } from "../context/FarmContext";
import ManualWeighingModal from "../components/ManualWeighingModal";
import Notice from "../components/ui/Notice";
import { UserPlus, X, Download, Scale, Ban } from "lucide-react";

const EMPTY_FORM = {
  rfidTag: "",
  visualTag: "",
  categoryId: "",
  paddockId: "",
  sex: "MACHO",
  initialWeight: 200,
  targetSaleWeight: 340,
  targetGdpv: 0.85,
};

export default function AnimalFiche() {
  const { activeFarm, canWrite } = useFarm();
  const farmId = activeFarm?.id;

  const [rfidTag, setRfidTag] = useState("");
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [successMsg, setSuccessMsg] = useState(null);

  // Estados del modal de alta de animal
  const [showModal, setShowModal] = useState(false);
  const [categories, setCategories] = useState([]);
  const [paddocks, setPaddocks] = useState([]);
  const [modalLoading, setModalLoading] = useState(false);
  const [modalError, setModalError] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);

  // Estado del modal de pesaje manual
  const [showWeighingModal, setShowWeighingModal] = useState(false);

  const fetchFiche = async (tag) => {
    const clean = tag.trim();
    if (!/^\d{15}$/.test(clean)) {
      setError("Ingresá una caravana RFID de 15 dígitos.");
      return;
    }
    try {
      setLoading(true);
      setError(null);
      setData(await getAnimalFiche(clean));
    } catch (err) {
      setError(err.message);
      setData(null);
    } finally {
      setLoading(false);
    }
  };

  const openRegisterModal = async () => {
    try {
      setModalError(null);
      const [cats, pads] = await Promise.all([getCategories(), getPaddocksList(farmId)]);
      setCategories(cats || []);
      setPaddocks(pads || []);
      setForm({ ...EMPTY_FORM, categoryId: cats?.[0]?.id ?? "" });
      setShowModal(true);
    } catch (err) {
      setError(`No se pudieron cargar categorías y potreros: ${err.message}`);
    }
  };

  const handleRegisterAnimal = async (e) => {
    e.preventDefault();
    setModalLoading(true);
    setModalError(null);
    try {
      const tag = form.rfidTag.trim();
      await registerAnimalManual({
        farmId,
        rfidTag: tag,
        visualTag: form.visualTag.trim() || null,
        categoryId: Number(form.categoryId),
        paddockId: form.paddockId ? Number(form.paddockId) : null,
        sex: form.sex,
        initialWeight: Number(form.initialWeight),
        targetSaleWeight: Number(form.targetSaleWeight),
        targetGdpv: Number(form.targetGdpv),
      });
      setShowModal(false);
      setSuccessMsg(`Animal ${tag} registrado con éxito.`);
      setRfidTag(tag);
      fetchFiche(tag);
    } catch (err) {
      setModalError(err.message);
    } finally {
      setModalLoading(false);
    }
  };

  const handleWeighingSuccess = (weighingResult) => {
    setSuccessMsg(
      `Pesaje de ${weighingResult.currentWeightKg} kg registrado para la caravana ${weighingResult.rfidTag}.`,
    );
    setRfidTag(weighingResult.rfidTag);
    fetchFiche(weighingResult.rfidTag);
  };

  const handleVoid = async (weighing) => {
    const reason = window.prompt(
      `Motivo para anular el pesaje de ${weighing.weight} kg (queda en el historial, pero deja de usarse en los cálculos):`,
    );
    if (!reason || reason.trim().length < 3) return;
    try {
      await voidWeighing(weighing.id, reason.trim());
      setSuccessMsg(`Pesaje de ${weighing.weight} kg anulado.`);
      fetchFiche(data.trazabilidad.rfidTag);
    } catch (err) {
      setError(err.message);
    }
  };

  const handleExport = async () => {
    try {
      await downloadWeighingsCsv(farmId);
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
          marginBottom: "1.5rem",
          flexWrap: "wrap",
          gap: "1rem",
        }}
      >
        <div>
          <h1 style={{ fontSize: "1.5rem", fontWeight: 700 }}>
            Trazabilidad Individual ISO 11784/11785
          </h1>
          <p style={{ color: "var(--text-muted)", fontSize: "0.9rem" }}>
            Evolución cronológica y métricas zootécnicas
          </p>
        </div>

        <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
          <input
            type="text"
            value={rfidTag}
            onChange={(e) => setRfidTag(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && fetchFiche(rfidTag)}
            inputMode="numeric"
            placeholder="Caravana RFID (15 dígitos)"
            style={{
              padding: "0.5rem 1rem",
              borderRadius: "6px",
              border: "1px solid var(--border-color)",
              fontSize: "0.9rem",
              width: "220px",
            }}
          />
          <button
            onClick={() => fetchFiche(rfidTag)}
            style={{
              backgroundColor: "var(--agro-green)",
              color: "#fff",
              border: "none",
              padding: "0.5rem 1rem",
              borderRadius: "6px",
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            Consultar
          </button>
          {canWrite && (
          <>
          <button
            onClick={() => setShowWeighingModal(true)}
            style={{
              display: "flex",
              alignItems: "center",
              gap: "0.4rem",
              backgroundColor: "var(--agro-green-dark, #15803d)",
              color: "#fff",
              border: "none",
              padding: "0.5rem 1rem",
              borderRadius: "6px",
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            <Scale size={16} /> Cargar Pesaje
          </button>
          <button
            onClick={openRegisterModal}
            style={{
              display: "flex",
              alignItems: "center",
              gap: "0.4rem",
              backgroundColor: "var(--agro-blue)",
              color: "#fff",
              border: "none",
              padding: "0.5rem 1rem",
              borderRadius: "6px",
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            <UserPlus size={16} /> + Registrar Animal
          </button>
          </>
          )}
        </div>
      </div>

      <Notice type="success" onClose={() => setSuccessMsg(null)}>
        {successMsg}
      </Notice>
      <Notice type="error" onClose={() => setError(null)}>
        {error}
      </Notice>
      {loading && <div className="card">Cargando ficha zootécnica...</div>}
      {!data && !loading && !error && (
        <div className="card" style={{ color: "var(--text-muted)" }}>
          Ingresá una caravana RFID y presioná «Consultar» para ver su ficha.
        </div>
      )}

      {data && (
        <>
          <div className="grid-metrics">
            <div className="metric-card">
              <div className="metric-label">Caravana RFID</div>
              <div className="metric-value" style={{ fontSize: "1.3rem" }}>
                {data.trazabilidad.rfidTag}
              </div>
              <div className="metric-sub">
                {data.trazabilidad.categoria} ({data.trazabilidad.sexo})
                {data.trazabilidad.potrero ? ` · ${data.trazabilidad.potrero}` : " · Sin potrero"}
              </div>
              {data.trazabilidad.requiereRevision && (
                <span className="badge badge-amber" style={{ marginTop: "0.4rem" }}>
                  Alta automática por balanza: revisar categoría
                </span>
              )}
            </div>

            <div className="metric-card">
              <div className="metric-label">Último Peso Registrado</div>
              <div className="metric-value">
                {data.estadoActual?.ultimoPesoKg ?? "--"} kg
              </div>
              <div className="metric-sub">
                Meta de venta: {data.objetivos.pesoVentaObjetivoKg} kg
              </div>
            </div>

            <div
              className="metric-card"
              style={{ borderLeft: "4px solid var(--agro-blue)" }}
            >
              <div className="metric-label">GDPV Lograda (Módulo 06)</div>
              <div
                className="metric-value"
                style={{ color: "var(--agro-blue)" }}
              >
                {data.estadoActual?.gdpvActualGramosDia ?? "--"} g/día
              </div>
              <div className="metric-sub">
                Objetivo: {data.objetivos.gdpvObjetivoKgDia * 1000} g/día
              </div>
            </div>

            <div className="metric-card">
              <div className="metric-label">Proyección a Venta/Faena</div>
              <div className="metric-value">
                {data.estadoActual?.diasRestantesFaena ?? "--"} días
              </div>
              <div className="metric-sub">
                Estimado al ritmo de ganancia real
              </div>
            </div>
          </div>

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
                Serie Histórica de Balanza
              </h3>
              <button type="button" className="btn btn-secondary btn-sm" onClick={handleExport}>
                <Download size={16} /> Exportar CSV (Excel)
              </button>
            </div>
            <div className="table-responsive">
              <table>
                <thead>
                  <tr>
                    <th>Transacción</th>
                    <th>Fecha y Hora</th>
                    <th>Peso (kg)</th>
                    <th>Días</th>
                    <th>Ganancia (kg)</th>
                    <th>GDPV Real (g/día)</th>
                    <th>Δ Brecha (g/día)</th>
                    <th>Estado</th>
                  </tr>
                </thead>
                <tbody>
                  {data.pesajesHistoricos.map((p) => (
                    <tr key={p.id} className={p.is_voided ? "row-muted" : ""}>
                      <td style={{ fontFamily: "monospace" }}>
                        {p.client_transaction_id}
                      </td>
                      <td>{new Date(p.weighed_at).toLocaleString("es-AR")}</td>
                      <td>
                        <strong>{p.weight} kg</strong>
                      </td>
                      <td>{p.days_elapsed ?? "-"}</td>
                      <td>
                        {p.weight_gain !== null
                          ? `${p.weight_gain > 0 ? "+" : ""}${p.weight_gain} kg`
                          : "-"}
                      </td>
                      <td>
                        {p.gdpv_real !== null && !p.is_voided ? (
                          <span className="badge badge-green">
                            {p.gdpv_real} g/d
                          </span>
                        ) : (
                          <span style={{ color: "var(--text-muted)" }}>
                            {p.is_voided ? "—" : "Base inicial"}
                          </span>
                        )}
                      </td>
                      <td>{p.gdpv_gap !== null ? `${p.gdpv_gap} g/d` : "-"}</td>
                      <td style={{ textDecoration: "none" }}>
                        {p.is_voided ? (
                          <span className="badge badge-red" title={p.voided_reason ?? ""}>
                            Anulado
                          </span>
                        ) : canWrite ? (
                          <button
                            type="button"
                            className="btn btn-danger btn-sm"
                            onClick={() => handleVoid(p)}
                            title="Anular pesaje"
                          >
                            <Ban size={13} /> Anular
                          </button>
                        ) : (
                          <span className="badge badge-green">Válido</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {data.movimientos?.length > 0 && (
            <div className="card">
              <h3 style={{ fontSize: "1.1rem", fontWeight: 600, marginBottom: "1rem" }}>
                Movimientos entre potreros
              </h3>
              <div className="table-responsive">
                <table>
                  <thead>
                    <tr>
                      <th>Fecha</th>
                      <th>Origen</th>
                      <th>Destino</th>
                      <th>Nota</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.movimientos.map((m) => (
                      <tr key={m.id}>
                        <td>{new Date(m.moved_at).toLocaleString("es-AR")}</td>
                        <td>{m.from_paddock ?? "Ingreso"}</td>
                        <td>{m.to_paddock ?? "Egreso"}</td>
                        <td>{m.notes ?? "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}

      {/* Modal de Registro de Animal Nuevo */}
      {showModal && (
        <div
          style={{
            position: "fixed",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: "rgba(0,0,0,0.5)",
            display: "flex",
            justifyContent: "center",
            alignItems: "center",
            zIndex: 1000,
          }}
        >
          <div
            style={{
              background: "#fff",
              padding: "2rem",
              borderRadius: "8px",
              width: "90%",
              maxWidth: "550px",
              maxHeight: "90vh",
              overflowY: "auto",
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                marginBottom: "1rem",
              }}
            >
              <h3 style={{ fontSize: "1.2rem", fontWeight: 700 }}>
                Registrar Animal Manualmente
              </h3>
              <button
                onClick={() => setShowModal(false)}
                style={{
                  border: "none",
                  background: "transparent",
                  cursor: "pointer",
                }}
              >
                <X size={20} />
              </button>
            </div>

            <form
              onSubmit={handleRegisterAnimal}
              style={{ display: "flex", flexDirection: "column", gap: "1rem" }}
            >
              <Notice type="error">{modalError}</Notice>
              <div>
                <label className="metric-label">
                  Caravana RFID (15 dígitos)
                </label>
                <input
                  type="text"
                  required
                  maxLength={15}
                  minLength={15}
                  placeholder="Ej: 982000123456789"
                  value={form.rfidTag}
                  onChange={(e) =>
                    setForm({ ...form, rfidTag: e.target.value })
                  }
                  style={{
                    width: "100%",
                    padding: "0.5rem",
                    borderRadius: "4px",
                    border: "1px solid var(--border-color)",
                    marginTop: "0.25rem",
                  }}
                />
              </div>

              <div>
                <label className="metric-label">
                  Caravana Visual (Opcional)
                </label>
                <input
                  type="text"
                  placeholder="Ej: ROJO-45"
                  value={form.visualTag}
                  onChange={(e) =>
                    setForm({ ...form, visualTag: e.target.value })
                  }
                  style={{
                    width: "100%",
                    padding: "0.5rem",
                    borderRadius: "4px",
                    border: "1px solid var(--border-color)",
                    marginTop: "0.25rem",
                  }}
                />
              </div>

              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "1fr 1fr",
                  gap: "1rem",
                }}
              >
                <div>
                  <label className="metric-label">Categoría</label>
                  <select
                    value={form.categoryId}
                    onChange={(e) =>
                      setForm({ ...form, categoryId: e.target.value })
                    }
                    style={{
                      width: "100%",
                      padding: "0.5rem",
                      borderRadius: "4px",
                      border: "1px solid var(--border-color)",
                      marginTop: "0.25rem",
                    }}
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.ev_coefficient} EV)
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="metric-label">Potrero Inicial</label>
                  <select
                    value={form.paddockId}
                    onChange={(e) =>
                      setForm({ ...form, paddockId: e.target.value })
                    }
                    style={{
                      width: "100%",
                      padding: "0.5rem",
                      borderRadius: "4px",
                      border: "1px solid var(--border-color)",
                      marginTop: "0.25rem",
                    }}
                  >
                    <option value="">Sin asignar</option>
                    {paddocks.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="metric-label">Sexo</label>
                  <select
                    value={form.sex}
                    onChange={(e) => setForm({ ...form, sex: e.target.value })}
                    style={{
                      width: "100%",
                      padding: "0.5rem",
                      borderRadius: "4px",
                      border: "1px solid var(--border-color)",
                      marginTop: "0.25rem",
                    }}
                  >
                    <option value="MACHO">Macho</option>
                    <option value="HEMBRA">Hembra</option>
                  </select>
                </div>
              </div>

              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "1fr 1fr",
                  gap: "1rem",
                }}
              >
                <div>
                  <label className="metric-label">Peso Inicial Base (kg)</label>
                  <input
                    type="number"
                    step="0.5"
                    required
                    value={form.initialWeight}
                    onChange={(e) =>
                      setForm({ ...form, initialWeight: e.target.value })
                    }
                    style={{
                      width: "100%",
                      padding: "0.5rem",
                      borderRadius: "4px",
                      border: "1px solid var(--border-color)",
                      marginTop: "0.25rem",
                    }}
                  />
                </div>

                <div>
                  <label className="metric-label">Meta Peso Venta (kg)</label>
                  <input
                    type="number"
                    step="1"
                    required
                    value={form.targetSaleWeight}
                    onChange={(e) =>
                      setForm({ ...form, targetSaleWeight: e.target.value })
                    }
                    style={{
                      width: "100%",
                      padding: "0.5rem",
                      borderRadius: "4px",
                      border: "1px solid var(--border-color)",
                      marginTop: "0.25rem",
                    }}
                  />
                </div>
              </div>

              <div
                style={{
                  display: "flex",
                  justifyContent: "flex-end",
                  gap: "0.5rem",
                  marginTop: "1rem",
                }}
              >
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  style={{
                    padding: "0.5rem 1rem",
                    border: "1px solid var(--border-color)",
                    background: "#fff",
                    borderRadius: "4px",
                    cursor: "pointer",
                  }}
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={modalLoading}
                  style={{
                    padding: "0.5rem 1rem",
                    background: "var(--agro-blue)",
                    color: "#fff",
                    border: "none",
                    borderRadius: "4px",
                    cursor: "pointer",
                    fontWeight: 600,
                  }}
                >
                  {modalLoading ? "Registrando..." : "Guardar Animal"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal de Carga de Pesajes */}
      {showWeighingModal && (
        <ManualWeighingModal
          isOpen
          defaultRfid={data?.trazabilidad.rfidTag ?? rfidTag}
          onClose={() => setShowWeighingModal(false)}
          onSuccess={handleWeighingSuccess}
        />
      )}
    </div>
  );
}
