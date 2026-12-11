import { useEffect, useState } from "react";
import { Wheat } from "lucide-react";
import Modal from "../ui/Modal";
import Notice from "../ui/Notice";
import { registerHarvest } from "../../services/agriculture.service";
import { getFarmStock } from "../../services/stock.service";
import { HARVEST_DESTINATIONS, FORAGE_CROPS, CROP_LABELS } from "../../constants/agriculture";
import { localDateValue } from "../../utils/format";

/** Cosecha (total o parcial). Si queda en el campo, entra al galpón como grano o reserva. */
export default function HarvestModal({ farmId, campaign, onClose, onSaved }) {
  const forage = FORAGE_CROPS.has(campaign.crop_type);
  const [form, setForm] = useState({ harvestDate: localDateValue(), tn: "", destination: forage ? "RESERVA_FORRAJERA" : "VENTA", stockItemId: "", dryMatterPercent: forage ? "35" : "88", moisturePct: "", notes: "" });
  const [items, setItems] = useState([]);
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const toStock = form.destination === "GALPON" || form.destination === "RESERVA_FORRAJERA";
  const surface = Number(campaign.surface_ha);

  useEffect(() => {
    getFarmStock(farmId)
      .then((r) => setItems((r || []).filter((i) => ["GRANO", "FORRAJE", "RACION"].includes(i.category) && ["kg", "tn", "t"].includes(String(i.unit_of_measure).toLowerCase()))))
      .catch(() => {});
  }, [farmId]);

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await registerHarvest(campaign.campaign_id ?? campaign.id, {
        harvestDate: form.harvestDate,
        tn: Number(form.tn),
        destination: form.destination,
        stockItemId: toStock && form.stockItemId ? Number(form.stockItemId) : null,
        dryMatterPercent: toStock && !form.stockItemId ? Number(form.dryMatterPercent) : null,
        moisturePct: form.moisturePct ? Number(form.moisturePct) : null,
        notes: form.notes.trim() || null,
      });
      onSaved();
      onClose();
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  };

  return (
    <Modal title={`Cosecha · ${campaign.plot_name}`} icon={Wheat} onClose={onClose}>
      <form onSubmit={submit}>
        <Notice type="error">{error}</Notice>
        <p className="field-hint" style={{ marginBottom: "0.75rem" }}>
          {CROP_LABELS[campaign.crop_type]} {campaign.season_year} · {surface.toLocaleString("es-AR")} ha. Si se cosecha en partes, cargá cada una.
        </p>
        <div className="form-grid">
          <div className="form-field">
            <label htmlFor="hv-date">Fecha *</label>
            <input id="hv-date" type="date" required max={localDateValue()} value={form.harvestDate} onChange={set("harvestDate")} />
          </div>
          <div className="form-field">
            <label htmlFor="hv-tn">Toneladas *</label>
            <input id="hv-tn" type="number" required min="0.01" step="0.01" value={form.tn} onChange={set("tn")} />
            {Number(form.tn) > 0 && <span className="field-hint">{(Number(form.tn) / surface).toLocaleString("es-AR", { maximumFractionDigits: 2 })} tn/ha</span>}
          </div>
          <div className="form-field">
            <label htmlFor="hv-moist">Humedad (%)</label>
            <input id="hv-moist" type="number" min="0" max="60" step="0.1" value={form.moisturePct} onChange={set("moisturePct")} />
          </div>
        </div>
        <div className="form-field">
          <label htmlFor="hv-dest">Destino *</label>
          <select id="hv-dest" value={form.destination} onChange={set("destination")}>
            {Object.entries(HARVEST_DESTINATIONS).map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </select>
          {!toStock && <span className="field-hint">El importe de la venta se carga en Finanzas como ingreso vinculado a esta campaña.</span>}
        </div>
        {toStock && (
          <div className="form-grid">
            <div className="form-field">
              <label htmlFor="hv-item">Entra al galpón como</label>
              <select id="hv-item" value={form.stockItemId} onChange={set("stockItemId")}>
                <option value="">Insumo nuevo (se crea solo)</option>
                {items.map((i) => (
                  <option key={i.id} value={i.id}>
                    Sumar a {i.name}
                  </option>
                ))}
              </select>
              <span className="field-hint">El insumo nuevo se valúa al precio del cultivo y queda disponible para dietas.</span>
            </div>
            {!form.stockItemId && (
              <div className="form-field">
                <label htmlFor="hv-dm">% Materia seca</label>
                <input id="hv-dm" type="number" min="1" max="100" step="1" value={form.dryMatterPercent} onChange={set("dryMatterPercent")} />
              </div>
            )}
          </div>
        )}
        <div className="form-field">
          <label htmlFor="hv-notes">Notas</label>
          <input id="hv-notes" maxLength={500} value={form.notes} onChange={set("notes")} placeholder="Ej.: Carta de porte, silo bolsa N° 3" />
        </div>
        <div className="form-actions">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving ? "Guardando…" : "Registrar cosecha"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
