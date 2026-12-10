import { useCallback, useEffect, useMemo, useState } from "react";
import { Ban, Blend, Plus, Pencil, Trash2, Wheat } from "lucide-react";
import { useFarm } from "../context/FarmContext";
import {
  listDiets,
  createDiet,
  updateDiet,
  listFeedLoads,
  createFeedLoad,
  voidFeedLoad,
  getFeedReserves,
} from "../services/feeding.service";
import { getGroups } from "../services/herd.service";
import Modal from "../components/ui/Modal";
import Notice from "../components/ui/Notice";
import { formatInt, localDateTimeValue } from "../utils/format";

const TABS = [
  ["cargas", "Cargas de mixer"],
  ["dietas", "Dietas"],
  ["reservas", "Reservas"],
];
const CATEGORY_LABELS = { RACION: "Ración / núcleo", GRANO: "Grano", FORRAJE: "Forraje / silo" };
const kgFmt = (n, d = 0) => Number(n ?? 0).toLocaleString("es-AR", { maximumFractionDigits: d });
const usd = (n, d = 2) => (n === null || n === undefined ? "—" : `USD ${Number(n).toLocaleString("es-AR", { minimumFractionDigits: d, maximumFractionDigits: d })}`);
const pct = (n) => (n === null || n === undefined ? "—" : `${Number(n).toLocaleString("es-AR")} %`);

// ---------------------------------------------------------------------------
function DietModal({ farmId, diet, reserves, onClose, onSaved }) {
  const usable = reserves.filter((r) => r.usable_in_diets);
  const [name, setName] = useState(diet?.name ?? "");
  const [description, setDescription] = useState(diet?.description ?? "");
  const [isActive, setIsActive] = useState(diet ? Boolean(diet.is_active) : true);
  const [rows, setRows] = useState(
    diet?.ingredients.map((i) => ({ stockItemId: String(i.stock_item_id), pct: String(i.proportion_pct) })) ?? [
      { stockItemId: "", pct: "" },
    ],
  );
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);

  const total = rows.reduce((acc, r) => acc + (Number(r.pct) || 0), 0);
  const preview = useMemo(() => {
    let dm = 0;
    let cost = 0;
    let dmKnown = true;
    for (const r of rows) {
      const item = usable.find((u) => String(u.id) === r.stockItemId);
      const p = Number(r.pct) || 0;
      if (!item) continue;
      const factor = item.unit_of_measure.toLowerCase().startsWith("t") ? 1000 : 1;
      if (item.dry_matter_percent === null) dmKnown = false;
      else dm += (p * Number(item.dry_matter_percent)) / 100;
      cost += (p * Number(item.cost_per_unit_usd)) / factor / 100;
    }
    return { dm: dmKnown && total > 0 ? (dm / total) * 100 : null, cost: total > 0 ? (cost / total) * 100 : null };
  }, [rows, usable, total]);

  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    const payload = {
      farmId,
      name: name.trim(),
      description: description.trim() || null,
      isActive,
      ingredients: rows.filter((r) => r.stockItemId).map((r) => ({ stockItemId: Number(r.stockItemId), proportionPct: Number(r.pct) })),
    };
    try {
      if (diet) await updateDiet(diet.id, payload);
      else await createDiet(payload);
      onSaved();
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title={diet ? "Editar dieta" : "Nueva dieta"} icon={Wheat} onClose={onClose} wide>
      <form onSubmit={save}>
        <Notice type="error">{error}</Notice>
        {usable.length === 0 && (
          <Notice type="warning">
            No hay insumos de alimentación medidos en kg o tn. Cargalos en «Galpón e Insumos» como ración, grano o
            forraje, con su % de materia seca.
          </Notice>
        )}
        <div className="form-grid">
          <div className="form-field">
            <label>Nombre *</label>
            <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="Ej.: Engorde 14% PB" />
          </div>
          <div className="form-field">
            <label>Descripción</label>
            <input value={description} onChange={(e) => setDescription(e.target.value)} />
          </div>
        </div>

        <div className="form-field">
          <label>Ingredientes (% tal cual) *</label>
          {rows.map((r, idx) => (
            <div key={idx} style={{ display: "grid", gridTemplateColumns: "1fr 110px 36px", gap: "0.5rem", marginBottom: "0.4rem" }}>
              <select
                required
                value={r.stockItemId}
                onChange={(e) => setRows(rows.map((x, i) => (i === idx ? { ...x, stockItemId: e.target.value } : x)))}
              >
                <option value="">Seleccionar insumo…</option>
                {usable.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name} ({CATEGORY_LABELS[u.category]}
                    {u.dry_matter_percent !== null ? `, ${u.dry_matter_percent}% MS` : ", sin % MS"})
                  </option>
                ))}
              </select>
              <input
                type="number"
                required
                min="0.1"
                max="100"
                step="0.1"
                placeholder="%"
                value={r.pct}
                onChange={(e) => setRows(rows.map((x, i) => (i === idx ? { ...x, pct: e.target.value } : x)))}
              />
              <button type="button" className="icon-button" onClick={() => setRows(rows.filter((_, i) => i !== idx))} aria-label="Quitar ingrediente">
                <Trash2 size={16} />
              </button>
            </div>
          ))}
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "0.5rem" }}>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setRows([...rows, { stockItemId: "", pct: "" }])}>
              <Plus size={14} /> Agregar ingrediente
            </button>
            <span style={{ fontSize: "0.85rem", fontWeight: 600, color: Math.abs(total - 100) < 0.05 ? "var(--forest-600)" : "var(--danger)" }}>
              Total {kgFmt(total, 2)} % {Math.abs(total - 100) < 0.05 ? "✓" : "(debe sumar 100 %)"}
            </span>
          </div>
          <span className="field-hint">
            Materia seca de la mezcla: {pct(preview.dm === null ? null : Number(preview.dm.toFixed(2)))} · costo:{" "}
            {preview.cost === null ? "—" : `${usd(preview.cost, 3)}/kg`}
          </span>
        </div>

        {diet && (
          <label style={{ display: "flex", gap: "0.4rem", alignItems: "center", fontSize: "0.85rem", marginBottom: "0.75rem" }}>
            <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} /> Dieta activa
          </label>
        )}

        <div className="form-actions">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving ? "Guardando…" : "Guardar dieta"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
function LoadModal({ farmId, diets, groups, onClose, onSaved }) {
  const [dietId, setDietId] = useState(diets[0] ? String(diets[0].id) : "");
  const [loadedAt, setLoadedAt] = useState(() => localDateTimeValue());
  const [totalKg, setTotalKg] = useState("");
  const [actual, setActual] = useState({});
  const [deliveries, setDeliveries] = useState([{ groupId: "", kg: "" }]);
  const [notes, setNotes] = useState("");
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);

  const diet = diets.find((d) => String(d.id) === dietId);
  const total = Number(totalKg) || 0;
  const lines = (diet?.ingredients ?? []).map((i) => {
    const planned = Number(((total * i.proportion_pct) / 100).toFixed(2));
    const real = actual[i.stock_item_id];
    return { ...i, planned, actual: real === undefined || real === "" ? planned : Number(real) };
  });
  const totalActual = lines.reduce((acc, l) => acc + l.actual, 0);
  const delivered = deliveries.reduce((acc, d) => acc + (Number(d.kg) || 0), 0);

  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await createFeedLoad({
        farmId,
        dietId: Number(dietId),
        loadedAt: new Date(loadedAt).toISOString(),
        totalKg: total,
        items: lines.filter((l) => actual[l.stock_item_id] !== undefined && actual[l.stock_item_id] !== "").map((l) => ({ stockItemId: l.stock_item_id, actualKg: l.actual })),
        deliveries: deliveries.filter((d) => d.groupId).map((d) => ({ groupId: Number(d.groupId), kg: Number(d.kg) })),
        notes: notes.trim() || null,
      });
      onSaved();
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title="Nueva carga de mixer" icon={Blend} onClose={onClose} wide>
      <form onSubmit={save}>
        <Notice type="error">{error}</Notice>
        <div className="form-grid">
          <div className="form-field">
            <label>Fecha y hora *</label>
            <input type="datetime-local" required max={localDateTimeValue()} value={loadedAt} onChange={(e) => setLoadedAt(e.target.value)} />
          </div>
          <div className="form-field">
            <label>Dieta *</label>
            <select required value={dietId} onChange={(e) => { setDietId(e.target.value); setActual({}); }}>
              {diets.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>
          <div className="form-field">
            <label>Kilos a preparar (tal cual) *</label>
            <input
              type="number"
              required
              min="1"
              step="1"
              value={totalKg}
              onChange={(e) => {
                setTotalKg(e.target.value);
                if (deliveries.length === 1) setDeliveries([{ ...deliveries[0], kg: e.target.value }]);
              }}
            />
          </div>
        </div>

        {lines.length > 0 && total > 0 && (
          <div className="table-responsive" style={{ marginBottom: "1rem" }}>
            <table>
              <thead>
                <tr>
                  <th>Ingrediente</th>
                  <th style={{ textAlign: "right" }}>%</th>
                  <th style={{ textAlign: "right" }}>Teórico (kg)</th>
                  <th style={{ textAlign: "right" }}>Real cargado (kg)</th>
                  <th style={{ textAlign: "right" }}>Disponible (kg)</th>
                </tr>
              </thead>
              <tbody>
                {lines.map((l) => (
                  <tr key={l.stock_item_id}>
                    <td>{l.name}</td>
                    <td style={{ textAlign: "right" }}>{kgFmt(l.proportion_pct, 2)}</td>
                    <td style={{ textAlign: "right" }}>{kgFmt(l.planned, 1)}</td>
                    <td style={{ textAlign: "right" }}>
                      <input
                        type="number"
                        min="0"
                        step="0.1"
                        style={{ width: 110, padding: "0.3rem 0.5rem", textAlign: "right" }}
                        placeholder={String(l.planned)}
                        value={actual[l.stock_item_id] ?? ""}
                        onChange={(e) => setActual({ ...actual, [l.stock_item_id]: e.target.value })}
                      />
                    </td>
                    <td style={{ textAlign: "right", color: l.available_kg < l.actual ? "var(--danger)" : undefined }}>
                      {kgFmt(l.available_kg)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="field-hint" style={{ marginTop: "0.4rem" }}>
              Total real: {kgFmt(totalActual, 1)} kg · se descuenta del galpón al guardar.
            </p>
          </div>
        )}

        <div className="form-field">
          <label>Reparto a lotes *</label>
          {deliveries.map((d, idx) => (
            <div key={idx} style={{ display: "grid", gridTemplateColumns: "1fr 140px 36px", gap: "0.5rem", marginBottom: "0.4rem" }}>
              <select
                required
                value={d.groupId}
                onChange={(e) => setDeliveries(deliveries.map((x, i) => (i === idx ? { ...x, groupId: e.target.value } : x)))}
              >
                <option value="">Seleccionar lote…</option>
                {groups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name} ({g.totalHeads} cab.)
                  </option>
                ))}
              </select>
              <input
                type="number"
                required
                min="1"
                step="1"
                placeholder="kg"
                value={d.kg}
                onChange={(e) => setDeliveries(deliveries.map((x, i) => (i === idx ? { ...x, kg: e.target.value } : x)))}
              />
              <button type="button" className="icon-button" disabled={deliveries.length === 1} onClick={() => setDeliveries(deliveries.filter((_, i) => i !== idx))} aria-label="Quitar lote">
                <Trash2 size={16} />
              </button>
            </div>
          ))}
          <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: "0.5rem", alignItems: "center" }}>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setDeliveries([...deliveries, { groupId: "", kg: "" }])}>
              <Plus size={14} /> Repartir a otro lote
            </button>
            <span style={{ fontSize: "0.85rem", color: delivered > totalActual + 0.01 ? "var(--danger)" : "var(--text-muted)" }}>
              Repartido {kgFmt(delivered)} de {kgFmt(totalActual)} kg
              {totalActual - delivered > 0.5 && ` · sobrante ${kgFmt(totalActual - delivered)} kg`}
            </span>
          </div>
        </div>

        <div className="form-field">
          <label>Observaciones</label>
          <input value={notes} onChange={(e) => setNotes(e.target.value)} />
        </div>

        <div className="form-actions">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" className="btn btn-primary" disabled={saving || !diet}>
            {saving ? "Guardando…" : "Registrar carga"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
export default function Feeding() {
  const { activeFarm, canWrite } = useFarm();
  const farmId = activeFarm?.id;
  const [tab, setTab] = useState("cargas");
  const [diets, setDiets] = useState([]);
  const [loads, setLoads] = useState([]);
  const [reserves, setReserves] = useState([]);
  const [groups, setGroups] = useState([]);
  const [error, setError] = useState(null);
  const [message, setMessage] = useState(null);
  const [dietModal, setDietModal] = useState(null); // null | {} | diet
  const [showLoad, setShowLoad] = useState(false);

  const load = useCallback(async () => {
    if (!farmId) return;
    try {
      const [d, l, r, g] = await Promise.all([listDiets(farmId, true), listFeedLoads(farmId), getFeedReserves(farmId), getGroups(farmId)]);
      setDiets(d || []);
      setLoads(l || []);
      setReserves(r || []);
      setGroups(g || []);
    } catch (err) {
      setError(err.message);
    }
  }, [farmId]);

  useEffect(() => {
    load();
  }, [load]);

  const activeDiets = diets.filter((d) => d.is_active);

  const handleVoid = async (l) => {
    const reason = window.prompt("Motivo para anular la carga (los insumos vuelven al galpón):");
    if (!reason || reason.trim().length < 3) return;
    try {
      await voidFeedLoad(l.id, reason.trim());
      setMessage("Carga anulada y stock devuelto al galpón.");
      load();
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "1rem", marginBottom: "1.25rem" }}>
        <div>
          <h1 style={{ fontSize: "1.5rem", fontWeight: 700 }}>Alimentación</h1>
          <p style={{ color: "var(--text-muted)", fontSize: "0.9rem" }}>
            Dietas, cargas de mixer y reservas de alimento de {activeFarm?.name}
          </p>
        </div>
        {canWrite && (
          <div style={{ display: "flex", gap: "0.5rem" }}>
            <button type="button" className="btn btn-secondary" onClick={() => setDietModal({})}>
              <Wheat size={16} /> Nueva dieta
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={activeDiets.length === 0}
              title={activeDiets.length === 0 ? "Primero creá una dieta" : undefined}
              onClick={() => setShowLoad(true)}
            >
              <Blend size={16} /> Nueva carga de mixer
            </button>
          </div>
        )}
      </div>

      <div className="chip-group" style={{ marginBottom: "1rem" }}>
        {TABS.map(([key, label]) => (
          <button key={key} type="button" className="chip" aria-pressed={tab === key} onClick={() => setTab(key)}>
            {label}
          </button>
        ))}
      </div>

      <Notice type="success" onClose={() => setMessage(null)}>
        {message}
      </Notice>
      <Notice type="error" onClose={() => setError(null)}>
        {error}
      </Notice>

      {tab === "cargas" && (
        <div className="card">
          {loads.length === 0 ? (
            <p style={{ color: "var(--text-muted)" }}>Todavía no hay cargas de mixer registradas.</p>
          ) : (
            <div className="table-responsive">
              <table>
                <thead>
                  <tr>
                    <th>Fecha</th>
                    <th>Dieta</th>
                    <th style={{ textAlign: "right" }}>Kg tal cual</th>
                    <th style={{ textAlign: "right" }}>% MS</th>
                    <th style={{ textAlign: "right" }}>Costo / kg</th>
                    <th>Reparto</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {loads.map((l) => (
                    <tr key={l.id} className={l.is_voided ? "row-muted" : ""}>
                      <td>{new Date(l.loaded_at).toLocaleString("es-AR", { dateStyle: "short", timeStyle: "short" })}</td>
                      <td>{l.diet_name}</td>
                      <td style={{ textAlign: "right" }}>{kgFmt(l.total_kg)}</td>
                      <td style={{ textAlign: "right" }}>{pct(l.dry_matter_percent)}</td>
                      <td style={{ textAlign: "right" }}>{usd(l.cost_per_kg_usd, 3)}</td>
                      <td>{l.deliveries.map((d) => `${d.group_name}: ${kgFmt(d.kg)} kg`).join(" · ")}</td>
                      <td style={{ textAlign: "right", textDecoration: "none" }}>
                        {l.is_voided ? (
                          <span className="badge badge-red" title={l.voided_reason}>Anulada</span>
                        ) : (
                          canWrite && (
                            <button type="button" className="btn btn-danger btn-sm" onClick={() => handleVoid(l)} title="Anular carga">
                              <Ban size={13} />
                            </button>
                          )
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === "dietas" && (
        <div className="group-grid">
          {diets.length === 0 && <div className="card" style={{ color: "var(--text-muted)" }}>Todavía no hay dietas.</div>}
          {diets.map((d) => (
            <div key={d.id} className="group-card" style={d.is_active ? undefined : { opacity: 0.6 }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: "0.5rem" }}>
                <div>
                  <div style={{ fontWeight: 700 }}>{d.name}</div>
                  {d.description && <div className="field-hint">{d.description}</div>}
                </div>
                {!d.is_active && <span className="badge badge-amber">Inactiva</span>}
              </div>
              <div>
                {d.ingredients.map((i) => (
                  <div key={i.stock_item_id} className="stock-line">
                    <span>{i.name}</span>
                    <strong>{kgFmt(i.proportion_pct, 2)} %</strong>
                  </div>
                ))}
              </div>
              <div style={{ fontSize: "0.85rem", color: "var(--text-muted)" }}>
                Materia seca {pct(d.dryMatterPercent)} · {usd(d.costPerKgUsd, 3)}/kg tal cual
              </div>
              {canWrite && (
                <button type="button" className="btn btn-secondary btn-sm" style={{ alignSelf: "flex-start" }} onClick={() => setDietModal(d)}>
                  <Pencil size={13} /> Editar
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {tab === "reservas" && (
        <div className="card">
          {reserves.length === 0 ? (
            <p style={{ color: "var(--text-muted)" }}>
              No hay reservas de alimento. Cargalas en «Galpón e Insumos» como ración, grano o forraje.
            </p>
          ) : (
            <div className="table-responsive">
              <table>
                <thead>
                  <tr>
                    <th>Insumo</th>
                    <th>Tipo</th>
                    <th style={{ textAlign: "right" }}>Stock</th>
                    <th style={{ textAlign: "right" }}>Consumo diario (14 días)</th>
                    <th style={{ textAlign: "right" }}>Autonomía</th>
                    <th style={{ textAlign: "right" }}>% MS</th>
                  </tr>
                </thead>
                <tbody>
                  {reserves.map((r) => (
                    <tr key={r.id}>
                      <td>
                        {r.name}
                        {!r.usable_in_diets && <div className="field-hint">Se mide en {r.unit_of_measure}: no se puede usar en dietas</div>}
                      </td>
                      <td>{CATEGORY_LABELS[r.category]}</td>
                      <td style={{ textAlign: "right" }}>
                        {kgFmt(r.current_quantity, 2)} {r.unit_of_measure}
                      </td>
                      <td style={{ textAlign: "right" }}>{r.daily_use > 0 ? `${kgFmt(r.daily_use, 2)} ${r.unit_of_measure}` : "—"}</td>
                      <td style={{ textAlign: "right" }}>
                        {r.autonomy_days === null ? (
                          "—"
                        ) : (
                          <span className={`badge ${r.autonomy_days < 7 ? "badge-red" : r.autonomy_days < 15 ? "badge-amber" : "badge-green"}`}>
                            {formatInt(r.autonomy_days)} días
                          </span>
                        )}
                      </td>
                      <td style={{ textAlign: "right" }}>{pct(r.dry_matter_percent)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {dietModal && (
        <DietModal
          farmId={farmId}
          diet={dietModal.id ? dietModal : null}
          reserves={reserves}
          onClose={() => setDietModal(null)}
          onSaved={() => {
            setMessage("Dieta guardada.");
            load();
          }}
        />
      )}
      {showLoad && (
        <LoadModal
          farmId={farmId}
          diets={activeDiets}
          groups={groups}
          onClose={() => setShowLoad(false)}
          onSaved={() => {
            setMessage("Carga registrada: se descontaron los insumos del galpón.");
            load();
          }}
        />
      )}
    </div>
  );
}
