# Parley — real-time chat that survives bad networks

A production-style, person-to-person chat app built with **Next.js 15, React 19, Supabase (Auth, Postgres + RLS, Realtime, Storage) and TypeScript**. It's a portfolio project: every person and message in the demo is fictional.

**Live demo:** https://YOUR-APP.vercel.app  ← _replace with your Vercel URL after deploying_

| Demo account | Email | Password |
| --- | --- | --- |
| Demo user | `demo@example.com` | `parley-demo-2026` |
| Second user (open in another window) | `maya@example.com` | `parley-demo-2026` |
| Admin | `admin@example.com` | `parley-demo-2026` |

> Tip: sign in as **Demo user** in one window and **Maya** in a private window. Type, send photos, toggle **Go offline** in the chat header and watch the queue drain when you come back.

![Chat on desktop](docs/screenshots/chat-desktop.png)

<p align="center">
  <img src="docs/screenshots/mobile-chat.png" width="260" alt="Chat on mobile, dark mode" />
  <img src="docs/screenshots/mobile-list.png" width="260" alt="Conversation list on mobile" />
</p>

| Offline queue & reconnect banner | Explore | Admin dashboard |
| --- | --- | --- |
| ![Reconnecting banner](docs/screenshots/offline.png) | ![Explore people](docs/screenshots/explore.png) | ![Admin](docs/screenshots/admin.png) |

---

## Features

- **Auth** — email + password sign-up with email verification (Supabase Auth, SSR cookies via `@supabase/ssr`).
- **Profiles** — name, short bio and avatar upload to Supabase Storage (type and size validated on the client _and_ enforced by the bucket).
- **Explore** — find people, see who's online, and start a conversation with **Say hello**.
- **Inbox** — last message, time, ✓/✓✓ for your last message, unread counters; all updated live.
- **Chat**
  - Text and photo messages in real time (Postgres Changes over Supabase Realtime).
  - **Typing…** indicator (Realtime Broadcast) and online presence (Realtime Presence).
  - Message states: **sending → sent → delivered → read**, with double checks.
  - Infinite scroll upwards through history (cursor pagination by `seq`), scroll position preserved.
  - **Optimistic updates** — a message appears instantly with a temporary id, then is replaced in place by the server row.
- **Resilient connectivity** — reconnect with exponential backoff + jitter, a persistent offline queue, idempotent re-sends (no duplicates), catch-up of missed messages. [How it works ↓](#how-real-time-and-reconnection-work)
- **Safety** — block and report users. Blocked users can't message you or find you.
- **Admin panel** (admin role only) — metrics (users, messages per day, sign-ups), user list with search, report queue, and a read-only review of the reported conversation.
- **Premium (optional)** — Stripe Checkout in test mode; a webhook marks the user premium and a badge appears across the app.
- **Light & dark mode**, responsive from 360 px phones to wide desktops, keyboard and screen-reader friendly.

## Tech stack

| Layer | Choice |
| --- | --- |
| Framework | Next.js 15 (App Router, Server Actions, middleware), React 19 |
| Language | TypeScript (strict) |
| Styling | Tailwind CSS v4, CSS-variable design tokens, `next-themes` |
| Backend | Supabase — Auth, Postgres with Row Level Security, Realtime, Storage |
| Server state | TanStack Query (inbox, profiles, explore, admin) |
| Client state | Zustand (messages per conversation, offline outbox, connection status, presence) |
| Payments | Stripe Checkout + webhooks (test mode, optional) |
| Testing | Vitest + React Testing Library; SQL tests for RLS against real Postgres |
| CI / hosting | GitHub Actions, Vercel |

## Architecture

```
src/
├── app/                      # Routes only — thin pages that compose features
│   ├── (auth)/login, signup  # Public pages
│   ├── (app)/                # Authenticated shell (layout checks the session)
│   │   ├── chats/[conversationId]
│   │   ├── explore, profile, premium
│   │   └── admin/            # Server-side role gate + overview, users, reports
│   ├── auth/confirm          # Email verification callback
│   └── api/stripe/           # Checkout + webhook
├── features/                 # Code organised by feature
│   ├── auth/                 # Server actions, session context, forms
│   ├── chat/                 # api, stores, hooks, components, pure lib (merge, status, outbox)
│   ├── conversations/        # Inbox query + pure cache updaters
│   ├── realtime/             # ConnectionManager, backoff, transport, banner, presence
│   ├── explore/ profile/ moderation/ admin/ billing/
├── components/ui/            # Reusable primitives (Button, Avatar, Dialog, Menu, Toast…)
├── lib/                      # Supabase clients (browser / server / admin), utils, env
└── types/                    # Database types + shared domain types
supabase/
├── migrations/               # Schema, RLS, RPCs, Storage & Realtime config
└── tests/                    # RLS test-suite (runs on plain Postgres in CI)
```

**Design principles**

- **The database is the security boundary.** Every table has RLS; the UI never relies on hiding things. Users can only read conversations they're members of. Role and premium flags are protected with column-level privileges, so a user can't grant themselves admin even with a hand-crafted request. Admins can read a private conversation **only while a report references it**.
- **One send path.** Every message — online or offline — goes through the same outbox. There's no "special offline mode" to get out of sync.
- **Pure core, thin adapters.** Merging/deduplication, message status, backoff, the outbox processor and the connection state machine are plain TypeScript with injected dependencies, so they're unit-tested without a network.

### Data model

| Table | Purpose |
| --- | --- |
| `profiles` | Display name, avatar, bio, role, premium flag (1:1 with `auth.users`) |
| `conversations` | One row per pair of users (`dm_key` is unique) + last-message pointer |
| `conversation_members` | Membership plus each member's **`last_delivered_seq`** and **`last_read_seq`** cursors |
| `messages` | `id` (server uuid), `seq` (global monotonic cursor), `client_id` (idempotency key), body, image path |
| `blocks`, `reports` | Moderation |

Read receipts are **cursors, not per-message rows**: a message is _delivered_ when the other member's `last_delivered_seq ≥ seq`, and _read_ when `last_read_seq ≥ seq`. Marking a whole conversation as read is a single `UPDATE`, and cursors can only move forward (enforced in SQL).

## How real-time and reconnection work

### Channels

| Channel | Realtime feature | Used for |
| --- | --- | --- |
| `inbox:<user>` | Postgres Changes on `messages` & `conversation_members` (RLS-filtered per subscriber) | New messages, read/delivered receipts, new conversations |
| `conversation:<id>` (private) | Broadcast + Presence, authorised by RLS on `realtime.messages` | Typing indicator, "in this chat" |
| `online` (private) | Presence | Green online dots |

### Sending a message

```mermaid
sequenceDiagram
    participant UI as Chat UI
    participant Store as Zustand (messages)
    participant Outbox as Outbox (localStorage)
    participant DB as Supabase (send_message RPC)
    participant RT as Realtime

    UI->>Store: add optimistic message (id = temp-<clientId>, status "sending")
    UI->>Outbox: enqueue { clientId, body, … }
    Outbox->>DB: send_message(conversation, clientId, body)
    Note over DB: INSERT … ON CONFLICT (sender_id, client_id) DO NOTHING<br/>→ a retry returns the row that already exists
    DB-->>Outbox: stored row (id, seq)
    Outbox->>Store: replace temp message by clientId → "sent ✓"
    RT-->>Store: INSERT event (same clientId) → merged, not duplicated
    RT-->>Store: other member's cursors move → "delivered ✓✓" → "read ✓✓"
```

### Connection lifecycle

```mermaid
stateDiagram-v2
    [*] --> connecting
    connecting --> online: SUBSCRIBED
    online --> reconnecting: CHANNEL_ERROR / TIMED_OUT / CLOSED
    reconnecting --> online: SUBSCRIBED
    reconnecting --> reconnecting: failed again → wait longer (backoff + jitter)
    online --> offline: browser "offline" event
    reconnecting --> offline: browser "offline" event
    offline --> reconnecting: browser "online" event (retry immediately)
    online --> online: on every SUBSCRIBED → 1. resync missed messages 2. flush outbox
```

**1. Detect the drop.** Three signals feed the `ConnectionManager`: the Realtime channel status (`CHANNEL_ERROR`, `TIMED_OUT`, `CLOSED`), a connect timeout (a subscribe that never answers counts as a failure), and the browser's `online`/`offline` + `visibilitychange` events (mobile browsers freeze background sockets). The UI shows **"Reconnecting… retrying in 4s (attempt 3)"** with a _Retry now_ button, or **"You're offline"** when the device has no network.

**2. Reconnect with exponential backoff + jitter.**

```
ceiling = min(30s, 1s × 2^attempt)
delay   = random between ceiling/2 and ceiling        (equal jitter)

attempt 0 → 0.5–1s · 1 → 1–2s · 2 → 2–4s · 3 → 4–8s · 4 → 8–16s · 5+ → 15–30s
```

Exponential growth avoids hammering a struggling server; jitter spreads clients out so they don't all reconnect at the same instant after an outage (the "thundering herd"). While the device is offline we don't retry at all — we wait for the `online` event and then reconnect immediately with the counter reset. Each attempt gets a generation number, so a late `CLOSED` from an old channel can't knock a fresh connection offline.

**3. Offline queue without duplicates.** Messages wait in a Zustand store persisted to `localStorage` (they survive a reload). The outbox processor sends them **one at a time, oldest first**, so order is preserved. Errors are classified:

- _network / timeout / 5xx_ → stay queued, retry later with backoff (and immediately on reconnect);
- _permanent_ (RLS denied because you were blocked, validation) → marked **failed** with Retry / Delete.

No duplicates are possible at any layer: each message carries a `client_id` generated on the device, and Postgres has a unique constraint on `(sender_id, client_id)`. If a request reaches the server but the response is lost, the retry gets back the **same** row. On the client, `mergeMessages()` deduplicates by both server `id` and `client_id`, so the RPC response, the Realtime echo and the catch-up fetch all collapse into one bubble. Photo uploads use a deterministic path (`<conversation>/<user>/<clientId>.jpg`, upsert), so a retried upload overwrites instead of duplicating, and a message never re-uploads once its photo is stored.

**4. Catch up on what you missed.** Every time the channel reaches `SUBSCRIBED`, before flushing the outbox, the app fetches every message with `seq` greater than the newest one it holds for each open conversation (paged, oldest first), merges them, refreshes the inbox (unread counts) and acknowledges delivery. Because `seq` is a single monotonic sequence, "everything newer than N" is one indexed query.

**Try it:** open a chat, click **Go offline** in the header (it simulates a real outage: socket closed, HTTP paused), send a few messages, have the other account reply, then go back online.

## Security model (RLS) — highlights

- `messages`: `SELECT` only for members; `INSERT` only as yourself, only into conversations you belong to, and never across a block. No `UPDATE`/`DELETE`.
- `conversations` / `conversation_members`: read-only for clients; created via `start_conversation()`, cursors moved via `mark_conversation_read()` / `mark_all_delivered()` (forward-only, clamped).
- `profiles`: readable by signed-in users; users can update only `display_name`, `avatar_url`, `bio` (column grants).
- Storage: `chat-images` is private; only conversation members can read/upload (path is scoped by conversation and uploader). Avatars are public, writable only in your own folder.
- Realtime: typing/presence channels are **private**; `realtime.messages` policies check membership.
- Admin RPCs assert the admin role in SQL; the `/admin` route gate is UX only.

All of this is covered by `supabase/tests/rls_test.sql` (39 assertions).

## Running locally

**Prerequisites:** Node 20+ and a Supabase project (free tier is fine).

```bash
git clone <this repo> parley && cd parley
npm install
cp .env.example .env.local        # fill in your Supabase URL + keys
# apply supabase/migrations/*.sql to your project (see docs/DEPLOYMENT.md)
npm run seed                      # demo users + conversations
npm run dev                       # http://localhost:3000
```

| Script | What it does |
| --- | --- |
| `npm run dev` / `build` / `start` | Next.js |
| `npm test` | Unit + component + integration tests (Vitest, RTL) |
| `npm run test:db` | Applies all migrations to a throw-away database on any Postgres 15+ and runs the RLS suite (`DATABASE_URL=postgres://…`) |
| `npm run typecheck` / `lint` | TypeScript / ESLint |
| `npm run seed` | Resets and creates the demo data (needs `SUPABASE_SERVICE_ROLE_KEY`) |
| `npm run test-accounts -- you@gmail.com` | Creates 3 verified personal test accounts (user, second user, admin) on your own email via "+" aliases |
| `npm run screenshots -- <url>` | Regenerates the README screenshots from a deployment (Playwright) |

### What the tests cover

- **Optimistic send** — temp id → replaced in place by the server row; the Realtime echo doesn't create a second bubble.
- **Retry queue** — ordering, backoff, offline pause, permanent vs. retryable errors, single-flight flushing, image uploaded once.
- **Deduplication** — lost-response retry stores one row; realtime + catch-up of the same message merge into one.
- **Reconnection** — backoff schedule, connect timeout, offline/online events, stale-channel events ignored, resync **before** flush.
- **End-to-end client flow** — the real stores, outbox, connection manager and UI: go offline, send two messages, miss one from the other person, reconnect → everything appears once, in order, with the right status.
- **Database** — 39 RLS / RPC assertions run against real Postgres in CI.

## Deploying

Step-by-step instructions for creating the Supabase project and deploying to Vercel are in **[docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)**.

## License

MIT — use it as a reference for your own projects.
