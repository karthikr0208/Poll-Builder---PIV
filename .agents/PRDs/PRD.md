# PRD: PIV — Poll Builder with Live Presentation Mode

**Version:** 1.0  
**Date:** 2026-06-19  
**Status:** Approved for Development

---

## 1. Executive Summary

PIV (Presentation In-Vote) is a lightweight, real-time poll builder designed for live meeting and presentation scenarios. The product's defining feature is a fullscreen animated bar chart — projected on a TV or large screen — that fills up live as audience members scan a QR code and vote on their phones. There are no accounts, no installs, and no friction: creators get a magic admin URL, voters scan and vote anonymously in seconds.

Beyond the live presentation scenario, PIV supports async use cases: sharing a poll URL ahead of a meeting, collecting anonymous feedback with comments, and reviewing timestamped results after a session ends. Multi-question polls, multiple-choice questions, custom brand colors, and browser-based vote history round out the feature set — all without requiring any user registration.

The MVP goal is a production-deployable web app that handles the complete creator-to-voter flow: build a poll, share a QR code, project live results, and manage the session — all in a single browser tab per role.

---

## 2. Mission

**Mission Statement:** Make real-time audience polling as simple as sharing a link — no accounts, no apps, no friction.

**Core Principles:**

1. **Zero friction for voters** — Scan a QR code, tap, done. No sign-up, no login, no app download.
2. **Magic links over accounts** — Poll creators get a secret admin URL. No password to forget, no auth system to maintain.
3. **Live-first design** — Every architectural decision (SSE, in-memory fan-out, `tweened` animations) prioritizes the TV presentation experience.
4. **Simple over scalable** — Built for rooms of ≤50 people. No Redis, no WebSockets, no over-engineering until it's needed.
5. **Privacy by design** — Voter tokens are hashed before storage. No IPs logged. Anonymity is guaranteed by the data model, not just policy.

---

## 3. Target Users

### Primary Persona: The Facilitator

- **Who:** Team leads, trainers, teachers, workshop facilitators, event MCs
- **Context:** Running a meeting, class, or event where they want real-time audience input
- **Technical comfort:** Moderate — comfortable with web apps, not a developer
- **Key needs:**
  - Build a poll in under 5 minutes
  - Project live results on a TV without any setup
  - Control the pace of the session (advance questions manually)
  - Share results or a replay link after the event

**Pain points with existing tools:** Slido/Mentimeter are expensive or have feature paywalls; Google Forms has no live chart; Zoom polls are locked to Zoom; most tools require voter accounts or app downloads.

### Secondary Persona: The Voter

- **Who:** Anyone in the room (employees, students, workshop attendees)
- **Context:** Scanning a QR code on a phone during a meeting
- **Technical comfort:** Any level — must be zero-friction
- **Key needs:**
  - Vote in one tap, no signup
  - Know their vote was received
  - Leave an anonymous comment if they want to add nuance

### Technical Persona: The Deployer (same person as Facilitator, post-MVP)

- **Who:** The facilitator, or their IT colleague
- **Context:** Deploying the app to Render once and reusing it forever
- **Key needs:**
  - Clear deploy instructions
  - No ongoing maintenance burden
  - Environment variable configuration only

---

## 4. MVP Scope

### In Scope

**Core Functionality**
- [x] Create a poll with a title, multiple questions, and options per question
- [x] Magic admin URL (HMAC-signed) — no accounts required
- [x] QR code generation linking to the voter URL
- [x] Anonymous voting — single-choice and multiple-choice per question
- [x] Voter deduplication via browser-local UUID (hashed before storage)
- [x] ★ Live presentation mode — fullscreen animated bar chart, one question at a time, host advances manually
- [x] Real-time vote count updates via Server-Sent Events (SSE)
- [x] Admin panel: view results, close poll, advance question, delete poll
- [x] Poll expiry — by date/time or maximum vote count
- [x] Edit poll after creation (title, brand color, add options — no deletion of voted options)
- [x] Custom brand color per poll
- [x] Anonymous comments per poll
- [x] Vote history stored in browser localStorage (all polls voted on)
- [x] Regular results page with live SSE chart (non-fullscreen)

**Technical**
- [x] SvelteKit (Svelte 5) full-stack app
- [x] Neon Postgres via Drizzle ORM
- [x] SSE fan-out via in-process `Map` (no Redis)
- [x] Render deployment (persistent Node.js container)
- [x] `.env` configuration for `DATABASE_URL`, `APP_SECRET`, `PUBLIC_BASE_URL`

**Deployment**
- [x] Single-command deploy to Render via GitHub push
- [x] Drizzle migrations via `npm run db:push`

### Out of Scope (Post-MVP)

**Deferred Features**
- [ ] User accounts / authentication system
- [ ] Poll templates or duplication
- [ ] CSV/PDF export of results
- [ ] Webhook notifications on poll close
- [ ] Emoji reactions on comments
- [ ] Image/media upload for options
- [ ] Mobile native app (iOS/Android)
- [ ] Embed widget for third-party sites
- [ ] Multi-language / i18n support
- [ ] Analytics dashboard across polls

**Technical**
- [ ] Redis pub/sub for multi-instance SSE fan-out
- [ ] WebSocket support
- [ ] Horizontal scaling (requires Redis)
- [ ] Rate limiting beyond simple in-process token bucket

---

## 5. User Stories

### Facilitator Stories

**US-1: Create a Poll**
> As a facilitator, I want to build a multi-question poll with custom options, so that I can structure exactly the questions I need for my session.

*Example:* A trainer creates a 3-question poll — "Rate today's session (1–5)", "Which topic do you want more of? (multi-select)", "Would you recommend this to a colleague? (Yes/No)" — in under 3 minutes.

---

**US-2: Project Live Results**
> As a facilitator, I want to project a fullscreen animated bar chart on a TV, so that my audience can see votes accumulate in real time while I present.

*Example:* The facilitator opens `/poll/abc123/live?admin=<token>` on a laptop connected to the TV. The chart shows 0 votes. As people scan the QR code and vote, bars fill in smoothly. The facilitator clicks "Next Question →" to advance to question 2.

---

**US-3: Share the Poll via QR Code**
> As a facilitator, I want a QR code automatically generated for my poll, so that audience members can join without typing a URL.

*Example:* The QR code appears in the corner of the live presentation screen. Audience members scan it with their phone camera and land directly on the voter page.

---

**US-4: Control Session Pace**
> As a facilitator, I want to manually advance questions during the live session, so that I can control the pacing and discuss each result before moving on.

*Example:* Question 1 results are in. The facilitator talks through them for 2 minutes, then clicks "Next Question →". The TV chart transitions to question 2. Voters' phones now show question 2.

---

**US-5: Manage the Poll After the Session**
> As a facilitator, I want to close a poll and share a results link, so that I can reference the data after the meeting and share with absent colleagues.

*Example:* After the session, the facilitator clicks "Close Poll" in the admin panel. They copy the `/results` URL and paste it into the meeting notes. The results page shows final counts with no SSE updates (poll is closed).

---

**US-6: Edit a Poll**
> As a facilitator, I want to fix typos or add options after creating the poll, so that I can correct mistakes without deleting and recreating the entire poll.

*Example:* The facilitator notices "Excercise" is misspelled in an option. They open the admin panel, click edit, fix the typo, and save. Options that already have votes cannot be deleted (UI shows a lock icon).

---

### Voter Stories

**US-7: Vote Anonymously**
> As a voter, I want to vote on a poll from my phone without creating an account, so that I can participate with zero friction and my response stays private.

*Example:* The voter scans the QR code. The page loads showing Question 1 with radio buttons. They tap "Strongly Agree" and hit "Submit Vote". A confirmation screen says "Voted! Waiting for next question…"

---

**US-8: Leave an Anonymous Comment**
> As a voter, I want to add a short comment alongside my vote, so that I can give qualitative context that a multiple-choice answer can't capture.

*Example:* After voting, a text field appears: "Anything else? (optional, anonymous)". The voter types "The morning sessions are too long." It appears in the facilitator's comments feed.

---

**US-9: View My Vote History**
> As a voter, I want to see all polls I've participated in on this device, so that I can revisit results or remember which sessions I attended.

*Example:* The voter opens `/history` and sees a list: "Team Retro Q2 · Voted Jun 15", "Product Roadmap Review · Voted Jun 12". Each links to the public results page.

---

## 6. Core Architecture & Patterns

### Architecture Overview

PIV is a **monolithic SvelteKit full-stack app** deployed as a single persistent Node.js process on Render. The architecture is intentionally simple: one process, one database, no message broker.

```
Browser (Voter/Facilitator)
        │
        │  HTTP + SSE
        ▼
SvelteKit Node.js Process (Render)
        │
        ├── +page.svelte routes   → SSR + client hydration
        ├── +server.ts routes     → REST API endpoints
        └── sse.ts                → In-memory Map<pollId, Set<Controller>>
                │
                │  @neondatabase/serverless (WebSocket)
                ▼
        Neon Postgres
```

**Real-time data flow:**
1. Voter submits vote → `POST /api/polls/[id]/votes`
2. Server inserts row into Neon, queries updated counts
3. Server calls `broadcast(pollId, counts)` from `sse.ts`
4. All `EventSource` clients subscribed to that poll receive the event
5. Svelte `tweened` stores update → bars animate at 600ms easing

### Directory Structure

```
src/
├── lib/
│   ├── server/
│   │   ├── db.ts           # Drizzle client singleton
│   │   ├── schema.ts       # All table definitions (single source of truth)
│   │   ├── auth.ts         # HMAC admin token create + verify
│   │   └── sse.ts          # In-memory SSE registry + broadcast()
│   ├── components/
│   │   ├── ui/             # shadcn-svelte generated (Button, Input, etc.)
│   │   ├── LiveChart.svelte    # Animated bars using tweened stores
│   │   ├── QrCode.svelte       # SVG QR code wrapper
│   │   └── PollBuilder.svelte  # Multi-question form component
│   └── utils.ts            # Date formatting, token hashing, etc.
├── routes/
│   ├── +layout.svelte
│   ├── +page.svelte                        # / — Landing + Create CTA
│   ├── create/+page.svelte                 # /create — Poll builder form
│   ├── history/+page.svelte                # /history — localStorage vote log
│   ├── poll/[pollId]/
│   │   ├── +page.svelte                    # Voter page
│   │   ├── +page.server.ts                 # Load poll data server-side
│   │   ├── results/+page.svelte            # Public results (SSE chart)
│   │   ├── live/+page.svelte               # ★ Fullscreen TV mode
│   │   └── admin/+page.svelte              # Admin panel
│   └── api/polls/
│       ├── +server.ts                      # POST (create poll)
│       └── [pollId]/
│           ├── +server.ts                  # GET / PATCH / DELETE
│           ├── votes/+server.ts
│           ├── results/+server.ts
│           ├── stream/+server.ts           # SSE endpoint
│           ├── comments/+server.ts
│           ├── close/+server.ts
│           └── active-question/+server.ts
drizzle/                    # Generated migration SQL files
drizzle.config.ts
.env                        # Never committed
```

### Key Design Patterns

**HMAC Admin Tokens (no auth library)**
```typescript
// auth.ts
import { createHmac, timingSafeEqual } from 'node:crypto';

export function createAdminToken(pollId: string, adminSecret: string): string {
  return createHmac('sha256', process.env.APP_SECRET!)
    .update(pollId + adminSecret)
    .digest('base64url');
}

export function verifyAdminToken(pollId: string, token: string, adminSecret: string): boolean {
  const expected = createAdminToken(pollId, adminSecret);
  return timingSafeEqual(Buffer.from(token), Buffer.from(expected));
}
```

**SSE Fan-out (in-process, no Redis)**
```typescript
// sse.ts
const clients = new Map<string, Set<ReadableStreamDefaultController>>();

export function broadcast(pollId: string, data: unknown) {
  for (const ctrl of clients.get(pollId) ?? []) {
    ctrl.enqueue(`data: ${JSON.stringify(data)}\n\n`);
  }
}

export function subscribe(pollId: string, ctrl: ReadableStreamDefaultController) {
  if (!clients.has(pollId)) clients.set(pollId, new Set());
  clients.get(pollId)!.add(ctrl);
  return () => clients.get(pollId)?.delete(ctrl); // cleanup fn
}
```

**Animated Bar Chart (Svelte `tweened`, no chart library)**
```svelte
<!-- LiveChart.svelte -->
<script lang="ts">
  import { tweened } from 'svelte/motion';
  import { cubicOut } from 'svelte/easing';

  let { counts, options, brandColor } = $props();
  const widths = tweened({} as Record<string, number>, { duration: 600, easing: cubicOut });

  $effect(() => {
    const total = Object.values(counts).reduce((s, n) => s + n, 0) || 1;
    $widths = Object.fromEntries(options.map(o => [o.id, (counts[o.id] ?? 0) / total * 100]));
  });
</script>

{#each options as option}
  <div class="bar-row">
    <span>{option.text}</span>
    <div class="bar-track">
      <div class="bar-fill" style="width: {$widths[option.id] ?? 0}%; background: {brandColor}"></div>
    </div>
    <span>{counts[option.id] ?? 0}</span>
  </div>
{/each}
```

**Voter Token (browser, hashed before storage)**
```typescript
// Client-side only
function getVoterToken(): string {
  let token = localStorage.getItem('piv_voter_token');
  if (!token) { token = crypto.randomUUID(); localStorage.setItem('piv_voter_token', token); }
  return token;
}

async function hashToken(token: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
}
```

---

## 7. Feature Specifications

### F1 — Poll Builder (`/create`)

| Attribute | Detail |
|---|---|
| Questions | Add/remove/reorder; minimum 1 question |
| Options | Add/remove per question; minimum 2 options |
| Question type | Toggle: single-choice (radio) or multiple-choice (checkbox) |
| Poll settings | Title (required), brand color (color picker), allow-comments toggle |
| Expiry | Optional: datetime picker OR max-votes integer (not both) |
| Submission | `POST /api/polls` → redirects to `/poll/[id]/admin?token=[token]` |

### F2 — Voter Page (`/poll/[pollId]`)

| Attribute | Detail |
|---|---|
| Active question | Displays `polls.active_question_index` question only |
| Input | Radio (single) or checkbox (multiple) |
| Deduplication | Rejects if `(voter_token_hash, question_id)` already voted (single-choice) or `(voter_token_hash, question_id, option_id)` (multi) |
| Post-vote | "Voted! Waiting for next question…" holding screen; SSE subscription to detect question advance |
| Poll closed | Shows "This poll is closed" banner; link to results |
| Vote history | Written to localStorage on successful submit |

### F3 — ★ Live Presentation Mode (`/poll/[pollId]/live`)

| Attribute | Detail |
|---|---|
| Layout | Full-viewport, dark bg, brand color accent |
| Chart | `LiveChart.svelte` — horizontal bars, animated via `tweened` |
| QR code | `QrCode.svelte` — SVG, bottom-right corner, links to voter URL |
| Vote count | Live total badge, bottom-left |
| Question text | Large font, top of screen |
| Progress | "Question 2 of 4" indicator |
| Host controls | Only visible when `?admin=<token>` present: "Next →" and "Close Poll" buttons |
| SSE | Subscribes to `/api/polls/[id]/stream`; updates `tweened` stores on each event |

### F4 — Admin Panel (`/poll/[pollId]/admin?token=[token]`)

| Section | Features |
|---|---|
| Overview | Poll title, status badge, voter URL, QR code, admin URL |
| Live mode | "Open Live View" button (opens `/live?admin=<token>` in new tab) |
| Results | Per-question vote counts, bar chart preview |
| Session control | "Advance Question" button (calls `PATCH /active-question`), "Close Poll" |
| Edit | Edit title, brand color, expiry; add new questions/options |
| Danger zone | "Delete Poll" (with confirmation modal) |

### F5 — Results Page (`/poll/[pollId]/results`)

| Attribute | Detail |
|---|---|
| Questions | Tabbed or scrollable, one chart per question |
| Chart | `LiveChart.svelte` — same component as live mode |
| SSE | Live if poll is open; static if closed |
| Comments | Scrollable feed, newest first |
| Share | Copy URL button |

### F6 — Vote History (`/history`)

| Attribute | Detail |
|---|---|
| Storage | `localStorage['piv_vote_history']` — JSON array |
| Fields | `{ pollId, pollTitle, votedAt: ISO8601, questionCount }` |
| Display | Card list sorted by `votedAt` descending |
| Actions | Link to results page; "Clear history" button |

### F7 — Anonymous Comments

| Attribute | Detail |
|---|---|
| Trigger | Appears after submitting a vote |
| Scope | Per-poll (not per-question) |
| Character limit | 280 characters |
| Display | Results page and admin panel, newest-first |
| Storage | `comments` table with `voter_token_hash` (not shown publicly) |

---

## 8. Technology Stack

### Core

| Technology | Version | Purpose |
|---|---|---|
| SvelteKit | 2.x (Svelte 5) | Full-stack framework |
| TypeScript | 5.x | Language |
| Vite | 5.x | Build tool (included with SvelteKit) |
| Node.js | 20 LTS | Runtime |

### Backend

| Technology | Version | Purpose |
|---|---|---|
| Drizzle ORM | 0.30+ | DB schema, queries, migrations |
| `@neondatabase/serverless` | latest | Neon Postgres WebSocket driver |
| `node:crypto` | built-in | HMAC admin tokens |
| `drizzle-kit` | 0.20+ | Migration generation (`db:push`, `db:generate`) |

### Frontend

| Technology | Version | Purpose |
|---|---|---|
| Tailwind CSS | 3.x | Utility-first styling |
| shadcn-svelte | latest | Accessible UI components |
| Bits UI | latest | Headless Svelte primitives (via shadcn-svelte) |
| `qrcode` | 1.5+ | SVG QR code generation |
| Svelte `tweened` | built-in | Animated bar chart (no chart library) |

### Infrastructure

| Service | Plan | Purpose |
|---|---|---|
| Render | Starter ($7/mo) | App hosting (persistent container for SSE) |
| Neon | Free | Postgres database |
| GitHub | Free | Source control + Render auto-deploy |

### No External Libraries Needed For

- Auth (magic token via `node:crypto`)
- WebSockets (SSE is sufficient)
- Charts (Svelte `tweened` stores)
- State management (Svelte 5 runes)
- Form validation (SvelteKit form actions + native HTML5)

---

## 9. Security & Configuration

### Authentication Model

| Actor | Mechanism |
|---|---|
| Poll creator (admin) | HMAC-SHA256 signed URL token; verified via `crypto.timingSafeEqual` on every request |
| Voter | No auth; browser-local UUID stored in localStorage |
| Voter deduplication | SHA-256 hash of UUID stored in DB; raw UUID never leaves client |

### Configuration (Environment Variables)

```bash
# .env (never committed)
DATABASE_URL=postgresql://neondb_owner:***@ep-xxx.neon.tech/neondb?sslmode=require
APP_SECRET=<openssl rand -hex 32>
PUBLIC_BASE_URL=https://your-app.onrender.com
```

Set in Render's environment variables dashboard. `PUBLIC_BASE_URL` is available client-side (SvelteKit `PUBLIC_` prefix convention) for QR code generation.

### Security Scope

**In scope:**
- [x] HMAC token verification with constant-time compare
- [x] SHA-256 voter token hashing (PII-free storage)
- [x] Plain-text-only comments (no HTML rendering of user content)
- [x] DB-level deduplication (UNIQUE constraint)
- [x] HTTPS enforced by Render (automatic TLS)
- [x] In-process rate limiting on vote submit (10 req/min per IP, token-bucket)

**Out of scope (acceptable for MVP):**
- Full WAF / DDoS protection (Render provides basic layer)
- CAPTCHA for vote submission
- Content moderation for comments
- Audit logging

### Deployment Security

- `APP_SECRET` rotates by redeploying with a new value (invalidates all existing admin URLs)
- Admin URL should not be shared publicly — treat it like a password
- Render's Starter plan includes automatic HTTPS and basic DDoS mitigation

---

## 10. API Specification

### Base URL
`https://your-app.onrender.com/api`

All mutating admin endpoints require `?token=<adminToken>` query parameter.

---

### `POST /api/polls`
Create a new poll.

**Request body:**
```json
{
  "title": "Team Retro Q2",
  "brandColor": "#6366f1",
  "allowComments": true,
  "expiresAt": "2026-06-30T18:00:00Z",
  "maxVotes": null,
  "questions": [
    {
      "text": "How was the sprint?",
      "allowMulti": false,
      "options": [{ "text": "Great" }, { "text": "Okay" }, { "text": "Rough" }]
    }
  ]
}
```

**Response `201`:**
```json
{
  "pollId": "550e8400-e29b-41d4-a716-446655440000",
  "adminToken": "base64url-hmac-token",
  "voterUrl": "https://your-app.onrender.com/poll/550e8400",
  "adminUrl": "https://your-app.onrender.com/poll/550e8400/admin?token=..."
}
```

---

### `GET /api/polls/[pollId]`
Get public poll data (questions, options, status, active question index).

**Response `200`:**
```json
{
  "id": "550e8400",
  "title": "Team Retro Q2",
  "brandColor": "#6366f1",
  "status": "open",
  "activeQuestionIndex": 0,
  "expiresAt": null,
  "questions": [
    {
      "id": "q1-uuid",
      "text": "How was the sprint?",
      "allowMulti": false,
      "orderIndex": 0,
      "options": [
        { "id": "o1-uuid", "text": "Great", "orderIndex": 0 },
        { "id": "o2-uuid", "text": "Okay", "orderIndex": 1 }
      ]
    }
  ]
}
```

---

### `PATCH /api/polls/[pollId]?token=[token]`
Edit poll metadata or add questions/options.

**Request body (partial update):**
```json
{ "title": "New Title", "brandColor": "#ef4444" }
```

---

### `DELETE /api/polls/[pollId]?token=[token]`
Delete poll and all associated data (cascade).

**Response `204`** (no body)

---

### `POST /api/polls/[pollId]/votes`
Submit vote(s) for the currently active question.

**Request body:**
```json
{
  "questionId": "q1-uuid",
  "optionIds": ["o1-uuid"],
  "voterTokenHash": "sha256-hex-string"
}
```

**Response `201`:**
```json
{ "success": true }
```

**Error `409`** (duplicate vote):
```json
{ "error": "already_voted" }
```

**Error `403`** (poll closed/expired):
```json
{ "error": "poll_closed" }
```

---

### `GET /api/polls/[pollId]/results`
Get vote counts per option per question.

**Response `200`:**
```json
{
  "questions": [
    {
      "questionId": "q1-uuid",
      "totalVotes": 12,
      "options": [
        { "optionId": "o1-uuid", "text": "Great", "count": 8 },
        { "optionId": "o2-uuid", "text": "Okay", "count": 4 }
      ]
    }
  ]
}
```

---

### `GET /api/polls/[pollId]/stream`
SSE endpoint. Streams `vote-update` events and heartbeats.

**Response:** `text/event-stream`

```
retry: 3000

: heartbeat

data: {"type":"vote-update","questionId":"q1-uuid","counts":{"o1-uuid":8,"o2-uuid":4},"total":12}

data: {"type":"question-advanced","activeQuestionIndex":1}
```

---

### `PATCH /api/polls/[pollId]/active-question?token=[token]`
Advance to the next question (or wrap around if at last).

**Response `200`:**
```json
{ "activeQuestionIndex": 1 }
```

---

### `POST /api/polls/[pollId]/close?token=[token]`
Close the poll. No new votes accepted after this.

**Response `200`:**
```json
{ "status": "closed" }
```

---

### `POST /api/polls/[pollId]/comments`
Submit anonymous comment.

**Request body:**
```json
{ "body": "Morning sessions are too long.", "voterTokenHash": "sha256-hex" }
```

**Response `201`:**
```json
{ "id": "comment-uuid", "createdAt": "2026-06-19T11:26:00Z" }
```

---

### `GET /api/polls/[pollId]/comments`
Paginated comments list (newest first).

**Query params:** `?limit=20&before=<cursor-timestamp>`

**Response `200`:**
```json
{
  "comments": [
    { "id": "c1-uuid", "body": "Great session!", "createdAt": "2026-06-19T11:25:00Z" }
  ],
  "hasMore": false
}
```

---

## 11. Success Criteria

### MVP Definition of Done

The MVP is complete when a facilitator can:
1. Build a multi-question poll from scratch in under 5 minutes
2. Open the live presentation view and see it render fullscreen with QR code
3. Have 3+ people vote simultaneously and see bars animate within 2 seconds
4. Advance to the next question from the live view
5. Close the poll and share the results link

### Functional Requirements

- [x] Poll creation with ≥1 question and ≥2 options per question
- [x] Admin token verified server-side; 401 returned for invalid tokens
- [x] Duplicate vote rejected within the same question (single and multi-choice)
- [x] SSE event delivered to all connected clients within 500ms of vote insert
- [x] Bar chart animates smoothly (600ms easing) on data change
- [x] QR code renders without external service (client-side SVG)
- [x] Poll expiry enforced server-side (not just client countdown)
- [x] Vote history persists across page reloads (localStorage)
- [x] Results page accessible without admin token

### Quality Indicators

- Page load (voter page, cold): < 2 seconds on a mid-range phone (4G)
- SSE event-to-animation latency: < 1 second on local network
- Zero voter PII stored (no IP, no name, no email; only SHA-256 token hash)
- Admin token entropy: ≥ 256 bits (32 random bytes + HMAC)
- HTTPS enforced (Render automatic TLS)

### UX Goals

- Voter can cast a vote within 15 seconds of scanning the QR code
- Live chart is readable at 3 meters distance on a 50-inch TV (minimum font size 28px for option labels)
- Creator can build a 3-question poll without reading any documentation

---

## 12. Implementation Phases

### Phase 1: Foundation (Week 1)
**Goal:** Working data layer and project scaffold.

**Deliverables:**
- [x] SvelteKit project init with TypeScript + Tailwind + shadcn-svelte
- [x] Drizzle schema (`polls`, `questions`, `options`, `votes`, `comments`) + push to Neon
- [x] `src/lib/server/auth.ts` — HMAC token generation and verification
- [x] `src/lib/server/sse.ts` — in-memory registry + `broadcast()` helper
- [x] `.env` setup and `drizzle.config.ts`

**Validation:** `npm run db:push` succeeds; Drizzle can insert and query a test poll row.

---

### Phase 2: Core Flow (Week 1–2)
**Goal:** Full creator-to-voter flow working end-to-end.

**Deliverables:**
- [x] `POST /api/polls` — create poll, return admin token
- [x] `/create` page — poll builder form with question/option management
- [x] `/poll/[pollId]` voter page — shows active question, radio/checkbox input
- [x] `POST /api/polls/[id]/votes` — vote submission with deduplication
- [x] `/poll/[pollId]/admin` — admin panel (view, close, delete)
- [x] `GET /api/polls/[id]/results` — vote counts endpoint

**Validation:** Create a poll, vote from two browsers, verify deduplication rejects third vote from browser 1, verify counts in admin panel.

---

### Phase 3: Real-Time & Live Mode (Week 2)
**Goal:** ★ Killer feature working.

**Deliverables:**
- [x] `GET /api/polls/[id]/stream` — SSE endpoint with heartbeat + fan-out
- [x] `LiveChart.svelte` — animated bars with `tweened` stores
- [x] `QrCode.svelte` — SVG QR code component
- [x] `/poll/[pollId]/live` — fullscreen presentation page
- [x] `PATCH /active-question` — question advance API
- [x] Host controls on live page (next question, close poll)
- [x] SSE subscription on voter page (detects question advance, prompts voter)

**Validation:** Open live view on one screen, voter page on another. Vote and verify bar animates < 1 second. Advance question and verify voter page updates.

---

### Phase 4: P1 Features & Deploy (Week 2–3)
**Goal:** Full feature parity with PRD P1 scope; production deploy.

**Deliverables:**
- [x] Poll expiry (datetime + max votes) — enforced server-side
- [x] Edit poll flow (title, color, add options)
- [x] Anonymous comments (submit + display on results page)
- [x] `/history` page — localStorage vote history display
- [x] Custom brand color applied to voter page, live mode, results page
- [x] `/poll/[pollId]/results` page with SSE chart + comments feed
- [x] Rate limiting on vote submit (10 req/min per IP)
- [x] Render deployment — `render.yaml` config, env vars, build/start commands
- [x] GitHub repo → Render auto-deploy on push

**Validation:** Full end-to-end test. Deploy to Render. Scan QR code from a real phone on a real network. Verify live chart works on a TV-sized screen.

---

## 13. Future Considerations

### Post-MVP Enhancements (Phase 5+)

- **Poll templates** — save a poll structure as a reusable template
- **Results export** — CSV download of vote counts + comments
- **Presenter notes** — facilitator can add hidden talking points per question
- **Multiple active questions** — allow voters to answer all questions at once (async mode)
- **Reaction bar** — emoji reactions on the live screen alongside votes
- **Branded landing page** — custom subdomain per poll creator

### Integration Opportunities

- **Slack app** — create polls from `/piv` slash command, share results to channel
- **Zoom/Teams app** — embed voter page in meeting sidebar
- **Notion integration** — export results to a Notion database

### Scaling Path (if user base grows)

When concurrent voters exceed 200–500, the single-process SSE fan-out becomes a bottleneck. Migration path:

1. Add Redis pub/sub (`ioredis`) — `broadcast()` publishes to Redis; each instance subscribes and fans out to its local clients
2. Scale Render to 2+ instances with sticky sessions
3. Move to Neon's connection pooling (PgBouncer) for DB connection limits

This is not needed for the MVP (≤50 users) and should not be pre-built.

---

## 14. Risks & Mitigations

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| **Render free-tier sleep before a live presentation** — app cold-starts when audience arrives | High (free tier) | High | Use Render Starter ($7/mo) for always-on; or open the app URL 2 min before presenting. Add warm-up ping to admin panel. |
| **Neon cold start on first query** — 300–800ms delay after idle | Medium | Low | First query is on poll load, not vote submit. SSE stream warms the connection. Acceptable latency for this use case. |
| **Admin URL leaked** — facilitator shares the wrong URL | Medium | Medium | Clearly label URLs in admin panel ("Voter Link" vs "Admin Link 🔒"). Add a one-click "rotate admin token" button in Phase 4. |
| **Browser localStorage wiped** — voter loses their token, votes again | Low | Low | Deduplication is per-token, not per-device. If token is wiped, user can technically re-vote. Acceptable given "display-only anonymous" requirement. |
| **SSE connections not cleaned up** — memory leak under sustained load | Low | Medium | `request.signal.addEventListener('abort', cleanup)` clears disconnected clients. Add a `/healthz` endpoint that reports `clients.size` for monitoring. |

---

## 15. Appendix

### Related Documents

| Document | Path |
|---|---|
| Implementation Plan | `.claude/plans/i-want-us-to-functional-muffin.md` |
| Project Rules | `CLAUDE.md` |

### Database Schema

```sql
-- polls
CREATE TABLE polls (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  admin_secret TEXT NOT NULL,
  brand_color TEXT DEFAULT '#6366f1',
  status TEXT DEFAULT 'open' CHECK (status IN ('open', 'closed')),
  expires_at TIMESTAMPTZ,
  max_votes INTEGER,
  allow_comments BOOLEAN DEFAULT true,
  active_question_index INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- questions
CREATE TABLE questions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  poll_id UUID REFERENCES polls(id) ON DELETE CASCADE,
  text TEXT NOT NULL,
  allow_multi BOOLEAN DEFAULT false,
  order_index INTEGER NOT NULL
);

-- options
CREATE TABLE options (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  question_id UUID REFERENCES questions(id) ON DELETE CASCADE,
  text TEXT NOT NULL,
  order_index INTEGER NOT NULL
);

-- votes
CREATE TABLE votes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  poll_id UUID REFERENCES polls(id),
  question_id UUID REFERENCES questions(id),
  option_id UUID REFERENCES options(id),
  voter_token_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE(voter_token_hash, question_id, option_id)
);

-- comments
CREATE TABLE comments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  poll_id UUID REFERENCES polls(id) ON DELETE CASCADE,
  voter_token_hash TEXT NOT NULL,
  body TEXT NOT NULL CHECK (length(body) <= 280),
  created_at TIMESTAMPTZ DEFAULT now()
);
```

### Key External Links

- [SvelteKit Docs](https://kit.svelte.dev/docs)
- [Drizzle ORM Docs](https://orm.drizzle.team/docs/overview)
- [Neon Serverless Driver](https://neon.tech/docs/serverless/serverless-driver)
- [shadcn-svelte](https://www.shadcn-svelte.com/)
- [Render Deploy Docs](https://render.com/docs/deploy-node-express-app)
