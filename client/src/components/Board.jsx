import { TaskIcon } from './Icons.jsx';
import { firstName, formatTime, initials } from '../util.js';

const GROUP_META = {
  occupied: { label: 'Occupied', empty: 'No guests in house.' },
  dirty: { label: 'Dirty', empty: 'Nothing waiting. Nice work.' },
  ready: { label: 'Ready', empty: 'No clean rooms free right now.' },
};

function Assignee({ name }) {
  if (!name) return <span className="assignee is-empty">Unassigned</span>;
  return (
    <span className="assignee">
      <span className="avatar avatar-xs" aria-hidden="true">
        {initials(name)}
      </span>
      {firstName(name)}
    </span>
  );
}

function guestLine(room) {
  if (room.status === 'ready') return 'Vacant';
  if (room.guest?.checkedOutAt) {
    return `${room.guest.name} · checked out ${formatTime(room.guest.checkedOutAt)}`;
  }
  if (room.guest) return room.guest.name;
  return 'No guest';
}

function taskLine(room) {
  const cleaning = room.openTasks.find((t) => t.kind === 'cleaning');
  const primary = cleaning ?? room.openTasks[0];
  if (!primary) {
    return (
      <span className="room-task is-quiet">
        {room.status === 'ready'
          ? 'Ready for arrival'
          : room.status === 'dirty'
            ? 'No cleaning task'
            : 'No open requests'}
      </span>
    );
  }
  const extra = room.openTasks.length - 1;
  return (
    <>
      <span className="task-icon" aria-hidden="true">
        <TaskIcon kind={primary.kind} />
      </span>
      <span className="room-task-title">
        {primary.title}
        {extra > 0 && <span className="room-task-extra"> +{extra}</span>}
      </span>
      <Assignee name={primary.assignee} />
    </>
  );
}

function RoomCard({ room, onOpen }) {
  const flags = [];
  if (room.arrivingToday) flags.push('arriving today');
  if (room.noServiceToday) flags.push('no service today');
  if (room.openTasks.some((t) => t.priority === 'high')) flags.push('priority task');

  const label = `Room ${room.number}, ${room.status}${flags.length ? `, ${flags.join(', ')}` : ''}. ${
    room.guest && !room.guest.checkedOutAt ? `${room.guest.name}. ` : ''
  }${room.openTasks.length} open task${room.openTasks.length === 1 ? '' : 's'}. Show details.`;

  // An occupied room with nothing to do needs no footer. Quiet is the point.
  const showTasks = room.openTasks.length > 0 || room.status !== 'occupied';

  return (
    <button type="button" className={`room-card is-${room.status}`} onClick={onOpen} aria-label={label}>
      <span className="room-card-top">
        <span className="room-number">
          <span className={`dot dot-${room.status}`} aria-hidden="true" />
          {room.number}
        </span>
        <span className="room-flags">
          {room.arrivingToday && <span className="chip chip-arrival">Arriving today</span>}
          {room.noServiceToday && <span className="chip">No service</span>}
          {room.openTasks.some((t) => t.priority === 'high') && (
            <span className="chip chip-priority">Priority</span>
          )}
        </span>
      </span>
      <span className="room-type">{room.type}</span>
      <span className="room-guest">{guestLine(room)}</span>
      {showTasks && <span className="room-task">{taskLine(room)}</span>}
    </button>
  );
}

function Group({ status, rooms, onOpenRoom }) {
  const meta = GROUP_META[status];
  return (
    <section className="group" aria-labelledby={`group-${status}`}>
      <div className="group-head">
        <span className={`dot dot-${status}`} aria-hidden="true" />
        <h2 id={`group-${status}`}>{meta.label}</h2>
        <span className="group-count">{rooms.length}</span>
      </div>
      {rooms.length === 0 ? (
        <p className="group-empty">{meta.empty}</p>
      ) : (
        <div className="cards">
          {rooms.map((room) => (
            <RoomCard key={room.id} room={room} onOpen={() => onOpenRoom(room.id)} />
          ))}
        </div>
      )}
    </section>
  );
}

export function Board({ grouped, visibleStatuses, onOpenRoom }) {
  return (
    <main className="board">
      {visibleStatuses.map((status) => (
        <Group key={status} status={status} rooms={grouped[status]} onOpenRoom={onOpenRoom} />
      ))}
    </main>
  );
}
