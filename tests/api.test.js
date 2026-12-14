import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createApp } from '../server/app.js';

let server;
let base;

const fakeAi = {
  configured: true,
  model: 'test-model',
  async interpret() {
    return {
      confidence: 'high',
      reason: '',
      items: [{ type: 'task', title: 'Bring 2 extra towels', priority: 'normal' }],
      skipCleaning: true,
    };
  },
};

before(async () => {
  const { app } = createApp({ dbFile: ':memory:', ai: fakeAi, log: false });
  server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => new Promise((resolve) => server.close(resolve)));

async function call(path, options = {}) {
  const res = await fetch(`${base}${path}`, {
    method: options.method || 'GET',
    headers: options.body ? { 'Content-Type': 'application/json' } : undefined,
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

test('health reports whether the AI is wired up', async () => {
  const { status, data } = await call('/api/health');
  assert.equal(status, 200);
  assert.equal(data.ok, true);
  assert.equal(data.ai, 'ready');
});

test('the board has ten grouped rooms and a staff list', async () => {
  const { status, data } = await call('/api/board');
  assert.equal(status, 200);
  assert.equal(data.rooms.length, 10);
  assert.equal(data.staff.length, 4);
  assert.deepEqual(Object.keys(data.summary).sort(), ['dirty', 'occupied', 'ready']);
  assert.ok(Array.isArray(data.review));
});

test('checkout, then mark cleaned, walks a room through the whole cycle', async () => {
  const out = await call('/api/rooms/104/checkout', { method: 'POST' });
  assert.equal(out.status, 200);
  assert.equal(out.data.room.status, 'dirty');
  assert.equal(out.data.task.kind, 'cleaning');

  const done = await call('/api/rooms/104/clean', { method: 'POST' });
  assert.equal(done.status, 200);
  assert.equal(done.data.room.status, 'ready');
  assert.equal(done.data.room.guest, null);
});

test('assigning a cleaner is validated', async () => {
  const board = await call('/api/board');
  const task = board.data.rooms.find((r) => r.number === '105').openTasks[0];

  const bad = await call(`/api/tasks/${task.id}`, {
    method: 'PATCH',
    body: { assignee: 'Darth Vader' },
  });
  assert.equal(bad.status, 422);
  assert.match(bad.data.error.message, /isn't on the housekeeping team/);
  assert.equal(bad.data.error.field, 'assignee');

  const good = await call(`/api/tasks/${task.id}`, {
    method: 'PATCH',
    body: { assignee: 'Aisha Khan' },
  });
  assert.equal(good.status, 200);
  assert.equal(good.data.room.openTasks[0].assignee, 'Aisha Khan');
});

test('a guest request becomes a task on the board and flags no service', async () => {
  const res = await call('/api/rooms/203/checkin', {
    method: 'POST',
    body: { name: 'Neha Kapoor', nights: 2 },
  });
  assert.equal(res.status, 200);
  assert.equal(res.data.room.status, 'occupied');

  const request = await call('/api/rooms/203/requests', {
    method: 'POST',
    body: { text: 'Can I have extra towels, and please skip cleaning today.' },
  });
  assert.equal(request.status, 201);
  assert.equal(request.data.needsReview, false);
  assert.equal(request.data.tasks.length, 1);
  assert.equal(request.data.room.noServiceToday, true);

  const board = await call('/api/board');
  const room = board.data.rooms.find((r) => r.number === '203');
  assert.ok(room.openTasks.some((t) => t.title === 'Bring 2 extra towels'));
});

test('a failing model puts the request in the staff review queue', async () => {
  const { app } = createApp({
    dbFile: ':memory:',
    ai: { configured: true, model: 'broken', interpret: async () => { throw new Error('boom'); } },
    log: false,
  });
  const local = app.listen(0);
  await new Promise((resolve) => local.once('listening', resolve));
  const localBase = `http://127.0.0.1:${local.address().port}`;

  try {
    const res = await fetch(`${localBase}/api/rooms/201/requests`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'The shower drain is slow.' }),
    });
    const data = await res.json();

    assert.equal(res.status, 201);
    assert.equal(data.needsReview, true);
    assert.equal(data.request.status, 'needs_review');

    const board = await (await fetch(`${localBase}/api/board`)).json();
    assert.equal(board.review.length, 1);
    assert.equal(board.review[0].text, 'The shower drain is slow.');

    const resolved = await fetch(`${localBase}/api/requests/${data.request.id}/resolve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'task', text: 'Clear the shower drain' }),
    });
    const resolvedData = await resolved.json();
    assert.equal(resolved.status, 200);
    assert.equal(resolvedData.task.title, 'Clear the shower drain');
  } finally {
    await new Promise((resolve) => local.close(resolve));
  }
});

test('bad input gets a helpful message, not a stack trace', async () => {
  const empty = await call('/api/rooms/201/requests', { method: 'POST', body: { text: '' } });
  assert.equal(empty.status, 422);
  assert.match(empty.data.error.message, /can't be empty/);

  const missing = await call('/api/rooms/999/checkout', { method: 'POST' });
  assert.equal(missing.status, 404);
  assert.match(missing.data.error.message, /doesn't exist/);

  const unknown = await call('/api/nope');
  assert.equal(unknown.status, 404);
  assert.equal(unknown.data.error.code, 'not_found');
});

test('the sample booking updates are idempotent over HTTP', async () => {
  const payload = [
    { event_id: 'e1', type: 'checkout', room: '101', occurred_at: '2027-01-10T10:00:00Z' },
    { event_id: 'e1', type: 'checkout', room: '101', occurred_at: '2027-01-10T10:00:00Z' },
    { event_id: 'e2', type: 'checkin', room: '102', occurred_at: '2027-01-10T14:00:00Z' },
    { event_id: 'e3', type: 'checkout', room: '102', occurred_at: '2027-01-10T09:00:00Z' },
  ];

  const res = await call('/api/events', { method: 'POST', body: payload });
  assert.equal(res.status, 200);
  assert.deepEqual(res.data.events.map((e) => e.status), ['applied', 'duplicate', 'applied', 'stale']);

  const again = await call('/api/events', { method: 'POST', body: payload });
  assert.equal(again.status, 200);
  assert.ok(again.data.events.every((e) => e.status === 'duplicate'));
});
