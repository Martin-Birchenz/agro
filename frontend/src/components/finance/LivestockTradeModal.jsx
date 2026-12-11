import { useEffect, useState } from "react";
import { Beef, TriangleAlert } from "lucide-react";
import Modal from "../ui/Modal";
import Notice from "../ui/Notice";
import MoneyFields from "./MoneyFields";
import { emptyMoney, moneyPayload, rememberRate } from "../../utils/moneyForm";
import { registerLivestockTrade, getWithdrawals } from "../../services/finance.service";
import { getGroups, getCategories } from "../../services/herd.service";
import { localDateTimeValue } from "../../utils/format";
import { money as fmtMoney } from "../../utils/money";

/** Venta o compra de hacienda: mueve el stock del lote y registra el importe juntos. */
export default function LivestockTradeModal({ farmId, type, counterparties, onClose, onSaved, onCounterpartyCreated }) {
  const isSale = type === "VENTA";
  const [groups, setGroups] = useState([]);
  const [categories, setCategories] = useState([]);
  const [form, setForm] = useState({ occurredAt: localDateTimeValue(), groupId: "", categoryId: "", heads: "", avgWeightKg: "", pricing: "POR_KG", unitPrice: "", description: "" });
  const [money, setMoney] = useState(() => ({ ...emptyMoney(""), currency: "ARS" }));
  const [withdrawals, setWithdrawals] = useState([]);
  const [confirmW, setConfirmW] = useState(false);
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  useEffect(() => {
    Promise.all([getGroups(farmId), getCategories()])
      .then(([g, c]) => {
        setGroups(g || []);
        setCategories(c || []);
      })
      .catch((err) => setError(err.message));
  }, [farmId]);

  useEffect(() => {
    if (!isSale || !form.groupId) return undefined;
    let alive = true;
    getWithdrawals(form.groupId)
      .then((w) => alive && setWithdrawals(w || []))
      .catch(() => alive && setWithdrawals([]));
    return () => {
      alive = false;
    };
  }, [form.groupId, isSale]);

  const group = groups.find((g) => String(g.id) === form.groupId);
  // En la venta, solo las categorías que el lote tiene
  const options = isSale && group ? categories.filter((c) => group.stock?.some((s) => s.categoryId === c.id && s.heads > 0)) : categories;
  const available = isSale && group ? group.stock?.find((s) => String(s.categoryId) === form.categoryId)?.heads : null;
  const heads = Number(form.heads) || 0;
  const total =
    form.pricing === "TOTAL" ? Number(money.amount) || 0 : form.pricing === "POR_CABEZA" ? heads * (Number(form.unitPrice) || 0) : heads * (Number(form.avgWeightKg) || 0) * (Number(form.unitPrice) || 0);

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    const occurred = new Date(form.occurredAt);
    const m = { ...money, txDate: form.occurredAt.slice(0, 10), amount: form.pricing === "TOTAL" ? money.amount : String(total) };
    try {
      await registerLivestockTrade({
        farmId,
        type,
        occurredAt: occurred.toISOString(),
        groupId: Number(form.groupId),
        categoryId: Number(form.categoryId),
        heads,
        avgWeightKg: form.avgWeightKg ? Number(form.avgWeightKg) : null,
        pricing: form.pricing,
        unitPrice: form.pricing === "TOTAL" ? null : Number(form.unitPrice),
        description: form.description.trim() || null,
        ...moneyPayload(m),
        confirmWithdrawal: confirmW,
      });
      await rememberRate(farmId, m);
      onSaved();
      onClose();
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  };

  return (
    <Modal title={isSale ? "Venta de hacienda" : "Compra de hacienda"} icon={Beef} onClose={onClose} wide>
      <form onSubmit={submit}>
        <Notice type="error">{error}</Notice>
        <p className="field-hint" style={{ marginBottom: "0.75rem" }}>
          {isSale ? "Da de baja las cabezas del lote y registra el ingreso." : "Suma las cabezas al lote y registra el gasto."} Queda en la actividad diaria y en finanzas.
        </p>
        <div className="form-grid">
          <div className="form-field">
            <label htmlFor="lt-date">Fecha *</label>
            <input id="lt-date" type="datetime-local" required max={localDateTimeValue()} value={form.occurredAt} onChange={set("occurredAt")} />
          </div>
          <div className="form-field">
            <label htmlFor="lt-group">Lote *</label>
            <select id="lt-group" required value={form.groupId} onChange={(e) => setForm({ ...form, groupId: e.target.value, categoryId: "" })}>
              <option value="">Seleccionar…</option>
              {groups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name} ({g.totalHeads} cab.)
                </option>
              ))}
            </select>
          </div>
          <div className="form-field">
            <label htmlFor="lt-cat">Categoría *</label>
            <select id="lt-cat" required value={form.categoryId} onChange={set("categoryId")}>
              <option value="">Seleccionar…</option>
              {options.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div className="form-field">
            <label htmlFor="lt-heads">Cabezas *</label>
            <input id="lt-heads" type="number" required min="1" max={available ?? undefined} step="1" value={form.heads} onChange={set("heads")} />
            {available != null && <span className="field-hint">Hay {available} en el lote</span>}
          </div>
          <div className="form-field">
            <label htmlFor="lt-kg">Peso promedio (kg){form.pricing === "POR_KG" ? " *" : ""}</label>
            <input id="lt-kg" type="number" required={form.pricing === "POR_KG"} min="15" max="1500" step="0.1" value={form.avgWeightKg} onChange={set("avgWeightKg")} />
          </div>
          <div className="form-field">
            <label htmlFor="lt-pricing">Precio *</label>
            <select id="lt-pricing" value={form.pricing} onChange={set("pricing")}>
              <option value="POR_KG">Por kilo vivo</option>
              <option value="POR_CABEZA">Por cabeza</option>
              <option value="TOTAL">Importe total</option>
            </select>
          </div>
          {form.pricing !== "TOTAL" && (
            <div className="form-field">
              <label htmlFor="lt-price">{form.pricing === "POR_KG" ? "Precio por kg" : "Precio por cabeza"} *</label>
              <input id="lt-price" type="number" required min="0.01" step="0.01" value={form.unitPrice} onChange={set("unitPrice")} />
              <span className="field-hint">Total: {fmtMoney(money.currency, total)}</span>
            </div>
          )}
        </div>
        {withdrawals.length > 0 && (
          <Notice type="warning">
            <TriangleAlert size={14} style={{ verticalAlign: "-2px" }} /> El lote tiene {withdrawals.length === 1 ? "un tratamiento" : `${withdrawals.length} tratamientos`} en período de carencia
            {withdrawals.map((w) => ` · ${w.product ?? "sin nombre"} hasta el ${new Date(w.until).toLocaleDateString("es-AR")}`).join("")}.
            <label style={{ display: "flex", gap: "0.4rem", alignItems: "center", marginTop: "0.4rem" }}>
              <input type="checkbox" checked={confirmW} onChange={(e) => setConfirmW(e.target.checked)} /> Igual corresponde vender (por ejemplo, a otro campo y no a faena)
            </label>
          </Notice>
        )}
        <MoneyFields
          farmId={farmId}
          value={{ ...money, txDate: form.occurredAt.slice(0, 10) }}
          onChange={(v) => setMoney(typeof v === "function" ? (prev) => v({ ...prev, txDate: form.occurredAt.slice(0, 10) }) : v)}
          counterparties={counterparties}
          onCounterpartyCreated={onCounterpartyCreated}
          direction={isSale ? "INGRESO" : "EGRESO"}
          hideAmount={form.pricing !== "TOTAL"}
          hideDate
        />
        <div className="form-field">
          <label htmlFor="lt-desc">Observaciones</label>
          <input id="lt-desc" maxLength={255} value={form.description} onChange={set("description")} placeholder={isSale ? "Ej.: Remate feria Nogoyá, DTe 123456" : ""} />
        </div>
        <div className="form-actions">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" className="btn btn-primary" disabled={saving || (withdrawals.length > 0 && !confirmW)}>
            {saving ? "Guardando…" : isSale ? "Registrar venta" : "Registrar compra"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
