import { useState } from "react";
import { FileUp } from "lucide-react";
import Modal from "./ui/Modal";
import Notice from "./ui/Notice";
import { readGoogleEarthFile, normalizeName } from "../utils/kml";
import { areaHa } from "../utils/geo";
import api from "../services/api";

/** Potrero existente con el mismo nombre (o uno que empieza igual). */
function guessMatch(name, paddocks) {
  const n = normalizeName(name);
  if (!n) return null;
  const exact = paddocks.find((p) => normalizeName(p.name) === n);
  if (exact) return exact;
  const prefix = paddocks.filter((p) => {
    const pn = normalizeName(p.name);
    return pn.startsWith(`${n} `) || n.startsWith(`${pn} `);
  });
  return prefix.length === 1 ? prefix[0] : null;
}

/**
 * Importa potreros desde Google Earth. Cada forma puede crear un potrero
 * nuevo, dibujar uno existente o quedar afuera.
 */
export default function KmlImportModal({ farmId, paddocks, onClose, onImported }) {
  const [rows, setRows] = useState(null);
  const [skipped, setSkipped] = useState(0);
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);
  const candidates = paddocks.filter((p) => p.paddockType !== "PARCELA");

  const read = async (file) => {
    setError(null);
    try {
      const { shapes, skipped: s } = await readGoogleEarthFile(file);
      if (shapes.length === 0) throw new Error("El archivo no tiene polígonos (potreros dibujados como áreas).");
      setSkipped(s);
      const used = new Set();
      setRows(
        shapes.map((sh, i) => {
          const match = guessMatch(sh.name, candidates.filter((p) => !used.has(p.id)));
          if (match) used.add(match.id);
          return { key: i, name: sh.name, geometry: sh.geometry, ha: areaHa(sh.geometry), action: match ? String(match.id) : "new" };
        }),
      );
    } catch (err) {
      setRows(null);
      setError(err.message);
    }
  };

  const chosen = (rows ?? []).filter((r) => r.action !== "skip");
  const duplicates = chosen.filter((r) => r.action !== "new").map((r) => r.action);
  const dupTarget = duplicates.find((id, i) => duplicates.indexOf(id) !== i);

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      const result = await api.post("/paddocks/import", {
        farmId,
        items: chosen.map((r) => ({ name: r.name.trim() || "Potrero", geometry: r.geometry, ...(r.action !== "new" ? { paddockId: Number(r.action) } : {}) })),
      });
      onImported(result, chosen.map((r) => r.geometry));
      onClose();
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  };

  return (
    <Modal title="Importar potreros de Google Earth" icon={FileUp} onClose={onClose} wide>
      <Notice type="error">{error}</Notice>
      <div className="form-field">
        <label htmlFor="kml-file">Archivo KML o KMZ</label>
        <input id="kml-file" type="file" accept=".kml,.kmz,application/vnd.google-earth.kml+xml,application/vnd.google-earth.kmz" onChange={(e) => e.target.files[0] && read(e.target.files[0])} />
        <span className="field-hint">En Google Earth: clic derecho sobre la carpeta de potreros → «Guardar lugar como…» → KML o KMZ.</span>
      </div>
      {rows && (
        <>
          <p className="field-hint" style={{ marginBottom: "0.5rem" }}>
            {rows.length} {rows.length === 1 ? "forma encontrada" : "formas encontradas"}
            {skipped > 0 && ` · ${skipped} puntos o líneas no se importan`}. Revisá qué hacer con cada una:
          </p>
          <div className="table-responsive" style={{ maxHeight: 360, overflowY: "auto" }}>
            <table>
              <thead>
                <tr>
                  <th>Nombre</th>
                  <th style={{ textAlign: "right" }}>Superficie</th>
                  <th>Qué hacer</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.key} className={r.action === "skip" ? "row-muted" : ""}>
                    <td>
                      <input
                        value={r.name}
                        maxLength={100}
                        disabled={r.action !== "new"}
                        aria-label="Nombre del potrero"
                        onChange={(e) => setRows(rows.map((x) => (x.key === r.key ? { ...x, name: e.target.value } : x)))}
                        style={{ minWidth: 160 }}
                      />
                    </td>
                    <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>{r.ha.toLocaleString("es-AR", { maximumFractionDigits: 1 })} ha</td>
                    <td>
                      <select value={r.action} aria-label="Qué hacer" onChange={(e) => setRows(rows.map((x) => (x.key === r.key ? { ...x, action: e.target.value } : x)))}>
                        <option value="new">Crear potrero nuevo</option>
                        <optgroup label="Dibujar un potrero existente">
                          {candidates.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name}
                              {p.geometry ? " (reemplaza su forma)" : ""}
                            </option>
                          ))}
                        </optgroup>
                        <option value="skip">No importar</option>
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {dupTarget && <Notice type="warning">Dos formas están asignadas al mismo potrero: elegí una sola.</Notice>}
          <p className="field-hint" style={{ marginTop: "0.5rem" }}>
            Al dibujar un potrero existente se actualiza su superficie con la del archivo. Si algo falla, no se importa nada.
          </p>
        </>
      )}
      <div className="form-actions">
        <button type="button" className="btn btn-secondary" onClick={onClose}>
          Cancelar
        </button>
        <button type="button" className="btn btn-primary" disabled={!rows || chosen.length === 0 || Boolean(dupTarget) || saving} onClick={save}>
          {saving ? "Importando…" : `Importar ${chosen.length || ""}`}
        </button>
      </div>
    </Modal>
  );
}
