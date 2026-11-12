# 🌿 Avoria Life

Avoria Life is a browser-based social life simulation game built on a modern TypeScript monorepo architecture.

---

## 🏗️ Architecture Overview

- **Monorepo:** pnpm workspaces + strict TypeScript
- **Web Shell:** Player-facing Next.js (App Router) + React
- **Admin Dashboard:** Separate internal Next.js (App Router) operations console
- **Game Client:** Phaser + TypeScript
- **API Backend:** NestJS modular monolith (including protected Admin API)
- **Realtime Gateway:** Node.js + Socket.IO process (for shared city zones)
- **Background Worker:** BullMQ + Redis
- **Persistence:** PostgreSQL + Prisma ORM (config gameplay có version trong bảng `config_versions`)
- **Cache & Coordination:** Redis

---

## 📋 Prerequisites

- **Node.js:** `>= 20.x` (LTS recommended)
- **pnpm:** `>= 9.x`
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

### 4. Database Setup & Migration

```bash
pnpm --filter @avoria/database run prisma:generate
pnpm --filter @avoria/database run prisma:migrate
```

### 5. Running Applications Locally

Run individual services in development mode:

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

Engineering rules for contributors and AI agents are documented in [`AGENTS.md`](./AGENTS.md) and [`CLAUDE.md`](./CLAUDE.md).

Repeatable workflows are structured as Agent Skills in `.agents/skills/`:

- `avoria-repository-foundation`: Monorepo bootstrap, configuration and CI gates.
- `avoria-domain-module`: Implementing bounded gameplay use cases with server authority.
- `avoria-database-migration`: Designing and applying safe PostgreSQL/Prisma migrations.
