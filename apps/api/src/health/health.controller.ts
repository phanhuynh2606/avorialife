import { Controller, Get } from "@nestjs/common";
import { ApiRoutes } from "@avoria/contracts";

@Controller(ApiRoutes.HEALTH.BASE)
export class HealthController {
  @Get()
  getHealth() {
    return {
      status: "ok",
      service: "avoria-api",
      timestamp: new Date().toISOString(),
    };
  }
}
