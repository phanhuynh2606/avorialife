import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from "@nestjs/common";
import { map } from "rxjs";

// Bọc mọi response thành { success, data } một chỗ; BigInt (Xu, XP) đổi sang chuỗi vì JSON không hỗ trợ.
// serverTime: client tính độ lệch đồng hồ máy để đếm ngược cây chín/héo theo giờ server
@Injectable()
export class ResponseInterceptor implements NestInterceptor {
  intercept(_ctx: ExecutionContext, next: CallHandler) {
    return next.handle().pipe(
      map((data) => ({
        success: true,
        serverTime: new Date().toISOString(),
        data: JSON.parse(
          JSON.stringify(data ?? null, (_k, v) =>
            typeof v === "bigint" ? v.toString() : v,
          ),
        ),
      })),
    );
  }
}
