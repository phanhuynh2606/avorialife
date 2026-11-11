import {
  Controller,
  Post,
  Body,
  UsePipes,
  HttpCode,
  HttpStatus,
  UseGuards,
} from "@nestjs/common";
import {
  RegisterRequest,
  RegisterRequestSchema,
  LoginRequest,
  LoginRequestSchema,
  ApiRoutes,
} from "@avoria/contracts";
import { AuthService } from "./auth.service";
import { ZodValidationPipe } from "../../common/pipes/zod-validation.pipe";
import { JwtAuthGuard } from "./guards/jwt-auth.guard";
import { CurrentUser } from "./current-user.decorator";
import { JwtPayload } from "./strategies/jwt.strategy";

@Controller(ApiRoutes.AUTH.BASE)
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post(ApiRoutes.AUTH.REGISTER)
  @UsePipes(new ZodValidationPipe(RegisterRequestSchema))
  public async register(@Body() body: RegisterRequest) {
    return await this.authService.register(body);
  }

  @Post(ApiRoutes.AUTH.LOGIN)
  @HttpCode(HttpStatus.OK)
  @UsePipes(new ZodValidationPipe(LoginRequestSchema))
  public async login(@Body() body: LoginRequest) {
    return await this.authService.login(body);
  }

  @Post(ApiRoutes.AUTH.REFRESH)
  @HttpCode(HttpStatus.OK)
  public async refresh(@Body("refreshToken") refreshToken: string) {
    return await this.authService.refreshToken(refreshToken);
  }

  @Post(ApiRoutes.AUTH.LOGOUT)
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard)
  public async logout(@CurrentUser() user: JwtPayload) {
    await this.authService.logout(user.sub);
    return { message: "Đăng xuất thành công" };
  }
}
