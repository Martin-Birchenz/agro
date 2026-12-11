import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, ClipboardCheck, FileDown, ListChecks, Plus, Printer, Save, Trash2, Users } from "lucide-react";
import { useFarm } from "../context/FarmContext";
import { useAuth } from "../context/AuthContext";
import Notice from "../components/ui/Notice";
import {
  getVisit,
  createVisit,
  updateVisit,
  applyVisitStock,
  generateVisitTasks,
  getVisitPdf,
} from "../services/visit.service";
import { getCategories, getGroups } from "../services/herd.service";
import { getPaddocksList } from "../services/paddock.service";
import { getFarmPlots } from "../services/agriculture.service";
import {
  SECTION_LABELS,
  SECTION_HELP,
  SECTION_FIELDS,
  VISIT_KIND_OPTIONS,
  RESERVE_UNITS,
  TASK_STATUS_LABELS,
} from "../constants/visits";
import { localDateTimeValue } from "../utils/format";

const SECTIONS = Object.keys(SECTION_LABELS);
let rowSeq = 0;
const newRow = (section, values = {}) => ({ key: `n${++rowSeq}`, section, ...values });

/** Fila de la API → estado del formulario (todo como texto para los inputs). */
function fromApi(item) {
  const str = (v) => (v === null || v === undefined ? "" : String(v));
  return {
    key: `i${item.id}`,
    id: item.id,
    section: item.section,
    kind: str(item.kind),
    categoryId: str(item.category_id),
    groupId: str(item.group_id),
    paddockId: str(item.paddock_id),
    plotId: str(item.plot_id),
    label: str(item.label),
    quantity: str(item.quantity),
    unit: str(item.unit),
    surfaceHa: str(item.surface_ha),
    plannedDate: str(item.planned_date),
    notes: str(item.notes),
    taskId: item.task_id,
    taskStatus: item.task_status,
  };
}

/** Estado del formulario → payload de la API (solo los campos de la sección). */
function toApi(row) {
  const out = { section: row.section };
  if (row.id) out.id = row.id;
  for (const field of SECTION_FIELDS[row.section]) {
    const v = row[field.key];
    if (v === "" || v === undefined) continue;
    out[field.key] = field.type === "number" || field.source && field.source !== "kind" ? Number(v) : v;
  }
  return out;
}

export default function VisitEditor() {
  const { id } = useParams();
  const isNew = !id;
  const navigate = useNavigate();
  const location = useLocation();
  const { activeFarm, canWrite } = useFarm();
  const { user } = useAuth();
  const farmId = activeFarm?.id;

  const [header, setHeader] = useState({
    visitedAt: localDateTimeValue(),
    visitorName: user?.fullName ?? "",
    status: "BORRADOR",
    generalNotes: "",
  });
  const [rows, setRows] = useState([]);
  const [visitMeta, setVisitMeta] = useState(null);
  const [refs, setRefs] = useState({ categories: [], groups: [], paddocks: [], plots: [] });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(null);
  const [message, setMessage] = useState(location.state?.saved ? "Recorrida guardada." : null);

  const loadVisit = useCallback(async () => {
    if (isNew) return;
    const visit = await getVisit(id);
    setVisitMeta(visit);
    setHeader({
      visitedAt: localDateTimeValue(new Date(visit.visited_at)),
      visitorName: visit.visitor_name ?? "",
      status: visit.status,
      generalNotes: visit.general_notes ?? "",
    });
    setRows(visit.items.map(fromApi));
  }, [id, isNew]);

  useEffect(() => {
    if (!farmId) return;
    let cancelled = false;
    (async () => {
      try {
        setLoading(true);
        const [categories, groups, paddocks, plotRows] = await Promise.all([
          getCategories(),
          getGroups(farmId),
          getPaddocksList(farmId),
          getFarmPlots(farmId),
        ]);
        const plots = [...new Map((plotRows || []).map((p) => [p.plot_id, { id: p.plot_id, name: p.plot_name }])).values()];
        if (!cancelled) setRefs({ categories, groups, paddocks, plots });
        await loadVisit();
      } catch (err) {
        if (!cancelled) setError(err.message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [farmId, loadVisit]);

  const optionsFor = (field, section) => {
    switch (field.source) {
      case "kind":
        return VISIT_KIND_OPTIONS[section];
      case "categories":
        return refs.categories.map((c) => ({ value: c.id, label: c.name }));
      case "groups":
        return refs.groups.map((g) => ({ value: g.id, label: g.name }));
      case "paddocks":
        return refs.paddocks.map((p) => ({ value: p.id, label: p.name }));
      case "plots":
        return refs.plots.map((p) => ({ value: p.id, label: p.name }));
      default:
        return [];
    }
  };

  const updateRow = (key, field, value) =>
    setRows((prev) =>
      prev.map((r) => {
        if (r.key !== key) return r;
        const next = { ...r, [field]: value };
        // Unidad sugerida al elegir el tipo de reserva
        if (r.section === "RESERVAS" && field === "kind" && !r.unit) next.unit = RESERVE_UNITS[value] ?? "";
        return next;
      }),
    );

  const addRow = (section) =>
    setRows((prev) => [...prev, newRow(section, section === "VENTAS" ? { kind: "TRIMESTRAL" } : {})]);
  const removeRow = (key) => setRows((prev) => prev.filter((r) => r.key !== key));

  /** Completa el stock con lo registrado actualmente en los lotes. */
  const prefillStock = () => {
    const lines = refs.groups.flatMap((g) =>
      g.stock.map((s) => newRow("STOCK", { groupId: String(g.id), categoryId: String(s.categoryId), quantity: String(s.heads) })),
    );
    if (lines.length === 0) {
      setError("Los lotes no tienen hacienda registrada.");
      return;
    }
    setRows((prev) => [...prev.filter((r) => r.section !== "STOCK"), ...lines]);
    setMessage("Stock completado con lo registrado en los lotes: ajustá las cantidades según lo contado.");
  };

  const buildPayload = () => ({
    farmId,
    visitedAt: new Date(header.visitedAt).toISOString(),
    visitorName: header.visitorName.trim() || null,
    status: header.status,
    generalNotes: header.generalNotes.trim() || null,
    items: SECTIONS.flatMap((s) => rows.filter((r) => r.section === s)).map(toApi),
  });

  /** Guarda los cambios de una recorrida existente (también antes de aplicar conteo o generar tareas). */
  const persist = async () => {
    const updated = await updateVisit(id, buildPayload());
    setVisitMeta(updated);
    setRows(updated.items.map(fromApi));
    return updated;
  };

  const handleSave = async (e) => {
    e?.preventDefault();
    setSaving(true);
    setError(null);
    try {
      if (isNew) {
        const created = await createVisit(buildPayload());
        navigate(`/recorridas/${created.id}`, { replace: true, state: { saved: true } });
      } else {
        await persist();
        setMessage("Recorrida guardada.");
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const runAction = async (name, fn) => {
    setBusy(name);
    setError(null);
    try {
      await fn();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(null);
    }
  };

  const bySection = useMemo(() => {
    const map = Object.fromEntries(SECTIONS.map((s) => [s, []]));
    for (const r of rows) map[r.section].push(r);
    return map;
  }, [rows]);

  const stockTotal = bySection.STOCK.reduce((acc, r) => acc + (Number(r.quantity) || 0), 0);
  const readOnly = !canWrite;

  if (loading) return <div className="card">Cargando recorrida…</div>;

  const renderField = (row, field) => {
    const common = {
      value: row[field.key] ?? "",
      onChange: (e) => updateRow(row.key, field.key, e.target.value),
      required: field.required,
      disabled: readOnly,
    };
    let control;
    if (field.type === "select") {
      control = (
        <select {...common}>
          <option value="">{field.placeholder ?? "Seleccionar…"}</option>
          {optionsFor(field, row.section).map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      );
    } else if (field.type === "textarea") {
      control = <textarea rows={2} {...common} />;
    } else {
      control = (
        <input
          {...common}
          type={field.type}
          step={field.step}
          min={field.type === "number" ? 0 : undefined}
          placeholder={field.placeholder}
          inputMode={field.type === "number" ? "decimal" : undefined}
        />
      );
    }
    const wide = field.type === "textarea" || field.key === "notes";
    return (
      <div key={field.key} className={`form-field ${wide ? "is-wide" : ""}`}>
        <label>
          {field.label}
          {field.required && " *"}
        </label>
        {control}
      </div>
    );
  };

  return (
    <form onSubmit={handleSave}>
      <div style={{ marginBottom: "1rem" }}>
        <Link to="/recorridas" style={{ fontSize: "0.85rem", color: "var(--text-muted)", display: "inline-flex", gap: "0.3rem", alignItems: "center" }}>
          <ArrowLeft size={14} /> Volver al historial
        </Link>
        <h1 style={{ fontSize: "1.5rem", fontWeight: 700, marginTop: "0.4rem" }}>
          {isNew ? "Nueva recorrida" : "Recorrida"} · {activeFarm?.name}
        </h1>
        {visitMeta && (
          <p style={{ color: "var(--text-muted)", fontSize: "0.85rem" }}>
            Última modificación: {new Date(visitMeta.updated_at).toLocaleString("es-AR")}
            {visitMeta.updated_by_name && ` por ${visitMeta.updated_by_name}`}
            {visitMeta.stock_applied_at && " · Conteo aplicado como recuento"}
          </p>
        )}
      </div>

      <Notice type="success" onClose={() => setMessage(null)}>
        {message}
      </Notice>
      <Notice type="error" onClose={() => setError(null)}>
        {error}
      </Notice>

      <div className="card">
        <div className="form-grid">
          <div className="form-field">
            <label>Fecha y hora de la visita *</label>
            <input
              type="datetime-local"
              required
              disabled={readOnly}
              max={localDateTimeValue()}
              value={header.visitedAt}
              onChange={(e) => setHeader({ ...header, visitedAt: e.target.value })}
            />
          </div>
          <div className="form-field">
            <label>Recorrida por</label>
            <input
              disabled={readOnly}
              value={header.visitorName}
              onChange={(e) => setHeader({ ...header, visitorName: e.target.value })}
            />
          </div>
          <div className="form-field">
            <label>Estado</label>
            <select
              disabled={readOnly}
              value={header.status}
              onChange={(e) => setHeader({ ...header, status: e.target.value })}
            >
              <option value="BORRADOR">Borrador</option>
              <option value="FINALIZADA">Finalizada</option>
            </select>
          </div>
        </div>
        {!readOnly && (
          <p className="field-hint" style={{ marginTop: "0.5rem" }}>
            Completá solo lo que relevaste en esta visita: ningún dato de las secciones es obligatorio y las filas que queden vacías no se guardan.
          </p>
        )}
      </div>

      {SECTIONS.map((section) => (
        <section key={section} className="card">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "1rem", flexWrap: "wrap" }}>
            <div>
              <h3 style={{ fontSize: "1.05rem", fontWeight: 700 }}>
                {SECTION_LABELS[section]}
                {section === "STOCK" && stockTotal > 0 && (
                  <span className="badge badge-green" style={{ marginLeft: "0.5rem" }}>
                    {stockTotal.toLocaleString("es-AR")} cab.
                  </span>
                )}
              </h3>
              <p className="field-hint">{SECTION_HELP[section]}</p>
            </div>
            {!readOnly && section === "STOCK" && refs.groups.length > 0 && (
              <button type="button" className="btn btn-secondary btn-sm" onClick={prefillStock}>
                <Users size={14} /> Completar con el stock de los lotes
              </button>
            )}
          </div>

          {bySection[section].map((row) => (
            <div key={row.key} className="visit-row">
              <div className="visit-row-fields">
                {SECTION_FIELDS[section].map((field) => renderField(row, field))}
                {row.taskId && (
                  <span className="badge badge-blue" style={{ gridColumn: "1 / -1", justifySelf: "start" }}>
                    Tarea #{row.taskId}: {TASK_STATUS_LABELS[row.taskStatus]}
                  </span>
                )}
              </div>
              {!readOnly && (
                <button
                  type="button"
                  className="icon-button"
                  onClick={() => removeRow(row.key)}
                  aria-label="Quitar fila"
                  title="Quitar fila"
                >
                  <Trash2 size={16} />
                </button>
              )}
            </div>
          ))}

          {!readOnly && (
            <button type="button" className="btn btn-secondary btn-sm" style={{ marginTop: "0.75rem" }} onClick={() => addRow(section)}>
              <Plus size={14} /> Agregar fila
            </button>
          )}
        </section>
      ))}

      <div className="card">
        <div className="form-field" style={{ marginBottom: 0 }}>
          <label>Comentarios generales</label>
          <textarea
            rows={4}
            disabled={readOnly}
            value={header.generalNotes}
            onChange={(e) => setHeader({ ...header, generalNotes: e.target.value })}
          />
        </div>
      </div>

      <div className="sticky-actions">
        {!isNew && (
          <>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={busy !== null}
              onClick={() => runAction("pdf", () => getVisitPdf(id, "download"))}
            >
              <FileDown size={16} /> {busy === "pdf" ? "Generando…" : "Descargar PDF"}
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={busy !== null}
              onClick={() => runAction("print", () => getVisitPdf(id, "open"))}
            >
              <Printer size={16} /> Imprimir
            </button>
          </>
        )}
        {!isNew && canWrite && (
          <>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={busy !== null || Boolean(visitMeta?.stock_applied_at)}
              title="Registra el conteo de cada lote como un recuento en la bitácora"
              onClick={() =>
                runAction("stock", async () => {
                  if (!window.confirm("¿Registrar el conteo de hacienda como recuento en los lotes? Se ajustará el stock a lo contado.")) return;
                  await persist();
                  const r = await applyVisitStock(id);
                  setMessage(
                    `Conteo aplicado: ${r.applied} recuento(s)` +
                      (r.skippedWithoutGroup ? `; ${r.skippedWithoutGroup} fila(s) incompletas (sin lote, categoría o cabezas) no se aplicaron.` : "."),
                  );
                  await loadVisit();
                })
              }
            >
              <ClipboardCheck size={16} /> Aplicar conteo
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={busy !== null}
              onClick={() =>
                runAction("tasks", async () => {
                  await persist();
                  const r = await generateVisitTasks(id);
                  setMessage(
                    r.created > 0
                      ? `Se crearon ${r.created} tarea(s) a partir de los próximos trabajos.`
                      : "Todos los próximos trabajos ya tienen su tarea.",
                  );
                  await loadVisit();
                })
              }
            >
              <ListChecks size={16} /> Generar tareas
            </button>
          </>
        )}
        {canWrite && (
          <button type="submit" className="btn btn-primary" disabled={saving}>
            <Save size={16} /> {saving ? "Guardando…" : "Guardar"}
          </button>
        )}
      </div>
    </form>
  );
}
