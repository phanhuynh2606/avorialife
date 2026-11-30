import { Controller, Get, Header } from "@nestjs/common";
import { OPS_STATUS } from "@avoria/contracts";
import { OpsStatusService } from "./ops-status.service";

@Controller()
export class OpsStatusController {
  constructor(private readonly status: OpsStatusService) {}

  @Get(OPS_STATUS)
  @Header("Cache-Control", "no-store")
  get() {
    return this.status.get();
  }
}
