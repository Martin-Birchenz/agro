import { useEffect, useState } from "react";
import { History } from "lucide-react";
import Modal from "./ui/Modal";
import Notice from "./ui/Notice";
import { getStockMovements } from "../services/stock.service";

const TYPE_LABELS = {
  SALDO_INICIAL: "Saldo inicial",
  INGRESO: "Ingreso",
  CONSUMO: "Consumo",
  AJUSTE: "Ajuste",
  LABOR: "Labor agrícola",
  MIXER: "Carga de mixer",
  COMPRA: "Compra",
  COSECHA: "Cosecha",
};

/** Libro de movimientos de un insumo: cada entrada y salida con su origen. */
export default function StockMovementsModal({ item, onClose }) {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => {
    getStockMovements(item.id)
      .then(setRows)
      .catch((err) => setError(err.message));
  }, [item.id]);
  const q = (v) => Number(v).toLocaleString("es-AR", { maximumFractionDigits: 2 });
  return (
    <Modal title={`Movimientos · ${item.name}`} icon={History} onClose={onClose} wide>
      <Notice type="error">{error}</Notice>
      {!rows ? (
        <p className="field-hint">Cargando…</p>
      ) : rows.length === 0 ? (
        <p className="field-hint">Sin movimientos.</p>
      ) : (
        <div className="table-responsive" style={{ maxHeight: 440, overflowY: "auto" }}>
          <table>
            <thead>
              <tr>
                <th>Fecha</th>
                <th>Movimiento</th>
                <th style={{ textAlign: "right" }}>Cantidad</th>
                <th style={{ textAlign: "right" }}>Queda</th>
                <th>Registró</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((m) => (
                <tr key={m.id}>
                  <td>{new Date(m.created_at).toLocaleString("es-AR", { dateStyle: "short", timeStyle: "short" })}</td>
                  <td>
                    {TYPE_LABELS[m.movement_type] ?? m.movement_type}
                    {m.reason && <div className="field-hint">{m.reason}</div>}
                  </td>
                  <td style={{ textAlign: "right", color: Number(m.quantity_delta) < 0 ? "var(--danger)" : "var(--forest-600)", fontWeight: 600 }}>
                    {Number(m.quantity_delta) > 0 ? "+" : ""}
                    {q(m.quantity_delta)} {item.unit_of_measure}
                  </td>
                  <td style={{ textAlign: "right" }}>{q(m.quantity_after)}</td>
                  <td>{m.created_by_name ?? "Sistema"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="field-hint" style={{ marginTop: "0.5rem" }}>
        Últimos 100 movimientos. Las salidas por mixer, labores y tratamientos se generan solas; las compras se cargan en Finanzas.
      </p>
    </Modal>
  );
}
