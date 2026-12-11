import { useState } from "react";
import { Sprout } from "lucide-react";
import Modal from "../ui/Modal";
import Notice from "../ui/Notice";
import { createCampaign, updateCampaign } from "../../services/agriculture.service";
import { CROP_LABELS, CAMPAIGN_STATUS, currentSeason } from "../../constants/agriculture";

/** Alta o edición de una campaña (cultivo, estado, fechas, rinde esperado, gastos comerciales). */
export default function CampaignModal({ plot, campaign, onClose, onSaved }) {
  const [form, setForm] = useState({
    cropType: campaign?.crop_type ?? "SOJA_1RA",
    seasonYear: campaign?.season_year ?? currentSeason(),
    status: campaign?.status ?? campaign?.campaign_status ?? "PLANIFICADO",
    sowingDate: campaign?.sowing_date ?? "",
    targetYieldTnHa: campaign?.target_yield_tn_ha ?? "",
    commercialCostPct: campaign?.commercial_cost_pct ?? "",
    notes: campaign?.notes ?? "",
  });
  const [error, setError] = useState(null);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const num = (v) => (v === "" || v === null ? null : Number(v));
  const submit = async (e) => {
    e.preventDefault();
    const payload = {
      cropType: form.cropType,
      seasonYear: form.seasonYear,
      status: form.status,
      sowingDate: form.sowingDate || null,
      targetYieldTnHa: num(form.targetYieldTnHa),
      commercialCostPct: num(form.commercialCostPct),
    };
    try {
      if (campaign) await updateCampaign(campaign.id ?? campaign.campaign_id, { ...payload, notes: form.notes.trim() || null });
      else await createCampaign({ plotId: plot.plot_id ?? plot.id, ...payload });
      onSaved();
      onClose();
    } catch (err) {
      setError(err.message);
    }
  };
  return (
    <Modal title={campaign ? "Editar campaña" : `Nueva campaña · ${plot.plot_name ?? plot.name}`} icon={Sprout} onClose={onClose} wide>
      <form onSubmit={submit}>
        <Notice type="error">{error}</Notice>
        <div className="form-grid">
          <div className="form-field">
            <label htmlFor="cm-crop">Cultivo *</label>
            <select id="cm-crop" value={form.cropType} onChange={set("cropType")}>
              {Object.entries(CROP_LABELS).map(([k, l]) => (
                <option key={k} value={k}>
                  {l}
                </option>
              ))}
            </select>
          </div>
          <div className="form-field">
            <label htmlFor="cm-season">Campaña *</label>
            <input id="cm-season" required pattern="\d{4}/\d{4}" value={form.seasonYear} onChange={set("seasonYear")} />
          </div>
          <div className="form-field">
            <label htmlFor="cm-status">Estado</label>
            <select id="cm-status" value={form.status} onChange={set("status")}>
              {Object.entries(CAMPAIGN_STATUS).map(([k, s]) => (
                <option key={k} value={k}>
                  {s.label}
                </option>
              ))}
            </select>
            <span className="field-hint">Pasa a «Cosechado» solo al cargar la cosecha.</span>
          </div>
          <div className="form-field">
            <label htmlFor="cm-sow">Fecha de siembra</label>
            <input id="cm-sow" type="date" value={form.sowingDate ?? ""} onChange={set("sowingDate")} />
          </div>
          <div className="form-field">
            <label htmlFor="cm-yield">Rinde esperado (tn/ha)</label>
            <input id="cm-yield" type="number" min="0" max="150" step="0.1" value={form.targetYieldTnHa ?? ""} onChange={set("targetYieldTnHa")} />
          </div>
          <div className="form-field">
            <label htmlFor="cm-com">Gastos comerciales (%)</label>
            <input id="cm-com" type="number" min="0" max="60" step="0.5" value={form.commercialCostPct ?? ""} onChange={set("commercialCostPct")} />
            <span className="field-hint">Flete, comisión, secada, impuestos sobre la venta.</span>
          </div>
        </div>
        {campaign && (
          <div className="form-field">
            <label htmlFor="cm-notes">Notas</label>
            <input id="cm-notes" maxLength={1000} value={form.notes ?? ""} onChange={set("notes")} />
          </div>
        )}
        <div className="form-actions">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" className="btn btn-primary">
            Guardar
          </button>
        </div>
      </form>
    </Modal>
  );
}
