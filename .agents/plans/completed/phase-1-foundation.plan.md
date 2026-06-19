# Plan: Phase 1 — Foundation

## Summary

Bootstrap the PIV Poll Builder from a blank directory into a fully wired SvelteKit 2.x (Svelte 5) project with TypeScript, Tailwind CSS, and shadcn-svelte; a Drizzle ORM schema connected to Neon Postgres with all five tables; an HMAC admin token utility using `node:crypto`; and an in-memory SSE registry with a `broadcast()` helper. No UI or API routes are built in this phase — only the foundation that every subsequent story depends on.

## User Story

As a developer,
I want a fully configured project scaffold with a working database layer, auth utilities, and SSE infrastructure,
So that all Phase 2–4 stories have a consistent, typed, tested foundation to build on.

## Metadata

| Field | Value |
|-------|-------|
| Type | NEW_CAPABILITY |
| Complexity | MEDIUM |
| Systems Affected | Project scaffold, Database layer, Server utilities |
| Jira Issue | N/A |

---

## Patterns to Follow

All patterns are specified from the PRD and stories (greenfield project — no existing source to mirror).

### Naming
```
// CLAUDE.md conventions
Files:       kebab-case.ts  (e.g. rate-limit.ts)
Components:  PascalCase.svelte  (e.g. LiveChart.svelte)
DB columns:  snake_case in Postgres → camelCase in TypeScript (Drizzle maps automatically)
Env vars:    SCREAMING_SNAKE_CASE; public vars prefixed PUBLIC_
Routes:      SvelteKit file-based (+page.svelte, +server.ts, +layout.svelte)
```

### Auth Pattern (PIV-003)
```typescript
// SOURCE: PRD §6 Key Design Patterns
import { createHmac, timingSafeEqual, randomBytes } from 'node:crypto';

export function createAdminToken(pollId: string, adminSecret: string): string {
  return createHmac('sha256', process.env.APP_SECRET!)
    .update(pollId + adminSecret)
    .digest('base64url');
}

export function verifyAdminToken(pollId: string, token: string, adminSecret: string): boolean {
  const expected = createAdminToken(pollId, adminSecret);
  try {
    return timingSafeEqual(Buffer.from(token, 'base64url'), Buffer.from(expected, 'base64url'));
  } catch {
    return false; // length mismatch = invalid
  }
}
```

### SSE Pattern (PIV-004)
```typescript
// SOURCE: PRD §6 Key Design Patterns
const clients = new Map<string, Set<ReadableStreamDefaultController>>();

export function broadcast(pollId: string, data: unknown) {
  for (const ctrl of clients.get(pollId) ?? []) {
    try {
      ctrl.enqueue(`data: ${JSON.stringify(data)}\n\n`);
    } catch {
      clients.get(pollId)?.delete(ctrl); // dead client — remove silently
    }
  }
}

export function subscribe(pollId: string, ctrl: ReadableStreamDefaultController) {
  if (!clients.has(pollId)) clients.set(pollId, new Set());
  clients.get(pollId)!.add(ctrl);
  return () => clients.get(pollId)?.delete(ctrl); // cleanup fn
}
```

### Drizzle Schema Pattern (PIV-002)
```typescript
// SOURCE: PRD §15 Appendix — Database Schema
import { pgTable, uuid, text, boolean, integer, timestamp, uniqueIndex } from 'drizzle-orm/pg-core';

export const votes = pgTable('votes', {
  id: uuid('id').primaryKey().defaultRandom(),
  voterTokenHash: text('voter_token_hash').notNull(),
  questionId: uuid('question_id').notNull().references(() => questions.id, { onDelete: 'cascade' }),
  optionId: uuid('option_id').notNull().references(() => options.id, { onDelete: 'cascade' }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
}, (t) => [
  uniqueIndex('votes_dedup_idx').on(t.voterTokenHash, t.questionId, t.optionId)
]);
```

---

## Files to Change

| File | Action | Purpose |
|------|--------|---------|
| _(project root)_ | SCAFFOLD | Run `npx sv create` to generate all SvelteKit boilerplate |
| `.env.example` | CREATE | Document the three required env vars |
| `package.json` | UPDATE | Add `db:push`, `db:generate`, `db:migrate` scripts |
| `drizzle.config.ts` | CREATE | Point Drizzle Kit at Neon via `DATABASE_URL` |
| `src/lib/server/db.ts` | CREATE | Drizzle client singleton (Neon HTTP driver) |
| `src/lib/server/schema.ts` | CREATE | All five table definitions with constraints |
| `src/lib/server/auth.ts` | CREATE | `createAdminToken`, `verifyAdminToken`, `generateAdminSecret` |
| `src/lib/server/sse.ts` | CREATE | `subscribe`, `broadcast`, `getClientCount` |

---

## Tasks

Execute in order. Each task is atomic and verifiable.

---

### Task 1: Scaffold the SvelteKit project (PIV-001)

- **Action**: SHELL COMMAND — run in the project directory
- **Command**:
  ```bash
  npx sv create . --types ts --add eslint tailwindcss
  ```
  - `.` scaffolds into the current directory (not a subdirectory)
  - `--types ts` = TypeScript throughout
  - `--add eslint tailwindcss` = ESLint + Tailwind v4 added at scaffold time
  - Accept all defaults when prompted (SvelteKit 2, Svelte 5)
- **Validate**: `npm run dev` starts without errors on `localhost:5173`

---

### Task 2: Install shadcn-svelte (PIV-001)

- **Action**: SHELL COMMAND
- **Command**:
  ```bash
  npx shadcn-svelte@latest init
  ```
  - Run AFTER Tailwind is set up (Task 1 must be complete)
  - Accept defaults for aliases (`$lib/components`, `$lib/utils`)
  - Add one component to verify: `npx shadcn-svelte@latest add button`
- **Validate**: `npm run check` passes; a `Button` import renders in `+page.svelte` without errors

---

### Task 3: Create `.env.example` (PIV-001)

- **File**: `.env.example`
- **Action**: CREATE
- **Implement**: Document the three required env vars with placeholder values. Also create a `.env` (git-ignored) for local dev.
  ```bash
  DATABASE_URL=postgresql://neondb_owner:***@ep-xxx.neon.tech/neondb?sslmode=require
  APP_SECRET=replace_with_output_of_openssl_rand_hex_32
  PUBLIC_BASE_URL=http://localhost:5173
  ```
- **Note**: Verify `.env` is already in `.gitignore` (SvelteKit scaffold adds it by default)
- **Validate**: `.env.example` committed; `.env` absent from `git status`

---

### Task 4: Install database packages (PIV-002)

- **Action**: SHELL COMMAND
- **Commands**:
  ```bash
  npm install drizzle-orm @neondatabase/serverless dotenv
  npm install -D drizzle-kit tsx
  ```
- **Validate**: `npm ls drizzle-orm @neondatabase/serverless drizzle-kit` shows installed versions; no peer-dep errors

---

### Task 5: Create `drizzle.config.ts` (PIV-002)

- **File**: `drizzle.config.ts` (project root)
- **Action**: CREATE
- **Implement**:
  ```typescript
  import 'dotenv/config';
  import { defineConfig } from 'drizzle-kit';

  export default defineConfig({
    out: './drizzle',
    schema: './src/lib/server/schema.ts',
    dialect: 'postgresql',
    dbCredentials: {
      url: process.env.DATABASE_URL!,
    },
  });
  ```
- **Key details**:
  - `dialect: 'postgresql'` (not `'pg'` or `'postgres'`)
  - `out: './drizzle'` stores generated migration SQL files
- **Validate**: `npx drizzle-kit check` runs without config errors

---

### Task 6: Add database scripts to `package.json` (PIV-002)

- **File**: `package.json`
- **Action**: UPDATE — add to the `"scripts"` block:
  ```json
  "db:push":     "drizzle-kit push",
  "db:generate": "drizzle-kit generate",
  "db:migrate":  "drizzle-kit migrate",
  "db:studio":   "drizzle-kit studio"
  ```
- **Validate**: `npm run db:push --help` prints usage (confirms script wiring)

---

### Task 7: Create `src/lib/server/db.ts` — Drizzle client singleton (PIV-002)

- **File**: `src/lib/server/db.ts`
- **Action**: CREATE
- **Implement**:
  ```typescript
  import { neon } from '@neondatabase/serverless';
  import { drizzle } from 'drizzle-orm/neon-http';

  if (!process.env.DATABASE_URL) {
    throw new Error('DATABASE_URL environment variable is not set');
  }

  const sql = neon(process.env.DATABASE_URL);
  export const db = drizzle({ client: sql });
  ```
- **Key details**:
  - Import from `drizzle-orm/neon-http` (NOT `drizzle-orm/neon-serverless`)
  - Fail fast at startup if `DATABASE_URL` is missing
  - Module-level singleton — safe because SvelteKit server is a single persistent process
- **Validate**: Import `db` in a scratch file; `await db.execute(sql\`SELECT 1\`)` returns without error

---

### Task 8: Create `src/lib/server/schema.ts` — all five tables (PIV-002)

- **File**: `src/lib/server/schema.ts`
- **Action**: CREATE
- **Implement** all five tables exactly matching the PRD §15 schema. Full spec:

  **polls**
  - `id` uuid PK default random
  - `title` text NOT NULL
  - `adminSecret` text NOT NULL (stored; token is derived, not stored)
  - `brandColor` text default `'#6366f1'`
  - `status` text default `'open'` CHECK IN (`'open'`, `'closed'`) — use Drizzle `.check()` or a plain text column with app-level enforcement
  - `expiresAt` timestamp with timezone nullable
  - `maxVotes` integer nullable
  - `allowComments` boolean default true
  - `activeQuestionIndex` integer default 0
  - `createdAt` timestamp with timezone default now

  **questions**
  - `id` uuid PK default random
  - `pollId` uuid FK → polls(id) ON DELETE CASCADE
  - `text` text NOT NULL
  - `allowMulti` boolean default false
  - `orderIndex` integer NOT NULL

  **options**
  - `id` uuid PK default random
  - `questionId` uuid FK → questions(id) ON DELETE CASCADE
  - `text` text NOT NULL
  - `orderIndex` integer NOT NULL

  **votes**
  - `id` uuid PK default random
  - `pollId` uuid FK → polls(id) (no cascade — votes are immutable)
  - `questionId` uuid FK → questions(id)
  - `optionId` uuid FK → options(id)
  - `voterTokenHash` text NOT NULL
  - `createdAt` timestamp with timezone default now
  - UNIQUE INDEX on `(voterTokenHash, questionId, optionId)`

  **comments**
  - `id` uuid PK default random
  - `pollId` uuid FK → polls(id) ON DELETE CASCADE
  - `voterTokenHash` text NOT NULL
  - `body` text NOT NULL (280 char limit enforced at app layer)
  - `createdAt` timestamp with timezone default now

- **Key detail**: UNIQUE constraint syntax:
  ```typescript
  (t) => [uniqueIndex('votes_dedup_idx').on(t.voterTokenHash, t.questionId, t.optionId)]
  ```
- **Validate**: `npm run db:push` succeeds; all five tables appear in the Neon console

---

### Task 9: Create `src/lib/server/auth.ts` — HMAC token utilities (PIV-003)

- **File**: `src/lib/server/auth.ts`
- **Action**: CREATE
- **Implement**:
  ```typescript
  import { createHmac, timingSafeEqual, randomBytes } from 'node:crypto';

  if (!process.env.APP_SECRET) {
    throw new Error('APP_SECRET environment variable is not set');
  }

  export function generateAdminSecret(): string {
    return randomBytes(32).toString('hex');
  }

  export function createAdminToken(pollId: string, adminSecret: string): string {
    return createHmac('sha256', process.env.APP_SECRET!)
      .update(pollId + adminSecret)
      .digest('base64url');
  }

  export function verifyAdminToken(
    pollId: string,
    token: string | null,
    adminSecret: string
  ): boolean {
    if (!token) return false;
    const expected = createAdminToken(pollId, adminSecret);
    try {
      return timingSafeEqual(
        Buffer.from(token, 'base64url'),
        Buffer.from(expected, 'base64url')
      );
    } catch {
      return false; // length mismatch = invalid token
    }
  }
  ```
- **Key details**:
  - `timingSafeEqual` wrapped in try/catch — it throws if buffer lengths differ (malformed token)
  - `token` param typed as `string | null` to handle `url.searchParams.get('token')` directly
  - Fail fast if `APP_SECRET` missing
  - `$lib/server/` path makes this automatically server-only in SvelteKit (no client bundle exposure)
- **Validate**: Import in a test script; `verifyAdminToken(id, createAdminToken(id, secret), secret)` returns `true`; mutated token returns `false`

---

### Task 10: Create `src/lib/server/sse.ts` — SSE registry (PIV-004)

- **File**: `src/lib/server/sse.ts`
- **Action**: CREATE
- **Implement**:
  ```typescript
  const clients = new Map<string, Set<ReadableStreamDefaultController>>();

  export function subscribe(
    pollId: string,
    ctrl: ReadableStreamDefaultController
  ): () => void {
    if (!clients.has(pollId)) clients.set(pollId, new Set());
    clients.get(pollId)!.add(ctrl);
    return () => {
      clients.get(pollId)?.delete(ctrl);
      if (clients.get(pollId)?.size === 0) clients.delete(pollId); // prune empty sets
    };
  }

  export function broadcast(pollId: string, data: unknown): void {
    const set = clients.get(pollId);
    if (!set) return;
    const encoded = `data: ${JSON.stringify(data)}\n\n`;
    for (const ctrl of set) {
      try {
        ctrl.enqueue(encoded);
      } catch {
        set.delete(ctrl); // dead client — remove silently
      }
    }
  }

  export function getClientCount(pollId: string): number {
    return clients.get(pollId)?.size ?? 0;
  }
  ```
- **Key details**:
  - Module-level `Map` — persists for the lifetime of the Node.js process (this is intentional)
  - `broadcast` catches enqueue errors silently and removes dead clients — prevents memory leak
  - `getClientCount` used by `/healthz` endpoint (PIV-024)
  - Heartbeat comments (`:\n\n`) are sent by individual stream endpoints, NOT by `broadcast()`
  - `enqueue()` takes a `string` here — the Web Streams API in Node 20 accepts strings directly
- **Validate**: Manual test — subscribe two mock controllers to same pollId, broadcast, verify both receive; disconnect one and verify dead client is cleaned up

---

## Validation

Run after all tasks are complete:

```bash
# Type check — must pass clean
npm run check

# Lint — must pass clean
npm run lint

# Dev server — must start without errors
npm run dev

# Production build — must succeed
npm run build

# DB schema push — must create all 5 tables in Neon
npm run db:push
```

---

## Acceptance Criteria

- [ ] **PIV-001**: `npm run dev` starts; Tailwind utility class renders; shadcn-svelte `Button` renders; `npm run check` passes; `npm run build && npm run preview` works
- [ ] **PIV-002**: `npm run db:push` creates all 5 tables in Neon; `db.select().from(polls)` returns `[]` without error
- [ ] **PIV-003**: `createAdminToken` + `verifyAdminToken` round-trip returns `true`; mutated token returns `false`; missing `APP_SECRET` throws at startup
- [ ] **PIV-004**: `subscribe` + `broadcast` deliver to all registered controllers; dead client removed without throw; `getClientCount` returns correct count

---

## Critical Gotchas

| Risk | Mitigation |
|------|------------|
| `timingSafeEqual` throws on length mismatch | Wrapped in try/catch returning `false` |
| `drizzle-orm/neon-serverless` vs `neon-http` | Use `neon-http` for the Neon HTTP driver; `neon-serverless` is for WebSocket connections |
| Tailwind v4 has no `tailwind.config.js` | Config lives in CSS via `@theme` — do not create `tailwind.config.js` manually |
| `shadcn-svelte init` before Tailwind | Always run Tailwind setup first (via `--add tailwindcss` in scaffold) |
| SvelteKit `$lib/server/*` auto-restriction | Files under this path are blocked from client imports automatically — no extra config |
| SSE `enqueue()` on closed controller | Wrapped in try/catch; dead clients pruned on each broadcast |
| `npm run db:push` requires live `DATABASE_URL` | `.env` must be populated with real Neon credentials before running |
