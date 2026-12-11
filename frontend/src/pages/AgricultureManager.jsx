import { useCallback, useEffect, useMemo, useState } from "react";
import { ClipboardList, DollarSign, Plus, Sprout, Wheat, Wrench } from "lucide-react";
import { useFarm } from "../context/FarmContext";
import { getFarmPlots, getGrossMargins } from "../services/agriculture.service";
import Notice from "../components/ui/Notice";
import { StatTile } from "../components/ui/ChartParts";
import PlotModal from "../components/agriculture/PlotModal";
import CampaignModal from "../components/agriculture/CampaignModal";
import LaborModal from "../components/agriculture/LaborModal";
import HarvestModal from "../components/agriculture/HarvestModal";
import CampaignDetailModal from "../components/agriculture/CampaignDetailModal";
import CropPricesModal from "../components/agriculture/CropPricesModal";
import { CROP_LABELS, CAMPAIGN_STATUS, currentSeason } from "../constants/agriculture";
import { usd, signedUsd } from "../utils/money";

const n = (v, d = 2) => Number(v ?? 0).toLocaleString("es-AR", { maximumFractionDigits: d });

export default function AgricultureManager() {
  const { activeFarm, canWrite } = useFarm();
  const farmId = activeFarm?.id;
  const [plots, setPlots] = useState([]);
  const [campaigns, setCampaigns] = useState([]);
  const [season, setSeason] = useState("todas");
  const [modal, setModal] = useState(null);
  const [error, setError] = useState(null);
  const [message, setMessage] = useState(null);

  const load = useCallback(async () => {
    if (!farmId) return;
    try {
      const [p, m] = await Promise.all([getFarmPlots(farmId), getGrossMargins(farmId)]);
      // La API devuelve una fila por lote y campaña
      const unique = new Map((p || []).map((r) => [r.plot_id, { id: r.plot_id, plot_id: r.plot_id, plot_name: r.plot_name, surface_ha: r.surface_ha, soil_type: r.soil_type }]));
      setPlots([...unique.values()]);
      setCampaigns(m || []);
    } catch (err) {
      setError(err.message);
    }
  }, [farmId]);

  useEffect(() => {
    load();
  }, [load]);

  const seasons = useMemo(() => [...new Set(campaigns.map((c) => c.season_year))].sort().reverse(), [campaigns]);
  const shown = season === "todas" ? campaigns : campaigns.filter((c) => c.season_year === season);
  const withoutCampaign = plots.filter((p) => !campaigns.some((c) => c.plot_id === p.plot_id && c.season_year === currentSeason()));
  const ha = plots.reduce((a, p) => a + Number(p.surface_ha), 0);
  const projected = shown.reduce((a, c) => a + c.projected.marginUsd, 0);
  const real = shown.filter((c) => c.real).reduce((a, c) => a + c.real.marginUsd, 0);
  const harvested = shown.filter((c) => c.real).length;
  const done = (msg) => {
    if (msg) setMessage(msg);
    load();
  };

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: "1rem", marginBottom: "1rem" }}>
        <div>
          <h1 style={{ fontSize: "1.5rem", fontWeight: 700 }}>Lotes y campañas</h1>
          <p style={{ color: "var(--text-muted)", fontSize: "0.9rem" }}>Labores, cosecha y margen de cada campaña en {activeFarm?.name}</p>
        </div>
        <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
          <button type="button" className="btn btn-secondary" onClick={() => setModal({ type: "prices" })}>
            <DollarSign size={15} /> Precios
          </button>
          {canWrite && (
            <button type="button" className="btn btn-primary" onClick={() => setModal({ type: "plot" })}>
              <Plus size={15} /> Nuevo lote
            </button>
          )}
        </div>
      </div>

      <Notice type="success" onClose={() => setMessage(null)}>
        {message}
      </Notice>
      <Notice type="error" onClose={() => setError(null)}>
        {error}
      </Notice>

      <div className="stat-grid" style={{ marginBottom: "1rem" }}>
        <StatTile label="Superficie agrícola" value={`${n(ha, 1)} ha`} sub={`${plots.length} lotes`} />
        <StatTile label="Campañas" value={shown.length} sub={season === "todas" ? "Todas" : season} />
        <StatTile label="Margen proyectado" value={signedUsd(projected)} sub="Con el rinde esperado" />
        <StatTile label="Margen real" value={harvested ? signedUsd(real) : "—"} sub={harvested ? `${harvested} cosechada${harvested === 1 ? "" : "s"}` : "Se calcula al cosechar"} />
      </div>

      {seasons.length > 1 && (
        <div className="chip-group" style={{ marginBottom: "1rem" }}>
          <button type="button" className="chip" aria-pressed={season === "todas"} onClick={() => setSeason("todas")}>
            Todas
          </button>
          {seasons.map((s) => (
            <button key={s} type="button" className="chip" aria-pressed={season === s} onClick={() => setSeason(s)}>
              {s}
            </button>
          ))}
        </div>
      )}

      <div className="group-grid">
        {shown.map((c) => {
          const status = CAMPAIGN_STATUS[c.campaign_status];
          return (
            <div key={c.campaign_id} className="group-card">
              <div style={{ display: "flex", justifyContent: "space-between", gap: "0.5rem" }}>
                <div>
                  <div style={{ fontWeight: 700 }}>{c.plot_name}</div>
                  <div className="field-hint">
                    {CROP_LABELS[c.crop_type]} {c.season_year} · {n(c.surface_ha, 1)} ha
                  </div>
                </div>
                <span className={`badge ${status?.badge ?? ""}`} style={{ alignSelf: "flex-start" }}>
                  {status?.label}
                </span>
              </div>
              <dl className="kv">
                <dt>Rinde</dt>
                <dd>
                  {c.real ? `${n(c.real.yieldTnHa)} tn/ha real` : c.target_yield_tn_ha ? `${n(c.target_yield_tn_ha)} tn/ha esperado` : "—"}
                </dd>
                <dt>Costo directo</dt>
                <dd>{usd(c.costPerHa)}/ha</dd>
                <dt>Indiferencia</dt>
                <dd>{c.breakEvenTnHa > 0 ? `${n(c.breakEvenTnHa)} tn/ha` : "—"}</dd>
                <dt>Margen</dt>
                <dd>{c.real ? `${signedUsd(c.real.marginHa)}/ha real` : `${signedUsd(c.projected.marginHa)}/ha proyectado`}</dd>
              </dl>
              <div style={{ display: "flex", gap: "0.4rem", flexWrap: "wrap" }}>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setModal({ type: "detail", id: c.campaign_id })}>
                  <ClipboardList size={13} /> Detalle
                </button>
                {canWrite && c.campaign_status !== "CANCELADO" && (
                  <>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => setModal({ type: "labor", campaign: c })}>
                      <Wrench size={13} /> Labor
                    </button>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => setModal({ type: "harvest", campaign: c })}>
                      <Wheat size={13} /> Cosecha
                    </button>
                  </>
                )}
              </div>
            </div>
          );
        })}
        {canWrite &&
          withoutCampaign.map((p) => (
            <div key={`p${p.plot_id}`} className="group-card" style={{ borderStyle: "dashed" }}>
              <div>
                <div style={{ fontWeight: 700 }}>{p.plot_name}</div>
                <div className="field-hint">
                  {n(p.surface_ha, 1)} ha · sin campaña {currentSeason()}
                </div>
              </div>
              <button type="button" className="btn btn-secondary btn-sm" style={{ alignSelf: "flex-start" }} onClick={() => setModal({ type: "campaign", plot: p })}>
                <Sprout size={13} /> Nueva campaña
              </button>
            </div>
          ))}
      </div>
      {plots.length === 0 && <div className="card" style={{ color: "var(--text-muted)" }}>Todavía no hay lotes agrícolas.</div>}

      {modal?.type === "plot" && <PlotModal farmId={farmId} onClose={() => setModal(null)} onSaved={() => done("Lote creado.")} />}
      {modal?.type === "campaign" && <CampaignModal plot={modal.plot} onClose={() => setModal(null)} onSaved={() => done("Campaña creada.")} />}
      {modal?.type === "labor" && <LaborModal farmId={farmId} campaign={modal.campaign} onClose={() => setModal(null)} onSaved={() => done("Labor registrada: los insumos se descontaron del galpón.")} />}
      {modal?.type === "harvest" && <HarvestModal farmId={farmId} campaign={modal.campaign} onClose={() => setModal(null)} onSaved={() => done("Cosecha registrada.")} />}
      {modal?.type === "detail" && <CampaignDetailModal farmId={farmId} campaignId={modal.id} canWrite={canWrite} onClose={() => setModal(null)} onChanged={load} />}
      {modal?.type === "prices" && <CropPricesModal farmId={farmId} onClose={() => setModal(null)} onSaved={() => done("Precios guardados.")} />}
    </div>
  );
}
