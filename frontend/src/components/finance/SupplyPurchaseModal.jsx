import { useEffect, useState } from "react";
import { PackagePlus } from "lucide-react";
import Modal from "../ui/Modal";
import Notice from "../ui/Notice";
import MoneyFields from "./MoneyFields";
import { emptyMoney, moneyPayload, rememberRate } from "../../utils/moneyForm";
import { registerSupplyPurchase } from "../../services/finance.service";
import { getFarmStock } from "../../services/stock.service";
import { localDateValue } from "../../utils/format";
import { usd } from "../../utils/money";

/** Compra de insumos: entran al galpón y el costo pasa a ser el promedio. */
export default function SupplyPurchaseModal({ farmId, counterparties, stockItemId, onClose, onSaved, onCounterpartyCreated }) {
  const [items, setItems] = useState([]);
  const [itemId, setItemId] = useState(stockItemId ? String(stockItemId) : "");
  const [quantity, setQuantity] = useState("");
  const [description, setDescription] = useState("");
  const [money, setMoney] = useState(() => emptyMoney(localDateValue()));
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    getFarmStock(farmId)
      .then((r) => setItems(r || []))
      .catch((err) => setError(err.message));
  }, [farmId]);

  const item = items.find((i) => String(i.id) === itemId);
  const amountUsd = money.currency === "USD" ? Number(money.amount) : Number(money.amount) / Number(money.exchangeRate);
  const unit = Number(quantity) > 0 && amountUsd > 0 ? amountUsd / Number(quantity) : null;

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await registerSupplyPurchase({ farmId, stockItemId: Number(itemId), quantity: Number(quantity), description: description.trim() || null, ...moneyPayload(money) });
      await rememberRate(farmId, money);
      onSaved();
      onClose();
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  };

  return (
    <Modal title="Compra de insumos" icon={PackagePlus} onClose={onClose} wide>
      <form onSubmit={submit}>
        <Notice type="error">{error}</Notice>
        <div className="form-grid">
          <div className="form-field">
            <label htmlFor="sp-item">Insumo *</label>
            <select id="sp-item" required value={itemId} onChange={(e) => setItemId(e.target.value)}>
              <option value="">Seleccionar…</option>
              {items.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.name} ({Number(i.current_quantity).toLocaleString("es-AR")} {i.unit_of_measure})
                </option>
              ))}
            </select>
            <span className="field-hint">¿No está? Crealo primero en «Galpón e Insumos».</span>
          </div>
          <div className="form-field">
            <label htmlFor="sp-qty">Cantidad comprada *{item ? ` (${item.unit_of_measure})` : ""}</label>
            <input id="sp-qty" type="number" required min="0.01" step="0.01" value={quantity} onChange={(e) => setQuantity(e.target.value)} />
            {item && unit !== null && (
              <span className="field-hint">
                {usd(unit, 2)} por {item.unit_of_measure} · hoy {usd(item.cost_per_unit_usd, 2)}
              </span>
            )}
          </div>
        </div>
        <MoneyFields farmId={farmId} value={money} onChange={setMoney} counterparties={counterparties} onCounterpartyCreated={onCounterpartyCreated} direction="EGRESO" amountHint="Importe total de la compra" />
        <div className="form-field">
          <label htmlFor="sp-desc">Detalle</label>
          <input id="sp-desc" maxLength={255} value={description} onChange={(e) => setDescription(e.target.value)} />
        </div>
        <div className="form-actions">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving ? "Guardando…" : "Registrar compra"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
