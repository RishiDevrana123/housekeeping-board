# Demo video — 5 minute shot list

Record at 1440px wide for the desktop beats, then a second take at 390px (Chrome
device toolbar) for the phone beats. Keep the cursor visible and slow.

| Time | What happens | What to say |
| --- | --- | --- |
| 0:00–0:20 | Open the live link. Board with three groups. | "A housekeeping board for a ten-room hotel. Three statuses, one screen, built for a phone." |
| 0:20–0:50 | Hover the tabs, click Dirty, All. Point at 204 (Dirty + Arriving today). | "Rooms with an arrival today sort first. 204 is dirty and someone arrives today — that's the room that matters right now." |
| 0:50–1:20 | Switch to the 390px phone view. Scroll. | "On a phone, the same board becomes one column with a sticky filter and a bottom sheet." |
| 1:20–2:00 | Open 104. Check out guest → confirm. Sheet flips to Dirty with a clean and a cleaner picker. | "One tap to check out, one to confirm. The room is dirty and exactly one departure clean exists. Assign Maria." |
| 2:00–2:30 | Mark 104 cleaned. Card moves to Ready. Toast. | "Mark cleaned → task done → room ready. Same result from ticking the task. A stale second checkout is refused, not duplicated." |
| 2:30–3:00 | Check in a guest on 104 (name + 2 nights). | "A dirty room refuses check-in; a ready room takes one. Every failure explains itself." |
| 3:00–3:40 | 202 → guest request "Can I have extra towels, and please skip cleaning today." → Sort with AI. Show two items + no-service flag. | "The model returns tasks and notes against a strict shape. The guest's words are saved before the call, and the model can never change a room status." |
| 3:40–4:10 | 201 → "Something is wrong with the thing." → Sort with AI. It lands in Review. Open Review, edit to "Check the bathroom light", Add task. | "When it isn't sure, it goes to a person. Nothing is guessed and nothing disappears. Staff decide what it means." |
| 4:10–4:40 | Terminal: `npm test`. Then POST events.jsonl, show 101/102. | "Twenty-five tests. The messy updates: duplicates ignored, out-of-order discarded, 101 dirty with one task, 102 occupied because its checkout happened before its check-in." |
| 4:40–5:00 | Back to the board. | "What I'd do next: Postgres and staff roles, push instead of polling, and an undo for checkout." |

## Terminal commands for the demo

```bash
npm test

curl -X POST http://localhost:3000/api/events \
  -H "Content-Type: application/json" \
  --data "[$(paste -sd, events.jsonl)]"

curl http://localhost:3000/api/health
```

Windows PowerShell equivalent for the events body:

```powershell
$body = "[" + ((Get-Content events.jsonl) -join ",") + "]"
Invoke-RestMethod -Method Post -Uri http://localhost:3000/api/events `
  -ContentType "application/json" -Body $body
```
