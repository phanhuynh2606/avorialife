import {
  BadRequestException,
  Injectable,
  OnModuleInit,
  Optional,
} from "@nestjs/common";
import { PrismaClient, Prisma } from "@avoria/database";
import {
  CONFIG_DOMAINS,
  ConfigDomain,
  ConfigReader,
  DEFAULT_GAMEPLAY_CONFIG,
  GameplayConfig,
  LIVESTOCK_CONFIG,
  VersionedConfig,
  findShopIdClashes,
  findQuestProblems,
  findUnknownIngredients,
  parseConfigPayload,
  parseStoredConfigPayload,
} from "@avoria/game-config";
import { RedisTokenService } from "../auth/services/redis-token.service";

// Chừa thời gian cho cache 10 giây của realtime nếu Redis chưa nhận được bản mới.
const PUBLISHED_TTL_SECONDS = 30;
const publishedKey = (domain: ConfigDomain) => `config:published:${domain}`;

/** Nguồn số gameplay duy nhất của server (ADR-026): đọc bản PUBLISHED trong config_versions. */
@Injectable()
export class GameConfigService implements ConfigReader, OnModuleInit {
  // Bản đã publish không bao giờ sửa nên cache theo version trong process là an toàn
  private readonly byVersion = new Map<string, VersionedConfig<ConfigDomain>>();
  private readonly parsedCache = new Map<ConfigDomain, { raw: string; value: VersionedConfig<ConfigDomain> }>();
  // Version có hiệu lực tại một mốc đã qua không đổi được nữa (publish mới luôn có published_at > mốc)
  private readonly versionAt = new Map<string, number>();

  constructor(
    private readonly prisma: PrismaClient,
    @Optional() private readonly redis?: RedisTokenService,
  ) {}

  public async onModuleInit() {
    await this.seedDefaults();
  }

  /** DB chưa có domain nào thì tạo v1 PUBLISHED từ packages/game-config; chạy lại không tạo trùng. */
  public async seedDefaults() {
    for (const domain of CONFIG_DOMAINS) {
      if (await this.prisma.configVersion.count({ where: { domain } }))
        continue;
      try {
        await this.prisma.configVersion.create({
          data: {
            domain,
            version: 1,
            status: "PUBLISHED",
            payload: parseConfigPayload(
              domain,
              DEFAULT_GAMEPLAY_CONFIG[domain],
            ) as Prisma.InputJsonValue,
            publishedAt: new Date(),
          },
        });
      } catch (error) {
        // Instance khác vừa seed cùng lúc (UNIQUE domain+version) thì bỏ qua
        if ((error as { code?: string }).code !== "P2002") throw error;
      }
    }
  }

  public async get<D extends ConfigDomain>(
    domain: D,
    version?: number | null,
  ): Promise<VersionedConfig<D>> {
    return (
      version == null
        ? this.getPublished(domain)
        : this.getVersion(domain, version)
    ) as Promise<VersionedConfig<D>>;
  }

  public async getAt<D extends ConfigDomain>(
    domain: D,
    at: Date,
  ): Promise<VersionedConfig<D>> {
    const key = `${domain}@${at.getTime()}`;
    let version = this.versionAt.get(key);
    if (version == null) {
      const row =
        (await this.prisma.configVersion.findFirst({
          where: {
            domain,
            status: { in: ["PUBLISHED", "ARCHIVED"] },
            publishedAt: { lte: at },
          },
          orderBy: { version: "desc" },
          select: { version: true },
        })) ??
        // Chưa có bản nào trước mốc (vd. seed v1 ngay hôm nay): lấy bản publish sớm nhất để kết quả cố định
        (await this.prisma.configVersion.findFirst({
          where: { domain, status: { in: ["PUBLISHED", "ARCHIVED"] } },
          orderBy: { version: "asc" },
          select: { version: true },
        }));
      if (!row)
        throw new Error(`Chưa có config đã publish cho domain ${domain}`);
      version = row.version;
      this.versionAt.set(key, version);
    }
    return this.get(domain, version);
  }

  /** Số của mọi domain kèm CONFIG_VERSION cho client (GET /v1/config). */
  public async snapshot() {
    const entries = await Promise.all(
      CONFIG_DOMAINS.map(async (d) => [d, await this.get(d)] as const),
    );
    const versions = Object.fromEntries(
      entries.map(([d, c]) => [d, c.version]),
    ) as Record<ConfigDomain, number>;
    return {
      configVersion: entries.map(([d, c]) => `${d}@${c.version}`).join("."),
      versions,
      config: Object.fromEntries(
        entries.map(([d, c]) => [d, c.data]),
      ) as GameplayConfig,
    };
  }

  // Id suất trong shop phụ thuộc crops và care: publish domain nào trong 3 cũng so với bản hiện hành của 2 domain kia
  private async assertNoShopIdClash(domain: ConfigDomain, data: unknown) {
    if (domain !== "shop" && domain !== "crops" && domain !== "care") return;
    const cur = async <D extends "shop" | "crops" | "care">(d: D) =>
      domain === d ? (data as GameplayConfig[D]) : (await this.get(d)).data;
    const [shop, crops, care] = await Promise.all([
      cur("shop"),
      cur("crops"),
      cur("care"),
    ]);
    const clashes = findShopIdClashes(shop.offers, crops, care.fertilizers);
    if (clashes.length)
      throw new BadRequestException(
        `Suất bán trùng mã hạt/phân: ${clashes.join(", ")}`,
      );
  }

  // Công thức nấu phụ thuộc mã nông sản/sản phẩm chuồng: publish domain nào trong 3 cũng so với 2 domain kia
  private async assertIngredientsExist(domain: ConfigDomain, data: unknown) {
    if (domain !== "cooking" && domain !== "crops" && domain !== "livestock")
      return;
    const cur = async <D extends "cooking" | "crops" | "livestock">(d: D) =>
      domain === d ? (data as GameplayConfig[D]) : (await this.get(d)).data;
    const [cooking, crops, livestock] = await Promise.all([
      cur("cooking"),
      cur("crops"),
      cur("livestock"),
    ]);
    const unknown = findUnknownIngredients(cooking, crops, livestock);
    if (unknown.length)
      throw new BadRequestException(
        `Công thức dùng nguyên liệu không có thật: ${unknown.join(", ")}`,
      );
  }

  // Bài học Avatar: nhiệm vụ đòi món/cây/vật nuôi không có hoặc chưa mở ở cấp nhận thì từ chối publish
  private async assertQuestTargets(domain: ConfigDomain, data: unknown) {
    if (!["quest", "crops", "livestock", "cooking", "trees"].includes(domain))
      return;
    const cur = async <
      D extends "quest" | "crops" | "livestock" | "cooking" | "trees",
    >(
      d: D,
    ) =>
      domain === d ? (data as GameplayConfig[D]) : (await this.get(d)).data;
    const [quest, crops, livestock, cooking, trees] = await Promise.all([
      cur("quest"),
      cur("crops"),
      cur("livestock"),
      cur("cooking"),
      cur("trees"),
    ]);
    const problems = findQuestProblems(quest, crops, livestock, cooking, trees);
    if (problems.length)
      throw new BadRequestException(
        `Nhiệm vụ có mục tiêu không làm được: ${problems.join("; ")}`,
      );
  }

  // Loài đã mở có thể đang được nuôi: gỡ khỏi config thì chuồng của người chơi không quyết toán được
  private async assertKeepsSpecies(domain: ConfigDomain, data: unknown) {
    if (domain !== "livestock") return;
    const { data: current } = await this.get("livestock");
    const next = data as GameplayConfig["livestock"];
    const dropped = Object.keys(current).filter(
      (k) =>
        current[k as keyof typeof current] && !next[k as keyof typeof next],
    );
    if (dropped.length)
      throw new BadRequestException(
        `Không được gỡ loài đã mở: ${dropped.join(", ")}`,
      );
    // Đổi kind cần migration cho lứa đang chạy/chờ nhận, như khi chuyển ao cá sang nuôi theo mẻ.
    for (const animal of Object.values(next)) {
      if (animal && animal.kind !== LIVESTOCK_CONFIG[animal.type].kind)
        throw new BadRequestException(`Không được đổi hình thức nuôi của ${animal.name}`);
    }
  }

  /** Kiểm tra bản nháp như lúc publish (schema + luật chéo domain) mà không ghi gì; lỗi → 400. */
  public async validate<D extends ConfigDomain>(
    domain: D,
    payload: unknown,
  ): Promise<GameplayConfig[D]> {
    let data: GameplayConfig[D];
    try {
      data = parseConfigPayload(domain, payload);
    } catch (error) {
      throw new BadRequestException((error as Error).message);
    }
    await this.assertNoShopIdClash(domain, data);
    await this.assertKeepsSpecies(domain, data);
    await this.assertIngredientsExist(domain, data);
    await this.assertQuestTargets(domain, data);
    return data;
  }

  /** Lịch sử phiên bản của 1 domain (mới nhất trước) cho màn so sánh/rollback. */
  public async versions(domain: ConfigDomain) {
    return this.prisma.configVersion.findMany({
      where: { domain },
      orderBy: { version: "desc" },
      select: {
        version: true,
        status: true,
        createdBy: true,
        publishedAt: true,
        createdAt: true,
      },
    });
  }

  /**
   * Publish bản mới cho domain: kiểm schema, bản PUBLISHED cũ thành ARCHIVED, xóa cache.
   * Hành động mới dùng số mới ngay; chu kỳ đang chạy vẫn đọc version đã ghi.
   */
  public async publish<D extends ConfigDomain>(
    domain: D,
    payload: unknown,
    createdBy: string | null = null,
    // Chạy trong transaction publish (vd. ghi audit): lỗi thì không publish
    onPublished?: (
      tx: Prisma.TransactionClient,
      next: VersionedConfig<D>,
      previous: VersionedConfig<D> | null,
    ) => Promise<void>,
  ): Promise<VersionedConfig<D>> {
    const data = await this.validate(domain, payload);
    const row = await this.prisma.$transaction(async (tx) => {
      const last = await tx.configVersion.findFirst({
        where: { domain },
        orderBy: { version: "desc" },
        select: { version: true },
      });
      // Đọc PostgreSQL trong transaction thay vì dùng cache cho diff và audit.
      const previous = onPublished && await tx.configVersion.findFirst({
        where: { domain, status: "PUBLISHED" },
        orderBy: { version: "desc" },
        select: { version: true, payload: true },
      });
      await tx.configVersion.updateMany({
        where: { domain, status: "PUBLISHED" },
        data: { status: "ARCHIVED" },
      });
      const created = await tx.configVersion.create({
        data: {
          domain,
          version: (last?.version ?? 0) + 1,
          status: "PUBLISHED",
          payload: data as Prisma.InputJsonValue,
          createdBy,
          publishedAt: new Date(),
        },
      });
      await onPublished?.(
        tx,
        { version: created.version, data },
        previous
          ? { version: previous.version, data: parseStoredConfigPayload(domain, previous.payload) }
          : null,
      );
      return created;
    });
    const result = { version: row.version, data };
    // Ghi đè (không chỉ xóa): request đang đọc bản cũ từ DB sẽ không ghi lại được nhờ NX bên dưới
    await this.redis
      ?.set(publishedKey(domain), JSON.stringify(result), PUBLISHED_TTL_SECONDS)
      .catch(() => undefined);
    return result;
  }

  private async getPublished(domain: ConfigDomain) {
    const cached = this.redis
      ? await this.redis.get(publishedKey(domain)).catch(() => null)
      : null;
    if (cached) {
      // Bản Redis có thể do API cũ ghi (thiếu trường mới thêm): luôn parse lại để điền mặc định,
      // nhớ theo chuỗi gốc nên mỗi bản publish chỉ parse 1 lần mỗi process
      const memo = this.parsedCache.get(domain);
      if (memo?.raw === cached) return memo.value;
      const result = JSON.parse(cached) as VersionedConfig<ConfigDomain>;
      const value = { ...result, data: parseStoredConfigPayload(domain, result.data) };
      this.parsedCache.set(domain, { raw: cached, value });
      return value;
    }

    const row = await this.prisma.configVersion.findFirst({
      where: { domain, status: "PUBLISHED" },
    });
    if (!row) {
      throw new Error(`Chưa có config PUBLISHED cho domain ${domain}`);
    }
    const result = {
      version: row.version,
      data: parseStoredConfigPayload(domain, row.payload),
    };
    await this.redis
      ?.set(
        publishedKey(domain),
        JSON.stringify(result),
        PUBLISHED_TTL_SECONDS,
        true,
      )
      .catch(() => undefined);
    return result;
  }

  private async getVersion(domain: ConfigDomain, version: number) {
    const key = `${domain}:${version}`;
    const hit = this.byVersion.get(key);
    if (hit) return hit;
    const row = await this.prisma.configVersion.findUnique({
      where: { domain_version: { domain, version } },
    });
    if (!row) throw new Error(`Không có config ${domain} version ${version}`);
    const result = { version, data: parseStoredConfigPayload(domain, row.payload) };
    this.byVersion.set(key, result);
    return result;
  }
}
