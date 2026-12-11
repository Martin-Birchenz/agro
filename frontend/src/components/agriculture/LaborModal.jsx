import { useEffect, useState } from "react";
import { Trash2, Plus, Wrench } from "lucide-react";
import Modal from "../ui/Modal";
import Notice from "../ui/Notice";
import { registerLabor } from "../../services/agriculture.service";
import { getFarmStock } from "../../services/stock.service";
import { LABOR_LABELS } from "../../constants/agriculture";
import { localDateValue } from "../../utils/format";
import { usd } from "../../utils/money";

/** Labor con su costo por hectárea y los insumos aplicados (se descuentan del galpón). */
export default function LaborModal({ farmId, campaign, onClose, onSaved }) {
  const surface = Number(campaign.surface_ha);
  const [form, setForm] = useState({ laborType: "PULVERIZACION", laborDate: localDateValue(), appliedSurfaceHa: String(surface), contractorName: "", laborCostUsdHa: "", notes: "" });
  const [supplies, setSupplies] = useState([]);
  const [stock, setStock] = useState([]);
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  useEffect(() => {
    getFarmStock(farmId)
      .then((r) => setStock((r || []).filter((i) => ["SEMILLA", "FERTILIZANTE", "FITOSANITARIO", "COMBUSTIBLE"].includes(i.category))))
      .catch((err) => setError(err.message));
  }, [farmId]);

  const ha = Number(form.appliedSurfaceHa) || 0;
  const supplyCost = supplies.reduce((a, s) => {
    const it = stock.find((i) => String(i.id) === s.stockItemId);
    return a + (it ? Number(s.dosePerHa || 0) * ha * Number(it.cost_per_unit_usd) : 0);
  }, 0);
  const laborCost = (Number(form.laborCostUsdHa) || 0) * ha;

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await registerLabor({
        campaignId: campaign.campaign_id ?? campaign.id,
        laborType: form.laborType,
        laborDate: form.laborDate,
        appliedSurfaceHa: ha,
        contractorName: form.contractorName.trim() || null,
        laborCostUsdHa: Number(form.laborCostUsdHa) || 0,
        notes: form.notes.trim() || null,
        supplies: supplies.filter((s) => s.stockItemId && s.dosePerHa).map((s) => ({ stockItemId: Number(s.stockItemId), dosePerHa: Number(s.dosePerHa) })),
      });
      onSaved();
      onClose();
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  };

  return (
    <Modal title={`Labor · ${campaign.plot_name}`} icon={Wrench} onClose={onClose} wide>
      <form onSubmit={submit}>
        <Notice type="error">{error}</Notice>
        <div className="form-grid">
          <div className="form-field">
            <label htmlFor="lb-type">Labor *</label>
            <select id="lb-type" value={form.laborType} onChange={set("laborType")}>
              {Object.entries(LABOR_LABELS).map(([k, l]) => (
                <option key={k} value={k}>
                  {l}
                </option>
              ))}
            </select>
          </div>
          <div className="form-field">
            <label htmlFor="lb-date">Fecha *</label>
            <input id="lb-date" type="date" required max={localDateValue()} value={form.laborDate} onChange={set("laborDate")} />
          </div>
          <div className="form-field">
            <label htmlFor="lb-ha">Superficie (ha) *</label>
            <input id="lb-ha" type="number" required min="0.1" max={surface} step="0.1" value={form.appliedSurfaceHa} onChange={set("appliedSurfaceHa")} />
            <span className="field-hint">El lote tiene {surface.toLocaleString("es-AR")} ha</span>
          </div>
          <div className="form-field">
            <label htmlFor="lb-contr">Contratista</label>
            <input id="lb-contr" maxLength={100} value={form.contractorName} onChange={set("contractorName")} />
          </div>
          <div className="form-field">
            <label htmlFor="lb-cost">Costo de la labor (USD/ha)</label>
            <input id="lb-cost" type="number" min="0" step="0.5" value={form.laborCostUsdHa} onChange={set("laborCostUsdHa")} />
            <span className="field-hint">Tarifa del contratista o costo propio. Si la pagás aparte, cargá el pago en Finanzas vinculado a la campaña y dejá esto en 0 para no contarlo dos veces.</span>
          </div>
        </div>

        <div className="form-field">
          <label>Insumos aplicados</label>
          {supplies.map((s, i) => {
            const it = stock.find((x) => String(x.id) === s.stockItemId);
            return (
              <div key={i} style={{ display: "grid", gridTemplateColumns: "1fr 120px auto 36px", gap: "0.4rem", alignItems: "center", marginBottom: "0.35rem" }}>
                <select value={s.stockItemId} required onChange={(e) => setSupplies(supplies.map((x, j) => (j === i ? { ...x, stockItemId: e.target.value } : x)))} aria-label="Insumo">
                  <option value="">Seleccionar…</option>
                  {stock.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.name} ({Number(x.current_quantity).toLocaleString("es-AR")} {x.unit_of_measure})
                    </option>
                  ))}
                </select>
                <input type="number" required min="0.001" step="0.001" placeholder="Dosis/ha" value={s.dosePerHa} onChange={(e) => setSupplies(supplies.map((x, j) => (j === i ? { ...x, dosePerHa: e.target.value } : x)))} aria-label="Dosis por hectárea" />
                <span className="field-hint">{it ? `${it.unit_of_measure}/ha · total ${(Number(s.dosePerHa || 0) * ha).toLocaleString("es-AR", { maximumFractionDigits: 2 })}` : ""}</span>
                <button type="button" className="icon-button" onClick={() => setSupplies(supplies.filter((_, j) => j !== i))} aria-label="Quitar insumo">
                  <Trash2 size={15} />
                </button>
              </div>
            );
          })}
          <button type="button" className="btn btn-secondary btn-sm" style={{ alignSelf: "flex-start" }} onClick={() => setSupplies([...supplies, { stockItemId: "", dosePerHa: "" }])}>
            <Plus size={13} /> Agregar insumo
          </button>
        </div>
        <p className="field-hint">
          Costo estimado: labor {usd(laborCost)} + insumos {usd(supplyCost)} = <strong>{usd(laborCost + supplyCost)}</strong> ({usd(ha ? (laborCost + supplyCost) / ha : 0, 1)}/ha). Los insumos se descuentan del galpón y su costo queda fijo a hoy.
        </p>
        <div className="form-field">
          <label htmlFor="lb-notes">Notas</label>
          <input id="lb-notes" maxLength={2000} value={form.notes} onChange={set("notes")} />
        </div>
        <div className="form-actions">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving ? "Guardando…" : "Registrar labor"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
