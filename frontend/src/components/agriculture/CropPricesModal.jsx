import { useEffect, useState } from "react";
import { DollarSign } from "lucide-react";
import Modal from "../ui/Modal";
import Notice from "../ui/Notice";
import { getCropPrices, saveCropPrices } from "../../services/agriculture.service";
import { CROP_LABELS } from "../../constants/agriculture";

export default function CropPricesModal({ farmId, onClose, onSaved }) {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => {
    getCropPrices(farmId)
      .then((r) => setRows(r.map((p) => ({ ...p, value: p.usdPerTn === null ? "" : String(p.usdPerTn) }))))
      .catch((err) => setError(err.message));
  }, [farmId]);
  const save = async () => {
    try {
      await saveCropPrices(farmId, rows.filter((r) => r.value !== "").map((r) => ({ cropType: r.cropType, usdPerTn: Number(r.value) })));
      onSaved();
      onClose();
    } catch (err) {
      setError(err.message);
    }
  };
  return (
    <Modal title="Precios por cultivo" icon={DollarSign} onClose={onClose} wide>
      <Notice type="error">{error}</Notice>
      <p className="field-hint" style={{ marginBottom: "0.75rem" }}>
        USD por tonelada, puesto en el campo (precio pizarra menos flete si corresponde, o poné los gastos comerciales en cada campaña). Se usan para el margen y para valuar lo cosechado que queda en el galpón.
      </p>
      {rows && (
        <div className="month-inputs" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(170px, 1fr))" }}>
          {rows.map((r, i) => (
            <label key={r.cropType}>
              <span style={{ textTransform: "none" }}>
                {CROP_LABELS[r.cropType] ?? r.cropType}
                {r.isReference && r.value !== "" ? " (referencia)" : ""}
              </span>
              <input type="number" min="0" step="1" value={r.value} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, value: e.target.value, isReference: false } : x)))} />
            </label>
          ))}
        </div>
      )}
      <div className="form-actions">
        <button type="button" className="btn btn-secondary" onClick={onClose}>
          Cancelar
        </button>
        <button type="button" className="btn btn-primary" onClick={save} disabled={!rows}>
          Guardar precios
        </button>
      </div>
    </Modal>
  );
}
