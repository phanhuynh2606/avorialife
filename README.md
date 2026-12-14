# 🌿 Avoria Life

[Bàn giao mới nhất](REPORT.md) · [Mục lục tài liệu](docs/README.md) · [Quy ước làm việc](AGENTS.md)

Avoria Life is a browser-based social life simulation game built on a modern TypeScript monorepo architecture.

---

## 🏗️ Architecture Overview

- **Monorepo:** pnpm workspaces + strict TypeScript
- **Web Shell:** Player-facing Next.js (App Router) + React
- **Admin Dashboard:** Separate internal Next.js (App Router) operations console
- **Game Client:** Three.js + React Three Fiber + TypeScript (WebGPU/TSL, WebGL2 fallback)
- **API Backend:** NestJS modular monolith (including protected Admin API)
- **Realtime Gateway:** Node.js + Socket.IO process for shared zones, chat, mini-games, rides and driving exams
- **Background Worker:** BullMQ + Redis
- **Persistence:** PostgreSQL + Prisma ORM (config gameplay có version trong bảng `config_versions`)
- **Cache & Coordination:** Redis

---

## 📋 Prerequisites

- **Node.js:** 24 to match [CI](.github/workflows/ci.yml)
- **pnpm:** Use the version pinned in [package.json](package.json) under `packageManager`
- **Docker & Docker Compose:** For running PostgreSQL and Redis locally

---

## 🚀 Getting Started

### 1. Clone & Setup Environment

```bash
cp .env.example .env
```

Review `.env` to ensure database and Redis ports match your local environment.

### 2. Install Dependencies

```bash
pnpm install
```

### 3. Start Local Infrastructure

Run PostgreSQL and Redis containers with health checks:

```bash
pnpm run docker:up
# To view logs:
pnpm run docker:logs
# To stop:
pnpm run docker:down
```

### 4. Apply existing migrations to the local development database

Check that `DATABASE_URL` resolves to your local database when running Prisma from `packages/database`. Set it in the shell or in that package's local `.env`. Keep credentials out of Git.

```bash
pnpm --filter @avoria/database run prisma:generate
pnpm --filter @avoria/database exec prisma migrate deploy
```

### 5. Running Applications Locally

Build workspace dependencies first with `pnpm --filter "./packages/*" -r run build`. Start each service in a separate terminal.

```bash
# Next.js Web Shell (Port 3000)
pnpm --filter @avoria/web run dev

# Next.js Admin Dashboard (Port 3001)
pnpm --filter @avoria/admin run dev

# NestJS REST API (Port 4000)
pnpm --filter @avoria/api run dev

# Socket.IO Realtime Gateway (Port 4001)
pnpm --filter @avoria/realtime run dev

# BullMQ Background Worker
pnpm --filter @avoria/worker run dev
```

---

## 🧪 Quality & Verification Scripts

Run the quality gate commands across all workspace packages:

```bash
# Typecheck
pnpm run typecheck

# Code Formatting
pnpm run format:check
pnpm run format

# Tests
pnpm run test

# Full Monorepo Build
pnpm run build
```

---

## 🤖 Agent Operating Protocol & Skills

Read the [repository rules](AGENTS.md) and [project map](docs/engineering/STRUCTURE.md) before making changes.

Repeatable workflows are structured as Agent Skills in `.agents/skills/`:

- `avoria-repository-foundation`: Monorepo bootstrap, configuration and CI gates.
- `avoria-domain-module`: Implementing bounded gameplay use cases with server authority.
- `avoria-database-migration`: Designing and applying safe PostgreSQL/Prisma migrations.
