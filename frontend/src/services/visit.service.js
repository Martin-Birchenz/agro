import api from "./api";

export const listVisits = (farmId) => api.get("/visits", { params: { farmId } });
export const getVisit = (visitId) => api.get(`/visits/${visitId}`);
export const createVisit = (payload) => api.post("/visits", payload);
export const updateVisit = (visitId, payload) => api.put(`/visits/${visitId}`, payload);
export const applyVisitStock = (visitId) => api.post(`/visits/${visitId}/apply-stock`);
export const generateVisitTasks = (visitId) => api.post(`/visits/${visitId}/generate-tasks`);

/** Descarga el PDF con la sesión. mode: "download" o "open" (pestaña nueva, para imprimir). */
export const getVisitPdf = async (visitId, mode = "download") => {
  // La pestaña se abre antes de la descarga para que el navegador no la bloquee
  const tab = mode === "open" ? window.open("", "_blank") : null;
  const response = await api.get(`/visits/${visitId}/pdf`, { responseType: "blob", timeout: 60000 });
  const url = URL.createObjectURL(new Blob([response.data], { type: "application/pdf" }));
  if (tab) {
    tab.location.href = url;
  } else {
    const filename =
      /filename="([^"]+)"/.exec(response.headers["content-disposition"] || "")?.[1] ?? `recorrida_${visitId}.pdf`;
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
  }
  setTimeout(() => URL.revokeObjectURL(url), 60000);
};
