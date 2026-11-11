import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpStatus,
} from "@nestjs/common";
import { InsufficientBalanceError, LedgerReplayError } from "@avoria/database";

// Lỗi sổ cái là lỗi nghiệp vụ, không phải 500: thiếu tiền → 400, gửi lại giao dịch đã ghi → 409
@Catch(InsufficientBalanceError, LedgerReplayError)
export class LedgerExceptionFilter implements ExceptionFilter {
  catch(
    error: InsufficientBalanceError | LedgerReplayError,
    host: ArgumentsHost,
  ) {
    const status =
      error instanceof LedgerReplayError
        ? HttpStatus.CONFLICT
        : HttpStatus.BAD_REQUEST;
    host
      .switchToHttp()
      .getResponse()
      .status(status)
      .json({ statusCode: status, message: error.message });
  }
}
