import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  applyBookingEvents,
  applyInterpretation,
  assignTask,
  buildBoard,
  checkInRoom,
  checkoutRoom,
  cleanRoom,
  completeTask,
  createRequest,
  resolveRequest,
} from '../server/domain.js';
import { createSeed } from '../server/seed.js';

const at = (iso) => new Date(iso);
const openTasks = (state, roomId) =>
  state.tasks.filter((t) => t.roomId === roomId && t.status === 'open');

function fresh() {
  return createSeed();
}

test('checking a guest out dirties the room and creates exactly one cleaning task', () => {
  const state = fresh();
  const { room, task } = checkoutRoom(state, '101', at('2026-12-13T10:00:00Z'));

  assert.equal(room.status, 'dirty');
  assert.equal(task.kind, 'cleaning');
  assert.equal(task.source, 'checkout');
  assert.equal(openTasks(state, '101').length, 1);
  assert.ok(room.guest.checkedOutAt, 'departure time is recorded');
});

test('checking out twice is refused instead of creating a second task', () => {
  const state = fresh();
  checkoutRoom(state, '101', at('2026-12-13T10:00:00Z'));
  assert.throws(() => checkoutRoom(state, '101', at('2026-12-13T10:01:00Z')), /already been checked out/);
  assert.equal(openTasks(state, '101').length, 1);
});

test('a ready room cannot be checked out', () => {
  const state = fresh();
  assert.throws(() => checkoutRoom(state, '102'), /no guest to check out/);
});

test('completing the cleaning task makes the room ready and vacates it', () => {
  const state = fresh();
  const { task } = checkoutRoom(state, '101');
  const result = completeTask(state, task.id, at('2026-12-13T11:00:00Z'));

  assert.equal(result.roomFreed, true);
  assert.equal(result.room.status, 'ready');
  assert.equal(result.room.guest, null);
  assert.equal(task.status, 'done');
});

test('completing a guest request task leaves room status alone', () => {
  const state = fresh();
  const requestTask = state.tasks.find((t) => t.roomId === '202' && t.kind === 'request');

  const result = completeTask(state, requestTask.id);
  assert.equal(result.roomFreed, false);
  assert.equal(result.room.status, 'occupied');
  assert.equal(requestTask.status, 'done');
});

test('completing the same task twice is harmless', () => {
  const state = fresh();
  const { task } = checkoutRoom(state, '101');
  completeTask(state, task.id);
  assert.doesNotThrow(() => completeTask(state, task.id));
  assert.equal(state.tasks.filter((t) => t.id === task.id).length, 1);
});

test('marking a dirty room cleaned works even when no task was open', () => {
  const state = fresh();
  state.tasks = state.tasks.filter((t) => t.roomId !== '105');

  const { room } = cleanRoom(state, '105');
  assert.equal(room.status, 'ready');
  const record = state.tasks.find((t) => t.roomId === '105' && t.status === 'done');
  assert.ok(record, 'the work is still recorded');
});

test('a dirty room cannot take a new guest until it is cleaned', () => {
  const state = fresh();
  assert.throws(() => checkInRoom(state, '103', { name: 'Test Guest' }), /still needs cleaning/);
  cleanRoom(state, '103');
  const { room } = checkInRoom(state, '103', { name: 'Test Guest', nights: 3 });
  assert.equal(room.status, 'occupied');
  assert.equal(room.guest.name, 'Test Guest');
});

test('assignment only accepts people on the team, and only open tasks', () => {
  const state = fresh();
  const staff = state.staff.map((s) => s.name);
  const task = openTasks(state, '105')[0];

  assert.throws(() => assignTask(state, task.id, 'Nobody', staff), /isn't on the housekeeping team/);
  const { task: updated } = assignTask(state, task.id, 'Luca Bianchi', staff);
  assert.equal(updated.assignee, 'Luca Bianchi');

  completeTask(state, task.id);
  assert.throws(() => assignTask(state, task.id, 'Luca Bianchi', staff), /already finished/);
});

test('a confident request becomes tasks and notes, and skip_cleaning flags the room', () => {
  const state = fresh();
  const { request, room } = createRequest(state, '201', 'Can I have extra towels, and please skip cleaning today.');

  const result = applyInterpretation(
    state,
    request,
    {
      confidence: 'high',
      reason: '',
      items: [
        { type: 'task', title: 'Bring 2 extra towels', priority: 'normal' },
        { type: 'note', text: 'Guest is travelling with a baby.' },
      ],
      skipCleaning: true,
    },
    { model: 'test-model', at: at('2026-12-13T09:00:00Z') },
  );

  assert.equal(request.status, 'applied');
  assert.equal(result.tasks.length, 1);
  assert.equal(result.notes.length, 2, 'one note from the model, one for the skipped clean');
  assert.equal(room.noServiceOn, '2026-12-13');
  assert.ok(openTasks(state, '201').some((t) => t.title === 'Bring 2 extra towels'));
});

test('a low-confidence request is never applied', () => {
  const state = fresh();
  const before = state.tasks.length;
  const { request } = createRequest(state, '201', 'Something is wrong with the thing.');

  applyInterpretation(state, request, {
    confidence: 'low',
    reason: 'Too vague.',
    items: [{ type: 'task', title: 'Fix the thing' }],
    skipCleaning: false,
  });

  assert.equal(request.status, 'needs_review');
  assert.equal(state.tasks.length, before);
  assert.equal(request.reason, 'Too vague.');
});

test('a confident but empty answer still goes to review', () => {
  const state = fresh();
  const { request } = createRequest(state, '201', 'Hello?');
  applyInterpretation(state, request, {
    confidence: 'high',
    reason: '',
    items: [],
    skipCleaning: false,
  });
  assert.equal(request.status, 'needs_review');
});

test('staff can turn a review item into a task, a note, or dismiss it', () => {
  const state = fresh();
  const { request } = createRequest(state, '201', 'The lamp flickers.');
  request.status = 'needs_review';

  const { task } = resolveRequest(state, request.id, { action: 'task', text: 'Replace the lamp bulb' });
  assert.equal(task.title, 'Replace the lamp bulb');
  assert.equal(request.status, 'applied');
  assert.throws(
    () => resolveRequest(state, request.id, { action: 'note', text: 'again' }),
    /already been handled/,
  );
});

test('the sample booking updates end with 101 dirty and 102 occupied', () => {
  const state = fresh();
  state.tasks = state.tasks.filter((t) => !['101', '102'].includes(t.roomId));
  state.rooms.find((r) => r.id === '101').status = 'occupied';
  state.rooms.find((r) => r.id === '102').status = 'ready';

  const results = applyBookingEvents(state, [
    { event_id: 'e1', type: 'checkout', room: '101', occurred_at: '2027-01-10T10:00:00Z' },
    { event_id: 'e1', type: 'checkout', room: '101', occurred_at: '2027-01-10T10:00:00Z' },
    { event_id: 'e2', type: 'checkin', room: '102', occurred_at: '2027-01-10T14:00:00Z' },
    { event_id: 'e3', type: 'checkout', room: '102', occurred_at: '2027-01-10T09:00:00Z' },
  ]);

  const room101 = state.rooms.find((r) => r.id === '101');
  const room102 = state.rooms.find((r) => r.id === '102');

  assert.equal(room101.status, 'dirty');
  assert.equal(openTasks(state, '101').length, 1, 'the repeat does not add a second task');
  assert.equal(room102.status, 'occupied', 'the stale checkout is ignored');
  assert.equal(openTasks(state, '102').length, 0, 'the departed clean is cancelled by the new guest');

  assert.deepEqual(
    results.map((r) => r.status),
    ['applied', 'duplicate', 'applied', 'stale'],
  );
});

test('events arriving newest-first still leave the room in the right state', () => {
  const state = fresh();
  state.rooms.find((r) => r.id === '101').status = 'occupied';

  applyBookingEvents(state, [
    { event_id: 'late-checkin', type: 'checkin', room: '101', occurred_at: '2027-02-01T15:00:00Z' },
    { event_id: 'early-checkout', type: 'checkout', room: '101', occurred_at: '2027-02-01T08:00:00Z' },
  ]);

  const room = state.rooms.find((r) => r.id === '101');
  assert.equal(room.status, 'occupied');
  assert.equal(room.guest.arrival, '2027-02-01');
  assert.equal(openTasks(state, '101').length, 0);
});

test('a bad event rejects the whole batch without changing anything', () => {
  const state = fresh();
  const before = JSON.stringify(state.rooms);

  assert.throws(
    () =>
      applyBookingEvents(state, [
        { event_id: 'ok', type: 'checkout', room: '101', occurred_at: '2027-01-10T10:00:00Z' },
        { event_id: 'bad', type: 'checkout', room: '999', occurred_at: '2027-01-10T11:00:00Z' },
      ]),
    /room 999, which doesn't exist/,
  );
  assert.equal(JSON.stringify(state.rooms), before);
});

test('the board groups count and flag arrivals for today', () => {
  const state = fresh();
  // The seed is built around the real current date, so anchor the board to it.
  const arrival = state.rooms.find((r) => r.expectedArrival);
  const board = buildBoard(state, new Date(`${arrival.expectedArrival}T12:00:00`));
  const total = board.summary.occupied + board.summary.dirty + board.summary.ready;

  assert.equal(board.rooms.length, 10);
  assert.equal(total, 10);
  assert.ok(board.rooms.some((r) => r.arrivingToday), 'someone arrives today');
  assert.ok(board.rooms.every((r) => Array.isArray(r.openTasks)));
});
