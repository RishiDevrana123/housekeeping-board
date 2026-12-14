import { useState } from 'react';
import { api } from '../api.js';
import { timeAgo } from '../util.js';
import { CloseIcon, InboxIcon } from './Icons.jsx';
import { Sheet } from './Sheet.jsx';

function ReviewItem({ item, roomNumber, onChanged, notify }) {
  const [text, setText] = useState(item.text);
  const [busy, setBusy] = useState(null);
  const [problem, setProblem] = useState(null);

  async function resolve(action) {
    setBusy(action);
    setProblem(null);
    try {
      const value = text.trim();
      await api.resolveRequest(item.id, {
        action,
        text: value ? (action === 'task' ? value.slice(0, 120) : value) : undefined,
      });
      await onChanged();
      notify(
        action === 'dismiss'
          ? 'Request dismissed.'
          : action === 'task'
            ? 'Task added to the board.'
            : 'Note saved.',
      );
    } catch (err) {
      setProblem(err.message);
    } finally {
      setBusy(null);
    }
  }

  return (
    <li className="review-item">
      <div className="review-meta">
        <span className="room-tag">Room {roomNumber}</span>
        <span className="muted tiny">{timeAgo(item.createdAt)}</span>
      </div>
      <blockquote>{item.text}</blockquote>
      {item.reason && <p className="review-reason">{item.reason}</p>}

      <label className="field">
        <span className="sr-only">What to add for room {roomNumber}</span>
        <input
          type="text"
          value={text}
          maxLength={600}
          onChange={(event) => setText(event.target.value)}
          placeholder="Write the task or note"
        />
      </label>

      {problem && (
        <p className="inline-problem" role="alert">
          {problem}
        </p>
      )}

      <div className="review-actions">
        <button
          type="button"
          className="btn btn-primary btn-sm"
          onClick={() => resolve('task')}
          disabled={Boolean(busy)}
        >
          {busy === 'task' ? 'Adding…' : 'Add task'}
        </button>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => resolve('note')}
          disabled={Boolean(busy)}
        >
          {busy === 'note' ? 'Saving…' : 'Save as note'}
        </button>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={() => resolve('dismiss')}
          disabled={Boolean(busy)}
        >
          Dismiss
        </button>
      </div>
    </li>
  );
}

export function ReviewSheet({ items, rooms, onClose, onChanged, notify }) {
  return (
    <Sheet labelledBy="review-title" onClose={onClose}>
      <div className="sheet-head">
        <div>
          <p className="eyebrow">Needs a person</p>
          <h2 id="review-title">
            Review{items.length > 0 ? <span className="heading-count">{items.length}</span> : null}
          </h2>
        </div>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
          <CloseIcon />
        </button>
      </div>

      <div className="sheet-body">
        <p className="lede">
          These messages weren&rsquo;t turned into tasks automatically. Nothing is added until you
          decide what it means.
        </p>

        {items.length === 0 ? (
          <div className="review-empty">
            <InboxIcon />
            <p className="guest-name">Nothing to review</p>
            <p className="muted">Every guest request was handled.</p>
          </div>
        ) : (
          <ul className="review-list">
            {items.map((item) => (
              <ReviewItem
                key={item.id}
                item={item}
                roomNumber={rooms.find((room) => room.id === item.roomId)?.number ?? item.roomId}
                onChanged={onChanged}
                notify={notify}
              />
            ))}
          </ul>
        )}

        <p className="sheet-footnote">
          The AI never edits the board on its own when it isn&rsquo;t sure.
        </p>
      </div>
    </Sheet>
  );
}
