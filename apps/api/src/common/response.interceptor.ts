import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from "@nestjs/common";
import { map } from "rxjs";

// Bọc mọi response thành { success, data } một chỗ; BigInt (Xu, XP) đổi sang chuỗi vì JSON không hỗ trợ
@Injectable()
export class ResponseInterceptor implements NestInterceptor {
  intercept(_ctx: ExecutionContext, next: CallHandler) {
    return next.handle().pipe(
      map((data) => ({
        success: true,
        data: JSON.parse(
          JSON.stringify(data ?? null, (_k, v) =>
            typeof v === "bigint" ? v.toString() : v,
          ),
        ),
      })),
    );
  }
}
