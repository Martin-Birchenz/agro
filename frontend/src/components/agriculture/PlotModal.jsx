import { useState } from "react";
import { LandPlot } from "lucide-react";
import Modal from "../ui/Modal";
import Notice from "../ui/Notice";
import { createPlot, createCampaign } from "../../services/agriculture.service";
import { CROP_LABELS, currentSeason } from "../../constants/agriculture";

/** Alta de un lote agrícola, con su primera campaña (opcional). */
export default function PlotModal({ farmId, onClose, onSaved }) {
  const [form, setForm] = useState({ name: "", surfaceHa: "", soilType: "", withCampaign: true, cropType: "SOJA_1RA", seasonYear: currentSeason(), targetYieldTnHa: "" });
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value });
  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const plot = await createPlot({ farmId, name: form.name.trim(), surfaceHa: Number(form.surfaceHa), soilType: form.soilType.trim() || null });
      if (form.withCampaign) {
        await createCampaign({
          plotId: plot.id,
          cropType: form.cropType,
          seasonYear: form.seasonYear,
          status: "PLANIFICADO",
          targetYieldTnHa: form.targetYieldTnHa ? Number(form.targetYieldTnHa) : null,
        });
      }
      onSaved();
      onClose();
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  };
  return (
    <Modal title="Nuevo lote agrícola" icon={LandPlot} onClose={onClose}>
      <form onSubmit={submit}>
        <Notice type="error">{error}</Notice>
        <div className="form-field">
          <label htmlFor="pl-name">Nombre *</label>
          <input id="pl-name" required minLength={2} maxLength={80} value={form.name} onChange={set("name")} placeholder="Ej.: Lote 3 - La Esquina" />
        </div>
        <div className="form-grid">
          <div className="form-field">
            <label htmlFor="pl-ha">Superficie (ha) *</label>
            <input id="pl-ha" type="number" required min="0.1" step="0.1" value={form.surfaceHa} onChange={set("surfaceHa")} />
            <span className="field-hint">Después lo podés dibujar en el mapa.</span>
          </div>
          <div className="form-field">
            <label htmlFor="pl-soil">Suelo</label>
            <input id="pl-soil" maxLength={60} value={form.soilType} onChange={set("soilType")} placeholder="Ej.: Argiudol vértico" />
          </div>
        </div>
        <label style={{ display: "flex", gap: "0.4rem", alignItems: "center", fontSize: "0.9rem", margin: "0.25rem 0 0.75rem" }}>
          <input type="checkbox" checked={form.withCampaign} onChange={set("withCampaign")} /> Cargar también la campaña
        </label>
        {form.withCampaign && (
          <div className="form-grid">
            <div className="form-field">
              <label htmlFor="pl-crop">Cultivo</label>
              <select id="pl-crop" value={form.cropType} onChange={set("cropType")}>
                {Object.entries(CROP_LABELS).map(([k, l]) => (
                  <option key={k} value={k}>
                    {l}
                  </option>
                ))}
              </select>
            </div>
            <div className="form-field">
              <label htmlFor="pl-season">Campaña</label>
              <input id="pl-season" required pattern="\d{4}/\d{4}" value={form.seasonYear} onChange={set("seasonYear")} />
            </div>
            <div className="form-field">
              <label htmlFor="pl-yield">Rinde esperado (tn/ha)</label>
              <input id="pl-yield" type="number" min="0" max="150" step="0.1" value={form.targetYieldTnHa} onChange={set("targetYieldTnHa")} />
            </div>
          </div>
        )}
        <div className="form-actions">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving ? "Guardando…" : "Guardar"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
