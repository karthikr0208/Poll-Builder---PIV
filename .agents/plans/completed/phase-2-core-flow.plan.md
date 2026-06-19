# Plan: Phase 2 — Core Flow

## Summary

Build the full creator-to-voter end-to-end flow across six stories: PIV-005 (Create Poll API), PIV-006 (Poll Builder UI), PIV-007 (Voter Page), PIV-008 (Vote Submission with Deduplication), PIV-010 (Results API), PIV-009 (Admin Panel). Phase 1 delivered all server utilities (db, auth, sse) and the DB schema. Phase 2 adds six API route files, four UI pages, and updates the landing page, using only the patterns established in Phase 1. No new libraries beyond shadcn-svelte UI primitives.

## User Story

As a poll facilitator,
I want to create a multi-question poll, share it with voters, and manage the session from an admin panel,
So that I can run a live audience voting session from start to finish — no accounts, no installs.

## Metadata

| Field | Value |
|-------|-------|
| Type | NEW_CAPABILITY |
| Complexity | HIGH |
| Systems Affected | API routes, UI pages, Drizzle queries, SSE broadcast |
| Jira Issues | PIV-005, PIV-006, PIV-007, PIV-008, PIV-009, PIV-010 |

---

## Patterns to Follow

### Drizzle Imports & Query Pattern
```typescript
// SOURCE: src/lib/server/db.ts:1-9, src/lib/server/schema.ts:1-71
import { db } from '$lib/server/db';
import { polls, questions, options, votes, comments } from '$lib/server/schema';
import { eq, and, count, sql } from 'drizzle-orm';
// Insert with returning:
const [row] = await db.insert(polls).values({ ... }).returning();
// Select with join:
const rows = await db.select().from(questions).innerJoin(options, eq(options.questionId, questions.id)).where(eq(questions.pollId, id));
// Conflict ignore:
await db.insert(votes).values([...]).onConflictDoNothing();
```

### Admin Token Auth
```typescript
// SOURCE: src/lib/server/auth.ts:17-32
import { verifyAdminToken, createAdminToken, generateAdminSecret } from '$lib/server/auth';
// In +server.ts:
const token = url.searchParams.get('token');
if (!verifyAdminToken(pollId, token, poll.adminSecret)) {
  return new Response('Unauthorized', { status: 401 });
}
// In +page.server.ts:
import { error } from '@sveltejs/kit';
if (!verifyAdminToken(pollId, token, poll.adminSecret)) throw error(403, 'Unauthorized');
```

### SSE Broadcast After Vote
```typescript
// SOURCE: src/lib/server/sse.ts:15-26
import { broadcast } from '$lib/server/sse';
// After DB insert:
broadcast(pollId, { type: 'vote-update', questionId, counts: { [optionId]: n, ... }, total: n });
```

### SvelteKit API Response
```typescript
// Standard pattern — no existing +server.ts to copy yet; establish here:
import { json, error } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
export const POST: RequestHandler = async ({ request, params, url }) => {
  // validate → db → return
  return json(data, { status: 201 });
};
// Error: return json({ error: 'code' }, { status: 400/401/403/404/409 })
```

### SvelteKit Page Server Load
```typescript
// Standard SvelteKit pattern:
import type { PageServerLoad } from './$types';
import { error } from '@sveltejs/kit';
export const load: PageServerLoad = async ({ params, url }) => {
  const poll = /* db query */;
  if (!poll) throw error(404, 'Poll not found');
  return { poll };
};
```

### Svelte 5 Runes (reactive UI)
```svelte
// SOURCE: src/lib/components/ui/button/button.svelte
<script lang="ts">
  let { prop = 'default' } = $props();  // props
  let value = $state('');               // local state
  $effect(() => { /* reactive side-effect */ });
</script>
```

### Public Environment Variables
```typescript
// SvelteKit public env (set in .env as PUBLIC_BASE_URL=...)
import { PUBLIC_BASE_URL } from '$env/static/public';
```

### shadcn-svelte Component Import
```typescript
// SOURCE: src/lib/components/ui/button/index.ts
import { Button } from '$lib/components/ui/button';
import { Input } from '$lib/components/ui/input';
import { Label } from '$lib/components/ui/label';
import * as Card from '$lib/components/ui/card';
import { Badge } from '$lib/components/ui/badge';
import * as Dialog from '$lib/components/ui/dialog';
```

---

## Files to Change

| File | Action | Purpose |
|------|--------|---------|
| *(terminal)* | INSTALL | Add shadcn-svelte components: input, label, card, badge, dialog |
| `src/routes/+page.svelte` | UPDATE | Replace placeholder with landing page + "Create Poll" CTA |
| `src/routes/+error.svelte` | CREATE | Generic error page for 403/404 responses |
| `src/routes/api/polls/+server.ts` | CREATE | POST — create poll with questions/options (PIV-005) |
| `src/routes/api/polls/[pollId]/+server.ts` | CREATE | GET poll data, DELETE poll |
| `src/routes/api/polls/[pollId]/results/+server.ts` | CREATE | GET vote counts per option (PIV-010) |
| `src/routes/api/polls/[pollId]/votes/+server.ts` | CREATE | POST vote with dedup + SSE broadcast (PIV-008) |
| `src/routes/api/polls/[pollId]/close/+server.ts` | CREATE | POST close poll + SSE broadcast |
| `src/routes/create/+page.svelte` | CREATE | Poll builder form UI (PIV-006) |
| `src/routes/poll/[pollId]/+page.server.ts` | CREATE | Voter page server load (poll data, 404 guard) |
| `src/routes/poll/[pollId]/+page.svelte` | CREATE | Voter page UI — active question, vote submit (PIV-007) |
| `src/routes/poll/[pollId]/admin/+page.server.ts` | CREATE | Admin page load + token guard (403 on fail) |
| `src/routes/poll/[pollId]/admin/+page.svelte` | CREATE | Admin panel — results, close, delete (PIV-009) |

---

## Tasks

Execute in order. Backend tasks first to enable frontend development.

---

### Task 1: Install shadcn-svelte UI Components *(supports PIV-006, PIV-009)*

- **Action**: RUN in terminal
- **Commands** (pipe `y` to each to accept prompts non-interactively):
  ```bash
  echo "y" | npx shadcn-svelte@latest add input
  echo "y" | npx shadcn-svelte@latest add label
  echo "y" | npx shadcn-svelte@latest add card
  echo "y" | npx shadcn-svelte@latest add badge
  echo "y" | npx shadcn-svelte@latest add dialog
  ```
- **Note**: If the CLI prompts fail, manually create the component files from the shadcn-svelte website. Each goes in `src/lib/components/ui/<name>/`. Ignore ESLint errors in `src/lib/components/ui/**` (already excluded in `eslint.config.js`).
- **Validate**: `npm run check` — no type errors

---

### Task 2: Create Poll API — `POST /api/polls` *(PIV-005)*

- **File**: `src/routes/api/polls/+server.ts`
- **Action**: CREATE
- **Implement**:
  1. Export `POST: RequestHandler`
  2. Parse JSON body: `{ title, brandColor?, allowComments?, expiresAt?, maxVotes?, questions: [{ text, allowMulti?, options: [{ text }] }] }`
  3. **Validate** server-side (return `json({ error: 'validation_error', message }, { status: 400 })`):
     - `title` required, max 200 chars
     - At least 1 question
     - Each question has at least 2 options
     - Each option text max 100 chars, non-empty
  4. Generate `adminSecret = generateAdminSecret()`
  5. **Insert** sequentially (neon-http doesn't support interactive transactions — use sequential inserts with cleanup on failure):
     ```typescript
     const [poll] = await db.insert(polls).values({
       title, adminSecret,
       brandColor: body.brandColor ?? '#6366f1',
       allowComments: body.allowComments ?? true,
       expiresAt: body.expiresAt ? new Date(body.expiresAt) : null,
       maxVotes: body.maxVotes ?? null,
     }).returning();

     try {
       for (const [qi, q] of body.questions.entries()) {
         const [question] = await db.insert(questions).values({
           pollId: poll.id, text: q.text,
           allowMulti: q.allowMulti ?? false, orderIndex: qi,
         }).returning();
         for (const [oi, opt] of q.options.entries()) {
           await db.insert(options).values({
             questionId: question.id, text: opt.text, orderIndex: oi,
           });
         }
       }
     } catch {
       await db.delete(polls).where(eq(polls.id, poll.id));
       return json({ error: 'creation_failed' }, { status: 500 });
     }
     ```
  6. Derive `adminToken = createAdminToken(poll.id, adminSecret)`
  7. Return `201`:
     ```json
     { "pollId": "...", "adminToken": "...", "voterUrl": "...", "adminUrl": "..." }
     ```
     URLs use `PUBLIC_BASE_URL` imported from `'$env/static/public'`
- **Mirror**: `src/lib/server/auth.ts` for `generateAdminSecret`, `createAdminToken` usage
- **Validate**: `npm run check && npm run build`

---

### Task 3: Get + Delete Poll — `GET/DELETE /api/polls/[pollId]` *(supports PIV-007, PIV-009)*

- **File**: `src/routes/api/polls/[pollId]/+server.ts`
- **Action**: CREATE
- **Implement**:
  - **GET** (public, no auth):
    1. Query poll by `params.pollId`
    2. If not found → `json({ error: 'not_found' }, { status: 404 })`
    3. Query questions ordered by `orderIndex`, then options per question ordered by `orderIndex`
    4. Return shaped response:
       ```json
       {
         "id": "...", "title": "...", "brandColor": "...", "status": "...",
         "activeQuestionIndex": 0, "allowComments": true, "expiresAt": null,
         "questions": [{ "id": "...", "text": "...", "allowMulti": false, "orderIndex": 0,
           "options": [{ "id": "...", "text": "...", "orderIndex": 0 }] }]
       }
       ```
    5. Nest options into questions in-memory (JS grouping after flat join query)
  - **DELETE** (admin-only):
    1. Verify token via `verifyAdminToken` — return 401 if invalid
    2. Cascade delete handled by DB (FK `ON DELETE CASCADE`)
    3. `await db.delete(polls).where(eq(polls.id, params.pollId))`
    4. Return `new Response(null, { status: 204 })`
- **Validate**: `npm run check`

---

### Task 4: Results API — `GET /api/polls/[pollId]/results`

- **File**: `src/routes/api/polls/[pollId]/results/+server.ts`
- **Action**: CREATE (PIV-010)
- **Implement**:
  1. Export `GET: RequestHandler`
  2. Verify poll exists (404 if not)
  3. Single LEFT JOIN query to get counts (includes 0-count options):
     ```typescript
     import { sql, eq } from 'drizzle-orm';
     const rows = await db
       .select({
         questionId: questions.id,
         questionText: questions.text,
         questionOrder: questions.orderIndex,
         optionId: options.id,
         optionText: options.text,
         optionOrder: options.orderIndex,
         voteCount: sql<number>`cast(count(${votes.id}) as int)`,
       })
       .from(questions)
       .innerJoin(options, eq(options.questionId, questions.id))
       .leftJoin(votes, eq(votes.optionId, options.id))
       .where(eq(questions.pollId, params.pollId))
       .groupBy(questions.id, questions.text, questions.orderIndex,
                options.id, options.text, options.orderIndex)
       .orderBy(questions.orderIndex, options.orderIndex);
     ```
  4. Reshape rows into grouped structure (Map by questionId)
  5. Return:
     ```json
     {
       "questions": [{
         "questionId": "...", "totalVotes": 12,
         "options": [{ "optionId": "...", "text": "Great", "count": 8 }]
       }]
     }
     ```
  6. Response header: `Cache-Control: no-store`
- **Validate**: `npm run check`

---

### Task 5: Vote Submission — `POST /api/polls/[pollId]/votes`

- **File**: `src/routes/api/polls/[pollId]/votes/+server.ts`
- **Action**: CREATE (PIV-008)
- **Implement**:
  1. Export `POST: RequestHandler`
  2. Parse body: `{ questionId: string, optionIds: string[], voterTokenHash: string }`
  3. **Validate input**:
     - `voterTokenHash` must be 64-char hex string (`/^[0-9a-f]{64}$/i.test(hash)`) → 400 otherwise
     - `optionIds` must be non-empty array → 400 otherwise
  4. **Load poll** — 404 if not found
  5. **Check poll is open**:
     - `poll.status === 'closed'` → `json({ error: 'poll_closed' }, { status: 403 })`
     - `poll.expiresAt && poll.expiresAt < new Date()` → same
  6. **Check active question** — load question by `questionId`, verify it matches `polls.activeQuestionIndex` → `json({ error: 'question_not_active' }, { status: 403 })` if not
  7. **Single-choice dedup check**:
     - If `question.allowMulti === false`: query existing votes for `(voterTokenHash, questionId)`
     - If any exist → `json({ error: 'already_voted' }, { status: 409 })`
  8. **Insert votes** (multi-choice or single):
     ```typescript
     await db.insert(votes)
       .values(optionIds.map(optionId => ({
         pollId: params.pollId, questionId, optionId, voterTokenHash,
       })))
       .onConflictDoNothing();
     ```
  9. **Query updated counts** for this question's options:
     ```typescript
     const countRows = await db
       .select({
         optionId: votes.optionId,
         count: sql<number>`cast(count(*) as int)`,
       })
       .from(votes)
       .where(eq(votes.questionId, questionId))
       .groupBy(votes.optionId);
     const counts = Object.fromEntries(countRows.map(r => [r.optionId, r.count]));
     const total = Object.values(counts).reduce((s, n) => s + n, 0);
     ```
  10. **SSE broadcast**:
      ```typescript
      import { broadcast } from '$lib/server/sse';
      broadcast(params.pollId, { type: 'vote-update', questionId, counts, total });
      ```
  11. Return `json({ success: true }, { status: 201 })`
- **Mirror**: `src/lib/server/sse.ts:15-26` for broadcast pattern, `src/lib/server/auth.ts` for import style
- **Validate**: `npm run check`

---

### Task 6: Close Poll — `POST /api/polls/[pollId]/close` *(supports PIV-009)*

- **File**: `src/routes/api/polls/[pollId]/close/+server.ts`
- **Action**: CREATE
- **Implement**:
  1. Export `POST: RequestHandler`
  2. Load poll — 404 if not found
  3. Verify admin token (`url.searchParams.get('token')`) → 401 if invalid
  4. Update status: `await db.update(polls).set({ status: 'closed' }).where(eq(polls.id, params.pollId))`
  5. Broadcast poll-closed SSE event: `broadcast(params.pollId, { type: 'poll-closed' })`
  6. Return `json({ status: 'closed' })`
- **Validate**: `npm run check`

---

### Task 7: Error Page *(infrastructure — supports PIV-007, PIV-009)*

- **File**: `src/routes/+error.svelte`
- **Action**: CREATE
- **Implement**:
  ```svelte
  <script lang="ts">
    import { page } from '$app/stores';
  </script>
  <div class="flex min-h-screen flex-col items-center justify-center gap-4 p-8 text-center">
    <h1 class="text-4xl font-bold">{$page.status}</h1>
    <p class="text-muted-foreground">{$page.error?.message ?? 'Something went wrong'}</p>
    <a href="/" class="text-primary underline">Go home</a>
  </div>
  ```
- **Validate**: `npm run check`

---

### Task 8: Landing Page Update *(infrastructure — entry point for PIV-006)*

- **File**: `src/routes/+page.svelte`
- **Action**: UPDATE (replace placeholder content)
- **Implement**:
  ```svelte
  <script lang="ts">
    import { Button } from '$lib/components/ui/button';
  </script>
  <main class="flex min-h-screen flex-col items-center justify-center gap-6 p-8 text-center">
    <h1 class="text-5xl font-bold tracking-tight">PIV</h1>
    <p class="max-w-md text-lg text-muted-foreground">
      Real-time audience polls. No accounts. No apps. Just scan and vote.
    </p>
    <Button href="/create" size="lg">Create a Poll</Button>
  </main>
  ```
- **Validate**: `npm run dev` — verify page renders

---

### Task 9: Poll Builder UI — `/create`

- **File**: `src/routes/create/+page.svelte`
- **Action**: CREATE (PIV-006)
- **Implement** using Svelte 5 `$state` runes (runes mode is enforced):
  - **State shape**:
    ```typescript
    let title = $state('');
    let brandColor = $state('#6366f1');
    let allowComments = $state(true);
    let expiryMode = $state<'none' | 'datetime' | 'maxvotes'>('none');
    let expiresAt = $state('');
    let maxVotes = $state<number | null>(null);
    let questions = $state([
      { text: '', allowMulti: false, options: [{ text: '' }, { text: '' }] }
    ]);
    let submitting = $state(false);
    let errorMsg = $state('');
    ```
  - **Derived validation** (use `$derived`):
    ```typescript
    let canSubmit = $derived(
      title.trim().length > 0 &&
      questions.every(q => q.text.trim() && q.options.filter(o => o.text.trim()).length >= 2)
    );
    ```
  - **Functions**:
    - `addQuestion()` — push `{ text: '', allowMulti: false, options: [{ text: '' }, { text: '' }] }`
    - `removeQuestion(i)` — splice at index (prevent removing last)
    - `addOption(qi)` — push `{ text: '' }` to `questions[qi].options`
    - `removeOption(qi, oi)` — splice (prevent removing below 2)
    - `async handleSubmit()`:
      1. Set `submitting = true`, clear `errorMsg`
      2. `fetch('/api/polls', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title, brandColor, allowComments, expiresAt: expiryMode === 'datetime' ? expiresAt : null, maxVotes: expiryMode === 'maxvotes' ? maxVotes : null, questions: questions.map(q => ({ text: q.text, allowMulti: q.allowMulti, options: q.options.filter(o => o.text.trim()) })) }) })`
      3. If `res.ok`: `const { adminUrl } = await res.json(); goto(adminUrl)`
      4. Else: `errorMsg = (await res.json()).message ?? 'Failed to create poll'`
      5. Finally: `submitting = false`
  - **UI structure**:
    - Page title: "Build Your Poll"
    - `<Input bind:value={title} placeholder="Poll title..." maxlength="200" />`
    - Color picker: `<input type="color" bind:value={brandColor} />`
    - Allow comments checkbox/toggle
    - Expiry section: radio group (None / Expires at / Max votes) + conditional input
    - Question list: each has `<Input>` for question text, allowMulti checkbox, options list with `<Input>` per option, trash button per option
    - "Add Question" button
    - Error message display
    - "Publish Poll" `<Button disabled={!canSubmit || submitting}>`
  - Import `goto` from `'$app/navigation'`
  - Keep UI clean and functional — proper labels on all inputs
- **Mirror**: `src/lib/components/ui/button/button.svelte` for Svelte 5 `$props()` / `$state()` patterns
- **Validate**: `npm run check`

---

### Task 10: Voter Page Server Load

- **File**: `src/routes/poll/[pollId]/+page.server.ts`
- **Action**: CREATE (PIV-007 — server half)
- **Implement**:
  ```typescript
  import type { PageServerLoad } from './$types';
  import { error } from '@sveltejs/kit';
  import { db } from '$lib/server/db';
  import { polls, questions, options } from '$lib/server/schema';
  import { eq } from 'drizzle-orm';

  export const load: PageServerLoad = async ({ params }) => {
    const [poll] = await db.select().from(polls).where(eq(polls.id, params.pollId));
    if (!poll) throw error(404, 'Poll not found');

    const questionRows = await db.select().from(questions)
      .where(eq(questions.pollId, params.pollId))
      .orderBy(questions.orderIndex);

    const optionRows = questionRows.length
      ? await db.select().from(options)
          .where(/* options.questionId IN (questionRow ids) — use inArray */)
          .orderBy(options.orderIndex)
      : [];

    // Nest options into questions
    const questionsWithOptions = questionRows.map(q => ({
      ...q,
      options: optionRows.filter(o => o.questionId === q.id),
    }));

    return {
      poll: {
        id: poll.id, title: poll.title, brandColor: poll.brandColor,
        status: poll.status, activeQuestionIndex: poll.activeQuestionIndex,
        allowComments: poll.allowComments, expiresAt: poll.expiresAt?.toISOString() ?? null,
      },
      questions: questionsWithOptions,
    };
  };
  ```
  - Import `inArray` from `drizzle-orm` for the options query: `.where(inArray(options.questionId, questionRows.map(q => q.id)))`
  - Never include `adminSecret` in the returned data
- **Validate**: `npm run check`

---

### Task 11: Voter Page UI

- **File**: `src/routes/poll/[pollId]/+page.svelte`
- **Action**: CREATE (PIV-007 — client half)
- **Implement**:
  - **Props**: `let { data } = $props()` — `data.poll`, `data.questions`
  - **State**:
    ```typescript
    let selectedOptions = $state<string[]>([]);
    let voted = $state(false);
    let submitting = $state(false);
    let errorMsg = $state('');
    let alreadyVoted = $state(false);  // detected from localStorage
    ```
  - **On mount** (`$effect` with `typeof window !== 'undefined'` guard or `onMount`):
    - Read/create voter token: `localStorage.getItem('piv_voter_token') ?? crypto.randomUUID()` — store if new
    - Check `piv_voted_questions` (JSON array of questionIds) — if current active question's ID is in it → set `alreadyVoted = true`
  - **Active question** = `data.questions[data.poll.activeQuestionIndex]`
  - **Hash function** (browser `crypto.subtle`):
    ```typescript
    async function hashToken(token: string): Promise<string> {
      const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
      return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
    }
    ```
  - **Vote submit** (`async function handleVote()`):
    1. Hash voter token: `const hash = await hashToken(voterToken)`
    2. POST to `/api/polls/${data.poll.id}/votes` with `{ questionId, optionIds: selectedOptions, voterTokenHash: hash }`
    3. On success:
       - Write `questionId` to `piv_voted_questions` in localStorage
       - Write history entry to `piv_vote_history`: `{ pollId, pollTitle, votedAt: ISO string, questionCount }`
       - Set `voted = true`
    4. On 409 (already_voted): set `alreadyVoted = true`
    5. On 403 poll_closed: update poll status display
  - **UI states** (conditional rendering):
    - **Poll closed**: banner "This poll is closed", link to `/poll/{pollId}/results`
    - **Already voted**: "You've already voted on this question. Waiting for next question…"
    - **Voted (just submitted)**: "✓ Vote recorded! View results →" + link
    - **Voting form**:
      - Question text (large)
      - Options as radio (allowMulti=false) or checkboxes (allowMulti=true)
      - "Submit Vote" button (disabled until selection made)
  - Apply `--brand` CSS var: `<div style="--brand: {data.poll.brandColor}">` on root
  - Import `onMount` from `'svelte'`
- **Validate**: `npm run check`

---

### Task 12: Admin Page Server Load + Token Guard

- **File**: `src/routes/poll/[pollId]/admin/+page.server.ts`
- **Action**: CREATE (PIV-009 — server half)
- **Implement**:
  ```typescript
  import type { PageServerLoad } from './$types';
  import { error } from '@sveltejs/kit';
  import { db } from '$lib/server/db';
  import { polls, questions, options } from '$lib/server/schema';
  import { verifyAdminToken, createAdminToken } from '$lib/server/auth';
  import { eq } from 'drizzle-orm';

  export const load: PageServerLoad = async ({ params, url }) => {
    const [poll] = await db.select().from(polls).where(eq(polls.id, params.pollId));
    if (!poll) throw error(404, 'Poll not found');

    const token = url.searchParams.get('token');
    if (!verifyAdminToken(params.pollId, token, poll.adminSecret)) {
      throw error(403, 'Unauthorized — invalid admin token');
    }

    // Load questions with options (same pattern as Task 10)
    const questionRows = await db.select().from(questions)
      .where(eq(questions.pollId, params.pollId)).orderBy(questions.orderIndex);
    const optionRows = questionRows.length
      ? await db.select().from(options)
          .where(inArray(options.questionId, questionRows.map(q => q.id)))
          .orderBy(options.orderIndex)
      : [];
    const questionsWithOptions = questionRows.map(q => ({
      ...q, options: optionRows.filter(o => o.questionId === q.id),
    }));

    // adminToken passed to client for action buttons (never expose adminSecret)
    return {
      poll: { id: poll.id, title: poll.title, brandColor: poll.brandColor,
              status: poll.status, activeQuestionIndex: poll.activeQuestionIndex,
              allowComments: poll.allowComments },
      questions: questionsWithOptions,
      adminToken: token!,  // verified above
    };
  };
  ```
- **Key**: Never return `poll.adminSecret` to the client — only `adminToken` (the derived HMAC token)
- **Validate**: `npm run check`

---

### Task 13: Admin Panel UI

- **File**: `src/routes/poll/[pollId]/admin/+page.svelte`
- **Action**: CREATE (PIV-009 — client half)
- **Implement**:
  - **Props**: `let { data } = $props()` — `data.poll`, `data.questions`, `data.adminToken`
  - **State**:
    ```typescript
    let status = $state(data.poll.status);  // tracks live changes
    let deleting = $state(false);
    let showDeleteConfirm = $state(false);
    let copied = $state<string | null>(null);  // 'voter' | 'admin' — for copy feedback
    let results = $state<Record<string, number>>({});  // optionId → count
    ```
  - **Derived URLs**:
    ```typescript
    // These are generated client-side from current origin
    let voterUrl = $derived(`${window.location.origin}/poll/${data.poll.id}`);
    let adminUrl = $derived(`${window.location.origin}/poll/${data.poll.id}/admin?token=${data.adminToken}`);
    let liveUrl = $derived(`${window.location.origin}/poll/${data.poll.id}/live?admin=${data.adminToken}`);
    ```
    Note: use `onMount` to set URLs (avoids SSR `window` access), or pass via server load using `PUBLIC_BASE_URL`
  - **Load results** on mount: `fetch(/api/polls/${id}/results)` → populate `results`
  - **Actions** (each returns updated state):
    - `copyUrl(type)`: `navigator.clipboard.writeText(url)` → set `copied = type` for 2s
    - `closePoll()`: POST to `/api/polls/${id}/close?token=${adminToken}` → set `status = 'closed'`
    - `deletePoll()`: DELETE `/api/polls/${id}?token=${adminToken}` → `goto('/')`
  - **UI sections**:
    1. **Header**: poll title, `<Badge>` with status (variant `default` for Open, `destructive` for Closed)
    2. **Links**: Voter URL (copyable), Admin URL (copyable), "Open Live View →" button (opens `liveUrl` in new tab)
    3. **QR code placeholder**: `<div class="...">QR code — available in Phase 3</div>`
    4. **Per-question results**: for each question, show option labels + vote counts (no chart yet — Phase 3)
    5. **Actions**: "Refresh Results" button, "Close Poll" button (disabled if closed), "Delete Poll" button
    6. **Delete dialog** (shadcn `<Dialog>`): confirm prompt + confirm/cancel buttons
  - Import `goto` from `'$app/navigation'`, `onMount` from `'svelte'`
  - Use `*` imports for Card and Dialog: `import * as Card from '$lib/components/ui/card'`
- **Validate**: `npm run check`

---

## Validation

```bash
# Type check
npm run check

# Lint
npm run lint

# Build
npm run build

# Manual smoke test (start dev server):
# npm run dev
# 1. Visit /create — build a 2-question poll, submit
# 2. Verify redirect to /poll/[id]/admin?token=...
# 3. On admin page: verify voter URL, QR placeholder, question results (0 votes)
# 4. Open voter URL in a second tab — vote on question 1
# 5. Refresh admin page — verify vote count incremented
# 6. In admin: click "Close Poll" — verify status badge changes
# 7. Visit voter URL again — verify "Poll Closed" banner appears
# 8. Visit /poll/[id]/admin?token=invalid — verify 403 error page
# 9. Visit /poll/doesntexist — verify 404 error page
```

---

## Acceptance Criteria

### PIV-005 (Create Poll API)
- [ ] `POST /api/polls` returns 201 with `{ pollId, adminToken, voterUrl, adminUrl }`
- [ ] Missing title or < 2 options returns 400
- [ ] Questions and options stored with correct `orderIndex`

### PIV-006 (Poll Builder UI)
- [ ] `/create` form allows adding/removing questions and options
- [ ] "Publish Poll" disabled when title empty or any question has < 2 options
- [ ] Successful submit redirects to admin URL

### PIV-007 (Voter Page)
- [ ] `/poll/[pollId]` renders active question with radio (single) or checkbox (multi)
- [ ] Closed/expired poll shows "Poll Closed" banner
- [ ] Previously voted question shows "Waiting" state (localStorage detection)
- [ ] Vote history written to `piv_vote_history` on successful submit

### PIV-008 (Vote Submission)
- [ ] Second vote from same browser on same single-choice question → 409
- [ ] Vote on non-active question → 403 `question_not_active`
- [ ] Vote on closed poll → 403 `poll_closed`
- [ ] SSE broadcast fires after each successful vote

### PIV-010 (Results API)
- [ ] `GET /results` returns all options with count (including 0-count options)
- [ ] No auth required
- [ ] Single SQL query (no N+1)

### PIV-009 (Admin Panel)
- [ ] Invalid token → 403 error page
- [ ] Voter URL and admin URL visible and copyable
- [ ] Per-question vote counts shown
- [ ] "Close Poll" updates status
- [ ] "Delete Poll" with confirmation redirects to `/`

### General
- [ ] `npm run check` — 0 type errors
- [ ] `npm run lint` — 0 lint errors
- [ ] `npm run build` — successful build
