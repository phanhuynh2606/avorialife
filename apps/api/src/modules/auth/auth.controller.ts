import {
  Controller,
  Get,
  Post,
  Body,
  Query,
  Req,
  Res,
  HttpCode,
  HttpStatus,
  UseGuards,
  UnauthorizedException,
} from "@nestjs/common";
import { ClientIp } from "../../common/client-ip";
import type { CookieOptions, Request, Response } from "express";
import {
  RegisterRequest,
  RegisterRequestSchema,
  LoginRequest,
  LoginRequestSchema,
  ApiRoutes,
  ChangePasswordRequest,
  ChangePasswordRequestSchema,
  ForgotPasswordSchema,
  ResetPasswordSchema,
  ResetPasswordRequest,
} from "@avoria/contracts";
import { AuthService } from "./auth.service";
import { ZodValidationPipe } from "../../common/pipes/zod-validation.pipe";
import { JwtAuthGuard } from "./guards/jwt-auth.guard";
import { CurrentUser } from "./current-user.decorator";
import { JwtPayload } from "./strategies/jwt.strategy";
import { REFRESH_TOKEN_TTL_SECONDS } from "../../common/constants";

// ADR-043: refresh token chỉ nằm trong cookie httpOnly (JS trang web không đọc được), access token giữ trong bộ nhớ
const REFRESH_COOKIE = "avoria_rt";
const cookieOptions = (): CookieOptions => ({
  httpOnly: true,
  sameSite: "strict",
  secure: process.env["NODE_ENV"] === "production",
  path: `/${ApiRoutes.AUTH.BASE}`,
});

function withCookie<T extends { refreshToken: string }>(
  res: Response,
  result: T,
) {
  const { refreshToken, ...body } = result;
  res.cookie(REFRESH_COOKIE, refreshToken, {
    ...cookieOptions(),
    maxAge: REFRESH_TOKEN_TTL_SECONDS * 1000,
  });
  return body;
}

@Controller(ApiRoutes.AUTH.BASE)
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Get(ApiRoutes.AUTH.FORGOT_PASSWORD)
  public recoveryEnabled() {
    return this.authService.recoveryEnabled();
  }

  @Post(ApiRoutes.AUTH.FORGOT_PASSWORD)
  @HttpCode(HttpStatus.OK)
  public forgotPassword(
    @Body(new ZodValidationPipe(ForgotPasswordSchema)) body: { email: string },
    @ClientIp() ip: string,
  ) {
    return this.authService.forgotPassword(body.email, ip);
  }

  @Post(ApiRoutes.AUTH.RESET_PASSWORD)
  @HttpCode(HttpStatus.OK)
  public resetPassword(
    @Body(new ZodValidationPipe(ResetPasswordSchema)) body: ResetPasswordRequest,
    @ClientIp() ip: string,
  ) {
    return this.authService.resetPassword(body, ip);
  }

  @Post(ApiRoutes.AUTH.REGISTER)
  public async register(
    @Body(new ZodValidationPipe(RegisterRequestSchema)) body: RegisterRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    return withCookie(res, await this.authService.register(body));
  }

  @Post(ApiRoutes.AUTH.LOGIN)
  @HttpCode(HttpStatus.OK)
  // Pipe gắn vào Body: @UsePipes cấp method chạy cả trên @ClientIp() (decorator tự viết) và từ chối chuỗi IP
  public async login(
    @Body(new ZodValidationPipe(LoginRequestSchema)) body: LoginRequest,
    @Res({ passthrough: true }) res: Response,
    @ClientIp() ip: string,
  ) {
    return withCookie(res, await this.authService.login(body, ip));
  }

  @Post(ApiRoutes.AUTH.CHANGE_PASSWORD)
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard)
  public async changePassword(
    @CurrentUser() user: JwtPayload,
    @Body(new ZodValidationPipe(ChangePasswordRequestSchema))
    body: ChangePasswordRequest,
    @Res({ passthrough: true }) res: Response,
    @ClientIp() ip: string,
  ) {
    return withCookie(res, await this.authService.changePassword(user, body, ip));
  }

  @Post(ApiRoutes.AUTH.REFRESH)
  @HttpCode(HttpStatus.OK)
  public async refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const token = req.cookies?.[REFRESH_COOKIE] as string | undefined;
    if (!token) throw new UnauthorizedException("Phiên đăng nhập đã hết");
    return withCookie(res, await this.authService.refreshToken(token));
  }

  @Get(ApiRoutes.AUTH.DISPLAY_NAME_AVAILABLE)
  public async displayNameAvailable(@Query("name") name = "") {
    return await this.authService.displayNameAvailable(name);
  }

  @Post(ApiRoutes.AUTH.LOGOUT)
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard)
  public async logout(
    @CurrentUser() user: JwtPayload,
    @Res({ passthrough: true }) res: Response,
  ) {
    await this.authService.logout(user.sub, user.sid);
    res.clearCookie(REFRESH_COOKIE, cookieOptions());
    return { message: "Đăng xuất thành công" };
  }
}
