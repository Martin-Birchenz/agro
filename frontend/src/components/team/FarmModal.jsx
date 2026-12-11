import { useState } from "react";
import { Home } from "lucide-react";
import Modal from "../ui/Modal";
import Notice from "../ui/Notice";
import { createFarm, updateFarm } from "../../services/team.service";

/** Alta o edición de un establecimiento de la organización. */
export default function FarmModal({ clientId, farm, onClose, onSaved }) {
  const [form, setForm] = useState({ name: farm?.name ?? "", location: farm?.location ?? "", totalSurfaceHa: farm ? String(farm.total_surface_ha) : "" });
  const [error, setError] = useState(null);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const submit = async (e) => {
    e.preventDefault();
    const payload = { name: form.name.trim(), location: form.location.trim() || (farm ? null : undefined), totalSurfaceHa: Number(form.totalSurfaceHa) || 0 };
    try {
      if (farm) await updateFarm(farm.id, payload);
      else await createFarm(clientId, payload);
      onSaved();
      onClose();
    } catch (err) {
      setError(err.message);
    }
  };
  return (
    <Modal title={farm ? "Editar establecimiento" : "Nuevo establecimiento"} icon={Home} onClose={onClose}>
      <form onSubmit={submit}>
        <Notice type="error">{error}</Notice>
        <div className="form-field">
          <label htmlFor="fm-name">Nombre *</label>
          <input id="fm-name" required minLength={2} maxLength={120} value={form.name} onChange={set("name")} />
        </div>
        <div className="form-grid">
          <div className="form-field">
            <label htmlFor="fm-loc">Ubicación</label>
            <input id="fm-loc" maxLength={150} value={form.location} onChange={set("location")} placeholder="Ej.: Nogoyá, Entre Ríos" />
          </div>
          <div className="form-field">
            <label htmlFor="fm-ha">Superficie total (ha)</label>
            <input id="fm-ha" type="number" min="0" step="0.1" value={form.totalSurfaceHa} onChange={set("totalSurfaceHa")} />
          </div>
        </div>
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
