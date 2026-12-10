import alertService from "../services/alert.service.js";
import { assertFarmAccess } from "../services/access.service.js";
import { READ } from "../config/auth.js";
import { sendSuccess } from "../middlewares/response.middleware.js";

class AlertController {
  async getAlerts(req, res, next) {
    try {
      const { farmId } = await assertFarmAccess(req, req.query.farmId, READ);
      const alerts = await alertService.getZootechnicalAlerts(farmId);
      return sendSuccess(res, alerts, "Alertas sanitarias y de faena obtenidas con éxito");
    } catch (error) {
      next(error);
    }
  }
}

export default new AlertController();
