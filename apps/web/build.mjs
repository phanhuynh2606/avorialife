import { execSync } from "node:child_process";
import { existsSync, readdirSync, unlinkSync } from "node:fs";
import { join } from "node:path";

const { SENTRY_AUTH_TOKEN, SENTRY_ORG, SENTRY_PROJECT, ...env } = process.env;
const upload = [SENTRY_AUTH_TOKEN, SENTRY_ORG, SENTRY_PROJECT].every((v) =>
  v?.trim(),
);
let release = env.CF_PAGES_COMMIT_SHA || env.GITHUB_SHA;
if (!release) {
  try {
    release = execSync("git rev-parse HEAD", {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    // A local build from a source archive can run without Git.
  }
}
if (!/^[a-f0-9]{40}$/i.test(release ?? "")) {
  if (upload) throw new Error("Sentry upload requires a full Git SHA");
  release = "";
}

try {
  execSync("next build", {
    stdio: "inherit",
    env: { ...env, WEB_RELEASE: release, WEB_UPLOAD_MAPS: upload ? "1" : "0" },
  });
  if (upload) {
    // sentry-cli 4 injects debug IDs during upload. A Sentry outage must not block the deploy.
    try {
      execSync(
        `sentry-cli sourcemaps upload out/_next/static --url-prefix "~/_next/static" --release ${release}`,
        { stdio: "inherit" },
      );
    } catch {
      console.warn("Sentry source map upload failed; continuing the build.");
    }
  }
} finally {
  // Pages publishes out/, including maps copied from public/.
  if (existsSync("out")) {
    for (const file of readdirSync("out", {
      recursive: true,
      withFileTypes: true,
    })) {
      if (file.isFile() && file.name.endsWith(".map"))
        unlinkSync(join(file.parentPath, file.name));
    }
  }
}
