import { useMemo, useState } from "react";
import { ArrowDownCircle, ArrowUpCircle } from "lucide-react";
import Modal from "../ui/Modal";
import Notice from "../ui/Notice";
import MoneyFields from "./MoneyFields";
import { emptyMoney, moneyPayload, rememberRate } from "../../utils/moneyForm";
import { createTransaction } from "../../services/finance.service";
import { localDateValue } from "../../utils/format";

const ACTIVITY_LABELS = { GANADERIA: "Ganadería", AGRICULTURA: "Agricultura", GENERAL: "General (estructura)" };

/** Gasto o ingreso común (los de hacienda e insumos tienen su propio formulario). */
export default function TransactionModal({ farmId, direction, categories, counterparties, campaigns = [], defaults = {}, onClose, onSaved, onCounterpartyCreated }) {
  const list = useMemo(
    () => Object.entries(direction === "INGRESO" ? categories.income : categories.expense).filter(([k]) => !["COMPRA_HACIENDA", "VENTA_HACIENDA"].includes(k)),
    [categories, direction],
  );
  const [category, setCategory] = useState(defaults.category ?? list[0]?.[0] ?? "");
  const [activity, setActivity] = useState(defaults.activity ?? list[0]?.[1].activity ?? "GENERAL");
  const [campaignId, setCampaignId] = useState(defaults.campaignId ? String(defaults.campaignId) : "");
  const [description, setDescription] = useState("");
  const [money, setMoney] = useState(() => emptyMoney(localDateValue()));
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);
  const isIncome = direction === "INGRESO";

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await createTransaction({
        farmId,
        direction,
        category,
        activity: campaignId ? "AGRICULTURA" : activity,
        campaignId: campaignId ? Number(campaignId) : null,
        description: description.trim() || null,
        ...moneyPayload(money),
      });
      await rememberRate(farmId, money);
      onSaved();
      onClose();
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  };

  return (
    <Modal title={isIncome ? "Registrar ingreso" : "Registrar gasto"} icon={isIncome ? ArrowDownCircle : ArrowUpCircle} onClose={onClose} wide>
      <form onSubmit={submit}>
        <Notice type="error">{error}</Notice>
        <div className="form-grid">
          <div className="form-field">
            <label htmlFor="tx-cat">Categoría *</label>
            <select
              id="tx-cat"
              value={category}
              onChange={(e) => {
                setCategory(e.target.value);
                setActivity((isIncome ? categories.income : categories.expense)[e.target.value].activity);
              }}
            >
              {list.map(([k, c]) => (
                <option key={k} value={k}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>
          <div className="form-field">
            <label htmlFor="tx-act">Actividad</label>
            <select id="tx-act" value={campaignId ? "AGRICULTURA" : activity} disabled={Boolean(campaignId)} onChange={(e) => setActivity(e.target.value)}>
              {Object.entries(ACTIVITY_LABELS).map(([k, l]) => (
                <option key={k} value={k}>
                  {l}
                </option>
              ))}
            </select>
            <span className="field-hint">Se usa para el margen de cada actividad.</span>
          </div>
          {campaigns.length > 0 && (
            <div className="form-field">
              <label htmlFor="tx-camp">Campaña agrícola</label>
              <select id="tx-camp" value={campaignId} onChange={(e) => setCampaignId(e.target.value)}>
                <option value="">Ninguna</option>
                {campaigns.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
              <span className="field-hint">Suma al margen de esa campaña.</span>
            </div>
          )}
        </div>
        <div className="form-field">
          <label htmlFor="tx-desc">Detalle</label>
          <input id="tx-desc" maxLength={255} value={description} onChange={(e) => setDescription(e.target.value)} placeholder={isIncome ? "Ej.: Pastoreo de hacienda de terceros, marzo" : "Ej.: Sueldo encargado, noviembre"} />
        </div>
        <MoneyFields farmId={farmId} value={money} onChange={setMoney} counterparties={counterparties} onCounterpartyCreated={onCounterpartyCreated} direction={direction} />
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
