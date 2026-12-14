import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { formatStay, formatTime, initials, nightsLabel, plural } from '../util.js';
import { CheckIcon, CloseIcon, SparkIcon } from './Icons.jsx';
import { Sheet } from './Sheet.jsx';
import { StatusPill } from './StatusPill.jsx';

function stayText(room) {
  const guest = room.guest;
  if (!guest) return '';
  const bits = [];
  if (guest.party) bits.push(plural(guest.party, 'guest', 'guests'));
  const stay = formatStay(guest.arrival, guest.departure);
  if (stay) bits.push(stay);
  if (guest.checkedOutAt) bits.push(`checked out ${formatTime(guest.checkedOutAt)}`);
  else if (room.nights) bits.push(nightsLabel(room.nights));
  return bits.join(' · ');
}

function sourceLabel(source) {
  return source === 'guest_request' ? 'Guest request' : 'Front desk';
}

function RequestResult({ result, onOpenReview }) {
  if (result.needsReview) {
    return (
      <div className="result is-review" role="status">
        <p className="result-title">Sent for review</p>
        <p className="result-text">{result.aiError?.message || result.request.reason}</p>
        <button type="button" className="link-btn" onClick={onOpenReview}>
          Open the review queue
        </button>
      </div>
    );
  }

  return (
    <div className="result is-ok" role="status">
      <p className="result-title">Added to the board</p>
      <ul className="result-list">
        {result.tasks.map((task) => (
          <li key={task.id}>
            <CheckIcon />
            <span>{task.title}</span>
          </li>
        ))}
        {result.notes.map((note) => (
          <li key={note.id} className="is-note">
            <span>{note.text}</span>
          </li>
        ))}
      </ul>
      {result.room?.noServiceToday && (
        <p className="result-text">No housekeeping in this room today.</p>
      )}
    </div>
  );
}

export function RoomSheet({ room, staff, onClose, onChanged, notify, onOpenReview }) {
  const [busy, setBusy] = useState(null);
  const [problem, setProblem] = useState(null);
  const [confirming, setConfirming] = useState(false);
  const [requestText, setRequestText] = useState('');
  const [result, setResult] = useState(null);
  const [checkinOpen, setCheckinOpen] = useState(false);
  const [guestName, setGuestName] = useState('');
  const [nights, setNights] = useState(2);

  useEffect(() => {
    setBusy(null);
    setProblem(null);
    setConfirming(false);
    setRequestText('');
    setResult(null);
    setCheckinOpen(false);
    setGuestName('');
  }, [room.id]);

  const cleaning = room.openTasks.find((task) => task.kind === 'cleaning');
  const requests = room.openTasks.filter((task) => task.kind !== 'cleaning');

  async function run(key, work) {
    setBusy(key);
    setProblem(null);
    try {
      await work();
    } catch (err) {
      setProblem(err.message);
    } finally {
      setBusy(null);
    }
  }

  const doCheckout = () =>
    run('checkout', async () => {
      await api.checkout(room.id);
      await onChanged();
      setConfirming(false);
      notify(`Room ${room.number} checked out. A departure clean is waiting.`);
    });

  const doClean = () =>
    run('clean', async () => {
      await api.clean(room.id);
      await onChanged();
      setResult(null);
      notify(`Room ${room.number} is ready.`);
    });

  const assign = (name) => {
    if (!cleaning) return undefined;
    const next = cleaning.assignee === name ? null : name;
    return run('assign', async () => {
      await api.assign(cleaning.id, next);
      await onChanged();
    });
  };

  const complete = (task) =>
    run(`task:${task.id}`, async () => {
      const res = await api.complete(task.id);
      await onChanged();
      notify(res.room.status === 'ready' ? `Room ${room.number} is ready.` : 'Task completed.');
    });

  const submitCheckin = (event) => {
    event.preventDefault();
    const name = guestName.trim();
    if (name.length < 2) {
      setProblem("Enter the guest's name.");
      return undefined;
    }
    return run('checkin', async () => {
      await api.checkin(room.id, { name, nights });
      await onChanged();
      setCheckinOpen(false);
      setGuestName('');
      notify(`Room ${room.number} is now occupied.`);
    });
  };

  const submitRequest = (event) => {
    event.preventDefault();
    const text = requestText.trim();
    if (text.length < 3) return undefined;
    return run('request', async () => {
      const res = await api.guestRequest(room.id, text);
      setRequestText('');
      setResult(res);
      await onChanged();
      if (!res.needsReview) {
        const count = res.tasks.length + res.notes.length;
        notify(count > 0 ? 'Guest request added.' : 'Guest request saved.');
      }
    });
  };

  return (
    <Sheet labelledBy="room-sheet-title" onClose={onClose}>
      <div className="sheet-head">
        <div>
          <p className="eyebrow">
            Floor {room.floor} · {room.type}
          </p>
          <h2 id="room-sheet-title">Room {room.number}</h2>
        </div>
        <div className="sheet-head-side">
          <StatusPill status={room.status} />
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <CloseIcon />
          </button>
        </div>
      </div>

      <div className="sheet-body">
        <div className={`guest-card${room.guest ? '' : ' is-empty'}`}>
          <span className={`avatar avatar-lg${room.guest ? '' : ' is-empty'}`} aria-hidden="true">
            {room.guest ? initials(room.guest.name) : '—'}
          </span>
          <div className="guest-text">
            <p className="guest-name">{room.guest ? room.guest.name : 'No guest'}</p>
            <p className="muted">
              {room.guest ? stayText(room) : 'Ready for the next arrival'}
            </p>
          </div>
        </div>

        {problem && (
          <p className="inline-problem" role="alert">
            {problem}
          </p>
        )}

        {room.status === 'occupied' && (
          <section className="action-block">
            {confirming ? (
              <>
                <p className="confirm-text">
                  Check out {room.guest?.name || 'this guest'}? The room becomes dirty and a
                  departure clean is created.
                </p>
                <div className="row">
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={doCheckout}
                    disabled={busy === 'checkout'}
                  >
                    {busy === 'checkout' ? 'Checking out…' : 'Yes, check out'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    onClick={() => setConfirming(false)}
                    disabled={busy === 'checkout'}
                  >
                    Cancel
                  </button>
                </div>
              </>
            ) : (
              <>
                <button
                  type="button"
                  className="btn btn-primary btn-block"
                  onClick={() => setConfirming(true)}
                  data-autofocus
                >
                  Check out guest
                </button>
                <p className="hint">Creates a departure clean for the team.</p>
              </>
            )}
          </section>
        )}

        {room.status === 'dirty' && (
          <section className="action-block">
            <button
              type="button"
              className="btn btn-primary btn-block"
              onClick={doClean}
              disabled={busy === 'clean'}
              data-autofocus
            >
              {busy === 'clean' ? 'Marking cleaned…' : 'Mark cleaned'}
            </button>
            <p className="hint">Moves this room to Ready.</p>

            {cleaning && (
              <div className="assign-block">
                <p className="label">Cleaning task · {cleaning.title}</p>
                <div className="chips" role="group" aria-label="Assign a cleaner">
                  {staff.map((person) => {
                    const selected = cleaning.assignee === person.name;
                    return (
                      <button
                        key={person.id}
                        type="button"
                        className={`chip-choice${selected ? ' is-on' : ''}`}
                        onClick={() => assign(person.name)}
                        aria-pressed={selected}
                        disabled={busy === 'assign'}
                        title={selected ? `${person.name} — tap to unassign` : `Assign ${person.name}`}
                      >
                        <span className="avatar avatar-xs" aria-hidden="true">
                          {person.initials}
                        </span>
                        {person.name.split(' ')[0]}
                      </button>
                    );
                  })}
                </div>
                <p className="hint">
                  {cleaning.assignee
                    ? `${cleaning.assignee} is on this room. Tap the name again to clear it.`
                    : 'Nobody assigned yet.'}
                </p>
              </div>
            )}
          </section>
        )}

        {room.status === 'ready' && (
          <section className="action-block">
            {checkinOpen ? (
              <form className="checkin-form" onSubmit={submitCheckin}>
                <label className="field">
                  <span>Guest name</span>
                  <input
                    type="text"
                    value={guestName}
                    onChange={(event) => setGuestName(event.target.value)}
                    placeholder="Full name"
                    autoComplete="off"
                    maxLength={80}
                    data-autofocus
                  />
                </label>
                <label className="field">
                  <span>Nights</span>
                  <select value={nights} onChange={(event) => setNights(Number(event.target.value))}>
                    {[1, 2, 3, 4, 5, 6, 7].map((value) => (
                      <option key={value} value={value}>
                        {nightsLabel(value)}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="row">
                  <button type="submit" className="btn btn-primary" disabled={busy === 'checkin'}>
                    {busy === 'checkin' ? 'Checking in…' : 'Check in'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    onClick={() => setCheckinOpen(false)}
                    disabled={busy === 'checkin'}
                  >
                    Cancel
                  </button>
                </div>
              </form>
            ) : (
              <button
                type="button"
                className="btn btn-secondary btn-block"
                onClick={() => setCheckinOpen(true)}
                data-autofocus
              >
                Check in a guest
              </button>
            )}
          </section>
        )}

        {requests.length > 0 && (
          <section className="section">
            <h3 className="section-title">Open requests</h3>
            <ul className="task-list">
              {requests.map((task) => (
                <li key={task.id} className="task-row">
                  <button
                    type="button"
                    className="task-check"
                    aria-label={`Mark done: ${task.title}`}
                    onClick={() => complete(task)}
                    disabled={busy === `task:${task.id}`}
                  >
                    <CheckIcon />
                  </button>
                  <div className="task-row-text">
                    <p>{task.title}</p>
                    <p className="muted tiny">
                      {task.assignee || 'Unassigned'}
                      {task.priority === 'high' ? ' · Priority' : ''}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section className="section">
          <h3 className="section-title">Guest request</h3>
          <form className="composer" onSubmit={submitRequest}>
            <textarea
              value={requestText}
              onChange={(event) => setRequestText(event.target.value)}
              rows={3}
              maxLength={600}
              placeholder="e.g. “Can I have extra towels, and please skip cleaning today.”"
              aria-label="Guest request"
            />
            <div className="composer-foot">
              <span className="muted tiny">{requestText.length}/600</span>
              <button
                type="submit"
                className="btn btn-ai"
                disabled={requestText.trim().length < 3 || busy === 'request'}
              >
                <SparkIcon />
                {busy === 'request' ? 'Reading…' : 'Sort with AI'}
              </button>
            </div>
          </form>
          {result && <RequestResult result={result} onOpenReview={onOpenReview} />}
          <p className="hint">Unclear requests go to a person. Nothing is guessed.</p>
        </section>

        {room.notes.length > 0 && (
          <section className="section">
            <h3 className="section-title">Notes</h3>
            <ul className="notes">
              {room.notes.map((note) => (
                <li key={note.id}>
                  <p>{note.text}</p>
                  <p className="muted tiny">
                    {sourceLabel(note.source)} · {formatTime(note.at)}
                  </p>
                </li>
              ))}
            </ul>
          </section>
        )}

        <p className="sheet-footnote">Last change {formatTime(room.updatedAt)}</p>
      </div>
    </Sheet>
  );
}
