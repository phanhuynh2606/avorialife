import type { INestApplication } from "@nestjs/common";
import { FEEDBACK_ROUTES, SUPPORT_ROUTES } from "@avoria/contracts";
import { json, type RequestHandler } from "express";

export function configureRequestBody(app: INestApplication): void {
  const parseFeedbackJson = json({ limit: "5mb" });
  // Nest skips the global JSON parser if it finds a middleware named jsonParser.
  const feedbackJson: RequestHandler = (req, res, next) =>
    parseFeedbackJson(req, res, next);
  // Góp ý và phiếu hỗ trợ gửi tới 3 ảnh data URL, vượt mức 100 KB mặc định
  app.use(`/${FEEDBACK_ROUTES.BASE}`, feedbackJson);
  app.use(`/${SUPPORT_ROUTES.BASE}`, feedbackJson);
}
