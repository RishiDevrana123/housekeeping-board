import { randomUUID } from 'node:crypto';
import { addDays, isoDate, nightsBetween } from './dates.js';
import { conflict, invalid, notFound } from './errors.js';

export const OCCUPIED = 'occupied';
export const DIRTY = 'dirty';
export const READY = 'ready';
export const ROOM_STATUSES = [OCCUPIED, DIRTY, READY];

export const CLEANING = 'cleaning';
export const REQUEST = 'request';

export const TASK_STATUSES = {
  OPEN: 'open',
  DONE: 'done',
  CANCELLED: 'cancelled',
};

const newId = (prefix) => `${prefix}_${randomUUID().slice(0, 8)}`;

export function findRoom(state, roomId) {
  const room = state.rooms.find((r) => r.id === String(roomId) || r.number === String(roomId));
  if (!room) throw notFound(`Room ${roomId} doesn't exist.`, 'room_not_found');
  return room;
}

function findTask(state, taskId) {
  const task = state.tasks.find((t) => t.id === taskId);
  if (!task) throw notFound('That task has already been removed or never existed.', 'task_not_found');
  return task;
}

function findRequest(state, requestId) {
  const request = state.requests.find((r) => r.id === requestId);
  if (!request) throw notFound('That request was not found.', 'request_not_found');
  return request;
}

export function addTask(state, room, { kind, title, assignee = null, priority = 'normal', source, at, status = 'open', requestId = null }) {
  const task = {
    id: newId('t'),
    roomId: room.id,
    kind,
    title,
    status,
    assignee,
    priority,
    source,
    requestId,
    createdAt: at.toISOString(),
    completedAt: status === TASK_STATUSES.DONE ? at.toISOString() : null,
  };
  state.tasks.push(task);
  return task;
}

export function addNote(state, room, noteText, source, at) {
  const note = {
    id: newId('n'),
    text: noteText,
    at: at.toISOString(),
    source,
  };
  room.notes.unshift(note);
  if (room.notes.length > 40) room.notes.length = 40;
  return note;
}

function openCleaningTask(state, room) {
  return state.tasks.find(
    (t) => t.roomId === room.id && t.kind === CLEANING && t.status === TASK_STATUSES.OPEN,
  );
}

function ensureCleaningTask(state, room, at, { source }) {
  const existing = openCleaningTask(state, room);
  if (existing) return existing;
  return addTask(state, room, {
    kind: CLEANING,
    title: 'Departure clean',
    source,
    at,
  });
}

function cancelOpenCleaningTasks(state, room, at) {
  let cancelled = 0;
  for (const task of state.tasks) {
    if (task.roomId === room.id && task.kind === CLEANING && task.status === TASK_STATUSES.OPEN) {
      task.status = TASK_STATUSES.CANCELLED;
      task.cancelledAt = at.toISOString();
      cancelled += 1;
    }
  }
  return cancelled;
}

/** Requests belong to the guest who made them. When that guest leaves, so do they. */
function cancelOpenGuestRequests(state, room, at) {
  for (const task of state.tasks) {
    if (task.roomId === room.id && task.kind === REQUEST && task.status === TASK_STATUSES.OPEN) {
      task.status = TASK_STATUSES.CANCELLED;
      task.cancelledAt = at.toISOString();
    }
  }
}

/* ------------------------------------------------------------------ reads */

export function projectRoom(state, room, today) {
  const openTasks = state.tasks
    .filter((t) => t.roomId === room.id && t.status === TASK_STATUSES.OPEN)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));

  return {
    id: room.id,
    number: room.number,
    floor: room.floor,
    type: room.type,
    status: room.status,
    guest: room.guest,
    notes: room.notes.slice(0, 8),
    openTasks,
    noServiceOn: room.noServiceOn,
    noServiceToday: room.noServiceOn === today,
    expectedArrival: room.expectedArrival ?? null,
    // "Arriving today" means a guest is still expected, not one who already checked in.
    arrivingToday: room.expectedArrival === today,
    departingToday: room.guest?.departure === today,
    nights: room.guest ? nightsBetween(room.guest.arrival, room.guest.departure) : null,
    updatedAt: room.updatedAt,
  };
}

export function buildBoard(state, at = new Date()) {
  const today = isoDate(at);
  const rooms = state.rooms
    .slice()
    .sort((a, b) => a.number.localeCompare(b.number, 'en', { numeric: true }))
    .map((room) => projectRoom(state, room, today));

  const summary = { occupied: 0, dirty: 0, ready: 0 };
  for (const room of rooms) summary[room.status] += 1;

  const review = state.requests
    .filter((r) => r.status === 'needs_review')
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((r) => ({
      id: r.id,
      roomId: r.roomId,
      text: r.text,
      reason: r.reason,
      createdAt: r.createdAt,
    }));

  return {
    generatedAt: at.toISOString(),
    today,
    rooms,
    staff: state.staff,
    summary,
    review,
  };
}

/* ------------------------------------------------------------- room moves */

export function checkoutRoom(state, roomId, at = new Date()) {
  const room = findRoom(state, roomId);
  if (room.status !== OCCUPIED) {
    throw conflict(
      room.status === DIRTY
        ? `Room ${room.number} has already been checked out. It's waiting to be cleaned.`
        : `Room ${room.number} is ready, so there's no guest to check out.`,
      'not_occupied',
    );
  }

  const stamp = at.toISOString();
  room.status = DIRTY;
  room.noServiceOn = null;
  if (room.guest && !room.guest.checkedOutAt) room.guest.checkedOutAt = stamp;
  room.updatedAt = stamp;

  cancelOpenGuestRequests(state, room, at);
  const task = ensureCleaningTask(state, room, at, { source: 'checkout' });
  return { room, task, today: isoDate(at) };
}

export function completeTask(state, taskId, at = new Date()) {
  const task = findTask(state, taskId);
  const room = findRoom(state, task.roomId);

  // Retrying a completion is safe and quietly does nothing.
  if (task.status === TASK_STATUSES.DONE) {
    return { task, room, roomFreed: false };
  }
  if (task.status !== TASK_STATUSES.OPEN) {
    throw conflict('That task has already been closed.', 'task_closed');
  }

  const stamp = at.toISOString();
  task.status = TASK_STATUSES.DONE;
  task.completedAt = stamp;

  let roomFreed = false;
  if (task.kind === CLEANING && room.status === DIRTY) {
    // Any sibling cleaning task is now redundant.
    for (const sibling of state.tasks) {
      if (
        sibling.id !== task.id &&
        sibling.roomId === room.id &&
        sibling.kind === CLEANING &&
        sibling.status === TASK_STATUSES.OPEN
      ) {
        sibling.status = TASK_STATUSES.CANCELLED;
        sibling.cancelledAt = stamp;
      }
    }
    room.status = READY;
    room.guest = null;
    room.noServiceOn = null;
    roomFreed = true;
  }

  room.updatedAt = stamp;
  return { task, room, roomFreed };
}

export function cleanRoom(state, roomId, at = new Date()) {
  const room = findRoom(state, roomId);
  if (room.status === READY) {
    throw conflict(`Room ${room.number} is already clean.`, 'already_clean');
  }
  if (room.status === OCCUPIED) {
    throw conflict(
      `Room ${room.number} still has a guest in it. Check the guest out first.`,
      'still_occupied',
    );
  }

  const stamp = at.toISOString();
  const task = openCleaningTask(state, room);
  if (task) {
    task.status = TASK_STATUSES.DONE;
    task.completedAt = stamp;
  } else {
    // No task was open (for example it was skipped). Keep a record of the work.
    addTask(state, room, {
      kind: CLEANING,
      title: 'Room cleaned',
      source: 'manual',
      at,
      status: TASK_STATUSES.DONE,
    });
  }

  room.status = READY;
  room.guest = null;
  room.noServiceOn = null;
  room.updatedAt = stamp;

  return { room, today: isoDate(at) };
}

export function checkInRoom(state, roomId, { name, nights = 2 }, at = new Date()) {
  const room = findRoom(state, roomId);
  if (room.status === OCCUPIED) {
    throw conflict(`Room ${room.number} already has a guest.`, 'already_occupied');
  }
  if (room.status === DIRTY) {
    throw conflict(
      `Room ${room.number} still needs cleaning. Mark it cleaned before checking a guest in.`,
      'needs_cleaning',
    );
  }

  const stamp = at.toISOString();
  const today = isoDate(at);
  room.status = OCCUPIED;
  room.guest = {
    name,
    arrival: today,
    departure: addDays(today, nights),
    party: 1,
    checkedOutAt: null,
  };
  room.expectedArrival = null;
  room.noServiceOn = null;
  room.updatedAt = stamp;
  cancelOpenCleaningTasks(state, room, at);
  // Guest notes belong to the guest who left.
  room.notes = room.notes.filter((note) => note.source !== 'guest_request');

  return { room, today };
}

export function assignTask(state, taskId, assignee, staffNames, at = new Date()) {
  const task = findTask(state, taskId);
  if (task.status !== TASK_STATUSES.OPEN) {
    throw conflict('That task is already finished.', 'task_closed');
  }
  const value = assignee === null || assignee === '' ? null : assignee;
  if (value !== null && !staffNames.includes(value)) {
    throw invalid(
      `"${value}" isn't on the housekeeping team. Pick someone from the list.`,
      'assignee',
    );
  }
  task.assignee = value;
  task.updatedAt = at.toISOString();
  const room = findRoom(state, task.roomId);
  return { task, room };
}

/* ---------------------------------------------------------- guest requests */

export function createRequest(state, roomId, requestText, at = new Date()) {
  const room = findRoom(state, roomId);
  const request = {
    id: newId('r'),
    roomId: room.id,
    text: requestText,
    status: 'pending',
    parsed: null,
    confidence: null,
    reason: null,
    model: null,
    createdAt: at.toISOString(),
    appliedAt: null,
  };
  state.requests.push(request);
  return { request, room };
}

/**
 * Store what the model understood. Nothing is applied unless it is confident
 * and every item survived validation; otherwise staff get to decide.
 */
export function applyInterpretation(state, request, interpretation, { model, at = new Date() } = {}) {
  const room = findRoom(state, request.roomId);
  const stamp = at.toISOString();

  request.parsed = interpretation.items;
  request.confidence = interpretation.confidence;
  request.reason = interpretation.reason || null;
  request.model = model || null;
  request.skipCleaning = Boolean(interpretation.skipCleaning);

  const nothingToDo = interpretation.items.length === 0 && !interpretation.skipCleaning;
  if (interpretation.confidence !== 'high' || nothingToDo) {
    request.status = 'needs_review';
    request.reason =
      interpretation.reason ||
      (nothingToDo ? 'The request was too vague to turn into a task.' : 'The request needs a person to look at it.');
    return { request, tasks: [], notes: [] };
  }

  const tasks = [];
  const notes = [];

  const addFreshNote = (text) => {
    const key = text.trim().toLowerCase();
    if (room.notes.some((note) => note.text.trim().toLowerCase() === key)) return;
    notes.push(addNote(state, room, text, 'guest_request', at));
  };

  for (const item of interpretation.items) {
    if (item.type === 'task') {
      tasks.push(
        addTask(state, room, {
          kind: REQUEST,
          title: item.title,
          priority: item.priority,
          source: 'guest_request',
          requestId: request.id,
          at,
        }),
      );
    } else {
      addFreshNote(item.text);
    }
  }

  if (interpretation.skipCleaning) {
    room.noServiceOn = isoDate(at);
    addFreshNote('Guest asked to skip housekeeping today.');
  }

  room.updatedAt = stamp;
  request.status = 'applied';
  request.appliedAt = stamp;

  return { request, tasks, notes };
}

export function resolveRequest(state, requestId, { action, text: staffText }, at = new Date()) {
  const request = findRequest(state, requestId);
  const room = findRoom(state, request.roomId);
  if (request.status !== 'needs_review') {
    throw conflict('That request has already been handled.', 'request_handled');
  }

  const stamp = at.toISOString();

  if (action === 'dismiss') {
    request.status = 'dismissed';
    request.resolvedAt = stamp;
    request.resolution = 'dismissed';
    return { request, room, task: null, note: null };
  }

  if (action === 'task') {
    const title = staffText || request.text.slice(0, 120);
    const task = addTask(state, room, {
      kind: REQUEST,
      title,
      source: 'guest_request',
      requestId: request.id,
      at,
    });
    request.status = 'applied';
    request.resolvedAt = stamp;
    request.resolution = 'task';
    room.updatedAt = stamp;
    return { request, room, task, note: null };
  }

  const note = addNote(state, room, staffText || request.text, 'guest_request', at);
  request.status = 'applied';
  request.resolvedAt = stamp;
  request.resolution = 'note';
  room.updatedAt = stamp;
  return { request, room, task: null, note };
}

/* -------------------------------------------------------- booking updates */

export function applyBookingEvents(state, rawEvents, at = new Date()) {
  const list = Array.isArray(rawEvents) ? rawEvents : [rawEvents];
  if (list.length === 0) throw invalid('Send at least one event.', 'events');
  if (list.length > 100) throw invalid('Send at most 100 events at a time.', 'events');

  // Validate the whole batch before touching anything.
  const normalized = list.map((raw, index) => {
    const label = `Event ${index + 1}`;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      throw invalid(`${label} must be an object.`, 'events');
    }
    if (typeof raw.event_id !== 'string' || raw.event_id.trim() === '') {
      throw invalid(`${label} needs an event_id.`, 'events');
    }
    if (!['checkin', 'checkout'].includes(raw.type)) {
      throw invalid(`${label} type must be "checkin" or "checkout".`, 'events');
    }
    const room = state.rooms.find((r) => r.id === String(raw.room) || r.number === String(raw.room));
    if (!room) {
      throw invalid(`${label} refers to room ${raw.room}, which doesn't exist.`, 'events');
    }
    if (typeof raw.occurred_at !== 'string' || Number.isNaN(Date.parse(raw.occurred_at))) {
      throw invalid(`${label} needs occurred_at as an ISO date, for example 2027-01-10T10:00:00Z.`, 'events');
    }
    return {
      event_id: raw.event_id.trim().slice(0, 120),
      type: raw.type,
      room: room.id,
      occurred_at: new Date(raw.occurred_at).toISOString(),
      index,
    };
  });

  // Apply in the order things actually happened, whatever order they arrived.
  const ordered = normalized
    .slice()
    .sort((a, b) => a.occurred_at.localeCompare(b.occurred_at) || a.index - b.index);

  // The newest thing we know about each room in this batch. Anything older has
  // been overtaken and must not be applied, even if it arrives later.
  const newestByRoom = new Map();
  for (const event of normalized) {
    const current = newestByRoom.get(event.room);
    const time = Date.parse(event.occurred_at);
    if (!current || time > current) newestByRoom.set(event.room, time);
  }

  const results = [];
  for (const event of ordered) {
    const alreadySeen = state.events.some((e) => e.event_id === event.event_id);
    if (alreadySeen) {
      results.push({ ...event, status: 'duplicate' });
      continue;
    }

    const room = findRoom(state, event.room);
    const time = Date.parse(event.occurred_at);
    const isStale =
      time < (newestByRoom.get(event.room) ?? time) ||
      (room.lastEventAt ? time < Date.parse(room.lastEventAt) : false);

    let status = 'applied';
    if (isStale) {
      status = 'stale';
    } else {
      applyBookingEvent(state, room, event, at);
      room.lastEventAt = event.occurred_at;
    }

    state.events.push({
      event_id: event.event_id,
      type: event.type,
      room: event.room,
      occurred_at: event.occurred_at,
      received_at: at.toISOString(),
      status,
    });
    results.push({ ...event, status });
  }

  // Keep the audit log bounded.
  if (state.events.length > 500) state.events = state.events.slice(-500);

  // Report in the order the caller sent things, not the order we applied them.
  return results.sort((a, b) => a.index - b.index).map(({ index, ...rest }) => rest);
}

function applyBookingEvent(state, room, event, at) {
  const stamp = at.toISOString();

  if (event.type === 'checkout') {
    room.status = DIRTY;
    room.noServiceOn = null;
    if (room.guest && !room.guest.checkedOutAt) room.guest.checkedOutAt = event.occurred_at;
    cancelOpenGuestRequests(state, room, at);
    ensureCleaningTask(state, room, at, { source: 'checkout' });
  } else {
    const arrival = event.occurred_at.slice(0, 10);
    const previous = room.guest;
    room.status = OCCUPIED;
    room.noServiceOn = null;
    room.expectedArrival = null;
    room.notes = room.notes.filter((note) => note.source !== 'guest_request');
    room.guest = {
      name: event.guest_name || previous?.name || 'Guest',
      arrival,
      departure: previous?.departure ?? null,
      party: previous?.party ?? 1,
      checkedOutAt: null,
    };
    // A new guest is in the room: a pending departure clean no longer applies.
    cancelOpenCleaningTasks(state, room, at);
  }

  room.updatedAt = stamp;
}
