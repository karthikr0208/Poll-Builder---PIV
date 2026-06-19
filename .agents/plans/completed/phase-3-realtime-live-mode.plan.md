# Plan: Phase 3 — Real-Time & Live Mode

## Summary

Phase 3 delivers the ★ killer feature: a fullscreen live presentation mode where vote results animate in real time on a TV as audience members vote from their phones. It builds on the complete Phase 2 create/vote/admin flow by adding the SSE stream endpoint, the animated bar chart and QR code components, the `/live` fullscreen page with host controls, the question-advance API, and SSE integration on the voter page so voters auto-advance to the next question without refreshing.

## User Stories

| Story | As a... | I want to... | So that... |
|-------|---------|--------------|------------|
| PIV-011 | developer | have a persistent SSE endpoint that pushes vote updates | all connected clients (live page, voter page) receive real-time events |
| PIV-012 | facilitator/voter | see vote results as a smoothly animated horizontal bar chart | changes in vote counts are visually clear and satisfying |
| PIV-013 | facilitator | see a QR code for my poll's voter URL auto-generated | audience members can join without typing anything |
| PIV-014 | facilitator | open a fullscreen page with live bars, QR code, and host controls | I can project it on a TV and run the session without switching tabs |
| PIV-015 | facilitator | advance the active question from the live view | I can control pacing and let voters move to the next question |
| PIV-016 | voter | have my phone automatically show the next question when the host advances | I don't need to manually refresh to keep up |

## Metadata

| Field | Value |
|-------|-------|
| Type | NEW_CAPABILITY |
| Complexity | HIGH |
| Systems Affected | SSE backend, Svelte components, API routes, voter page, admin page |
| Jira Issues | PIV-011, PIV-012, PIV-013, PIV-014, PIV-015, PIV-016 |

---

## Patterns to Follow

### API route — admin-gated PATCH (mirror for PIV-015)
```typescript
// SOURCE: src/routes/api/polls/[pollId]/close/+server.ts:1-22
import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { db } from '$lib/server/db';
import { polls } from '$lib/server/schema';
import { eq } from 'drizzle-orm';
import { verifyAdminToken } from '$lib/server/auth';
import { broadcast } from '$lib/server/sse';

export const POST: RequestHandler = async ({ params, url }) => {
  const [poll] = await db.select().from(polls).where(eq(polls.id, params.pollId));
  if (!poll) return json({ error: 'not_found' }, { status: 404 });

  const token = url.searchParams.get('token');
  if (!verifyAdminToken(params.pollId, token, poll.adminSecret)) {
    return json({ error: 'unauthorized' }, { status: 401 });
  }
  // ... mutate + broadcast ...
};
```

### SSE broadcast payload shape (already established in PIV-008 / PIV-002)
```typescript
// SOURCE: src/routes/api/polls/[pollId]/votes/+server.ts:81
broadcast(params.pollId, { type: 'vote-update', questionId, counts, total });
// SOURCE: src/routes/api/polls/[pollId]/close/+server.ts:19
broadcast(params.pollId, { type: 'poll-closed' });
// NEW (PIV-015): to be added in active-question endpoint
broadcast(params.pollId, { type: 'question-advanced', activeQuestionIndex: newIndex });
```

### Page server load pattern (mirror for live/+page.server.ts)
```typescript
// SOURCE: src/routes/poll/[pollId]/+page.server.ts:1-49
import type { PageServerLoad } from './$types';
import { error } from '@sveltejs/kit';
import { db } from '$lib/server/db';
// .catch(() => []) on UUID-format DB errors → converts to 404
const pollRows = await db.select().from(polls).where(eq(polls.id, params.pollId)).catch(() => []);
if (!pollRows.length) throw error(404, 'Poll not found');
```

### Admin-gated page server load (mirror for live page server load)
```typescript
// SOURCE: src/routes/poll/[pollId]/admin/+page.server.ts:8-14
const token = url.searchParams.get('token');
if (!verifyAdminToken(params.pollId, token, poll.adminSecret)) {
  throw error(403, 'Unauthorized — invalid admin token');
}
// NOTE: live page does NOT guard with token in server load —
// token is read client-side from ?admin= param so non-admins
// can view the live chart without host controls.
```

### Svelte 5 reactive state + derived pattern (from voter page)
```typescript
// SOURCE: src/routes/poll/[pollId]/+page.svelte:10-11
let statusOverride = $state<string | null>(null);
let pollStatus = $derived(statusOverride ?? data.poll.status);
// Pattern: use $state for local overrides; $derived to merge with server data.
// NEVER do: let x = $state(data.someField) — triggers Svelte 5 runes warning.
```

### Aggregation query with sql<number> cast (mirror for SSE initial snapshot)
```typescript
// SOURCE: src/routes/api/polls/[pollId]/results/+server.ts:12-33
voteCount: sql<number>`cast(count(${votes.id}) as int)`
// Used in LEFT JOIN from questions → options → votes to include 0-vote options.
```

---

## Files to Change

| File | Action | Purpose | Story |
|------|--------|---------|-------|
| *(npm install)* | RUN | Add `qrcode` + `@types/qrcode` packages | PIV-013 |
| `src/routes/api/polls/[pollId]/stream/+server.ts` | CREATE | SSE stream endpoint with heartbeat + initial snapshot | PIV-011 |
| `src/routes/api/polls/[pollId]/active-question/+server.ts` | CREATE | PATCH endpoint to increment activeQuestionIndex | PIV-015 |
| `src/lib/components/LiveChart.svelte` | CREATE | Animated horizontal bar chart using `tweened` stores | PIV-012 |
| `src/lib/components/QrCode.svelte` | CREATE | SVG QR code wrapper using `qrcode` npm package | PIV-013 |
| `src/routes/poll/[pollId]/admin/+page.svelte` | UPDATE | Replace QR placeholder with `<QrCode>` component | PIV-013 |
| `src/routes/poll/[pollId]/live/+page.server.ts` | CREATE | Server load: fetch poll + questions (no admin guard) | PIV-014 |
| `src/routes/poll/[pollId]/live/+page.svelte` | CREATE | Fullscreen live presentation page with host controls | PIV-014 |
| `src/routes/poll/[pollId]/+page.svelte` | UPDATE | Add SSE subscription for question-advanced / poll-closed | PIV-016 |

---

## Tasks

Execute in order. Each task is atomic and verifiable.

---

### Task 1: Install qrcode package (PIV-013 prerequisite)

- **Action**: RUN
- **Command**: `npm install qrcode && npm install -D @types/qrcode`
- **Why**: `QrCode.svelte` uses `qrcode` for client-side SVG generation. The package is referenced in CLAUDE.md but not in `package.json`.
- **Validate**: `package.json` now lists `qrcode` in `dependencies` and `@types/qrcode` in `devDependencies`.

---

### Task 2: PIV-011 — SSE Stream Endpoint

- **File**: `src/routes/api/polls/[pollId]/stream/+server.ts`
- **Action**: CREATE
- **Implement**:
  1. `GET` handler — verify poll exists (404 if not); does NOT require admin token (voters connect too)
  2. Fetch initial counts snapshot using the same LEFT JOIN query as `results/+server.ts:12-33` but only for `poll.activeQuestionIndex` question — shape: `{ type: 'connected', activeQuestionIndex, questionId, counts: Record<optionId, number>, total: number }`
  3. Build `ReadableStream` with `start(controller)`:
     - Enqueue `retry: 3000\n\n`
     - Enqueue initial snapshot as `data: {...}\n\n`
     - Call `subscribe(params.pollId, controller)` from `$lib/server/sse` — saves the returned cleanup fn
     - Start heartbeat: `setInterval(() => { try { controller.enqueue(':\n\n') } catch { clearInterval(hb) } }, 25000)`
     - Register cleanup on abort: `request.signal.addEventListener('abort', () => { clearInterval(hb); unsubscribe(); })`
  4. Return `new Response(stream, { headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', 'Connection': 'keep-alive' } })`
- **Mirror**: `src/lib/server/sse.ts:3-13` for `subscribe()` API; `src/routes/api/polls/[pollId]/results/+server.ts:12-33` for the aggregation query shape
- **Validate**: `npm run check` — no type errors

---

### Task 3: PIV-015 — Question Advance API

- **File**: `src/routes/api/polls/[pollId]/active-question/+server.ts`
- **Action**: CREATE
- **Implement**:
  1. `PATCH` handler
  2. Load poll → 404 if not found
  3. Verify admin token via `verifyAdminToken(params.pollId, token, poll.adminSecret)` → 401 if invalid (mirror `close/+server.ts:9-15`)
  4. Query question count: `db.select({ value: count() }).from(questions).where(eq(questions.pollId, params.pollId))`
  5. If `poll.activeQuestionIndex >= questionCount - 1` → return `json({ error: 'already_on_last_question' }, { status: 409 })`
  6. `const newIndex = poll.activeQuestionIndex + 1`
  7. `await db.update(polls).set({ activeQuestionIndex: newIndex }).where(eq(polls.id, params.pollId))`
  8. `broadcast(params.pollId, { type: 'question-advanced', activeQuestionIndex: newIndex })`
  9. Return `json({ activeQuestionIndex: newIndex })`
- **Mirror**: `src/routes/api/polls/[pollId]/close/+server.ts` — identical auth + broadcast pattern
- **Validate**: `npm run check` — no type errors

---

### Task 4: PIV-012 — LiveChart Component

- **File**: `src/lib/components/LiveChart.svelte`
- **Action**: CREATE
- **Implement**:
  1. Props (Svelte 5 `$props()`): `options: Array<{ id: string; text: string }>`, `counts: Record<string, number>`, `brandColor: string`
  2. `tweened` store: `const widths = tweened({} as Record<string, number>, { duration: 600, easing: cubicOut })`
  3. `$effect` to update widths when `counts` changes:
     - `const total = Object.values(counts).reduce((s, n) => s + n, 0) || 1` (guard against 0/zero division)
     - `$widths = Object.fromEntries(options.map(o => [o.id, (counts[o.id] ?? 0) / total * 100]))`
  4. Render: `{#each options as option (option.id)}` — each row: label left (min 28px font for TV readability), bar track (`bg-muted` base), animated fill div (`style="width: {$widths[option.id] ?? 0}%; background-color: {brandColor}"`), vote count right
  5. All bars at 0% width when counts are all zero — no error
- **Mirror**: PRD code snippet in `.agents/PRDs/PRD.md:299-322` — exact `tweened` + `$effect` pattern shown
- **Validate**: `npm run check` — no type errors

---

### Task 5: PIV-013 — QrCode Component

- **File**: `src/lib/components/QrCode.svelte`
- **Action**: CREATE
- **Implement**:
  1. Props: `url: string`, `size: number = 200`
  2. `let svgString = $state('')`
  3. `onMount(async () => { svgString = await QRCode.toString(url, { type: 'svg' }) })`
  4. Render: `<div style="width: {size}px; height: {size}px;">{@html svgString}</div>`
  5. Show nothing (or a placeholder div) while `svgString` is empty
  6. Safe: input is a URL we construct — not user content — so `{@html}` is acceptable per CLAUDE.md
- **Mirror**: Stories doc PIV-013 technical notes in `.agents/stories/stories.md:473-476`
- **Validate**: `npm run check` — no type errors

---

### Task 6: Update Admin Page — Replace QR Placeholder (PIV-013)

- **File**: `src/routes/poll/[pollId]/admin/+page.svelte`
- **Action**: UPDATE
- **Implement**:
  1. Add import: `import QrCode from '$lib/components/QrCode.svelte';`
  2. Replace the placeholder `<Card.Root>` block (lines ~115-119) that reads `"QR code — available in Phase 3"` with:
     ```svelte
     <Card.Root>
       <Card.Header><Card.Title>QR Code</Card.Title></Card.Header>
       <Card.Content class="flex justify-center py-4">
         {#if voterUrl}
           <QrCode url={voterUrl} size={180} />
         {/if}
       </Card.Content>
     </Card.Root>
     ```
  3. `voterUrl` is already set in `onMount` on line 32 — no other changes needed
- **Mirror**: `src/routes/poll/[pollId]/admin/+page.svelte:31-35` for `voterUrl` state
- **Validate**: `npm run check` — no type errors

---

### Task 7: PIV-014 — Live Page Server Load

- **File**: `src/routes/poll/[pollId]/live/+page.server.ts`
- **Action**: CREATE
- **Implement**:
  1. Mirror `src/routes/poll/[pollId]/+page.server.ts` exactly — same poll + questions + options load
  2. No admin token check in the server load — the token is read client-side from `?admin=` URL param so unauthenticated viewers can still see the live chart (host controls are hidden client-side when token is absent)
  3. Return same shape as voter page: `{ poll: { id, title, brandColor, status, activeQuestionIndex, allowComments, expiresAt }, questions: [...] }`
- **Mirror**: `src/routes/poll/[pollId]/+page.server.ts:1-49` — copy the exact load structure
- **Validate**: `npm run check` — no type errors

---

### Task 8: PIV-014 — Live Presentation Page UI

- **File**: `src/routes/poll/[pollId]/live/+page.svelte`
- **Action**: CREATE
- **Implement**:

  **Script block**:
  1. Imports: `onMount`, `onDestroy` from `svelte`; `page` from `$app/stores`; `LiveChart` from `$lib/components/LiveChart.svelte`; `QrCode` from `$lib/components/QrCode.svelte`
  2. Props: `let { data } = $props()`
  3. State: `let activeQuestionIndex = $state(data.poll.activeQuestionIndex)` · `let counts = $state<Record<string, number>>({})` · `let total = $state(0)` · `let statusOverride = $state<string | null>(null)` · `let confirmClose = $state(false)` · `let advancing = $state(false)` · `let voterUrl = $state('')`
  4. Derived: `let activeQuestion = $derived(data.questions[activeQuestionIndex])` · `let pollStatus = $derived(statusOverride ?? data.poll.status)` · `let adminToken = $derived($page.url.searchParams.get('admin'))` · `let isAdmin = $derived(!!adminToken)` · `let isLastQuestion = $derived(activeQuestionIndex >= data.questions.length - 1)`
  5. `onMount`: set `voterUrl = window.location.origin + '/poll/' + data.poll.id`; start SSE
  6. SSE setup in `startSSE()`:
     - `new EventSource('/api/polls/' + data.poll.id + '/stream')`
     - `onmessage`: parse JSON; handle `vote-update` (update `counts` + `total` only if `msg.questionId === activeQuestion?.id`); handle `question-advanced` (set `activeQuestionIndex`, reset `counts = {}`, `total = 0`); handle `poll-closed` (set `statusOverride = 'closed'`)
     - Store ref for cleanup
  7. `onDestroy`: `eventSource?.close()`
  8. `advanceQuestion()`: `fetch('/api/polls/' + data.poll.id + '/active-question?token=' + adminToken, { method: 'PATCH' })`
  9. `closePoll()`: `fetch('/api/polls/' + data.poll.id + '/close?token=' + adminToken, { method: 'POST' })`; set `statusOverride = 'closed'`; `confirmClose = false`

  **Template**:
  - Root `<div>`: `class="min-h-screen bg-gray-950 text-white flex flex-col p-6"` + `style="--brand: {data.poll.brandColor}"`
  - Top bar: poll title (left, text-xl font-bold), "Question {activeQuestionIndex + 1} of {data.questions.length}" (right, text-sm text-gray-400)
  - Main area (flex-1, flex flex-col justify-center, max-w-4xl mx-auto w-full):
    - Question text: `text-3xl font-bold mb-8` — `{activeQuestion?.text ?? 'Poll Closed'}`
    - `<LiveChart options={activeQuestion?.options ?? []} counts={counts} brandColor={data.poll.brandColor} />`
  - Bottom bar (flex items-end justify-between):
    - Left: total votes badge — `{total} votes`
    - Right: `<QrCode url={voterUrl} size={140} />` (only shown when `voterUrl` is set)
  - Host controls (only when `isAdmin && pollStatus === 'open'`):
    - Inline below bottom bar or overlaid at bottom center
    - "Next Question →" button: disabled when `isLastQuestion || advancing`; calls `advanceQuestion()`
    - "Close Poll" button: shows `confirmClose` inline confirmation with Yes/Cancel
  - When `pollStatus === 'closed'`: show "Poll Closed" overlay with link to results

- **Mirror**: `src/routes/poll/[pollId]/+page.svelte:10-11` for `$state`/`$derived` pattern; `src/routes/poll/[pollId]/admin/+page.svelte:31-36` for `onMount` URL construction
- **Validate**: `npm run check` — no type errors

---

### Task 9: PIV-016 — Voter Page SSE Integration

- **File**: `src/routes/poll/[pollId]/+page.svelte`
- **Action**: UPDATE
- **Implement**:
  1. Add imports: `onDestroy` from `svelte`
  2. Change `const activeQuestion = $derived(data.questions[data.poll.activeQuestionIndex])` to use a local `$state`:
     - Add: `let activeQuestionIndex = $state(data.poll.activeQuestionIndex)`
     - Change derived to: `let activeQuestion = $derived(data.questions[activeQuestionIndex])`
  3. Add: `let eventSource: EventSource | null = $state(null)`
  4. In `handleVote()`, after the `if (res.ok)` block (after writing localStorage), add: `startSSE()`
  5. Add `startSSE()` function:
     ```
     function startSSE() {
       if (eventSource) return;
       eventSource = new EventSource(`/api/polls/${data.poll.id}/stream`);
       eventSource.onmessage = (e) => {
         const msg = JSON.parse(e.data);
         if (msg.type === 'question-advanced') {
           activeQuestionIndex = msg.activeQuestionIndex;
           selectedOptions = [];
           voted = false;
           const newQ = data.questions[msg.activeQuestionIndex];
           if (newQ) {
             const votedQs: string[] = JSON.parse(localStorage.getItem('piv_voted_questions') ?? '[]');
             alreadyVoted = votedQs.includes(newQ.id);
           }
         } else if (msg.type === 'poll-closed') {
           statusOverride = 'closed';
         }
       };
     }
     ```
  6. Add `onDestroy(() => { eventSource?.close(); })`
  7. The `alreadyVoted` check in `onMount` already uses `activeQuestion.id` — no changes needed there since `activeQuestion` is now derived from the local `$state`
- **Mirror**: `src/routes/poll/[pollId]/+page.svelte:10-31` — existing state/onMount pattern to follow
- **Validate**: `npm run check` — no type errors

---

### Task 10: Final Validation

- **Action**: RUN
- **Commands**:
  ```bash
  npm run check    # TypeScript + Svelte type check — 0 errors expected
  npm run lint     # ESLint — 0 errors expected
  npm run build    # Production build — must succeed
  ```
- **If build fails**: check for missing `$types` imports in new `+page.server.ts` files (SvelteKit generates these on first run)

---

## Validation

```bash
# Type check (Svelte + TypeScript)
npm run check

# Lint
npm run lint

# Production build
npm run build
```

---

## Acceptance Criteria

- [ ] **PIV-011**: `GET /api/polls/[id]/stream` returns `text/event-stream`; sends initial counts snapshot + `retry: 3000` on connect; sends heartbeat `:\n\n` every 25s; client disconnect removes controller from SSE registry
- [ ] **PIV-012**: `LiveChart.svelte` renders horizontal bars; bar widths animate 600ms on counts change; 0-count state renders cleanly; brand color applied to bar fill
- [ ] **PIV-013**: `QrCode.svelte` renders SVG QR code client-side; admin page QR placeholder replaced with live component
- [ ] **PIV-014**: `/poll/[id]/live` renders full-viewport dark layout; SSE updates chart within 1 second of vote; host controls visible only when `?admin=<token>` present; "Next →" disabled on last question; "Close Poll" requires confirmation
- [ ] **PIV-015**: `PATCH /api/polls/[id]/active-question?token=...` increments index; broadcasts `question-advanced`; returns 409 on last question; returns 401 on bad token
- [ ] **PIV-016**: Voter page starts SSE after submitting vote; `question-advanced` event transitions page to next question or shows waiting screen; `poll-closed` event shows closed banner; `EventSource` closed on component destroy
- [ ] `npm run check` — 0 errors
- [ ] `npm run lint` — 0 errors
- [ ] `npm run build` — succeeds

---

## E2E Smoke Test (manual, after implementation)

| Step | Test | Expected |
|------|------|----------|
| 1 | Open `/poll/[id]/live?admin=[token]` | Fullscreen dark page, question text, empty bars, QR code |
| 2 | Open voter page on another tab/device, submit vote | Bar animates within 1 second on live page |
| 3 | Voter submits second vote from same browser | 409 already_voted; no bar change |
| 4 | Click "Next Question →" on live page | Bars reset; voter page transitions to question 2 |
| 5 | Open live page without `?admin=` param | No host controls shown; chart still updates |
| 6 | Scan QR code from phone camera | Opens correct voter URL |
| 7 | Click "Close Poll" → confirm | Live page shows "Poll Closed"; voter page transitions to closed banner |
| 8 | Open `/poll/[id]/live` after poll closed | Static "Poll Closed" state; no SSE |
