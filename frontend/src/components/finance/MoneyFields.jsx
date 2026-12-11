import { useEffect, useState } from "react";
import { Plus } from "lucide-react";
import { getExchangeRates, createCounterparty } from "../../services/finance.service";
import { usd } from "../../utils/money";

/**
 * Bloque común de importe: fecha, moneda, importe, tipo de cambio, contacto,
 * estado (pagado / pendiente) y comprobante. `value` y `onChange` manejan:
 * { txDate, currency, amount, exchangeRate, counterpartyId, status, dueDate, documentNumber }
 */
export default function MoneyFields({ farmId, value, onChange, counterparties, onCounterpartyCreated, direction = "EGRESO", hideAmount = false, amountHint, hideDate = false }) {
  const set = (k) => (e) => onChange({ ...value, [k]: e.target.value });
  const [newCp, setNewCp] = useState(null);
  const [cpError, setCpError] = useState(null);
  const pendingLabel = direction === "INGRESO" ? "A cobrar" : "A pagar";

  // Tipo de cambio vigente para la fecha (el último cargado hasta ese día)
  useEffect(() => {
    if (value.currency !== "ARS" || !value.txDate || value.exchangeRate) return undefined;
    let alive = true;
    getExchangeRates(farmId, value.txDate)
      .then((r) => alive && r.current && onChange((v) => (v.exchangeRate ? v : { ...v, exchangeRate: String(r.current.arsPerUsd) })))
      .catch(() => {});
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value.currency, value.txDate, farmId]);

  const amountUsd = value.currency === "USD" ? Number(value.amount) : Number(value.amount) / Number(value.exchangeRate);

  const saveCp = async () => {
    // Si ya existe con ese nombre, se elige el existente
    const existing = counterparties.find((c) => c.name.trim().toLowerCase() === newCp.name.trim().toLowerCase());
    if (existing) {
      onChange({ ...value, counterpartyId: String(existing.id) });
      setNewCp(null);
      setCpError(null);
      return;
    }
    try {
      const r = await createCounterparty({ farmId, name: newCp.name.trim(), kind: direction === "INGRESO" ? "CLIENTE" : "PROVEEDOR" });
      onCounterpartyCreated?.(r.id);
      onChange({ ...value, counterpartyId: String(r.id) });
      setNewCp(null);
      setCpError(null);
    } catch (err) {
      setCpError(err.message);
    }
  };

  return (
    <>
      <div className="form-grid">
        {!hideDate && (
          <div className="form-field">
            <label htmlFor="mf-date">Fecha *</label>
            <input id="mf-date" type="date" required value={value.txDate} onChange={set("txDate")} />
          </div>
        )}
        <div className="form-field">
          <label htmlFor="mf-currency">Moneda *</label>
          <select id="mf-currency" value={value.currency} onChange={(e) => onChange({ ...value, currency: e.target.value })}>
            <option value="ARS">Pesos</option>
            <option value="USD">Dólares</option>
          </select>
        </div>
        {!hideAmount && (
          <div className="form-field">
            <label htmlFor="mf-amount">Importe *</label>
            <input id="mf-amount" type="number" required min="0.01" step="0.01" value={value.amount} onChange={set("amount")} />
            {amountHint && <span className="field-hint">{amountHint}</span>}
          </div>
        )}
        {value.currency === "ARS" && (
          <div className="form-field">
            <label htmlFor="mf-rate">Tipo de cambio ($ por USD) *</label>
            <input id="mf-rate" type="number" required min="0.01" step="0.01" value={value.exchangeRate} onChange={set("exchangeRate")} />
            <span className="field-hint">{Number(value.amount) > 0 && Number(value.exchangeRate) > 0 ? `Equivale a ${usd(amountUsd, 2)}` : "Se guarda para esta fecha"}</span>
          </div>
        )}
      </div>

      <div className="form-grid">
        <div className="form-field" style={newCp ? { gridColumn: "1 / -1" } : undefined}>
          <label htmlFor="mf-cp">{direction === "INGRESO" ? "Cliente" : "Proveedor"}{value.status === "PENDIENTE" ? " *" : ""}</label>
          {newCp ? (
            <div style={{ display: "flex", gap: "0.4rem" }}>
              <input autoFocus placeholder="Nombre" value={newCp.name} onChange={(e) => setNewCp({ name: e.target.value })} style={{ flex: 1 }} />
              <button type="button" className="btn btn-primary btn-sm" disabled={newCp.name.trim().length < 2} onClick={saveCp}>
                Agregar
              </button>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setNewCp(null)}>
                ✕
              </button>
            </div>
          ) : (
            <div style={{ display: "flex", gap: "0.4rem" }}>
              <select id="mf-cp" value={value.counterpartyId} required={value.status === "PENDIENTE"} onChange={set("counterpartyId")} style={{ flex: 1 }}>
                <option value="">Sin especificar</option>
                {counterparties.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setNewCp({ name: "" })} title="Nuevo contacto">
                <Plus size={14} />
              </button>
            </div>
          )}
          {cpError && <span className="field-hint" style={{ color: "var(--danger)" }}>{cpError}</span>}
        </div>
        <div className="form-field">
          <label htmlFor="mf-status">Estado</label>
          <select id="mf-status" value={value.status} onChange={set("status")}>
            <option value="PAGADO">{direction === "INGRESO" ? "Cobrado" : "Pagado"}</option>
            <option value="PENDIENTE">{pendingLabel}</option>
          </select>
        </div>
        {value.status === "PENDIENTE" && (
          <div className="form-field">
            <label htmlFor="mf-due">Vencimiento</label>
            <input id="mf-due" type="date" value={value.dueDate} onChange={set("dueDate")} />
          </div>
        )}
        <div className="form-field">
          <label htmlFor="mf-doc">Comprobante</label>
          <input id="mf-doc" maxLength={60} value={value.documentNumber} onChange={set("documentNumber")} placeholder="Ej.: Factura A 0001-00001234" />
        </div>
      </div>
    </>
  );
}

