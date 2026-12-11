import api from "./api";

export const getFarmPlots = async (farmId) => {
  const data = await api.get(`/agriculture/farms/${farmId}/plots`);
  return data;
};

export const createPlot = async (payload) => {
  const data = await api.post("/agriculture/plots", payload);
  return data;
};

export const registerLabor = async (payload) => {
  const data = await api.post("/agriculture/labors", payload);
  return data;
};

export const createCampaign = async (payload) => {
  const data = await api.post("/agriculture/campaigns", payload);
  return data;
};

export const getGrossMargins = async (farmId) => {
  const data = await api.get(`/agriculture/farms/${farmId}/gross-margin`);
  return data;
};

export const getCampaign = (campaignId) => api.get(`/agriculture/campaigns/${campaignId}`);
export const updateCampaign = (campaignId, payload) => api.patch(`/agriculture/campaigns/${campaignId}`, payload);
export const registerHarvest = (campaignId, payload) => api.post(`/agriculture/campaigns/${campaignId}/harvests`, payload);
export const voidHarvest = (harvestId, reason) => api.post(`/agriculture/harvests/${harvestId}/void`, { reason });
export const voidLabor = (laborId, reason) => api.post(`/agriculture/labors/${laborId}/void`, { reason });
export const getCropPrices = (farmId) => api.get(`/agriculture/farms/${farmId}/crop-prices`);
export const saveCropPrices = (farmId, prices) => api.put("/agriculture/crop-prices", { farmId, prices });
