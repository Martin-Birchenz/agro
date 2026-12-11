import { useCallback, useEffect, useState } from "react";
import { Ban, ClipboardList, Pencil, Wheat, Wrench } from "lucide-react";
import Modal from "../ui/Modal";
import Notice from "../ui/Notice";
import { getCampaign, voidLabor, voidHarvest } from "../../services/agriculture.service";
import { CROP_LABELS, CAMPAIGN_STATUS, LABOR_LABELS, HARVEST_DESTINATIONS } from "../../constants/agriculture";
import { usd, signedUsd, money } from "../../utils/money";
import LaborModal from "./LaborModal";
import HarvestModal from "./HarvestModal";
import CampaignModal from "./CampaignModal";

const d = (v) => (v ? new Date(`${String(v).slice(0, 10)}T12:00:00`).toLocaleDateString("es-AR") : "—");
const n = (v, dd = 2) => Number(v ?? 0).toLocaleString("es-AR", { maximumFractionDigits: dd });

export default function CampaignDetailModal({ farmId, campaignId, canWrite, onClose, onChanged }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [sub, setSub] = useState(null);

  const load = useCallback(async () => {
    try {
      setData(await getCampaign(campaignId));
    } catch (err) {
      setError(err.message);
    }
  }, [campaignId]);
  useEffect(() => {
    load();
  }, [load]);
  const changed = () => {
    load();
    onChanged();
  };
  const ask = async (label, fn) => {
    const reason = window.prompt(`Motivo para anular ${label}:`);
    if (!reason || reason.trim().length < 3) return;
    try {
      await fn(reason.trim());
      changed();
    } catch (err) {
      setError(err.message);
    }
  };

  const c = data?.campaign;
  const m = data?.margin;
  const ctx = c ? { ...c, campaign_id: c.id } : null;

  return (
    <Modal title={c ? `${c.plot_name} · ${CROP_LABELS[c.crop_type]} ${c.season_year}` : "Campaña"} icon={ClipboardList} onClose={onClose} wide>
      <Notice type="error" onClose={() => setError(null)}>
        {error}
      </Notice>
      {!data ? (
        <p className="field-hint">Cargando…</p>
      ) : (
        <>
          <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: "0.5rem", marginBottom: "0.75rem" }}>
            <div className="field-hint" style={{ color: "var(--text-main)" }}>
              <span className={`badge ${CAMPAIGN_STATUS[c.status]?.badge ?? ""}`}>{CAMPAIGN_STATUS[c.status]?.label}</span> · {n(c.surface_ha, 1)} ha · siembra {d(c.sowing_date)}
              {c.harvest_date && ` · cosecha ${d(c.harvest_date)}`}
            </div>
            {canWrite && c.status !== "CANCELADO" && (
              <div style={{ display: "flex", gap: "0.4rem", flexWrap: "wrap" }}>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setSub("labor")}>
                  <Wrench size={13} /> Labor
                </button>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setSub("harvest")}>
                  <Wheat size={13} /> Cosecha
                </button>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setSub("edit")}>
                  <Pencil size={13} /> Editar
                </button>
              </div>
            )}
          </div>

          {m && (
            <div className="stat-grid" style={{ marginBottom: "1rem" }}>
              <div className="stat-tile">
                <div className="stat-label">Rinde</div>
                <div className="stat-value">{m.real ? `${n(m.real.yieldTnHa)} tn/ha` : "—"}</div>
                <div className="stat-sub">Esperado {c.target_yield_tn_ha ? `${n(c.target_yield_tn_ha)} tn/ha` : "sin cargar"}</div>
              </div>
              <div className="stat-tile">
                <div className="stat-label">Costo directo</div>
                <div className="stat-value">{usd(m.costPerHa)}/ha</div>
                <div className="stat-sub">
                  {usd(m.costUsd)} · indiferencia {m.breakEvenTnHa !== null ? `${n(m.breakEvenTnHa)} tn/ha` : "—"}
                </div>
              </div>
              <div className="stat-tile">
                <div className="stat-label">Margen proyectado</div>
                <div className="stat-value">{signedUsd(m.projected.marginHa)}/ha</div>
                <div className="stat-sub">A {usd(m.priceUsdTn)}/tn con el rinde esperado</div>
              </div>
              <div className="stat-tile">
                <div className="stat-label">Margen real</div>
                <div className="stat-value">{m.real ? `${signedUsd(m.real.marginHa)}/ha` : "—"}</div>
                <div className="stat-sub">{m.real ? `${usd(m.real.marginUsd)} total` : "Se calcula con la cosecha"}</div>
              </div>
            </div>
          )}

          <h4 className="panel-subtitle">Labores</h4>
          {data.labors.length === 0 ? (
            <p className="field-hint" style={{ marginBottom: "0.75rem" }}>Sin labores cargadas.</p>
          ) : (
            <div className="table-responsive" style={{ marginBottom: "1rem" }}>
              <table>
                <thead>
                  <tr>
                    <th>Fecha</th>
                    <th>Labor</th>
                    <th>Insumos</th>
                    <th style={{ textAlign: "right" }}>Costo</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {data.labors.map((l) => (
                    <tr key={l.id} className={l.is_voided ? "row-muted" : ""}>
                      <td>{d(l.labor_date)}</td>
                      <td>
                        {LABOR_LABELS[l.labor_type]}
                        <div className="field-hint">
                          {n(l.applied_surface_ha ?? c.surface_ha, 1)} ha{l.contractor_name ? ` · ${l.contractor_name}` : ""}
                        </div>
                      </td>
                      <td className="field-hint">{l.supplies.map((s) => `${s.name} ${n(s.dose_per_ha, 3)} ${s.unit_of_measure}/ha`).join(" · ") || "—"}</td>
                      <td style={{ textAlign: "right" }}>{usd(l.laborUsd + l.suppliesUsd)}</td>
                      <td style={{ textAlign: "right", textDecoration: "none" }}>
                        {l.is_voided ? (
                          <span className="badge badge-red" title={l.voided_reason}>
                            Anulada
                          </span>
                        ) : (
                          canWrite && (
                            <button type="button" className="btn btn-danger btn-sm" title="Anular labor (devuelve los insumos)" onClick={() => ask("la labor (los insumos vuelven al galpón)", (r) => voidLabor(l.id, r))}>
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

          <h4 className="panel-subtitle">Cosechas</h4>
          {data.harvests.length === 0 ? (
            <p className="field-hint" style={{ marginBottom: "0.75rem" }}>Sin cosecha cargada.</p>
          ) : (
            <div className="table-responsive" style={{ marginBottom: "1rem" }}>
              <table>
                <thead>
                  <tr>
                    <th>Fecha</th>
                    <th style={{ textAlign: "right" }}>Toneladas</th>
                    <th>Destino</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {data.harvests.map((h) => (
                    <tr key={h.id} className={h.is_voided ? "row-muted" : ""}>
                      <td>{d(h.harvest_date)}</td>
                      <td style={{ textAlign: "right" }}>{n(h.tn)}</td>
                      <td>
                        {HARVEST_DESTINATIONS[h.destination]}
                        {h.stock_item_name && <div className="field-hint">En el galpón: {h.stock_item_name}</div>}
                      </td>
                      <td style={{ textAlign: "right", textDecoration: "none" }}>
                        {h.is_voided ? (
                          <span className="badge badge-red" title={h.voided_reason}>
                            Anulada
                          </span>
                        ) : (
                          canWrite && (
                            <button type="button" className="btn btn-danger btn-sm" title="Anular cosecha" onClick={() => ask("la cosecha", (r) => voidHarvest(h.id, r))}>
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

          <h4 className="panel-subtitle">Gastos e ingresos de la campaña (Finanzas)</h4>
          {data.transactions.length === 0 ? (
            <p className="field-hint">Ninguno. En Finanzas, al cargar un gasto o un ingreso, elegí esta campaña para que sume al margen (arrendamiento, contratistas, ventas de grano).</p>
          ) : (
            <ul className="plain-list">
              {data.transactions.map((t) => (
                <li key={t.id}>
                  <span>
                    {d(t.tx_date)} · {t.description || t.category}
                    {t.counterparty_name ? ` · ${t.counterparty_name}` : ""}
                  </span>
                  <strong>
                    {t.direction === "INGRESO" ? "+" : "−"} {money(t.currency, t.amount)}
                  </strong>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      {sub === "labor" && <LaborModal farmId={farmId} campaign={ctx} onClose={() => setSub(null)} onSaved={changed} />}
      {sub === "harvest" && <HarvestModal farmId={farmId} campaign={ctx} onClose={() => setSub(null)} onSaved={changed} />}
      {sub === "edit" && <CampaignModal campaign={c} plot={{ plot_name: c.plot_name }} onClose={() => setSub(null)} onSaved={changed} />}
    </Modal>
  );
}
