import { useState } from "react";
import { Contact } from "lucide-react";
import Modal from "../ui/Modal";
import Notice from "../ui/Notice";
import { createCounterparty, updateCounterparty } from "../../services/finance.service";

export default function CounterpartyModal({ farmId, counterparty, onClose, onSaved }) {
  const [form, setForm] = useState({
    name: counterparty?.name ?? "",
    kind: counterparty?.kind ?? "PROVEEDOR",
    taxId: counterparty?.tax_id ?? "",
    phone: counterparty?.phone ?? "",
    email: counterparty?.email ?? "",
    notes: counterparty?.notes ?? "",
  });
  const [error, setError] = useState(null);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const submit = async (e) => {
    e.preventDefault();
    const payload = { farmId, ...Object.fromEntries(Object.entries(form).map(([k, v]) => [k, typeof v === "string" ? v.trim() : v])) };
    try {
      if (counterparty) await updateCounterparty(counterparty.id, payload);
      else await createCounterparty(payload);
      onSaved();
      onClose();
    } catch (err) {
      setError(err.message);
    }
  };
  return (
    <Modal title={counterparty ? "Editar contacto" : "Nuevo proveedor o cliente"} icon={Contact} onClose={onClose}>
      <form onSubmit={submit}>
        <Notice type="error">{error}</Notice>
        <div className="form-field">
          <label htmlFor="cp-name">Nombre o razón social *</label>
          <input id="cp-name" required minLength={2} maxLength={150} value={form.name} onChange={set("name")} />
        </div>
        <div className="form-grid">
          <div className="form-field">
            <label htmlFor="cp-kind">Tipo *</label>
            <select id="cp-kind" value={form.kind} onChange={set("kind")}>
              <option value="PROVEEDOR">Proveedor</option>
              <option value="CLIENTE">Cliente</option>
              <option value="AMBOS">Proveedor y cliente</option>
            </select>
          </div>
          <div className="form-field">
            <label htmlFor="cp-tax">CUIT</label>
            <input id="cp-tax" maxLength={20} value={form.taxId} onChange={set("taxId")} />
          </div>
          <div className="form-field">
            <label htmlFor="cp-phone">Teléfono</label>
            <input id="cp-phone" maxLength={50} value={form.phone} onChange={set("phone")} />
          </div>
          <div className="form-field">
            <label htmlFor="cp-email">Email</label>
            <input id="cp-email" type="email" maxLength={150} value={form.email} onChange={set("email")} />
          </div>
        </div>
        <div className="form-field">
          <label htmlFor="cp-notes">Notas</label>
          <input id="cp-notes" maxLength={500} value={form.notes} onChange={set("notes")} placeholder="Ej.: CBU, condiciones de pago" />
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
