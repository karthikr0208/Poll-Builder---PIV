# PIV — User Stories

**Product:** PIV (Poll Builder with Live Presentation Mode)  
**PRD Source:** `.agents/PRDs/PRD.md`  
**Generated:** 2026-06-19  
**Total Stories:** 24

---

## Story Index

| ID | Title | Type | Priority | Complexity | Phase |
|---|---|---|---|---|---|
| [PIV-001](#piv-001) | Project Scaffold | Technical | High | Small | 1 |
| [PIV-002](#piv-002) | Database Schema & Neon Connection | Technical | High | Medium | 1 |
| [PIV-003](#piv-003) | Admin Token Auth Utilities | Technical | High | Small | 1 |
| [PIV-004](#piv-004) | SSE Server Infrastructure | Technical | High | Medium | 1 |
| [PIV-005](#piv-005) | Create Poll API | Feature | High | Medium | 2 |
| [PIV-006](#piv-006) | Poll Builder UI | Feature | High | Large | 2 |
| [PIV-007](#piv-007) | Voter Page | Feature | High | Medium | 2 |
| [PIV-008](#piv-008) | Vote Submission with Deduplication | Feature | High | Medium | 2 |
| [PIV-010](#piv-010) | Results API | Feature | High | Small | 2 |
| [PIV-009](#piv-009) | Admin Panel — View & Manage | Feature | High | Large | 2 |
| [PIV-011](#piv-011) | SSE Stream Endpoint | Feature | High | Medium | 3 |
| [PIV-012](#piv-012) | Animated Bar Chart Component | Feature | High | Medium | 3 |
| [PIV-013](#piv-013) | QR Code Component | Feature | High | Small | 3 |
| [PIV-014](#piv-014) | Live Presentation Page | Feature | High | Large | 3 |
| [PIV-015](#piv-015) | Question Advance API & Host Controls | Feature | High | Medium | 3 |
| [PIV-016](#piv-016) | Voter Page SSE Integration | Feature | High | Small | 3 |
| [PIV-017](#piv-017) | Poll Expiry (Time + Vote Count) | Feature | Medium | Medium | 4 |
| [PIV-018](#piv-018) | Edit Poll Flow | Feature | Medium | Medium | 4 |
| [PIV-019](#piv-019) | Anonymous Comments | Feature | Medium | Medium | 4 |
| [PIV-020](#piv-020) | Vote History Page | Feature | Medium | Small | 4 |
| [PIV-023](#piv-023) | Rate Limiting on Vote Submit | Technical | Medium | Small | 4 |
| [PIV-022](#piv-022) | Public Results Page | Feature | Medium | Medium | 4 |
| [PIV-021](#piv-021) | Custom Brand Color | Enhancement | Medium | Small | 4 |
| [PIV-024](#piv-024) | Render Deployment Config | Technical | High | Small | 4 |

---

## Phase 1 — Foundation

### PIV-001

## PIV-001: Project Scaffold

**Type:** Technical  
**Priority:** High  
**Complexity:** Small  
**Phase:** 1  
**Labels:** `setup`, `frontend`, `backend`

### Description
As a developer, I want a fully configured SvelteKit project with TypeScript, Tailwind, and shadcn-svelte, so that all subsequent stories have a consistent, working foundation to build on.

### Acceptance Criteria
- [ ] `npm create svelte@latest` scaffold runs with TypeScript + ESLint options selected
- [ ] Tailwind CSS is installed and a utility class renders correctly on the root `+page.svelte`
- [ ] `npx shadcn-svelte@latest init` completes; at least one component (e.g., `Button`) is added and renders in the browser
- [ ] `npm run dev` starts without errors; `npm run check` passes with no TypeScript errors
- [ ] `npm run build && npm run preview` produces a working production preview

### Technical Notes
- Use `npm create svelte@latest` (Svelte 5, SvelteKit 2.x)
- Tailwind: `npx svelte-add@latest tailwindcss`
- shadcn-svelte init sets up `components/ui/` and `lib/utils.ts`
- Set `"type": "module"` in `package.json` (SvelteKit default)
- Add `.env.example` with placeholder values for `DATABASE_URL`, `APP_SECRET`, `PUBLIC_BASE_URL`

### Dependencies
- Blocks: PIV-002, PIV-003, PIV-004, PIV-005, PIV-006

---

### PIV-002

## PIV-002: Database Schema & Neon Connection

**Type:** Technical  
**Priority:** High  
**Complexity:** Medium  
**Phase:** 1  
**Labels:** `database`, `backend`

### Description
As a developer, I want a Drizzle ORM schema with all five tables connected to Neon Postgres, so that all API routes have a typed, version-controlled data layer to query.

### Acceptance Criteria
- [ ] `drizzle.config.ts` points to `DATABASE_URL` env var
- [ ] `src/lib/server/schema.ts` defines all five tables: `polls`, `questions`, `options`, `votes`, `comments`
- [ ] `npm run db:push` successfully creates all tables in Neon (verified in Neon console)
- [ ] `src/lib/server/db.ts` exports a Drizzle client singleton usable in any `+server.ts` file
- [ ] A test query (e.g., `db.select().from(polls)`) returns an empty array without throwing

### Technical Notes
- Use `@neondatabase/serverless` driver with `drizzle-orm/neon-serverless`
- Schema must include the UNIQUE constraint: `unique('voter_token_hash, question_id, option_id')`
- `votes` table: `UNIQUE(voter_token_hash, question_id, option_id)` — enforced at DB level
- Add `npm run db:push` and `npm run db:generate` scripts to `package.json`
- DB client uses `neon(process.env.DATABASE_URL!)` inside a singleton pattern

### Dependencies
- Blocked by: PIV-001
- Blocks: PIV-005, PIV-008, PIV-010, PIV-019

---

### PIV-003

## PIV-003: Admin Token Auth Utilities

**Type:** Technical  
**Priority:** High  
**Complexity:** Small  
**Phase:** 1  
**Labels:** `backend`, `security`

### Description
As a developer, I want HMAC-based admin token creation and verification utilities, so that every admin endpoint can authenticate poll creators without a full auth system.

### Acceptance Criteria
- [ ] `src/lib/server/auth.ts` exports `createAdminToken(pollId, adminSecret)` and `verifyAdminToken(pollId, token, adminSecret)`
- [ ] `createAdminToken` uses `node:crypto` `createHmac('sha256', APP_SECRET)` and returns a `base64url` string
- [ ] `verifyAdminToken` uses `timingSafeEqual` — returns `false` (not throws) for invalid tokens
- [ ] `APP_SECRET` is read from `process.env.APP_SECRET`; server throws a startup error if it's missing
- [ ] Unit test: valid token verifies correctly; mutated token returns `false`; wrong pollId returns `false`

### Technical Notes
- File: `src/lib/server/auth.ts`
- `adminSecret` per poll = `crypto.randomBytes(32).toString('hex')` — stored in `polls.admin_secret`
- Token = `HMAC-SHA256(pollId + adminSecret, APP_SECRET).digest('base64url')`
- `timingSafeEqual` requires equal-length `Buffer` inputs — pad or reject if lengths differ
- Helper: `generateAdminSecret()` = `crypto.randomBytes(32).toString('hex')`

### Dependencies
- Blocked by: PIV-001
- Blocks: PIV-005, PIV-009, PIV-015

---

### PIV-004

## PIV-004: SSE Server Infrastructure

**Type:** Technical  
**Priority:** High  
**Complexity:** Medium  
**Phase:** 1  
**Labels:** `backend`, `realtime`

### Description
As a developer, I want an in-memory SSE client registry with a `broadcast()` helper, so that any API route can push real-time vote updates to all connected clients for a given poll.

### Acceptance Criteria
- [ ] `src/lib/server/sse.ts` exports `subscribe(pollId, controller)` returning a cleanup function, and `broadcast(pollId, data)`
- [ ] `subscribe` adds the controller to a `Map<string, Set<Controller>>`; cleanup removes it
- [ ] `broadcast` serializes data as `data: <JSON>\n\n` and enqueues to all controllers in the set
- [ ] If a controller's readable stream is closed, `broadcast` does not throw — it catches the error and removes the dead client
- [ ] A manual test: subscribe two mock controllers to the same pollId, broadcast a payload, verify both receive it

### Technical Notes
- File: `src/lib/server/sse.ts`
- Use `ReadableStreamDefaultController` type from the Web Streams API (SvelteKit's default)
- Heartbeat comment (`:\n\n`) is sent by individual stream endpoints, not by `broadcast()`
- The Map is module-level state — it persists for the lifetime of the Node.js process
- Export a `getClientCount(pollId)` helper for the `/healthz` endpoint (PIV-024)

### Dependencies
- Blocked by: PIV-001
- Blocks: PIV-011, PIV-015

---

## Phase 2 — Core Flow

### PIV-005

## PIV-005: Create Poll API

**Type:** Feature  
**Priority:** High  
**Complexity:** Medium  
**Phase:** 2  
**Labels:** `backend`, `api`

### Description
As a poll creator, I want to submit a poll definition via API and receive back a voter URL and admin URL, so that I can share the poll and manage it with a secret link.

### Acceptance Criteria
- [ ] `POST /api/polls` accepts the full poll body (title, brandColor, allowComments, expiresAt, maxVotes, questions array)
- [ ] Response `201` includes `{ pollId, adminToken, voterUrl, adminUrl }`
- [ ] `adminSecret` is generated with `crypto.randomBytes(32)` and stored in DB; `adminToken` is derived via `createAdminToken()` but NOT stored
- [ ] At least one question with at least two options is required — returns `400` with `{ error: 'validation_error', message }` otherwise
- [ ] Poll title max 200 characters; option text max 100 characters — validated server-side
- [ ] Questions and options are inserted with correct `order_index` values matching their array position

### Technical Notes
- File: `src/routes/api/polls/+server.ts`
- Use a DB transaction: insert `polls` → insert `questions` → insert `options`
- `voterUrl` = `${PUBLIC_BASE_URL}/poll/${pollId}`
- `adminUrl` = `${PUBLIC_BASE_URL}/poll/${pollId}/admin?token=${adminToken}`
- Input parsed via `request.json()` — validate shape before hitting DB

### Dependencies
- Blocked by: PIV-002, PIV-003
- Blocks: PIV-006 (UI calls this endpoint)

---

### PIV-006

## PIV-006: Poll Builder UI

**Type:** Feature  
**Priority:** High  
**Complexity:** Large  
**Phase:** 2  
**Labels:** `frontend`

### Description
As a poll creator, I want an interactive form where I can add multiple questions, each with options and a choice type, so that I can build my entire poll in one place before publishing.

### Acceptance Criteria
- [ ] `/create` page renders a form with: poll title input, brand color picker (`<input type="color">`), allow-comments toggle, optional expiry (date/time OR max-votes — only one at a time)
- [ ] "Add Question" adds a question block with: question text input, allow-multiple toggle, "Add Option" button, min 2 option inputs
- [ ] Questions and options can be removed (with a trash icon); removing the last question is prevented
- [ ] "Publish Poll" button is disabled if title is empty or any question has < 2 options
- [ ] On successful submit (`POST /api/polls`), the browser navigates to `/poll/[pollId]/admin?token=[token]`
- [ ] Inline validation shows error messages without a page reload

### Technical Notes
- File: `src/routes/create/+page.svelte`
- Use SvelteKit form actions (`+page.server.ts`) OR a `fetch` call to `POST /api/polls`
- Question/option list managed with a Svelte 5 reactive `$state` array
- Drag-to-reorder questions: defer to Phase 4 (not MVP)
- Color picker: `<input type="color">` wrapped in a shadcn-svelte `Label`
- Component: `src/lib/components/PollBuilder.svelte` for the question list logic

### Dependencies
- Blocked by: PIV-005
- Blocks: PIV-009 (navigates to admin after creation)

---

### PIV-007

## PIV-007: Voter Page

**Type:** Feature  
**Priority:** High  
**Complexity:** Medium  
**Phase:** 2  
**Labels:** `frontend`

### Description
As a voter, I want to open a poll URL and see the currently active question with voting controls, so that I can submit my answer in one tap without creating an account.

### Acceptance Criteria
- [ ] `/poll/[pollId]` loads poll data server-side via `+page.server.ts` and renders the active question
- [ ] Single-choice questions render radio buttons; multiple-choice render checkboxes
- [ ] "Submit Vote" button is disabled until at least one option is selected
- [ ] If the poll is closed or expired, the page shows a "Poll Closed" banner and a link to `/results`
- [ ] If the voter has already voted on the current question (detected via localStorage token), the page shows a "Voted — waiting for next question" state without allowing re-vote
- [ ] The voter token is created on first visit (`crypto.randomUUID()` → `localStorage['piv_voter_token']`) and persisted

### Technical Notes
- File: `src/routes/poll/[pollId]/+page.svelte` + `+page.server.ts`
- Server load: fetch poll + active question index; return 404 if poll not found
- Voter token lives only in client-side localStorage — page must be a client component for token access
- Post-vote state stored in `localStorage['piv_voted_questions']` = `Set<questionId>` (JSON array)
- Brand color applied via `style="--brand: {poll.brandColor}"` CSS custom property on root element

### Dependencies
- Blocked by: PIV-005 (needs poll data)
- Blocks: PIV-008 (calls vote submission API)

---

### PIV-008

## PIV-008: Vote Submission with Deduplication

**Type:** Feature  
**Priority:** High  
**Complexity:** Medium  
**Phase:** 2  
**Labels:** `backend`, `api`, `security`

### Description
As a voter, I want my vote to be recorded exactly once per question, so that results accurately reflect unique opinions and cannot be gamed by refreshing.

### Acceptance Criteria
- [ ] `POST /api/polls/[pollId]/votes` accepts `{ questionId, optionIds: string[], voterTokenHash: string }`
- [ ] `voterTokenHash` must be a valid 64-char hex string (SHA-256 output); returns `400` otherwise
- [ ] For single-choice questions, if `(voterTokenHash, questionId)` already has any vote → returns `409 { error: 'already_voted' }`
- [ ] For multi-choice questions, any `(voterTokenHash, questionId, optionId)` tuple that already exists is silently skipped; new tuples are inserted
- [ ] Voting on a question that is not the currently active question returns `403 { error: 'question_not_active' }`
- [ ] Voting on a closed or expired poll returns `403 { error: 'poll_closed' }`

### Technical Notes
- File: `src/routes/api/polls/[pollId]/votes/+server.ts`
- `voterTokenHash` is the SHA-256 hex of the browser-side UUID — computed client-side, never the raw UUID
- DB UNIQUE constraint on `(voter_token_hash, question_id, option_id)` provides the last line of defence
- After successful insert, call `broadcast(pollId, updatedCounts)` via `sse.ts`
- Expiry check: compare `polls.expires_at` with `now()` and `polls.max_votes` with count of distinct voter tokens

### Dependencies
- Blocked by: PIV-002, PIV-007
- Blocks: PIV-011 (SSE broadcast triggered here)

---

### PIV-010

## PIV-010: Results API

**Type:** Feature  
**Priority:** High  
**Complexity:** Small  
**Phase:** 2  
**Labels:** `backend`, `api`

### Description
As a developer, I want a results endpoint that returns per-option vote counts for all questions, so that the admin panel and results page can display accurate tallies.

### Acceptance Criteria
- [ ] `GET /api/polls/[pollId]/results` returns `{ questions: [{ questionId, totalVotes, options: [{ optionId, text, count }] }] }`
- [ ] No auth token required (results are public)
- [ ] Counts are computed with a single SQL query using `COUNT` + `GROUP BY` — not N+1
- [ ] Returns `404` if the poll does not exist
- [ ] If no votes have been cast, all option counts are `0`

### Technical Notes
- File: `src/routes/api/polls/[pollId]/results/+server.ts`
- Query: join `votes` → `options` → `questions`, group by `option_id`, count rows
- Include options with 0 votes using a LEFT JOIN from `options` to `votes`
- Response is cached with `Cache-Control: no-store` (results must always be fresh)

### Dependencies
- Blocked by: PIV-002
- Blocks: PIV-009, PIV-012, PIV-022

---

### PIV-009

## PIV-009: Admin Panel — View & Manage

**Type:** Feature  
**Priority:** High  
**Complexity:** Large  
**Phase:** 2  
**Labels:** `frontend`, `backend`

### Description
As a poll creator, I want an admin panel accessible via my secret URL, so that I can monitor results, share the voter link, open the live view, and close or delete my poll.

### Acceptance Criteria
- [ ] `/poll/[pollId]/admin?token=[token]` verifies the token server-side in `+page.server.ts`; returns `403` page if invalid
- [ ] Admin panel displays: voter URL (copyable), admin URL (copyable), QR code SVG, poll status badge (Open/Closed)
- [ ] "Open Live View" button opens `/poll/[pollId]/live?admin=[token]` in a new browser tab
- [ ] "Close Poll" button calls `POST /api/polls/[pollId]/close?token=[token]` and updates the status badge
- [ ] "Delete Poll" shows a confirmation modal; on confirm calls `DELETE /api/polls/[pollId]?token=[token]` and redirects to `/`
- [ ] Per-question vote counts are shown (non-live, requires manual refresh — SSE live view is in Phase 3)

### Technical Notes
- Files: `src/routes/poll/[pollId]/admin/+page.svelte` + `+page.server.ts`
- Token validation in `+page.server.ts` load function — redirect to error page on failure
- Implement `POST /api/polls/[pollId]/close` and `DELETE /api/polls/[pollId]` endpoints
- QR code uses `QrCode.svelte` (PIV-013) — can be a placeholder `<p>QR code coming in Phase 3</p>` initially
- "Copy URL" uses `navigator.clipboard.writeText()` with a toast notification

### Dependencies
- Blocked by: PIV-003, PIV-006, PIV-010
- Blocks: PIV-014 (live view link here)

---

## Phase 3 — Real-Time & Live Mode

### PIV-011

## PIV-011: SSE Stream Endpoint

**Type:** Feature  
**Priority:** High  
**Complexity:** Medium  
**Phase:** 3  
**Labels:** `backend`, `api`, `realtime`

### Description
As a voter or live chart viewer, I want a persistent event stream connection to the server, so that I receive vote count updates instantly without polling.

### Acceptance Criteria
- [ ] `GET /api/polls/[pollId]/stream` returns `Content-Type: text/event-stream` with `Cache-Control: no-cache` and `Connection: keep-alive`
- [ ] On connection, immediately sends the current vote counts as the first event
- [ ] Sends a heartbeat comment `:\n\n` every 25 seconds to prevent proxy idle timeout
- [ ] Sends `retry: 3000\n\n` in the first message so clients reconnect after 3 seconds if disconnected
- [ ] When the client disconnects, the controller is removed from the SSE registry (no memory leak)
- [ ] A `vote-update` event is received by all connected clients within 500ms of a vote being submitted

### Technical Notes
- File: `src/routes/api/polls/[pollId]/stream/+server.ts`
- Uses `ReadableStream` with a `start(controller)` that calls `subscribe(pollId, controller)` from `sse.ts`
- Heartbeat via `setInterval(() => controller.enqueue(':\n\n'), 25000)` — clear interval in cleanup
- Cleanup: `request.signal.addEventListener('abort', cleanupFn)` 
- Event format: `data: {"type":"vote-update","questionId":"...","counts":{"optionId":n},"total":n}\n\n`
- Also emits `{"type":"question-advanced","activeQuestionIndex":n}` when host advances question

### Dependencies
- Blocked by: PIV-004, PIV-008
- Blocks: PIV-012, PIV-014, PIV-016, PIV-022

---

### PIV-012

## PIV-012: Animated Bar Chart Component

**Type:** Feature  
**Priority:** High  
**Complexity:** Medium  
**Phase:** 3  
**Labels:** `frontend`, `component`

### Description
As a facilitator or voter, I want to see vote results displayed as a smoothly animated bar chart that updates in real time, so that changes in vote counts are visually clear and satisfying.

### Acceptance Criteria
- [ ] `LiveChart.svelte` accepts props: `options` (array of `{id, text}`), `counts` (Record<optionId, number>), `brandColor` (hex string)
- [ ] Each bar width animates smoothly (600ms, `cubicOut` easing) when `counts` changes
- [ ] Bars are horizontal, full-width within their container, with option label on the left and vote count on the right
- [ ] The widest bar represents 100% width; all others are proportional
- [ ] If all counts are 0, all bars render at 0% width (no division-by-zero error)
- [ ] Brand color is applied to bar fill; works correctly for any valid hex color

### Technical Notes
- File: `src/lib/components/LiveChart.svelte`
- Use Svelte `tweened` store: `tweened({} as Record<string, number>, { duration: 600, easing: cubicOut })`
- Use `$effect` to update the store when `counts` prop changes
- Widths computed as percentages: `(count / total) * 100`
- No external chart library — pure Svelte + Tailwind
- Must work at fullscreen TV resolution (option labels min 28px font size)

### Dependencies
- Blocked by: PIV-010, PIV-011
- Blocks: PIV-014, PIV-022

---

### PIV-013

## PIV-013: QR Code Component

**Type:** Feature  
**Priority:** High  
**Complexity:** Small  
**Phase:** 3  
**Labels:** `frontend`, `component`

### Description
As a facilitator, I want a QR code automatically generated for my poll's voter URL, so that audience members can join without typing anything.

### Acceptance Criteria
- [ ] `QrCode.svelte` accepts a `url` prop and renders an SVG QR code
- [ ] QR code is generated client-side using the `qrcode` npm package — no external service
- [ ] Output is SVG (not canvas) for crisp rendering at any resolution
- [ ] Component renders correctly on the admin page and in live presentation mode
- [ ] QR code scanning with a phone camera opens the correct voter URL

### Technical Notes
- File: `src/lib/components/QrCode.svelte`
- Install: `npm install qrcode` + `npm install -D @types/qrcode`
- Use `QRCode.toString(url, { type: 'svg' })` in an `onMount` or `$effect` — returns SVG string
- Render SVG via `{@html svgString}` — safe because input is a URL we control, not user content
- Size: accept a `size` prop (default `200`) applied as `width` and `height` on the SVG

### Dependencies
- Blocked by: PIV-001
- Blocks: PIV-009, PIV-014

---

### PIV-014

## PIV-014: Live Presentation Page (★ Killer Feature)

**Type:** Feature  
**Priority:** High  
**Complexity:** Large  
**Phase:** 3  
**Labels:** `frontend`, `realtime`

### Description
As a facilitator, I want to open a fullscreen page with a live animated bar chart, a QR code, and host controls, so that I can project it on a TV and run my live voting session without switching tabs.

### Acceptance Criteria
- [ ] `/poll/[pollId]/live` renders full-viewport with dark background and brand color accent
- [ ] Layout shows: current question text (top, large font), `LiveChart.svelte` (center, fills available height), QR code (bottom-right), live vote count badge (bottom-left), "Question X of Y" indicator
- [ ] SSE connection subscribes to `/api/polls/[pollId]/stream`; chart updates within 1 second of a vote
- [ ] Host controls ("Next Question →" and "Close Poll") are visible only when `?admin=<token>` is present in the URL
- [ ] "Next Question →" is disabled on the last question; "Close Poll" shows a confirmation before acting
- [ ] Page is readable at 3m distance on a 50" TV: option labels ≥ 28px, vote count badges ≥ 24px

### Technical Notes
- File: `src/routes/poll/[pollId]/live/+page.svelte`
- Load poll data in `+page.server.ts`; SSE subscription is client-side only
- `EventSource` created in `onMount`; destroyed in `onDestroy`
- Brand color applied as `--brand` CSS custom property; use for bar fill and accent elements
- Admin token read from `$page.url.searchParams.get('admin')` — never expose it in rendered HTML
- "Next Question →" calls `PATCH /api/polls/[pollId]/active-question?token=[token]`

### Dependencies
- Blocked by: PIV-011, PIV-012, PIV-013
- Blocks: PIV-015

---

### PIV-015

## PIV-015: Question Advance API & Host Controls

**Type:** Feature  
**Priority:** High  
**Complexity:** Medium  
**Phase:** 3  
**Labels:** `backend`, `api`, `frontend`

### Description
As a facilitator, I want to advance the active question during a live session, so that I can control the pace of voting and let voters move from one question to the next.

### Acceptance Criteria
- [ ] `PATCH /api/polls/[pollId]/active-question?token=[token]` increments `active_question_index` by 1
- [ ] If already on the last question, the endpoint returns `409 { error: 'already_on_last_question' }`
- [ ] After advancing, the endpoint broadcasts a `question-advanced` SSE event to all connected clients
- [ ] Voters connected via SSE see their page update to reflect the new active question within 1 second
- [ ] Admin token is verified via `verifyAdminToken` — returns `401` if invalid

### Technical Notes
- File: `src/routes/api/polls/[pollId]/active-question/+server.ts`
- DB update: `UPDATE polls SET active_question_index = active_question_index + 1 WHERE id = $pollId`
- SSE event: `{ type: 'question-advanced', activeQuestionIndex: newIndex }`
- Use a DB transaction to read current index and update atomically
- Voter page (`+page.svelte`) listens for `question-advanced` events and re-fetches active question data

### Dependencies
- Blocked by: PIV-003, PIV-004, PIV-014
- Blocks: PIV-016

---

### PIV-016

## PIV-016: Voter Page SSE Integration

**Type:** Feature  
**Priority:** High  
**Complexity:** Small  
**Phase:** 3  
**Labels:** `frontend`, `realtime`

### Description
As a voter, I want my phone to automatically show the next question when the host advances, so that I don't have to manually refresh to keep up with the session.

### Acceptance Criteria
- [ ] Voter page subscribes to `/api/polls/[pollId]/stream` after submitting a vote
- [ ] On receiving a `question-advanced` event, the page transitions to show the new active question
- [ ] If the voter has already voted on the new question (checked via localStorage), the waiting screen is shown instead
- [ ] On receiving a `poll-closed` event, the page shows a "Poll Closed" banner with a link to results
- [ ] `EventSource` is cleaned up when the component is destroyed (no memory leak)

### Technical Notes
- File: `src/routes/poll/[pollId]/+page.svelte` (update to existing component)
- Subscribe only after first vote — no SSE needed before voting
- On `question-advanced`: update local `activeQuestionIndex` reactive state; re-render question UI
- `poll-closed` event emitted by `POST /api/polls/[pollId]/close` via `broadcast()`

### Dependencies
- Blocked by: PIV-015
- Blocks: none

---

## Phase 4 — P1 Features & Deploy

### PIV-017

## PIV-017: Poll Expiry (Time + Vote Count)

**Type:** Feature  
**Priority:** Medium  
**Complexity:** Medium  
**Phase:** 4  
**Labels:** `backend`, `frontend`

### Description
As a poll creator, I want to set an expiry time or maximum vote count for my poll, so that it automatically closes without me having to remember to do it manually.

### Acceptance Criteria
- [ ] Poll creation form accepts: optional datetime picker (`expiresAt`) OR optional integer (`maxVotes`) — not both simultaneously; UI prevents selecting both
- [ ] `POST /api/polls/[pollId]/votes` checks `expires_at < now()` and `max_votes` against distinct voter count before inserting; returns `403 { error: 'poll_expired' }` if exceeded
- [ ] Voter page shows a countdown timer when `expiresAt` is set (client-side countdown using `setInterval`)
- [ ] Voter page shows "X of N max votes cast" when `maxVotes` is set
- [ ] When expiry is triggered server-side, a `poll-closed` SSE event is broadcast to all connected clients
- [ ] Admin panel shows the configured expiry setting with an option to remove it

### Technical Notes
- Expiry check happens in the vote submission endpoint (PIV-008 update) — not a background job
- `maxVotes` count query: `SELECT COUNT(DISTINCT voter_token_hash) FROM votes WHERE poll_id = $id`
- Countdown timer: compute `expiresAt - Date.now()` on client; `setInterval` every second
- No cron job or background worker needed — lazy expiry on next vote attempt is sufficient

### Dependencies
- Blocked by: PIV-008, PIV-007
- Blocks: none

---

### PIV-018

## PIV-018: Edit Poll Flow

**Type:** Feature  
**Priority:** Medium  
**Complexity:** Medium  
**Phase:** 4  
**Labels:** `frontend`, `backend`

### Description
As a poll creator, I want to edit my poll's title, brand color, and expiry after publishing, and add new questions or options, so that I can fix mistakes without deleting and recreating the poll.

### Acceptance Criteria
- [ ] Admin panel has an "Edit" button that opens an inline edit form (or navigates to an edit page)
- [ ] Editable fields: title, brand color, allow-comments toggle, expiry settings
- [ ] New questions can be added (appended to the end); new options can be added to existing questions
- [ ] Options that have received ≥ 1 vote show a lock icon and cannot be deleted; options with 0 votes can be deleted
- [ ] Questions that have received any votes cannot be deleted (show a tooltip explaining why)
- [ ] `PATCH /api/polls/[pollId]?token=[token]` saves the changes; returns `200` with updated poll data

### Technical Notes
- File: `src/routes/api/polls/[pollId]/+server.ts` (PATCH handler)
- Frontend: edit form reuses `PollBuilder.svelte` components in "edit mode"
- Vote count check before allowing option deletion: `SELECT COUNT(*) FROM votes WHERE option_id = $id`
- Title/color/expiry updates are safe regardless of vote state
- Partial update body — only include fields that changed

### Dependencies
- Blocked by: PIV-009, PIV-006
- Blocks: none

---

### PIV-019

## PIV-019: Anonymous Comments

**Type:** Feature  
**Priority:** Medium  
**Complexity:** Medium  
**Phase:** 4  
**Labels:** `frontend`, `backend`

### Description
As a voter, I want to leave an optional anonymous comment after voting, so that I can add qualitative context that a multiple-choice answer can't capture.

### Acceptance Criteria
- [ ] After submitting a vote, a text area appears: "Anything else? (optional, anonymous)" with a 280-character limit and character counter
- [ ] `POST /api/polls/[pollId]/comments` stores the comment with `voter_token_hash` (never displayed) and `body`
- [ ] Comment is plain text only — no HTML rendering; the body is escaped on output
- [ ] `GET /api/polls/[pollId]/comments?limit=20&before=[cursor]` returns paginated comments newest-first
- [ ] Comments appear on the results page (`/results`) and admin panel in a scrollable feed
- [ ] Poll creator can see all comments on the admin panel; they are not editable or deletable in MVP

### Technical Notes
- File: `src/routes/api/polls/[pollId]/comments/+server.ts`
- Comments are per-poll (not per-question) — simpler schema
- `allowComments` flag checked before showing the text area and before accepting POST
- Cursor-based pagination: `WHERE created_at < $before ORDER BY created_at DESC LIMIT 20`
- Display: `{:else}` block after vote success in `+page.svelte`; limited to one comment per voter token per poll

### Dependencies
- Blocked by: PIV-008
- Blocks: PIV-022

---

### PIV-020

## PIV-020: Vote History Page

**Type:** Feature  
**Priority:** Medium  
**Complexity:** Small  
**Phase:** 4  
**Labels:** `frontend`

### Description
As a voter, I want to see all the polls I've voted on from this device, so that I can revisit results or remember which sessions I participated in.

### Acceptance Criteria
- [ ] `/history` page reads `localStorage['piv_vote_history']` and renders a list of past votes
- [ ] Each entry shows: poll title, number of questions, date voted (`votedAt`), link to `/poll/[pollId]/results`
- [ ] List is sorted newest-first
- [ ] A "Clear History" button removes all entries from localStorage after a confirmation prompt
- [ ] If `localStorage` is empty or unavailable, the page shows an empty state: "No vote history on this device"

### Technical Notes
- File: `src/routes/history/+page.svelte`
- History entry written in voter page (PIV-007) on successful vote: `{ pollId, pollTitle, votedAt: new Date().toISOString(), questionCount }`
- `piv_vote_history` = JSON array, max 100 entries (trim oldest when limit reached)
- Page is fully client-rendered (no server load needed — data is in localStorage)

### Dependencies
- Blocked by: PIV-008
- Blocks: none

---

### PIV-023

## PIV-023: Rate Limiting on Vote Submit

**Type:** Technical  
**Priority:** Medium  
**Complexity:** Small  
**Phase:** 4  
**Labels:** `backend`, `security`

### Description
As an operator, I want basic rate limiting on the vote submission endpoint, so that a single bad actor cannot flood the database with thousands of fake votes.

### Acceptance Criteria
- [ ] Vote submit endpoint rejects requests exceeding 10 per minute from the same IP address
- [ ] Rejected requests return `429 { error: 'rate_limit_exceeded' }` with a `Retry-After: 60` header
- [ ] Rate limiter uses an in-process token bucket (no Redis or external service)
- [ ] IP is read from the `X-Forwarded-For` header (Render sets this) with a fallback to `request.headers.get('cf-connecting-ip')` then socket IP
- [ ] Rate limit applies to comment submission (`POST /comments`) as well

### Technical Notes
- File: `src/lib/server/rate-limit.ts` — export `checkRateLimit(ip: string, key: string): boolean`
- Token bucket: `Map<string, { tokens: number, lastRefill: number }>`
- Refill rate: 10 tokens per 60 seconds; refill on each check based on elapsed time
- Apply in vote and comment handlers before any DB operation
- Bucket map entries expire after 5 minutes of inactivity (prune on each access)

### Dependencies
- Blocked by: PIV-008
- Blocks: none

---

### PIV-022

## PIV-022: Public Results Page

**Type:** Feature  
**Priority:** Medium  
**Complexity:** Medium  
**Phase:** 4  
**Labels:** `frontend`, `realtime`

### Description
As anyone with the poll URL, I want to view the results with a live-updating bar chart and a comments feed, so that I can follow along or review the outcome after a session.

### Acceptance Criteria
- [ ] `/poll/[pollId]/results` shows per-question bar charts using `LiveChart.svelte`
- [ ] Questions are displayed in order; a tab or scrollable section separates each question
- [ ] SSE subscription updates charts live when the poll is open; no SSE when poll is closed (static data)
- [ ] Comments feed appears below charts (if `allowComments` is true); loads newest-first, with a "Load more" button
- [ ] "Share Results" button copies the current URL to clipboard with a toast notification
- [ ] No admin token required — fully public page

### Technical Notes
- Files: `src/routes/poll/[pollId]/results/+page.svelte` + `+page.server.ts`
- Server load: fetch poll + initial results (for SSR); SSE handled client-side
- SSE: same `/api/polls/[pollId]/stream` endpoint as live mode
- Closed poll: `EventSource` not created; display final counts from server load
- Comments: initial page load fetches first 20; "Load more" appends next page

### Dependencies
- Blocked by: PIV-011, PIV-012, PIV-019
- Blocks: PIV-021

---

### PIV-021

## PIV-021: Custom Brand Color

**Type:** Enhancement  
**Priority:** Medium  
**Complexity:** Small  
**Phase:** 4  
**Labels:** `frontend`

### Description
As a poll creator, I want to set a brand color for my poll, so that the voter page and live presentation match my organization's visual identity.

### Acceptance Criteria
- [ ] Brand color (stored as hex in `polls.brand_color`) is applied as a CSS custom property `--brand` on the root element of the voter page, live page, and results page
- [ ] Bar fill color in `LiveChart.svelte` uses `var(--brand)` (already accepts `brandColor` prop)
- [ ] Buttons and accent elements on voter page use `--brand` for their primary color
- [ ] Default brand color (`#6366f1`, indigo) is applied when no color has been set
- [ ] Color is readable as a white-text-on-brand background (no accessibility enforcement in MVP, but indigo default is sufficient)

### Technical Notes
- Apply in layout or page root: `<div style="--brand: {poll.brandColor}">`
- Tailwind does not support dynamic CSS variables directly; use `style` attribute for the variable, then `bg-[var(--brand)]` in Tailwind
- Voter page, live page, and results page all receive `poll.brandColor` from their server load functions

### Dependencies
- Blocked by: PIV-007, PIV-014, PIV-022
- Blocks: none

---

### PIV-024

## PIV-024: Render Deployment Config

**Type:** Technical  
**Priority:** High  
**Complexity:** Small  
**Phase:** 4  
**Labels:** `devops`, `deployment`

### Description
As a developer, I want a Render service configuration and deployment guide, so that the app can be deployed to production from a GitHub push with all environment variables correctly set.

### Acceptance Criteria
- [ ] `render.yaml` defines a Web Service with `buildCommand: npm install && npm run build` and `startCommand: node build`
- [ ] `render.yaml` lists all three required env vars (`DATABASE_URL`, `APP_SECRET`, `PUBLIC_BASE_URL`) with `sync: false` (user must set values in dashboard)
- [ ] A `/healthz` endpoint returns `200 { status: 'ok', sseClients: <count> }` — used by Render health check
- [ ] `README.md` deploy section covers: Neon setup, Render service creation, env var config, first `db:push`, and the Starter-plan recommendation
- [ ] Pushing to the `main` branch triggers an automatic Render redeploy (GitHub integration configured)
- [ ] `npm run build && node build` runs locally without errors before the first deploy

### Technical Notes
- File: `render.yaml` at project root
- Render auto-detects Node.js; set `nodeVersion: '20'` in `render.yaml`
- Health check route: `src/routes/healthz/+server.ts` — exports `GET` returning JSON
- `PUBLIC_BASE_URL` must be set to the Render service URL before QR codes will work correctly
- `APP_SECRET` generation: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`

### Dependencies
- Blocked by: PIV-001
- Blocks: none (parallel to Phase 4 features)

---

## Dependency Graph

```
PIV-001 (Scaffold)
  ├── PIV-002 (DB Schema)
  │     ├── PIV-005 (Create Poll API)
  │     │     └── PIV-006 (Poll Builder UI)
  │     │           └── PIV-009 (Admin Panel) ◄── PIV-010
  │     │                 └── PIV-014 (Live Page)
  │     │                       └── PIV-015 (Question Advance)
  │     │                             └── PIV-016 (Voter SSE)
  │     ├── PIV-010 (Results API) ────────────────────────────┐
  │     ├── PIV-008 (Vote Submission) ──────────────────────┐ │
  │     │     ├── PIV-017 (Expiry)                          │ │
  │     │     ├── PIV-019 (Comments)                        │ │
  │     │     ├── PIV-020 (Vote History)                    │ │
  │     │     └── PIV-023 (Rate Limiting)                   │ │
  │     └── PIV-011 (SSE Endpoint) ◄─────────────────────── ┘ │
  │           ├── PIV-012 (Chart Component) ◄──────────────────┘
  │           │     ├── PIV-014 (Live Page)
  │           │     └── PIV-022 (Results Page)
  │           │           └── PIV-021 (Brand Color)
  │           ├── PIV-014 (Live Page)
  │           ├── PIV-016 (Voter SSE)
  │           └── PIV-022 (Results Page)
  ├── PIV-003 (Auth Utilities)
  │     ├── PIV-005 (Create Poll API)
  │     ├── PIV-009 (Admin Panel)
  │     └── PIV-015 (Question Advance)
  ├── PIV-004 (SSE Infrastructure)
  │     ├── PIV-011 (SSE Endpoint)
  │     └── PIV-015 (Question Advance)
  ├── PIV-013 (QR Code)
  │     ├── PIV-009 (Admin Panel)
  │     └── PIV-014 (Live Page)
  └── PIV-024 (Render Config) [independent]
```
