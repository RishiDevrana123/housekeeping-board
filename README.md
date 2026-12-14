# Housekeeping board — Hotel Solenne

**Live:** https://housekeeping-board-yarw.onrender.com

A small housekeeping product for a 10-room hotel. Rooms are grouped by status
(`occupied`, `dirty`, `ready`), a tap opens the room, and the main actions are
one or two taps: assign a cleaner, mark cleaned, check a guest out, check one in.
A guest message becomes tasks and notes through an LLM, and anything unclear goes
to a person instead of being invented.

Node 22 + Express, React 18 + Vite, plain JavaScript. No TypeScript, no UI
library, no database server.

---

## Run it

```bash
npm install
cp .env.example .env      # optional: add a Groq key for the AI feature
npm run build
npm start                 # http://localhost:3000
```

Development, two terminals:

```bash
npm run dev       # API on :3000
npm run dev:web   # Vite on :5173, proxies /api
```

Without `AI_API_KEY` the AI step is skipped and every request is saved for staff
review. That is the designed fallback, not a broken state.

```bash
npm test          # 25 tests, no network needed
```

---

## The rules the board enforces

| Action | Effect |
| --- | --- |
| Check out a guest | Room becomes `dirty`, guest gets a checkout time, **one** departure clean is created |
| Mark cleaned (or tick the cleaning task) | Cleaning task is done, room becomes `ready`, room is vacated |
| Complete a guest-request task | Task is done; the room does **not** change status |
| Check in a guest | Only from `ready`; a dirty room is refused |
| Assign a cleaner | Only to an open task, only someone on the team, tap again to clear |
| Guest request | Applied only when the model is confident and every item validates; otherwise `needs_review` |

Some smaller decisions that keep the board honest:

- Checking out cancels that guest's open request tasks and drops their guest
  notes when the next guest arrives. The request records stay in the audit log.
- A duplicate checkout returns `409` with a sentence, not a second task.
- Completing the same task twice is a no-op, so a double tap is safe.
- Rooms with a guest arriving today sort first inside their group, including a
  dirty room with an arrival today — that is exactly the room staff must see.

## Data model

Three records and an audit log, all in one JSON file (`server/data/db.json`):

```
rooms     id=number, floor, type, status, guest{name,arrival,departure,party,checkedOutAt},
          notes[], noServiceOn, expectedArrival, lastEventAt
tasks     id, roomId, kind(cleaning|request), title, status(open|done|cancelled),
          assignee, priority, source, createdAt, completedAt
requests  id, roomId, text, status(pending|applied|needs_review|dismissed),
          parsed[], confidence, reason, model, createdAt
events    event_id, type, room, occurred_at, received_at, status(applied|duplicate|stale)
```

Writes are synchronous and atomic (write a temp file, then rename), which is
enough for one process and ten rooms. `server/store.js` is the only file that
knows about storage, so moving to SQLite or Postgres is a one-file change.

## API

Everything the board needs comes from one read, because the whole board is
about 12 KB and always consistent:

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/board` | Rooms with open tasks, notes, staff, counts and the review queue |
| `GET` | `/api/health` | Liveness, room count, whether the AI is configured |
| `POST` | `/api/rooms/:id/checkout` | Guest leaves → `dirty` + departure clean |
| `POST` | `/api/rooms/:id/clean` | Room is clean → `ready` |
| `POST` | `/api/rooms/:id/checkin` | `{ name, nights }` → `occupied` |
| `POST` | `/api/rooms/:id/requests` | `{ text }` → parsed tasks/notes, or review |
| `POST` | `/api/requests/:id/resolve` | `{ action: task\|note\|dismiss, text }` |
| `PATCH` | `/api/tasks/:id` | `{ assignee }` |
| `POST` | `/api/tasks/:id/complete` | Finish a task |
| `POST` | `/api/events` | Booking updates (one object or an array) |

Errors always come back as
`{ "error": { "code", "message", "field" } }` with a message written for a person:

```json
{ "error": { "code": "invalid_input", "field": "assignee",
             "message": "\"Darth Vader\" isn't on the housekeeping team. Pick someone from the list." } }
```

### Messy booking updates

```bash
# events.jsonl is the sample from the brief
curl -X POST http://localhost:3000/api/events \
  -H 'Content-Type: application/json' \
  --data "[$(paste -sd, events.jsonl)]"
```

The whole batch is validated before anything changes, then applied in
`occurred_at` order and deduplicated by `event_id`. An event that has been
overtaken by a newer one is recorded as `stale` and does not touch the room. The
response reports each event in the order you sent it:

```json
{ "received": 4, "events": [
  { "event_id": "e1", "status": "applied" },
  { "event_id": "e1", "status": "duplicate" },
  { "event_id": "e2", "status": "applied" },
  { "event_id": "e3", "status": "stale" }
] }
```

After those four: **101 is dirty with exactly one cleaning task**, **102 is
occupied** (its checkout happened before its check-in, so it is ignored).

## The AI feature

`POST /api/rooms/:id/requests` sends the message plus a little room context to an
OpenAI-compatible endpoint (Groq by default, `openai/gpt-oss-120b`). The
model must answer with:

```json
{
  "confidence": "high",
  "reason": "",
  "items": [
    { "type": "task", "title": "Bring 2 extra towels", "priority": "normal" },
    { "type": "note", "text": "Guest is travelling with a baby." }
  ],
  "skip_cleaning": true
}
```

What protects the board from a bad answer:

1. **The guest's words are saved before the model is called**, so a timeout,
   crash or bad key can never lose a request.
2. Only `type: task|note` survive, at most four items, each trimmed and capped.
   Unknown shapes are dropped. Nothing is applied when the result is empty.
3. `confidence: "low"` (or an empty answer, a timeout, a 401, a busy budget) sends
   the request to **review** with the reason shown to staff.
4. Pending requests left by a restart are moved to review on boot.
5. The model never changes room status. It can only add tasks, add notes and set
   "no service today".

Staff then use the review queue to add a task, keep a note, or dismiss it —
nothing is silently lost and nothing is made up.

## Interface

- Phones first: one column, sticky status filter, bottom sheet. Three columns on
  desktop, where the same sheet becomes a side panel.
- Loading skeletons, per-group empty states, an inline error with retry, a stale
  banner when a refresh fails, and toasts for the result of every action.
- Colour is never the only signal: every room has a text status in its label and
  a visible badge in the sheet.
- Escape closes the top sheet, focus is trapped and restored, body scroll locks,
  and `prefers-reduced-motion` is respected.
- The board refreshes itself every 45 seconds and when the tab becomes visible,
  so two staff phones stay in step without a refresh button.

## Tests

`npm test` runs 25 tests with `node:test`:

- the state machine (checkout, clean, check-in, request tasks, double taps)
- assignment rules and validation messages
- the AI gate: high confidence applies, low confidence and empty answers do not
- the review queue: task, note, dismiss, already handled
- the sample booking updates, including reverse order and a whole-batch rejection
- HTTP: shapes, status codes, error payloads, event idempotency

## Deployment

Deployed on Render's free tier as a single Node web service that serves the
React build and the API, so the link is one URL with no setup:

**https://housekeeping-board-yarw.onrender.com**

`render.yaml` describes the same service (build `npm install --include=dev &&
npm run build`, start `npm start`, `NODE_VERSION` 22.11.0, health check
`/api/health`) for a Blueprint deploy. The live service auto-deploys on every
push to `main`.

Free-tier caveats, stated plainly: the service sleeps after 15 minutes and takes
~30-50 seconds to wake (the client shows "a cold server can take a few seconds"
instead of a blank screen), and the disk is ephemeral, so a restart or redeploy
reseeds the ten rooms. A real deployment would use Postgres and a paid instance.

Any Node host works: `npm install && npm run build && npm start`.

## Layout

```
client/            React app (Vite)
  src/components/  Board, RoomSheet, ReviewSheet, Sheet, Toast, Icons
  src/api.js       fetch wrapper with readable errors
server/
  domain.js        every rule above, pure functions over plain state
  routes.js        thin HTTP layer
  ai.js            Groq/OpenAI call, strict parsing, timeouts
  store.js         atomic JSON persistence
  seed.js          the ten rooms
tests/             domain + HTTP tests
```

## Trade-offs

- **Node, not Python.** The brief prefers Python for the back end. I chose the
  stack I can defend line by line in the interview; `domain.js` is the only file
  a Python port would need to mirror, and the tests describe the contract.
- **A JSON file, not Postgres.** Ten rooms, one process, atomic writes. The
  repository boundary means switching later is contained. The cost is no
  multi-instance safety and a reseed on redeploy.
- **No auth.** The brief asks for a link anyone can use with no setup. Real
  staff sessions, roles and an audit of who changed what would come next.
- **Polling, not sockets.** 45 seconds is invisible for housekeeping and removes
  a whole class of connection-state bugs. Sockets would be nicer with more staff.
- **No undo for checkout.** A single confirm step instead, because an accidental
  checkout would create a phantom clean.
