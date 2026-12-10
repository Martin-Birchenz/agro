import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { MapContainer, TileLayer, LayersControl, GeoJSON, useMap } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import "@geoman-io/leaflet-geoman-free";
import "@geoman-io/leaflet-geoman-free/dist/leaflet-geoman.css";
import { Crosshair, Droplets, FileUp, Fence, History, LandPlot, Map as MapIcon, Pencil, Route, Save, Spline, Sprout, Trash2, X } from "lucide-react";
import { useFarm } from "../context/FarmContext";
import { getFarmMap, saveFarmView, setPlotGeometry, createFeature, updateFeature, deleteFeature, updatePaddock } from "../services/map.service";
import PaddockFormModal from "../components/PaddockFormModal";
import KmlImportModal from "../components/KmlImportModal";
import Modal from "../components/ui/Modal";
import Notice from "../components/ui/Notice";
import { occupantsText, FEATURE_LABELS, FEATURE_STYLE, GRAZING_STATUS, PADDOCK_TYPE_LABELS, PLOT_COLOR, RESOURCE_LABELS } from "../constants/grazing";
import { areaHa, lengthM } from "../utils/geo";

const DEFAULT_VIEW = { lat: -32.9, lng: -60.2, zoom: 7 }; // centro de la región pampeana
const ha = (n) => Number(n ?? 0).toLocaleString("es-AR", { maximumFractionDigits: 1 });
const n1 = (n) => (n === null || n === undefined ? "—" : Number(n).toLocaleString("es-AR", { maximumFractionDigits: 2 }));

const LAYERS = [
  ["paddocks", "Potreros"],
  ["plots", "Lotes agrícolas"],
  ["features", "Aguadas, instalaciones y caminos"],
];

const TOOLS = {
  paddock: { shape: "Polygon", label: "Potrero o corral", icon: Fence, hint: "Marcá los vértices del potrero; cerralo tocando el primer punto." },
  parcel: { shape: "Polygon", label: "Parcela", icon: Spline, hint: "Dibujá la parcela dentro del potrero; cerrala tocando el primer punto." },
  point: { shape: "CircleMarker", label: "Aguada o instalación", icon: Droplets, hint: "Tocá el mapa donde está la aguada o la instalación." },
  line: { shape: "Line", label: "Camino o alambrado", icon: Route, hint: "Marcá los puntos del recorrido; tocá el último punto otra vez para terminar." },
  reshape: { shape: "Polygon", label: "Dibujar forma", icon: Pencil, hint: "Dibujá la forma; cerrala tocando el primer punto." },
};

function geometryBounds(geometries) {
  const valid = geometries.filter(Boolean);
  if (valid.length === 0) return null;
  const b = L.geoJSON({ type: "FeatureCollection", features: valid.map((g) => ({ type: "Feature", geometry: g, properties: {} })) }).getBounds();
  return b.isValid() ? b : null;
}

/** Vista inicial: la guardada o el encuadre de todo lo dibujado. */
function InitialView({ data }) {
  const map = useMap();
  const done = useRef(false);
  useEffect(() => {
    if (done.current || !data) return;
    done.current = true;
    map.invalidateSize();
    if (data.farm.view) map.setView([data.farm.view.lat, data.farm.view.lng], data.farm.view.zoom);
    else {
      const bounds = geometryBounds([...data.paddocks, ...data.plots, ...data.features].map((x) => x.geometry));
      if (bounds) map.fitBounds(bounds, { padding: [30, 30], maxZoom: 16 });
    }
  }, [data, map]);
  return null;
}

/** Herramienta de dibujo activa (Geoman). Devuelve la geometría y borra el trazo temporal. */
function DrawTool({ tool, onCreated, onCancel }) {
  const map = useMap();
  useEffect(() => {
    if (!tool) return undefined;
    map.pm.setLang("es");
    map.pm.enableDraw(TOOLS[tool].shape, {
      snappable: true,
      snapDistance: 15,
      continueDrawing: false,
      allowSelfIntersection: false,
      templineStyle: { color: "#132116" },
      hintlineStyle: { color: "#132116", dashArray: "5 5" },
      pathOptions: { color: "#132116", weight: 2 },
    });
    const created = (e) => {
      const geometry = e.layer.toGeoJSON().geometry;
      map.removeLayer(e.layer);
      onCreated(geometry);
    };
    const key = (e) => e.key === "Escape" && onCancel();
    map.on("pm:create", created);
    window.addEventListener("keydown", key);
    return () => {
      map.off("pm:create", created);
      window.removeEventListener("keydown", key);
      map.pm.disableDraw();
    };
  }, [tool, map, onCreated, onCancel]);
  return null;
}

/** Capa editable (vértices arrastrables) para cambiar una forma existente. */
function EditShape({ geometry, layerRef }) {
  const map = useMap();
  useEffect(() => {
    const group = L.geoJSON(geometry, {
      style: { color: "#132116", weight: 2, dashArray: "4 4", fillOpacity: 0.15 },
      pointToLayer: (_f, latlng) => L.circleMarker(latlng, { radius: 8 }),
    }).addTo(map);
    const layer = group.getLayers()[0];
    layer.pm.enable({ allowSelfIntersection: false, draggable: layer instanceof L.CircleMarker });
    layerRef.current = layer;
    return () => {
      layer.pm.disable();
      map.removeLayer(group);
      layerRef.current = null;
    };
  }, [geometry, map, layerRef]);
  return null;
}

function CurrentViewSaver({ onReady }) {
  const map = useMap();
  useEffect(() => {
    onReady(map);
  }, [map, onReady]);
  return null;
}

function StatusChip({ status }) {
  const meta = GRAZING_STATUS[status] ?? GRAZING_STATUS.SIN_REGISTRO;
  const Icon = meta.icon;
  return (
    <span className="status-chip">
      <span className="status-dot" style={{ background: meta.color }} />
      <Icon size={13} /> {meta.label}
    </span>
  );
}

function FeatureModal({ farmId, geometry, feature, onClose, onSaved }) {
  const isLine = (geometry ?? feature?.geometry)?.type === "LineString";
  const [type, setType] = useState(feature?.feature_type ?? (isLine ? "CAMINO" : "AGUADA"));
  const [name, setName] = useState(feature?.name ?? "");
  const [notes, setNotes] = useState(feature?.notes ?? "");
  const [error, setError] = useState(null);
  const types = isLine ? ["CAMINO", "ALAMBRADO", "OTRO"] : ["AGUADA", "INSTALACION", "OTRO"];
  const save = async (e) => {
    e.preventDefault();
    try {
      const payload = { featureType: type, name: name.trim(), notes: notes.trim() || null };
      if (feature) await updateFeature(feature.id, payload);
      else await createFeature({ farmId, ...payload, geometry });
      onSaved();
      onClose();
    } catch (err) {
      setError(err.message);
    }
  };
  return (
    <Modal title={feature ? "Editar elemento" : isLine ? "Nuevo camino o alambrado" : "Nueva aguada o instalación"} icon={isLine ? Route : Droplets} onClose={onClose}>
      <form onSubmit={save}>
        <Notice type="error">{error}</Notice>
        <div className="form-field">
          <label>Tipo *</label>
          <select value={type} onChange={(e) => setType(e.target.value)}>
            {types.map((t) => (
              <option key={t} value={t}>
                {FEATURE_LABELS[t]}
              </option>
            ))}
          </select>
        </div>
        <div className="form-field">
          <label>Nombre *</label>
          <input required minLength={2} maxLength={120} value={name} onChange={(e) => setName(e.target.value)} placeholder={isLine ? "Ej.: Camino al casco" : "Ej.: Molino y tanque australiano"} />
        </div>
        <div className="form-field">
          <label>Observaciones</label>
          <input maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </div>
        {isLine && <p className="field-hint">Largo: {Math.round(lengthM(geometry ?? feature.geometry)).toLocaleString("es-AR")} m</p>}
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

/** Confirmación al cambiar la forma de algo que ya tiene superficie registrada. */
function ShapeConfirm({ title, recordedHa, geometry, onClose, onConfirm }) {
  const drawn = Number(areaHa(geometry).toFixed(2));
  const [useDrawn, setUseDrawn] = useState(true);
  const [error, setError] = useState(null);
  return (
    <Modal title={title} icon={Pencil} onClose={onClose}>
      <Notice type="error">{error}</Notice>
      <p style={{ marginBottom: "0.75rem" }}>
        Superficie registrada: <strong>{ha(recordedHa)} ha</strong> · superficie del dibujo: <strong>{n1(drawn)} ha</strong>
      </p>
      <label style={{ display: "flex", gap: "0.5rem", alignItems: "center", fontSize: "0.9rem" }}>
        <input type="checkbox" checked={useDrawn} onChange={(e) => setUseDrawn(e.target.checked)} /> Actualizar la superficie con la del dibujo
      </label>
      <div className="form-actions">
        <button type="button" className="btn btn-secondary" onClick={onClose}>
          Cancelar
        </button>
        <button
          type="button"
          className="btn btn-primary"
          onClick={async () => {
            try {
              await onConfirm(useDrawn);
              onClose();
            } catch (err) {
              setError(err.message);
            }
          }}
        >
          Guardar forma
        </button>
      </div>
    </Modal>
  );
}

export default function FarmMap() {
  const { activeFarm, canWrite } = useFarm();
  const farmId = activeFarm?.id;
  const [data, setData] = useState(null);
  const [version, setVersion] = useState(0);
  const [error, setError] = useState(null);
  const [message, setMessage] = useState(null);
  const [visible, setVisible] = useState({ paddocks: true, plots: true, features: true });
  const [selected, setSelected] = useState(null); // { kind: 'paddock'|'plot'|'feature', id }
  const [tool, setTool] = useState(null); // clave de TOOLS
  const [reshapeTarget, setReshapeTarget] = useState(null); // { kind, id } a dibujar con 'reshape'
  const [editing, setEditing] = useState(null); // { kind, id, geometry }
  const [modal, setModal] = useState(null);
  const [coords, setCoords] = useState("");
  const editLayerRef = useRef(null);
  const mapRef = useRef(null);
  const setMapRef = useCallback((m) => {
    mapRef.current = m;
  }, []);

  const load = useCallback(async () => {
    if (!farmId) return;
    try {
      setData(await getFarmMap(farmId));
      setVersion((v) => v + 1);
    } catch (err) {
      setError(err.message);
    }
  }, [farmId]);

  useEffect(() => {
    setData(null);
    setSelected(null);
    load();
  }, [load]);

  const paddockParents = useMemo(() => (data?.paddocks ?? []).filter((p) => p.paddockType === "POTRERO"), [data]);
  const find = (sel) => sel && data?.[{ paddock: "paddocks", plot: "plots", feature: "features" }[sel.kind]]?.find((x) => x.id === sel.id);
  const selectedItem = find(selected);

  const cancelTool = useCallback(() => {
    setTool(null);
    setReshapeTarget(null);
  }, []);

  const onCreated = useCallback(
    (geometry) => {
      const t = tool;
      setTool(null);
      if (t === "paddock") setModal({ type: "paddock", geometry });
      else if (t === "parcel") {
        const parent = selected?.kind === "paddock" ? data.paddocks.find((p) => p.id === selected.id) : null;
        setModal({ type: "paddock", geometry, defaults: { paddockType: "PARCELA", parentPaddockId: parent?.paddockType === "POTRERO" ? parent.id : parent?.parentPaddockId ?? "" } });
      } else if (t === "point" || t === "line") setModal({ type: "feature", geometry });
      else if (t === "reshape" && reshapeTarget) {
        const item = find(reshapeTarget);
        setModal({ type: "shape", target: reshapeTarget, geometry, recordedHa: item.surfaceHa });
        setReshapeTarget(null);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tool, reshapeTarget, selected, data],
  );

  const saveShape = async (target, geometry, useDrawn) => {
    if (target.kind === "paddock") {
      const payload = { geometry };
      if (!useDrawn) payload.surfaceHa = find(target).surfaceHa;
      await updatePaddock(target.id, payload);
    } else if (target.kind === "plot") await setPlotGeometry(target.id, geometry, useDrawn);
    setMessage("Forma guardada.");
    load();
  };

  const finishEditing = async () => {
    const layer = editLayerRef.current;
    if (!layer) return;
    const geometry = layer.toGeoJSON().geometry;
    const target = { kind: editing.kind, id: editing.id };
    setEditing(null);
    if (target.kind === "feature") {
      try {
        await updateFeature(target.id, { geometry });
        setMessage("Forma guardada.");
        load();
      } catch (err) {
        setError(err.message);
      }
    } else setModal({ type: "shape", target, geometry, recordedHa: find(target).surfaceHa });
  };

  const goToCoords = (e) => {
    e.preventDefault();
    const m = coords.match(/(-?\d+(?:[.,]\d+)?)\s*[,;\s]\s*(-?\d+(?:[.,]\d+)?)/);
    if (!m) return setError("Escribí latitud y longitud, por ejemplo: -32.39, -59.79");
    const lat = Number(m[1].replace(",", "."));
    const lng = Number(m[2].replace(",", "."));
    if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return setError("Coordenadas fuera de rango");
    mapRef.current?.setView([lat, lng], 15);
  };

  const saveView = async () => {
    const map = mapRef.current;
    if (!map) return;
    const c = map.getCenter();
    try {
      await saveFarmView(farmId, { lat: Number(c.lat.toFixed(6)), lng: Number(c.lng.toFixed(6)), zoom: map.getZoom() });
      setMessage("Vista inicial guardada: el mapa va a abrir así.");
    } catch (err) {
      setError(err.message);
    }
  };

  // ---------------- capas ----------------
  const busy = Boolean(tool || editing);
  const select = (kind, id) => () => !busy && setSelected({ kind, id });
  const editingKey = editing ? `${editing.kind}-${editing.id}` : null;

  const paddockFc = useMemo(() => {
    const list = (data?.paddocks ?? []).filter((p) => p.geometry && editingKey !== `paddock-${p.id}`);
    // Parcelas encima de su potrero
    list.sort((a, b) => (a.parentPaddockId ? 1 : 0) - (b.parentPaddockId ? 1 : 0));
    return { type: "FeatureCollection", features: list.map((p) => ({ type: "Feature", geometry: p.geometry, properties: p })) };
  }, [data, editingKey]);
  const plotFc = useMemo(
    () => ({
      type: "FeatureCollection",
      features: (data?.plots ?? []).filter((p) => p.geometry && editingKey !== `plot-${p.id}`).map((p) => ({ type: "Feature", geometry: p.geometry, properties: p })),
    }),
    [data, editingKey],
  );
  const featureFc = useMemo(
    () => ({
      type: "FeatureCollection",
      features: (data?.features ?? []).filter((f) => editingKey !== `feature-${f.id}`).map((f) => ({ type: "Feature", geometry: f.geometry, properties: f })),
    }),
    [data, editingKey],
  );

  const isSel = (kind, id) => selected?.kind === kind && selected.id === id;

  const paddockStyle = (f) => {
    const p = f.properties;
    const color = (GRAZING_STATUS[p.status] ?? GRAZING_STATUS.SIN_REGISTRO).color;
    return {
      color: isSel("paddock", p.id) ? "#132116" : "#ffffff",
      weight: isSel("paddock", p.id) ? 3 : p.parentPaddockId ? 1.5 : 2,
      dashArray: p.parentPaddockId ? "4 3" : null,
      fillColor: color,
      fillOpacity: p.parentPaddockId ? 0.55 : 0.4,
    };
  };

  const label = (text) => `<span>${text.replace(/[<>&]/g, "")}</span>`;

  if (!farmId) return null;

  const drawnPaddocks = (data?.paddocks ?? []).filter((p) => !p.geometry);
  const drawnPlots = (data?.plots ?? []).filter((p) => !p.geometry);

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: "1rem", marginBottom: "1rem" }}>
        <div>
          <h1 style={{ fontSize: "1.5rem", fontWeight: 700 }}>Mapa del campo</h1>
          <p style={{ color: "var(--text-muted)", fontSize: "0.9rem" }}>Potreros, parcelas, lotes agrícolas e instalaciones de {activeFarm?.name}</p>
        </div>
        <form onSubmit={goToCoords} style={{ display: "flex", gap: "0.5rem" }}>
          <input value={coords} onChange={(e) => setCoords(e.target.value)} placeholder="Ir a: -32.39, -59.79" aria-label="Ir a coordenadas" style={{ width: 190 }} />
          <button type="submit" className="btn btn-secondary" title="Ir a las coordenadas">
            <Crosshair size={15} />
          </button>
          {canWrite && (
            <button type="button" className="btn btn-secondary" onClick={saveView} title="El mapa abrirá en esta posición">
              <Save size={15} /> Guardar vista
            </button>
          )}
        </form>
      </div>

      <Notice type="success" onClose={() => setMessage(null)}>
        {message}
      </Notice>
      <Notice type="error" onClose={() => setError(null)}>
        {error}
      </Notice>

      <div className="map-toolbar">
        <div className="chip-group">
          {LAYERS.map(([key, text]) => (
            <button key={key} type="button" className="chip" aria-pressed={visible[key]} onClick={() => setVisible({ ...visible, [key]: !visible[key] })}>
              {text}
            </button>
          ))}
        </div>
        {canWrite && (
          <div className="chip-group">
            <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={() => setModal({ type: "kml" })}>
              <FileUp size={14} /> Importar KML/KMZ
            </button>
            {["paddock", "parcel", "point", "line"].map((key) => {
              const Icon = TOOLS[key].icon;
              return (
                <button
                  key={key}
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={busy || (key === "parcel" && paddockParents.length === 0)}
                  onClick={() => setTool(key)}
                >
                  <Icon size={14} /> {TOOLS[key].label}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {(tool || editing) && (
        <div className="map-hint" role="status">
          <span>{editing ? "Arrastrá los vértices para cambiar la forma." : TOOLS[tool].hint}</span>
          {editing ? (
            <span style={{ display: "flex", gap: "0.5rem" }}>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setEditing(null)}>
                Cancelar
              </button>
              <button type="button" className="btn btn-primary btn-sm" onClick={finishEditing}>
                Guardar forma
              </button>
            </span>
          ) : (
            <button type="button" className="btn btn-secondary btn-sm" onClick={cancelTool}>
              <X size={14} /> Cancelar
            </button>
          )}
        </div>
      )}

      <div className="map-layout">
        <div className="map-frame">
          <MapContainer center={[DEFAULT_VIEW.lat, DEFAULT_VIEW.lng]} zoom={DEFAULT_VIEW.zoom} style={{ height: "100%", width: "100%" }}>
            <CurrentViewSaver onReady={setMapRef} />
            <LayersControl position="topright">
              <LayersControl.BaseLayer checked name="Satelital">
                <TileLayer
                  url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"
                  attribution="Imágenes &copy; Esri, Maxar, Earthstar Geographics"
                  maxZoom={19}
                />
              </LayersControl.BaseLayer>
              <LayersControl.BaseLayer name="Calles">
                <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" attribution="&copy; colaboradores de OpenStreetMap" maxZoom={19} />
              </LayersControl.BaseLayer>
            </LayersControl>
            <InitialView data={data} />

            {visible.plots && (
              <GeoJSON
                key={`plots-${version}-${selected?.kind}-${selected?.id}-${editingKey}`}
                data={plotFc}
                style={(f) => ({ color: isSel("plot", f.properties.id) ? "#132116" : PLOT_COLOR, weight: isSel("plot", f.properties.id) ? 3 : 2, dashArray: "6 4", fillColor: PLOT_COLOR, fillOpacity: 0.18 })}
                onEachFeature={(f, layer) => {
                  layer.on("click", select("plot", f.properties.id));
                  layer.bindTooltip(label(f.properties.name), { permanent: true, direction: "center", className: "map-label map-label-plot" });
                }}
              />
            )}
            {visible.paddocks && (
              <GeoJSON
                key={`pad-${version}-${selected?.kind}-${selected?.id}-${editingKey}`}
                data={paddockFc}
                style={paddockStyle}
                onEachFeature={(f, layer) => {
                  const p = f.properties;
                  layer.on("click", (e) => {
                    L.DomEvent.stopPropagation(e);
                    select("paddock", p.id)();
                  });
                  const heads = p.status === "OCUPADO" ? ` · ${p.heads} cab.` : "";
                  layer.bindTooltip(label(`${p.name}${heads}`), { permanent: true, direction: "center", className: `map-label${p.parentPaddockId ? " map-label-small" : ""}` });
                }}
              />
            )}
            {visible.features && (
              <GeoJSON
                key={`feat-${version}-${selected?.kind}-${selected?.id}-${editingKey}`}
                data={featureFc}
                style={(f) => {
                  const s = FEATURE_STYLE[f.properties.feature_type];
                  return { color: isSel("feature", f.properties.id) ? "#132116" : s.color, weight: s.weight ?? 2, dashArray: s.dash ?? null, fillColor: s.fill ?? s.color, fillOpacity: 0.6 };
                }}
                pointToLayer={(f, latlng) => {
                  const s = FEATURE_STYLE[f.properties.feature_type];
                  return L.circleMarker(latlng, { radius: 7, color: "#ffffff", weight: 2, fillColor: s.color, fillOpacity: 1 });
                }}
                onEachFeature={(f, layer) => {
                  layer.on("click", select("feature", f.properties.id));
                  layer.bindTooltip(label(f.properties.name), { direction: "top", className: "map-label map-label-small" });
                }}
              />
            )}

            <DrawTool tool={tool} onCreated={onCreated} onCancel={cancelTool} />
            {editing && <EditShape geometry={editing.geometry} layerRef={editLayerRef} />}
          </MapContainer>
        </div>

        <aside className="map-panel card">
          {!data ? (
            <p style={{ color: "var(--text-muted)" }}>Cargando mapa…</p>
          ) : selectedItem ? (
            <SelectedPanel
              kind={selected.kind}
              item={selectedItem}
              paddocks={data.paddocks}
              canWrite={canWrite}
              busy={busy}
              onClose={() => setSelected(null)}
              onEditData={() => (selected.kind === "feature" ? setModal({ type: "feature", feature: selectedItem }) : setModal({ type: "paddock", paddock: selectedItem }))}
              onEditShape={() => setEditing({ kind: selected.kind, id: selectedItem.id, geometry: selectedItem.geometry })}
              onDraw={() => {
                setReshapeTarget(selected);
                setTool("reshape");
              }}
              onDelete={async () => {
                if (!window.confirm(`¿Quitar «${selectedItem.name}» del mapa?`)) return;
                try {
                  await deleteFeature(selectedItem.id);
                  setSelected(null);
                  load();
                } catch (err) {
                  setError(err.message);
                }
              }}
            />
          ) : (
            <Overview
              data={data}
              canWrite={canWrite}
              busy={busy}
              unpaddocks={drawnPaddocks}
              unplots={drawnPlots}
              onDraw={(kind, id) => {
                setSelected({ kind, id });
                setReshapeTarget({ kind, id });
                setTool("reshape");
              }}
            />
          )}
        </aside>
      </div>

      {modal?.type === "paddock" && (
        <PaddockFormModal
          farmId={farmId}
          paddock={modal.paddock ?? null}
          geometry={modal.geometry ?? null}
          defaults={modal.defaults}
          parents={paddockParents}
          onClose={() => setModal(null)}
          onSaved={() => {
            setMessage(modal.paddock ? "Potrero actualizado." : "Potrero creado.");
            load();
          }}
        />
      )}
      {modal?.type === "kml" && (
        <KmlImportModal
          farmId={farmId}
          paddocks={data?.paddocks ?? []}
          onClose={() => setModal(null)}
          onImported={(result, geometries) => {
            setMessage(`Importación lista: ${result.created} ${result.created === 1 ? "potrero nuevo" : "potreros nuevos"} y ${result.updated} ${result.updated === 1 ? "dibujado" : "dibujados"}.`);
            const bounds = geometryBounds(geometries);
            if (bounds) mapRef.current?.fitBounds(bounds, { padding: [30, 30], maxZoom: 16 });
            load();
          }}
        />
      )}
      {modal?.type === "feature" && (
        <FeatureModal
          farmId={farmId}
          geometry={modal.geometry}
          feature={modal.feature}
          onClose={() => setModal(null)}
          onSaved={() => {
            setMessage("Elemento guardado.");
            load();
          }}
        />
      )}
      {modal?.type === "shape" && (
        <ShapeConfirm
          title={`Forma de ${find(modal.target)?.name}`}
          recordedHa={modal.recordedHa}
          geometry={modal.geometry}
          onClose={() => setModal(null)}
          onConfirm={(useDrawn) => saveShape(modal.target, modal.geometry, useDrawn)}
        />
      )}
    </div>
  );
}

function Overview({ data, canWrite, busy, unpaddocks, unplots, onDraw }) {
  const counts = Object.keys(GRAZING_STATUS).map((k) => [k, data.paddocks.filter((p) => p.status === k).length]).filter(([, n]) => n > 0);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
      <div>
        <h3 className="panel-title">
          <MapIcon size={16} /> {data.farm.name}
        </h3>
        <p className="field-hint">Tocá un potrero, un lote o una instalación para ver el detalle.</p>
      </div>
      <div>
        <div className="panel-subtitle">Referencias</div>
        <ul className="map-legend">
          {counts.map(([k, n]) => (
            <li key={k}>
              <StatusChip status={k} /> <span className="legend-count">{n}</span>
            </li>
          ))}
          <li>
            <span className="status-chip">
              <span className="status-dot" style={{ background: PLOT_COLOR, borderRadius: 2 }} />
              <Sprout size={13} /> Lote agrícola
            </span>
          </li>
        </ul>
      </div>
      {(unpaddocks.length > 0 || unplots.length > 0) && (
        <div>
          <div className="panel-subtitle">Sin dibujar</div>
          <ul className="plain-list">
            {unpaddocks.map((p) => (
              <li key={`p${p.id}`}>
                <span>
                  {p.name} <span className="field-hint">· {ha(p.surfaceHa)} ha</span>
                </span>
                {canWrite && (
                  <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={() => onDraw("paddock", p.id)}>
                    <Pencil size={13} /> Dibujar
                  </button>
                )}
              </li>
            ))}
            {unplots.map((p) => (
              <li key={`l${p.id}`}>
                <span>
                  <LandPlot size={13} style={{ verticalAlign: "-2px" }} /> {p.name} <span className="field-hint">· {ha(p.surfaceHa)} ha</span>
                </span>
                {canWrite && (
                  <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={() => onDraw("plot", p.id)}>
                    <Pencil size={13} /> Dibujar
                  </button>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
      {!data.farm.view && canWrite && (
        <p className="field-hint">
          Ubicá el campo con «Ir a» o acercando el mapa, y tocá «Guardar vista» para que abra siempre ahí.
        </p>
      )}
    </div>
  );
}

function SelectedPanel({ kind, item, paddocks, canWrite, busy, onClose, onEditData, onEditShape, onDraw, onDelete }) {
  const header = (title, sub) => (
    <div style={{ display: "flex", justifyContent: "space-between", gap: "0.5rem" }}>
      <div>
        <h3 className="panel-title">{title}</h3>
        <div className="field-hint">{sub}</div>
      </div>
      <button type="button" className="icon-button" onClick={onClose} aria-label="Cerrar detalle">
        <X size={16} />
      </button>
    </div>
  );
  const actions = (children) => canWrite && <div style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem" }}>{children}</div>;

  if (kind === "paddock") {
    const parent = paddocks.find((p) => p.id === item.parentPaddockId);
    const children = paddocks.filter((p) => p.parentPaddockId === item.id);
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: "0.9rem" }}>
        {header(item.name, `${PADDOCK_TYPE_LABELS[item.paddockType]}${parent ? ` de ${parent.name}` : ""} · ${ha(item.surfaceHa)} ha`)}
        <StatusChip status={item.status} />
        <dl className="kv">
          {item.resourceType && (
            <>
              <dt>Recurso</dt>
              <dd>
                {RESOURCE_LABELS[item.resourceType]}
                {item.resourceDetail ? ` · ${item.resourceDetail}` : ""}
              </dd>
            </>
          )}
          {item.status === "OCUPADO" && (
            <>
              <dt>Hacienda</dt>
              <dd>
                {occupantsText(item.occupants)} · {item.heads} cab.
              </dd>
              <dt>Carga</dt>
              <dd>
                {n1(item.ev)} EV · {n1(item.evPerHa)} EV/ha
              </dd>
              <dt>Ocupado hace</dt>
              <dd>{item.occupiedDays} días</dd>
              {item.estimatedDaysLeft !== null && (
                <>
                  <dt>Forraje estimado</dt>
                  <dd>alcanza para {item.estimatedDaysLeft} días más</dd>
                </>
              )}
            </>
          )}
          {item.restDays !== null && (
            <>
              <dt>Descanso</dt>
              <dd>
                {item.restDays} días{item.targetRestDays ? ` de ${item.targetRestDays} objetivo` : ""}
              </dd>
            </>
          )}
          {children.length > 0 && (
            <>
              <dt>Parcelas</dt>
              <dd>{children.map((c) => c.name).join(", ")}</dd>
            </>
          )}
          <dt>Último año</dt>
          <dd>
            {item.lastYear.entries} {item.lastYear.entries === 1 ? "ocupación" : "ocupaciones"}
            {item.lastYear.evDaysPerHa ? ` · ${item.lastYear.evDaysPerHa} EV·día/ha` : ""}
          </dd>
        </dl>
        <Link to={`/pastoreo?potrero=${item.id}`} className="btn btn-secondary btn-sm" style={{ alignSelf: "flex-start" }}>
          <History size={13} /> Historial de uso
        </Link>
        {actions(
          <>
            <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={onEditData}>
              <Pencil size={13} /> Editar datos
            </button>
            <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={item.geometry ? onEditShape : onDraw}>
              <Spline size={13} /> {item.geometry ? "Editar forma" : "Dibujar"}
            </button>
          </>,
        )}
      </div>
    );
  }

  if (kind === "plot") {
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: "0.9rem" }}>
        {header(item.name, `Lote agrícola · ${ha(item.surfaceHa)} ha`)}
        <dl className="kv">
          {item.soilType && (
            <>
              <dt>Suelo</dt>
              <dd>{item.soilType}</dd>
            </>
          )}
          <dt>Campaña</dt>
          <dd>{item.crop ? `${item.crop.cropType.replace("_", " ").toLowerCase()} ${item.crop.seasonYear}` : "Sin campaña"}</dd>
        </dl>
        <Link to="/agricultura" className="btn btn-secondary btn-sm" style={{ alignSelf: "flex-start" }}>
          <Sprout size={13} /> Ver en Lotes y campañas
        </Link>
        {actions(
          <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={item.geometry ? onEditShape : onDraw}>
            <Spline size={13} /> {item.geometry ? "Editar forma" : "Dibujar"}
          </button>,
        )}
      </div>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "0.9rem" }}>
      {header(item.name, FEATURE_LABELS[item.feature_type])}
      <dl className="kv">
        {item.lengthM !== undefined && (
          <>
            <dt>Largo</dt>
            <dd>{item.lengthM.toLocaleString("es-AR")} m</dd>
          </>
        )}
        {item.notes && (
          <>
            <dt>Notas</dt>
            <dd>{item.notes}</dd>
          </>
        )}
      </dl>
      {actions(
        <>
          <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={onEditData}>
            <Pencil size={13} /> Editar datos
          </button>
          <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={onEditShape}>
            <Spline size={13} /> {item.geometry.type === "Point" ? "Mover" : "Editar forma"}
          </button>
          <button type="button" className="btn btn-danger btn-sm" disabled={busy} onClick={onDelete}>
            <Trash2 size={13} /> Quitar
          </button>
        </>,
      )}
    </div>
  );
}
