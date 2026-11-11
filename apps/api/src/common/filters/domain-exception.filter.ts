import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpStatus,
} from "@nestjs/common";
import { DomainError, NotFoundError } from "@avoria/shared";

// Lỗi nghiệp vụ từ packages/domain: không tìm thấy → 404, còn lại (vi phạm luật chơi) → 400
@Catch(DomainError)
export class DomainExceptionFilter implements ExceptionFilter {
  catch(error: DomainError, host: ArgumentsHost) {
    const status =
      error instanceof NotFoundError
        ? HttpStatus.NOT_FOUND
        : error.code === "CONFLICT_ERROR"
          ? HttpStatus.CONFLICT
          : HttpStatus.BAD_REQUEST;
    host
      .switchToHttp()
      .getResponse()
      .status(status)
      .json({ statusCode: status, message: error.message, code: error.code });
  }
}
