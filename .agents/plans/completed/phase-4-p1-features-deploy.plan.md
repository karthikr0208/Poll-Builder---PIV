# Plan: Phase 4 — P1 Features & Deploy

## Summary

Phase 4 completes the full PRD scope: poll expiry enforcement, edit flow, anonymous comments,
vote history, brand color consistency, a public results page, rate limiting, and a Render
deployment config. All eight stories build on the existing Drizzle/SSE/SvelteKit foundation
from Phases 1–3. One DB schema change is required (unique constraint on comments). No new
infrastructure beyond what is already in place.

## User Stories

| ID | As a… | I want to… | So that… |
|----|-------|------------|----------|
| PIV-017 | Poll creator | Set a time or vote-count expiry | Poll closes automatically |
| PIV-018 | Poll creator | Edit title, color, expiry, and add options after publishing | I can fix mistakes without recreating |
| PIV-019 | Voter | Leave an optional anonymous comment after voting | I can add qualitative context |
| PIV-020 | Voter | See all polls I have voted on from this device | I can revisit results |
| PIV-021 | Poll creator | See my brand color applied everywhere | Voter/results/live pages feel consistent |
| PIV-022 | Anyone | View live-updating results at /results | I can follow along or review after |
| PIV-023 | Operator | Basic rate limiting on vote submit | A bad actor cannot flood the DB |
| PIV-024 | Developer | A Render config and /healthz endpoint | I can deploy with one push |

## Metadata

| Field | Value |
|-------|-------|
| Type | NEW_CAPABILITY + ENHANCEMENT |
| Complexity | HIGH (8 stories, 1 schema change, 13 new/modified files) |
| Systems Affected | API endpoints, DB schema, voter page, admin page, new pages (results, history), SSE, deployment |
| Jira Issue | N/A |

---

## Patterns to Follow

### Admin token auth
```typescript
// SOURCE: src/routes/api/polls/[pollId]/close/+server.ts:9-21
const token = url.searchParams.get('token');
if (!verifyAdminToken(params.pollId, token, poll.adminSecret)) {
  return json({ error: 'unauthorized' }, { status: 401 });
}
await db.update(polls).set({ status: 'closed' }).where(eq(polls.id, params.pollId));
broadcast(params.pollId, { type: 'poll-closed' });
return json({ status: 'closed' });
```

### SSE broadcast after mutation
```typescript
// SOURCE: src/routes/api/polls/[pollId]/votes/+server.ts:77
broadcast(params.pollId, { type: 'vote-update', questionId, counts, total });
```

### Page server load + error
```typescript
// SOURCE: src/routes/poll/[pollId]/admin/+page.server.ts:8-16
const pollRows = await db.select().from(polls).where(eq(polls.id, params.pollId)).catch(() => []);
if (!pollRows.length) throw error(404, 'Poll not found');
```

### Brand color CSS variable
```svelte
<!-- SOURCE: src/routes/poll/[pollId]/+page.svelte:150-152 -->
<div class="min-h-screen p-6" style="--brand: {data.poll.brandColor}">
  <!-- children use bg-[var(--brand)], border-[var(--brand)], etc. -->
```

### Playwright test helpers
```typescript
// SOURCE: tests/phase-3.spec.ts:8-49
async function sha256(str: string): Promise<string> { ... }
async function createPoll(request, overrides?): Promise<PollFixture> { ... }
// Fixtures created in test.beforeAll; each test story gets its own poll
```

---

## Files to Change

| File | Action | Story | Purpose |
|------|--------|-------|---------|
| `src/lib/server/schema.ts` | UPDATE | PIV-019 | Add unique index on comments(pollId, voterTokenHash) |
| `src/lib/server/rate-limit.ts` | CREATE | PIV-023 | Token-bucket rate limiter |
| `src/lib/server/sse.ts` | UPDATE | PIV-024 | Export getTotalClientCount() |
| `src/routes/api/polls/[pollId]/votes/+server.ts` | UPDATE | PIV-017, PIV-023 | Enforce maxVotes, fix lazy-close broadcast, add rate limit |
| `src/routes/api/polls/[pollId]/+server.ts` | UPDATE | PIV-018 | Add PATCH handler for poll edit |
| `src/routes/api/polls/[pollId]/comments/+server.ts` | CREATE | PIV-019 | GET (paginated) + POST comments |
| `src/routes/api/polls/[pollId]/stream/+server.ts` | UPDATE | PIV-017 | Add pollStatus to connected snapshot |
| `src/routes/healthz/+server.ts` | CREATE | PIV-024 | Health check endpoint |
| `src/routes/poll/[pollId]/+page.svelte` | UPDATE | PIV-019 | Comment form after vote |
| `src/routes/poll/[pollId]/admin/+page.svelte` | UPDATE | PIV-018, PIV-021 | Edit form + brand color |
| `src/routes/poll/[pollId]/admin/+page.server.ts` | UPDATE | PIV-018 | Return expiresAt, maxVotes for edit pre-population |
| `src/routes/poll/[pollId]/results/+page.server.ts` | CREATE | PIV-021, PIV-022 | Load poll + initial results server-side |
| `src/routes/poll/[pollId]/results/+page.svelte` | CREATE | PIV-021, PIV-022 | Public results with SSE chart + comments |
| `src/routes/history/+page.svelte` | CREATE | PIV-020 | Vote history from localStorage |
| `render.yaml` | CREATE | PIV-024 | Render Web Service config |
| `tests/phase-4.spec.ts` | CREATE | ALL | Playwright E2E suite |
| `src/lib/rate-limit.test.ts` | CREATE | PIV-023 | Vitest unit tests for token bucket |

---

## Tasks

Execute in order. Each task is atomic and verifiable with `npm run check`.

---

### TASK-01 [PIV-019] Schema — add unique constraint on comments

- **File**: `src/lib/server/schema.ts`
- **Action**: UPDATE
- **Implement**: Add `uniqueIndex('comments_voter_poll_idx').on(t.voterTokenHash, t.pollId)` to the `comments` table definition, mirroring the votes dedup pattern at line 59.
- **Mirror**: `src/lib/server/schema.ts:59` — votes uniqueIndex pattern
- **After**: Run `npm run db:push` to apply to Neon before any further tasks touch comments.
- **Validate**: `npm run db:push && npm run check`

---

### TASK-02 [PIV-023] Create rate-limit utility

- **File**: `src/lib/server/rate-limit.ts`
- **Action**: CREATE
- **Implement**:
  ```
  - Token bucket Map<string, { tokens: number, lastRefill: number }>
  - export function checkRateLimit(ip: string, key: string): boolean
    - bucket key = `${ip}:${key}`
    - max 10 tokens, refill 10/60s proportional to elapsed time
    - prune entries idle > 5 min on each access
    - returns false (= rate limited) when tokens < 1
  - export function getClientIp(request: Request): string
    - reads X-Forwarded-For first, then cf-connecting-ip, else '127.0.0.1'
  ```
- **Mirror**: `src/lib/server/auth.ts` — module-level Map singleton pattern
- **Validate**: `npm run check`

---

### TASK-03 [PIV-023] Apply rate limiting to vote endpoint

- **File**: `src/routes/api/polls/[pollId]/votes/+server.ts`
- **Action**: UPDATE
- **Implement**: Import `checkRateLimit`, `getClientIp`. After input validation (line 21), call `checkRateLimit(getClientIp(request), 'vote')`. Return `json({ error: 'rate_limit_exceeded' }, { status: 429, headers: { 'Retry-After': '60' } })` if false.
- **Mirror**: `src/routes/api/polls/[pollId]/votes/+server.ts:13-21` — existing validation guard pattern
- **Validate**: `npm run check`

---

### TASK-04 [PIV-017] Enforce maxVotes in vote endpoint

- **File**: `src/routes/api/polls/[pollId]/votes/+server.ts`
- **Action**: UPDATE
- **Implement**: After the `poll.status === 'closed'` check (line 28), add:
  ```typescript
  if (poll.maxVotes) {
    const [{ value: distinctVoters }] = await db
      .select({ value: countDistinct(votes.voterTokenHash) })
      .from(votes).where(eq(votes.pollId, params.pollId));
    if (distinctVoters >= poll.maxVotes) {
      await db.update(polls).set({ status: 'closed' }).where(eq(polls.id, params.pollId));
      broadcast(params.pollId, { type: 'poll-closed' });
      return json({ error: 'poll_closed' }, { status: 403 });
    }
  }
  ```
- **Also fix**: The existing `expiresAt` check (lines 31-33) only returns 403 but does not write `status = 'closed'` to DB or broadcast. Update it to also call `db.update` and `broadcast` before returning, matching the close endpoint pattern.
- **Mirror**: `src/routes/api/polls/[pollId]/close/+server.ts:18-19`
- **Validate**: `npm run check`

---

### TASK-05 [PIV-017] Add pollStatus to SSE connected snapshot

- **File**: `src/routes/api/polls/[pollId]/stream/+server.ts`
- **Action**: UPDATE
- **Implement**: The `snapshot` object (line 43) is missing `pollStatus`. Add `pollStatus: poll.status` to it. The voter page SSE handler at `+page.svelte:67` already reads `msg.pollStatus` but was silently getting `undefined`.
- **Mirror**: `src/routes/api/polls/[pollId]/stream/+server.ts:43`
- **Validate**: `npm run check`

---

### TASK-06 [PIV-017] Voter page — countdown timer + maxVotes display

- **File**: `src/routes/poll/[pollId]/+page.svelte`
- **Action**: UPDATE
- **Implement**:
  - Add `let countdown = $state('')` and `let voteProgress = $state('')`
  - In `onMount`, if `data.poll.expiresAt` is set, start a `setInterval` every 1 s computing `timeLeft = expiresAt - Date.now()`, format as `MM:SS`, set `countdown`. Clear interval in `onDestroy`.
  - If `data.poll.maxVotes` is set, display `voteProgress` (initially blank; updated from SSE vote-update events which carry `total` — use that as a proxy, or add `distinctVoters` to the broadcast payload in TASK-04).
  - Render above the options: `{#if countdown}<p data-testid="countdown">Closes in {countdown}</p>{/if}`
  - Render: `{#if data.poll.maxVotes}<p data-testid="vote-progress">{total} / {data.poll.maxVotes} votes cast</p>{/if}`
- **Mirror**: `src/routes/poll/[pollId]/+page.svelte:19-38` — existing onMount/onDestroy pattern
- **Validate**: `npm run check`

---

### TASK-07 [PIV-017] Admin page — expose expiresAt/maxVotes in server load

- **File**: `src/routes/poll/[pollId]/admin/+page.server.ts`
- **Action**: UPDATE
- **Implement**: Add `expiresAt: poll.expiresAt?.toISOString() ?? null` and `maxVotes: poll.maxVotes` to the returned `poll` object so the admin UI can display expiry settings.
- **Mirror**: `src/routes/poll/[pollId]/+page.server.ts:45-46` — same pattern already used on voter page
- **Validate**: `npm run check`

---

### TASK-08 [PIV-018] PATCH poll endpoint

- **File**: `src/routes/api/polls/[pollId]/+server.ts`
- **Action**: UPDATE
- **Implement**: Add a `PATCH` handler after the existing `DELETE` (line 49+):
  ```
  - Verify admin token (same pattern as DELETE at line 55)
  - Accept body: { title?, brandColor?, allowComments?, expiresAt?, maxVotes? }
  - Build partial update object with only defined fields
  - db.update(polls).set({...}).where(eq(polls.id, params.pollId))
  - For new questions: validate text + ≥2 options, insert questions + options
  - For new options on existing questions: check question belongs to poll, insert option
  - For option deletion: check COUNT(votes) WHERE option_id = id — reject with 409 if > 0
  - Return updated poll object: json({ ...updatedPoll })
  ```
- **Mirror**: `src/routes/api/polls/[pollId]/+server.ts:49-61` — existing DELETE pattern for auth guard
- **Validate**: `npm run check`

---

### TASK-09 [PIV-018, PIV-021] Admin page — edit form + brand color

- **File**: `src/routes/poll/[pollId]/admin/+page.svelte`
- **Action**: UPDATE
- **Implement**:
  - Add `style="--brand: {data.poll.brandColor}"` to the root `<div>` (line 78) to fix missing brand color.
  - Add `let editing = $state(false)` toggle.
  - When `editing` is true, show an inline edit form with: title input, brand color picker, allow-comments toggle, expiry mode radio + fields. Pre-populate from `data.poll.*`.
  - "Save" button calls `PATCH /api/polls/[id]?token=...` with changed fields, then re-fetches or updates local state.
  - For adding options: each question card in edit mode shows an "+ Add option" input appending to a local array, sent in the PATCH body.
  - Options with votes (detectable from `results` already loaded) show a lock icon and cannot be deleted.
- **Mirror**: `src/routes/create/+page.svelte:51-81` — handleSubmit pattern for PATCH call
- **Validate**: `npm run check`

---

### TASK-10 [PIV-019] Comments API endpoint

- **File**: `src/routes/api/polls/[pollId]/comments/+server.ts`
- **Action**: CREATE
- **Implement**:
  ```
  POST:
  - Body: { body: string, voterTokenHash: string }
  - Validate: body ≤ 280 chars, voterTokenHash is 64-char hex
  - Check poll exists and allowComments === true; return 403 if not
  - Insert into comments; onConflictDoNothing (unique index from TASK-01)
  - Return 201 { id, createdAt }

  GET:
  - Query params: limit (default 20, max 50), before (ISO timestamp cursor)
  - SELECT * FROM comments WHERE poll_id = $id [AND created_at < $before]
    ORDER BY created_at DESC LIMIT $limit+1
  - Return { comments: [...], hasMore: boolean }
  - Strip voterTokenHash from response (never expose it)
  ```
- **Also**: Apply `checkRateLimit(ip, 'comment')` before insert (rate limit from TASK-02).
- **Mirror**: `src/routes/api/polls/[pollId]/votes/+server.ts` — validation + insert + onConflictDoNothing pattern
- **Validate**: `npm run check`

---

### TASK-11 [PIV-019] Voter page — comment form after vote

- **File**: `src/routes/poll/[pollId]/+page.svelte`
- **Action**: UPDATE
- **Implement**:
  - Add `let commentBody = $state('')`, `let commentSent = $state(false)`, `let commentError = $state('')`
  - In the `voted` block (currently shows "✓ Vote recorded!" with View results link), add below it:
    ```svelte
    {#if data.poll.allowComments && !commentSent}
      <textarea bind:value={commentBody} maxlength="280" placeholder="Anything else? (optional, anonymous)" />
      <span>{commentBody.length}/280</span>
      <button onclick={submitComment}>Send</button>
    {/if}
    ```
  - `submitComment`: hash voter token, POST to `/api/polls/[id]/comments`, set `commentSent = true` on 201, set `commentError` on other status.
  - Only show when poll allows comments; hide after sending.
- **Mirror**: `src/routes/poll/[pollId]/+page.svelte:93-141` — existing handleVote async pattern
- **Validate**: `npm run check`

---

### TASK-12 [PIV-020] Vote history page

- **File**: `src/routes/history/+page.svelte`
- **Action**: CREATE
- **Implement**:
  - Fully client-rendered (no `+page.server.ts`).
  - `onMount`: read `localStorage['piv_vote_history']`, parse JSON array, sort by `votedAt` desc, set into `$state`.
  - Render a card list: poll title, `questionCount` questions, formatted `votedAt`, link to `/poll/[pollId]/results`.
  - "Clear History" button: show a confirm dialog (`window.confirm` is fine), on confirm clear localStorage key and reset state.
  - Empty state: "No vote history on this device."
  - Max-100 trim: add logic in `onMount` after parsing — if `history.length > 100`, splice to 100 and re-save.
- **Mirror**: `src/routes/poll/[pollId]/+page.svelte:19-38` — onMount localStorage pattern
- **Validate**: `npm run check`

---

### TASK-13 [PIV-021, PIV-022] Public results page — server load

- **File**: `src/routes/poll/[pollId]/results/+page.server.ts`
- **Action**: CREATE
- **Implement**:
  - Load poll (404 if not found).
  - Fetch initial results from `GET /api/polls/[id]/results` internally via db query (same logic as results endpoint — reuse the query rather than calling the HTTP endpoint).
  - Fetch first page of comments if `allowComments`.
  - Return: `{ poll: { id, title, brandColor, status, allowComments }, questions: [...with options+counts], comments: [...] }`
- **Mirror**: `src/routes/poll/[pollId]/admin/+page.server.ts` — load pattern
- **Validate**: `npm run check`

---

### TASK-14 [PIV-021, PIV-022] Public results page — UI

- **File**: `src/routes/poll/[pollId]/results/+page.svelte`
- **Action**: CREATE
- **Implement**:
  - Root div: `style="--brand: {data.poll.brandColor}"`.
  - For each question: heading + `<LiveChart options={q.options} counts={counts[q.id]} brandColor={data.poll.brandColor} />`.
  - `counts` state: initialized from server load; updated via SSE `vote-update` events (merge into per-question map by `questionId`).
  - SSE: connect to `/api/polls/[id]/stream` only if `data.poll.status === 'open'`. Disconnect `onDestroy`.
  - Comments feed: scrollable list below charts, if `data.poll.allowComments`. "Load more" button calls `GET /comments?limit=20&before=<oldest createdAt>`, appends to list.
  - "Share Results" button: `navigator.clipboard.writeText(window.location.href)`, show "Copied!" toast for 2 s.
  - Fully public — no token needed.
- **Mirror**: `src/routes/poll/[pollId]/live/+page.svelte` — SSE onMount/onDestroy pattern and LiveChart usage
- **Validate**: `npm run check`

---

### TASK-15 [PIV-024] Export getTotalClientCount from SSE module

- **File**: `src/lib/server/sse.ts`
- **Action**: UPDATE
- **Implement**: Add:
  ```typescript
  export function getTotalClientCount(): number {
    let total = 0;
    for (const set of clients.values()) total += set.size;
    return total;
  }
  ```
  The existing `getClientCount(pollId)` takes a specific ID; healthz needs the aggregate.
- **Mirror**: `src/lib/server/sse.ts:28-30` — existing getClientCount
- **Validate**: `npm run check`

---

### TASK-16 [PIV-024] Health check endpoint

- **File**: `src/routes/healthz/+server.ts`
- **Action**: CREATE
- **Implement**:
  ```typescript
  import { json } from '@sveltejs/kit';
  import { getTotalClientCount } from '$lib/server/sse';
  export const GET = () => json({ status: 'ok', sseClients: getTotalClientCount() });
  ```
- **Mirror**: `src/routes/api/polls/[pollId]/results/+server.ts` — simple GET handler pattern
- **Validate**: `npm run check`

---

### TASK-17 [PIV-024] Render deployment config

- **File**: `render.yaml`
- **Action**: CREATE
- **Implement**:
  ```yaml
  services:
    - type: web
      name: piv-poll-builder
      runtime: node
      plan: starter
      buildCommand: npm install && npm run build
      startCommand: node build
      nodeVersion: '20'
      healthCheckPath: /healthz
      envVars:
        - key: DATABASE_URL
          sync: false
        - key: APP_SECRET
          sync: false
        - key: PUBLIC_BASE_URL
          sync: false
  ```
- **Validate**: No code validation — verify manually that `npm run build && node build` runs without error locally.

---

## Tests to Write

### Playwright E2E — `tests/phase-4.spec.ts`

Follow the `createPoll()` / `sha256()` helper pattern from `tests/phase-3.spec.ts`. Create fixtures in `test.beforeAll`.

#### PIV-017: Poll Expiry

| Test | Steps | Assertion |
|------|-------|-----------|
| Vote on time-expired poll | Create poll with `expiresAt` 1 second in the past via DB seed; POST vote | Response 403, `error: 'poll_closed'` |
| Lazy-close writes DB status | Same as above | GET /api/polls/[id] returns `status: 'closed'` after the vote attempt |
| maxVotes blocks the Nth+1 voter | Create poll with `maxVotes: 2`; submit 2 votes via API; attempt 3rd | 403 `poll_closed` |
| Countdown renders on voter page | Create poll with `expiresAt` 10 min from now; navigate to voter page | `[data-testid="countdown"]` visible and contains `:` |
| Vote progress renders | Create poll with `maxVotes: 5`; navigate to voter page | `[data-testid="vote-progress"]` visible |

#### PIV-018: Edit Poll

| Test | Steps | Assertion |
|------|-------|-----------|
| Edit poll title | PATCH with `{ title: 'New Title' }` and valid token | 200; GET returns updated title |
| Add option to existing question | PATCH with `{ questions: [{ id: qId, newOptions: [{ text: 'Option D' }] }] }` | GET question includes new option |
| Delete zero-vote option | PATCH with `{ questions: [{ id: qId, deleteOptionIds: [optId] }] }` | 200; option no longer in GET |
| Cannot delete voted option | Submit a vote on optionA; PATCH to delete optionA | 409 response |
| Invalid token rejected | PATCH with wrong token | 401 |

#### PIV-019: Anonymous Comments

| Test | Steps | Assertion |
|------|-------|-----------|
| Submit comment after voting | Vote via API; POST comment with same voterTokenHash | 201; GET /comments returns the comment |
| Second comment from same voter rejected | POST same voterTokenHash twice | Second POST returns 201 but only 1 comment appears (onConflictDoNothing) |
| Comment over 280 chars rejected | POST body with 281-char string | 400 |
| Comment on closed-comments poll rejected | Create poll with `allowComments: false`; POST comment | 403 |
| Comments paginate | Insert 25 comments via API; GET with limit=20 | `hasMore: true`; second page brings remaining 5 |

#### PIV-020: Vote History

| Test | Steps | Assertion |
|------|-------|-----------|
| History entry appears after voting | Navigate to voter page, vote, navigate to /history | Poll title card visible in list |
| Clear history removes entries | Seed localStorage, click "Clear History", confirm | Empty state message visible |

#### PIV-021: Brand Color

| Test | Steps | Assertion |
|------|-------|-----------|
| Brand color applied on voter page | Create poll with `brandColor: '#ef4444'`; navigate to voter page | `page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--brand'))` contains `#ef4444` |
| Brand color applied on results page | Same poll; navigate to /results | Same CSS var assertion |
| Brand color applied on admin page | Navigate to /admin?token=... | Same CSS var assertion |

#### PIV-022: Public Results Page

| Test | Steps | Assertion |
|------|-------|-----------|
| Results page loads with vote counts | Submit 2 votes via API; navigate to /results | Option labels visible; counts rendered |
| SSE updates chart live | Navigate to /results; submit a vote via API in same test | Vote count increments without page reload (wait for `getByText('1 vote')` or similar) |
| Load more paginates comments | Insert 25 comments; navigate to /results | 20 shown; "Load more" button visible; click loads 5 more |
| Share button copies URL | Navigate to /results; click "Share Results" | Clipboard contains current URL (use `page.evaluate(() => navigator.clipboard.readText())`) |
| Closed poll shows static counts (no SSE) | Close poll via API; navigate to /results | Charts render; no `EventSource` created (evaluate `!!window._sse` if flagged, or just assert no live updates after a new vote) |

#### PIV-023: Rate Limiting

| Test | Steps | Assertion |
|------|-------|-----------|
| 10 votes allowed, 11th blocked | POST vote 11 times in loop with same IP-spoofed header | First 10 return 201 or 409; 11th returns 429 with `Retry-After` header |
| Rate limit isolated per IP | Submit 10 from IP-A, then 1 from IP-B | IP-B vote succeeds (201) |

#### PIV-024: Health Check

| Test | Steps | Assertion |
|------|-------|-----------|
| /healthz returns 200 | GET /healthz | `status: 200`; body `{ status: 'ok', sseClients: <number> }` |
| sseClients reflects connections | Open SSE stream; GET /healthz | `sseClients >= 1` |

---

### Vitest Unit Tests — `src/lib/rate-limit.test.ts`

| Test | Input | Expected |
|------|-------|----------|
| First request allowed | fresh IP | `true` |
| 10th request allowed | same IP x10 | `true` |
| 11th request blocked | same IP x11 | `false` |
| Tokens refill after 60 s | fake timer advance 60 000 ms | 11th request now returns `true` |
| Different keys are independent | same IP, key='vote' x10 then key='comment' | comment returns `true` |
| `getClientIp` prefers X-Forwarded-For | Header: `X-Forwarded-For: 1.2.3.4` | `'1.2.3.4'` |
| `getClientIp` falls back to cf-connecting-ip | No XFF, cf-connecting-ip: `5.6.7.8` | `'5.6.7.8'` |
| `getClientIp` falls back to default | No headers | `'127.0.0.1'` |

**Run**: `npm run test`

---

## Implementation Order

```
TASK-01  schema change        → npm run db:push
TASK-02  rate-limit.ts
TASK-03  rate limit votes
TASK-04  maxVotes enforcement
TASK-05  SSE pollStatus fix
TASK-06  voter page expiry UI
TASK-07  admin server load expiry fields
TASK-08  PATCH poll endpoint
TASK-09  admin edit form + brand color
TASK-10  comments endpoint
TASK-11  voter page comment form
TASK-12  history page
TASK-15  getTotalClientCount
TASK-13  results +page.server.ts
TASK-14  results +page.svelte
TASK-16  /healthz endpoint
TASK-17  render.yaml
tests    phase-4.spec.ts + rate-limit.test.ts
```

Key dependencies:
- TASK-01 (schema) must come before TASK-10 (comments endpoint)
- TASK-02 (rate-limit.ts) must come before TASK-03 and TASK-10
- TASK-08 (PATCH endpoint) must come before TASK-09 (admin edit UI)
- TASK-15 (getTotalClientCount) must come before TASK-16 (/healthz)
- TASK-13 (results server load) must come before TASK-14 (results UI)

---

## Validation

```bash
# After TASK-01
npm run db:push

# After each task
npm run check

# Lint (after all tasks)
npm run lint

# Unit tests
npm run test

# E2E tests
npx playwright test tests/phase-4.spec.ts
```

---

## Acceptance Criteria

- [ ] TASK-01 through TASK-17 completed
- [ ] `npm run db:push` succeeds (unique index on comments)
- [ ] `npm run check` passes with zero errors
- [ ] `npm run lint` passes
- [ ] All Playwright E2E scenarios in `tests/phase-4.spec.ts` pass
- [ ] All Vitest unit tests in `src/lib/rate-limit.test.ts` pass
- [ ] `/healthz` returns `{ status: 'ok', sseClients: <number> }` in production
- [ ] Brand color `--brand` CSS variable present on voter, results, admin, and live pages
- [ ] `render.yaml` present at project root; `npm run build && node build` runs locally without errors
