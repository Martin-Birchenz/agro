import { useEffect, useMemo, useState } from "react";
import { CalendarPlus } from "lucide-react";
import Modal from "../ui/Modal";
import Notice from "../ui/Notice";
import { getCategories, getGroups } from "../../services/herd.service";
import { getPaddocksList } from "../../services/paddock.service";
import { getFarmStock } from "../../services/stock.service";
import { createEvent, uploadAttachments } from "../../services/event.service";
import {
  EVENT_TYPES,
  USER_EVENT_TYPES,
  REASON_LABELS,
  ORIGIN_LABELS,
  STAGE_LABELS,
} from "../../constants/eventTypes";
import { localDateTimeValue } from "../../utils/format";

const EMPTY = {
  groupId: "",
  toGroupId: "",
  categoryId: "",
  toCategoryId: "",
  paddockId: "",
  toPaddockId: "",
  quantity: "",
  valueNumeric: "",
  stockItemId: "",
  stockQuantity: "",
  description: "",
  cause: "",
  origin: "COMPRA",
  reason: "VENTA",
  counterpart: "",
  avgWeightKg: "",
  pricePerKg: "",
  documentNumber: "",
  product: "",
  dose: "",
  route: "",
  withdrawalDays: "",
  stage: "PREPARACION",
  diet: "",
};

const num = (v) => (v === "" || v === null || v === undefined ? undefined : Number(v));

/**
 * Formulario de carga de eventos de la bitácora. Los campos dependen del tipo.
 * `initial` permite abrirlo con tipo y lote ya elegidos (p. ej. desde un lote).
 */
export default function EventFormModal({ farmId, initial = {}, onClose, onCreated }) {
  const [eventType, setEventType] = useState(initial.eventType ?? "");
  const [form, setForm] = useState({ ...EMPTY, groupId: initial.groupId ? String(initial.groupId) : "" });
  const [occurredAt, setOccurredAt] = useState(() => localDateTimeValue());
  const [files, setFiles] = useState([]);
  const [refs, setRefs] = useState({ categories: [], groups: [], paddocks: [], stockItems: [] });
  const [loadingRefs, setLoadingRefs] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([getCategories(), getGroups(farmId), getPaddocksList(farmId), getFarmStock(farmId)])
      .then(([categories, groups, paddocks, stockItems]) => {
        if (cancelled) return;
        setRefs({
          categories: categories || [],
          groups: groups || [],
          paddocks: paddocks || [],
          stockItems: stockItems || [],
        });
      })
      .catch((err) => !cancelled && setError(err.message))
      .finally(() => !cancelled && setLoadingRefs(false));
    return () => {
      cancelled = true;
    };
  }, [farmId]);

  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const config = eventType ? EVENT_TYPES[eventType] : null;
  const has = (field) => config?.fields.includes(field);

  const group = refs.groups.find((g) => String(g.id) === form.groupId);
  const stockInGroup = useMemo(() => group?.stock ?? [], [group]);
  const headsOf = (categoryId) =>
    stockInGroup.find((s) => String(s.categoryId) === String(categoryId))?.heads ?? 0;

  const categoryOptions = (kind) => {
    const all = refs.categories;
    switch (kind) {
      case "categoryCria":
        return all.filter((c) => c.stock_group === "CRIA_AL_PIE");
      case "categoryInStock":
        return all.filter((c) => headsOf(c.id) > 0);
      case "categoryCriaInStock":
        return all.filter((c) => c.stock_group === "CRIA_AL_PIE" && headsOf(c.id) > 0);
      case "toCategoryNoCria":
        return all.filter((c) => c.stock_group !== "CRIA_AL_PIE");
      case "toCategory":
        return all.filter((c) => String(c.id) !== form.categoryId);
      default:
        return all;
    }
  };

  const selectedStockItem = refs.stockItems.find((s) => String(s.id) === form.stockItemId);

  const buildPayload = () => {
    const f = form;
    const details = {};
    const put = (k, v) => {
      if (v !== "" && v !== undefined && v !== null) details[k] = v;
    };
    if (has("cause")) put("cause", f.cause.trim());
    if (has("origin")) put("origin", f.origin);
    if (has("reason")) put("reason", f.reason);
    if (has("counterpart")) put("counterpart", f.counterpart.trim());
    if (has("avgWeightKg")) put("avgWeightKg", num(f.avgWeightKg));
    if (has("pricePerKg")) put("pricePerKg", num(f.pricePerKg));
    if (has("documentNumber")) put("documentNumber", f.documentNumber.trim());
    if (has("product")) put("product", f.product.trim());
    if (has("dose")) put("dose", f.dose.trim());
    if (has("route")) put("route", f.route.trim());
    if (has("withdrawalDays")) put("withdrawalDays", num(f.withdrawalDays));
    if (has("stage")) put("stage", f.stage);
    if (has("diet")) put("diet", f.diet.trim());

    const hasAny = (...names) => names.some(has);
    return {
      farmId,
      eventType,
      occurredAt: new Date(occurredAt).toISOString(),
      groupId: hasAny("group", "groupOptional") ? num(f.groupId) : undefined,
      toGroupId: hasAny("toGroup", "toGroupOptional") ? num(f.toGroupId) : undefined,
      categoryId: hasAny("category", "categoryCria", "categoryInStock", "categoryCriaInStock")
        ? num(f.categoryId)
        : undefined,
      toCategoryId: hasAny("toCategory", "toCategoryNoCria") ? num(f.toCategoryId) : undefined,
      paddockId: hasAny("paddock", "paddockOptional") ? num(f.paddockId) : undefined,
      toPaddockId: has("toPaddock") ? num(f.toPaddockId) : undefined,
      quantity: hasAny("quantity", "quantityOptional", "quantityCounted") ? num(f.quantity) : undefined,
      valueNumeric: hasAny("kg", "mm") ? num(f.valueNumeric) : undefined,
      stockItemId: has("stockItem") ? num(f.stockItemId) : undefined,
      stockQuantity: has("stockItem") && f.stockItemId ? num(f.stockQuantity) : undefined,
      description: f.description.trim() || undefined,
      details: Object.keys(details).length ? details : undefined,
    };
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    let created = null;
    try {
      const payload = buildPayload();
      created = await createEvent(payload, { label: EVENT_TYPES[payload.eventType]?.label });
      if (created.queued) {
        // Sin señal: queda en el teléfono. Los adjuntos necesitan conexión.
        onCreated?.({ ...created, droppedFiles: files.length });
        onClose();
        return;
      }
      if (files.length > 0) await uploadAttachments(created.id, files);
      onCreated?.(created);
      onClose();
    } catch (err) {
      if (created) {
        setError(`El evento se registró, pero no se pudieron subir los adjuntos: ${err.message}`);
        onCreated?.(created);
      } else {
        setError(err.message);
      }
    } finally {
      setSaving(false);
    }
  };

  const select = (key, label, options, { required = false, placeholder = "Seleccionar…", hint } = {}) => (
    <div className="form-field" key={key + label}>
      <label>
        {label}
        {required && " *"}
      </label>
      <select value={form[key]} onChange={set(key)} required={required}>
        <option value="">{placeholder}</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      {hint && <span className="field-hint">{hint}</span>}
    </div>
  );

  const input = (key, label, { type = "text", required = false, step, min, max, hint, placeholder } = {}) => (
    <div className="form-field" key={key + label}>
      <label>
        {label}
        {required && " *"}
      </label>
      <input
        type={type}
        value={form[key]}
        onChange={set(key)}
        required={required}
        step={step}
        min={min}
        max={max}
        placeholder={placeholder}
        inputMode={type === "number" ? "decimal" : undefined}
      />
      {hint && <span className="field-hint">{hint}</span>}
    </div>
  );

  const groupOptions = (exclude) =>
    refs.groups
      .filter((g) => String(g.id) !== exclude)
      .map((g) => ({ value: g.id, label: `${g.name} (${g.totalHeads} cab.)` }));
  const paddockOptions = (exclude) =>
    refs.paddocks.filter((p) => String(p.id) !== String(exclude ?? "")).map((p) => ({ value: p.id, label: p.name }));
  const catOpts = (kind, withStock = false) =>
    categoryOptions(kind).map((c) => ({
      value: c.id,
      label: withStock ? `${c.name} (${headsOf(c.id)} cab.)` : c.name,
    }));
  const req = (field) => config?.required.includes(field);

  const renderField = (field) => {
    switch (field) {
      case "group":
      case "groupOptional":
        return select("groupId", "Lote", groupOptions(), {
          required: field === "group",
          placeholder: field === "group" ? "Seleccionar lote…" : "Sin lote",
          hint: group?.paddock_name ? `Ubicado en ${group.paddock_name}` : undefined,
        });
      case "toGroup":
      case "toGroupOptional":
        return select("toGroupId", field === "toGroup" ? "Lote de destino" : "Pasar a otro lote", groupOptions(form.groupId), {
          required: field === "toGroup",
          placeholder: field === "toGroup" ? "Seleccionar…" : "Mismo lote",
        });
      case "category":
      case "categoryCria":
        return select("categoryId", "Categoría", catOpts(field), { required: req(field) });
      case "categoryInStock":
      case "categoryCriaInStock":
        return select("categoryId", "Categoría", catOpts(field, true), {
          required: true,
          placeholder: form.groupId ? "Seleccionar…" : "Elegí primero el lote",
        });
      case "toCategory":
      case "toCategoryNoCria":
        return select("toCategoryId", "Nueva categoría", catOpts(field), { required: true });
      case "quantity":
        return input("quantity", "Cabezas", { type: "number", required: true, min: 1, step: 1 });
      case "quantityOptional":
        return input("quantity", "Cabezas tratadas", { type: "number", min: 0, step: 1 });
      case "quantityCounted":
        return input("quantity", "Cabezas contadas", {
          type: "number",
          required: true,
          min: 0,
          step: 1,
          hint: form.groupId && form.categoryId ? `Stock registrado: ${headsOf(form.categoryId)} cab.` : undefined,
        });
      case "toPaddock":
        return select("toPaddockId", "Potrero de destino", paddockOptions(group?.paddock_id), { required: true });
      case "paddock":
      case "paddockOptional":
        return select("paddockId", "Potrero / parcela", paddockOptions(), {
          required: field === "paddock",
          placeholder: field === "paddock" ? "Seleccionar…" : "General del establecimiento",
        });
      case "cause":
        return input("cause", "Causa", { placeholder: "Ej.: diarrea neonatal, accidente" });
      case "origin":
        return select("origin", "Origen", Object.entries(ORIGIN_LABELS).map(([value, label]) => ({ value, label })), {
          placeholder: "—",
        });
      case "reason":
        return select("reason", "Motivo", Object.entries(REASON_LABELS).map(([value, label]) => ({ value, label })), {
          placeholder: "—",
        });
      case "counterpart":
        return input("counterpart", has("reason") ? "Comprador / destino" : "Vendedor / procedencia");
      case "avgWeightKg":
        return input("avgWeightKg", "Peso promedio (kg)", { type: "number", min: 0, step: 0.1 });
      case "pricePerKg":
        return input("pricePerKg", "Precio por kg", { type: "number", min: 0, step: 0.01 });
      case "documentNumber":
        return input("documentNumber", "DTE / guía", { placeholder: "N.º de documento" });
      case "product":
        return input("product", "Producto", { required: true, placeholder: "Ej.: Ivermectina 1%" });
      case "dose":
        return input("dose", "Dosis", { placeholder: "Ej.: 1 ml / 50 kg" });
      case "route":
        return input("route", "Vía", { placeholder: "Subcutánea, oral…" });
      case "withdrawalDays":
        return input("withdrawalDays", "Carencia (días)", { type: "number", min: 0, step: 1 });
      case "stockItem":
        return [
          select(
            "stockItemId",
            "Descontar del galpón",
            refs.stockItems.map((s) => ({
              value: s.id,
              label: `${s.name} (${Number(s.current_quantity).toLocaleString("es-AR")} ${s.unit_of_measure})`,
            })),
            { placeholder: "No descontar" },
          ),
          form.stockItemId &&
            input("stockQuantity", `Cantidad usada (${selectedStockItem?.unit_of_measure ?? ""})`, {
              type: "number",
              required: true,
              min: 0,
              step: 0.01,
            }),
        ];
      case "stage":
        return select("stage", "Etapa", Object.entries(STAGE_LABELS).map(([value, label]) => ({ value, label })), {
          placeholder: "—",
        });
      case "diet":
        return input("diet", "Dieta / ración", { placeholder: "Ej.: Recría 14% PB" });
      case "kg":
        return input("valueNumeric", "Kilos", { type: "number", required: true, min: 0, step: 1 });
      case "mm":
        return input("valueNumeric", "Milímetros", { type: "number", required: true, min: 0, max: 500, step: 0.5 });
      default:
        return null;
    }
  };

  return (
    <Modal title="Registrar evento" icon={CalendarPlus} onClose={onClose} wide>
      <Notice type="error" onClose={() => setError(null)}>
        {error}
      </Notice>

      <div className="form-field">
        <label>Tipo de evento *</label>
        <div className="chip-group">
          {USER_EVENT_TYPES.map((t) => {
            const Icon = EVENT_TYPES[t].icon;
            return (
              <button
                key={t}
                type="button"
                className="chip"
                aria-pressed={eventType === t}
                onClick={() => setEventType(t)}
              >
                <Icon size={14} /> {EVENT_TYPES[t].label}
              </button>
            );
          })}
        </div>
      </div>

      {config && (
        <form onSubmit={handleSubmit}>
          {loadingRefs ? (
            <p style={{ color: "var(--text-muted)" }}>Cargando lotes y potreros…</p>
          ) : (
            <>
              {config.fields.some((f) => f.startsWith("group") || f === "toGroup") && refs.groups.length === 0 && (
                <Notice type="warning">
                  Este establecimiento todavía no tiene lotes. Creá uno en «Rodeo y lotes».
                </Notice>
              )}
              <div className="form-grid">
                <div className="form-field">
                  <label>Fecha y hora *</label>
                  <input
                    type="datetime-local"
                    required
                    value={occurredAt}
                    max={localDateTimeValue()}
                    onChange={(e) => setOccurredAt(e.target.value)}
                  />
                </div>
                {config.fields.map(renderField)}
              </div>

              <div className="form-field">
                <label>{eventType === "NOVEDAD" ? "Descripción *" : "Observaciones"}</label>
                <textarea
                  rows={3}
                  value={form.description}
                  onChange={set("description")}
                  required={eventType === "NOVEDAD"}
                  placeholder={
                    eventType === "NOVEDAD" ? "Alambrados, aguadas, instalaciones, problemas sanitarios…" : ""
                  }
                />
              </div>

              <div className="form-field">
                <label>Fotos y archivos</label>
                <input
                  type="file"
                  multiple
                  accept="image/jpeg,image/png,image/webp,image/heic,application/pdf"
                  onChange={(e) => setFiles(Array.from(e.target.files || []).slice(0, 5))}
                />
                <span className="field-hint">Hasta 5 archivos (JPG, PNG, WEBP, HEIC o PDF), 10 MB cada uno.</span>
              </div>

              <div className="form-actions">
                <button type="button" className="btn btn-secondary" onClick={onClose}>
                  Cancelar
                </button>
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving ? "Guardando…" : `Registrar ${config.label.toLowerCase()}`}
                </button>
              </div>
            </>
          )}
        </form>
      )}
    </Modal>
  );
}
