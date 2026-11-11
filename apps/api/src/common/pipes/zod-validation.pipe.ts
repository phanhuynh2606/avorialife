import {
  PipeTransform,
  Injectable,
  ArgumentMetadata,
  BadRequestException,
} from "@nestjs/common";
import { ZodSchema, ZodError } from "zod";

@Injectable()
export class ZodValidationPipe implements PipeTransform {
  constructor(private readonly schema: ZodSchema) {}

  public transform(value: unknown, _metadata: ArgumentMetadata) {
    try {
      return this.schema.parse(value);
    } catch (error) {
      if (error instanceof ZodError) {
        const messages = error.issues.map(
          (issue) => `${issue.path.join(".")}: ${issue.message}`,
        );
        throw new BadRequestException({
          message: "Dữ liệu yêu cầu không hợp lệ",
          errors: messages,
        });
      }
      throw new BadRequestException("Validation failed");
    }
  }
}
