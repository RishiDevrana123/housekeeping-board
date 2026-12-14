# Submission note

**Live board:** https://housekeeping-board-yarw.onrender.com

## What I built

A housekeeping board for a ten-room hotel. Rooms are grouped by `occupied`,
`dirty` and `ready`; tapping one opens the room, where the two main actions are
always right there: check the guest out / mark it cleaned / check a guest in,
plus assigning a cleaner and adding a guest request.

The back end is Node + Express with a small, explicit rule set in one file
(`server/domain.js`): checkout makes a room dirty and creates exactly one
departure clean, completing that clean makes the room ready, and finishing a
guest-request task deliberately does not. The UI never decides those rules; it
calls the API and shows what came back.

## Decisions I'd defend

- **Node instead of Python.** The brief prefers Python for the back end, and
  that is a fair preference, but I chose the stack I can explain line by line
  under questioning. The domain is a handful of pure functions and the HTTP
  layer is thin, so a Python port is a contained job; the tests read as the spec.
- **One JSON file instead of a database.** Ten rooms, one process, atomic writes.
  `server/store.js` is the only file that touches storage, so swapping in
  Postgres is contained. The honest cost: a redeploy reseeds the rooms and the
  process can only run once.
- **A review queue, not a fallback message.** The guest's words are saved before
  the model is called. If the model is unsure, slow, unconfigured or returns
  something that doesn't validate, the request becomes a visible item for staff
  with the reason attached. The AI can only add tasks and notes — it can never
  change a room's status.
- **Priority is a sort, not a section.** Rooms with an arrival today come first
  inside their group. A dirty room with an arrival today is exactly the room
  staff need to see, so it is pushed to the top of Dirty rather than buried in
  Ready.
- **Restraint on the interface.** No drag and drop, no charts, no dashboard
  decoration. One screen, three groups, one sheet, large tap targets, and colour
  always backed by a word. The main action for a room is always the darkest
  button in the sheet.

## What I'd do next

1. Real persistence (Postgres) and staff accounts with roles: front desk can
   check out, housekeeping can only clean.
2. Push updates instead of the 45-second poll, and a small "assigned to you"
   filter for cleaners.
3. An undo window after checkout, and a proper audit of who changed what.
4. Signed booking webhooks, per-IP rate limits, and a per-room AI budget.
5. A browser test over the full loop (checkout → clean → ready → check-in) so
   the UI contract is covered too.

## Known trade-offs

- No auth, by design: the brief asks for a link anyone can use without setup.
- Free hosting sleeps, so the first load after idle takes ~30–50 seconds; the
  board shows a waking message and a skeleton instead of a blank screen.
- The AI is English-only and treats "skip cleaning" as a today-only flag.
- Booking updates are trusted as-is because there is no PMS to sign them yet.

## How I used AI tools

I used an AI pair-programmer for scaffolding, CSS iteration and drafting the
tests, then read and changed the result. The domain rules, the review-queue
behaviour and the error messages were the parts I iterated on most, because
those are the parts that decide whether staff can trust the board. I can explain
or change any file in the repo.
