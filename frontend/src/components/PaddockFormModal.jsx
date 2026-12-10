import { useState } from "react";
import { Fence } from "lucide-react";
import Modal from "./ui/Modal";
import Notice from "./ui/Notice";
import { createPaddock, updatePaddock } from "../services/map.service";
import { PADDOCK_TYPE_LABELS, RESOURCE_LABELS } from "../constants/grazing";
import { areaHa } from "../utils/geo";

const num = (v) => (v === "" || v === null || v === undefined ? null : Number(v));
const ha = (n) => Number(n).toLocaleString("es-AR", { maximumFractionDigits: 2 });

/**
 * Alta o edición de un potrero, corral o parcela. Si viene `geometry` (dibujo
 * del mapa) propone la superficie calculada.
 * - paddock: potrero a editar (null para alta)
 * - parents: potreros que pueden contener parcelas
 */
export default function PaddockFormModal({ farmId, paddock = null, geometry = null, parents = [], defaults = {}, onClose, onSaved }) {
  const drawnHa = geometry ? Number(areaHa(geometry).toFixed(2)) : null;
  const [form, setForm] = useState(() => ({
    name: paddock?.name ?? "",
    paddockType: paddock?.paddock_type ?? paddock?.paddockType ?? defaults.paddockType ?? "POTRERO",
    parentPaddockId: String(paddock?.parent_paddock_id ?? paddock?.parentPaddockId ?? defaults.parentPaddockId ?? ""),
    surfaceHa: String(drawnHa ?? paddock?.surface_ha ?? paddock?.surfaceHa ?? ""),
    resourceType: paddock?.resource_type ?? paddock?.resourceType ?? "",
    resourceDetail: paddock?.resource_detail ?? paddock?.resourceDetail ?? "",
    availableForageKgHa: String(paddock?.available_forage_kg_ha ?? paddock?.availableForageKgHa ?? 3500),
    grazingEfficiencyPercent: String(paddock?.grazing_efficiency_percent ?? paddock?.grazingEfficiencyPercent ?? 55),
    targetRestDays: String(paddock?.target_rest_days ?? paddock?.targetRestDays ?? ""),
  }));
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const isParcel = form.paddockType === "PARCELA";
  const isCorral = form.paddockType === "CORRAL";
  const parentOptions = parents.filter((p) => p.id !== paddock?.id);

  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    const payload = {
      name: form.name.trim(),
      paddockType: form.paddockType,
      parentPaddockId: isParcel ? num(form.parentPaddockId) : null,
      surfaceHa: num(form.surfaceHa),
      resourceType: form.resourceType || null,
      resourceDetail: form.resourceDetail.trim() || null,
      availableForageKgHa: num(form.availableForageKgHa) ?? 0,
      grazingEfficiencyPercent: num(form.grazingEfficiencyPercent) ?? 55,
      targetRestDays: isCorral ? null : num(form.targetRestDays),
    };
    if (geometry) payload.geometry = geometry;
    try {
      if (paddock) await updatePaddock(paddock.id, payload);
      else await createPaddock({ farmId, ...payload });
      onSaved();
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title={paddock ? `Editar ${PADDOCK_TYPE_LABELS[form.paddockType].toLowerCase()}` : `Nuevo ${PADDOCK_TYPE_LABELS[form.paddockType].toLowerCase()}`} icon={Fence} onClose={onClose} wide>
      <form onSubmit={save}>
        <Notice type="error">{error}</Notice>
        <div className="form-grid">
          <div className="form-field">
            <label>Nombre *</label>
            <input required minLength={3} maxLength={100} value={form.name} onChange={set("name")} placeholder="Ej.: Potrero 4 - Alfalfa" />
          </div>
          <div className="form-field">
            <label>Tipo *</label>
            <select value={form.paddockType} onChange={set("paddockType")}>
              {Object.entries(PADDOCK_TYPE_LABELS).map(([k, v]) => (
                <option key={k} value={k} disabled={k === "PARCELA" && parentOptions.length === 0}>
                  {v}
                </option>
              ))}
            </select>
          </div>
          {isParcel && (
            <div className="form-field">
              <label>Potrero al que pertenece *</label>
              <select required value={form.parentPaddockId} onChange={set("parentPaddockId")}>
                <option value="">Seleccionar…</option>
                {parentOptions.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className="form-field">
            <label>Superficie (ha) *</label>
            <input type="number" required min="0.01" step="0.01" value={form.surfaceHa} onChange={set("surfaceHa")} />
            {drawnHa !== null && (
              <span className="field-hint">
                Calculada del dibujo: {ha(drawnHa)} ha
                {Number(form.surfaceHa) !== drawnHa && (
                  <>
                    {" · "}
                    <button type="button" className="link-button" onClick={() => setForm({ ...form, surfaceHa: String(drawnHa) })}>
                      usar esta
                    </button>
                  </>
                )}
              </span>
            )}
          </div>
        </div>

        {!isCorral && (
          <div className="form-grid">
            <div className="form-field">
              <label>Recurso forrajero</label>
              <select value={form.resourceType} onChange={set("resourceType")}>
                <option value="">Sin especificar</option>
                {Object.entries(RESOURCE_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
            <div className="form-field">
              <label>Detalle</label>
              <input maxLength={100} value={form.resourceDetail} onChange={set("resourceDetail")} placeholder="Ej.: Alfalfa 3er año, avena" />
            </div>
            <div className="form-field">
              <label>Forraje disponible (kg MS/ha)</label>
              <input type="number" min="0" max="30000" step="50" value={form.availableForageKgHa} onChange={set("availableForageKgHa")} />
            </div>
            <div className="form-field">
              <label>Eficiencia de cosecha (%)</label>
              <input type="number" min="1" max="100" step="1" value={form.grazingEfficiencyPercent} onChange={set("grazingEfficiencyPercent")} />
            </div>
            <div className="form-field">
              <label>Descanso objetivo (días)</label>
              <input type="number" min="1" max="730" step="1" value={form.targetRestDays} onChange={set("targetRestDays")} placeholder="Ej.: 35" />
              <span className="field-hint">Con este dato el potrero se marca «listo» al cumplir el descanso.</span>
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
