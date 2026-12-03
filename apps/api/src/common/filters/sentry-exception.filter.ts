import { ArgumentsHost, Catch, HttpException } from "@nestjs/common";
import { BaseExceptionFilter } from "@nestjs/core";
import * as Sentry from "@sentry/node";

// Nest tự nuốt lỗi trong controller (không tới process): gửi lỗi 500 lên Sentry, lỗi 4xx là lỗi người dùng nên bỏ qua
@Catch()
export class SentryExceptionFilter extends BaseExceptionFilter {
  override catch(exception: unknown, host: ArgumentsHost) {
    if (!(exception instanceof HttpException) || exception.getStatus() >= 500)
      Sentry.captureException(exception);
    super.catch(exception, host);
  }
}
