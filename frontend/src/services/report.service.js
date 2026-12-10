import api from "./api";

export const getHerdSummary = (farmId) => api.get("/reports/summary", { params: { farmId } });

/**
 * Descarga el CSV de pesajes. Se pide con axios (y no con un <a href>)
 * para que viaje el token de sesión.
 */
export const downloadWeighingsCsv = async (farmId, paddockId = null) => {
  const response = await api.get("/reports/export/csv", {
    params: { farmId, ...(paddockId ? { paddockId } : {}) },
    responseType: "blob",
  });
  const disposition = response.headers["content-disposition"] || "";
  const filename =
    /filename="([^"]+)"/.exec(disposition)?.[1] ||
    `agro_gestion_pesajes_${new Date().toISOString().slice(0, 10)}.csv`;

  const url = URL.createObjectURL(response.data);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
};
