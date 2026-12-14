import { Router } from 'express';
import {
  applyInterpretation,
  applyBookingEvents,
  assignTask,
  buildBoard,
  checkInRoom,
  checkoutRoom,
  cleanRoom,
  completeTask,
  createRequest,
  findRoom,
  projectRoom,
  resolveRequest,
} from './domain.js';
import { invalid } from './errors.js';
import { isoDate } from './dates.js';
import { multiline, positiveInt, text } from './validate.js';

const AI_REASONS = {
  ai_not_configured: 'The AI is not configured, so a person needs to read this.',
  ai_timeout: 'The AI took too long, so a person needs to read this.',
  ai_unreachable: 'The AI service could not be reached, so a person needs to read this.',
  ai_bad_output: "The AI's answer didn't make sense, so a person needs to review it.",
  ai_failed: 'The AI service returned an error, so a person needs to read this.',
};

/** Express 4 doesn't forward rejected promises, so async routes use this. */
const wrap = (handler) => (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);

export function createRoutes({ store, ai, now = () => new Date() }) {
  const router = Router();
  const state = () => store.state;

  // A small guard so one open link can't burn the AI quota.
  const aiCalls = [];

  router.get('/health', (req, res) => {
    res.json({
      ok: true,
      rooms: state().rooms.length,
      ai: ai.configured ? 'ready' : 'not_configured',
      time: now().toISOString(),
    });
  });

  router.get('/board', (req, res) => {
    res.json(buildBoard(state(), now()));
  });

  router.post('/rooms/:id/checkout', (req, res) => {
    const at = now();
    const { room, task } = checkoutRoom(state(), req.params.id, at);
    store.save();
    res.json({ room: projectRoom(state(), room, isoDate(at)), task });
  });

  router.post('/rooms/:id/clean', (req, res) => {
    const at = now();
    const { room } = cleanRoom(state(), req.params.id, at);
    store.save();
    res.json({ room: projectRoom(state(), room, isoDate(at)) });
  });

  router.post('/rooms/:id/checkin', (req, res) => {
    const name = text(req.body?.name, { field: 'name', label: 'Guest name', min: 2, max: 80 });
    const nights =
      req.body?.nights === undefined
        ? 2
        : positiveInt(req.body.nights, { field: 'nights', label: 'Nights', min: 1, max: 30 });

    const at = now();
    const { room } = checkInRoom(state(), req.params.id, { name, nights }, at);
    store.save();
    res.json({ room: projectRoom(state(), room, isoDate(at)) });
  });

  router.patch('/tasks/:id', (req, res) => {
    const assignee = req.body?.assignee ?? null;
    if (assignee !== null && typeof assignee !== 'string') {
      throw invalid('Assignee must be a name or null.', 'assignee');
    }
    const at = now();
    const { room } = assignTask(
      state(),
      req.params.id,
      assignee,
      state().staff.map((s) => s.name),
      at,
    );
    store.save();
    res.json({ room: projectRoom(state(), room, isoDate(at)) });
  });

  router.post('/tasks/:id/complete', (req, res) => {
    const at = now();
    const { room, task } = completeTask(state(), req.params.id, at);
    store.save();
    res.json({ room: projectRoom(state(), room, isoDate(at)), task });
  });

  router.post('/rooms/:id/requests', wrap(async (req, res) => {
    const requestText = multiline(req.body?.text, {
      field: 'text',
      label: 'Guest request',
      min: 3,
      max: 600,
    });

    const at = now();
    const { request, room } = createRequest(state(), req.params.id, requestText, at);
    // Persist before calling the model: the guest's words are never lost.
    store.save();

    const today = isoDate(at);
    const cutoff = Date.now() - 60_000;
    while (aiCalls.length && aiCalls[0] < cutoff) aiCalls.shift();
    const overBudget = aiCalls.length >= 20;

    let interpretation = null;
    let aiError = null;

    if (!ai.configured) {
      aiError = { code: 'ai_not_configured', message: AI_REASONS.ai_not_configured };
    } else if (overBudget) {
      aiError = {
        code: 'ai_busy',
        message: 'The AI is handling a lot right now. A person needs to read this one.',
      };
    } else {
      aiCalls.push(Date.now());
      try {
        interpretation = await ai.interpret({ text: requestText, room, today });
      } catch (err) {
        aiError = {
          code: err?.code || 'ai_failed',
          message: AI_REASONS[err?.code] || 'The AI could not read this, so a person needs to.',
        };
        console.warn(`[ai] request ${request.id} failed: ${err?.message}`);
      }
    }

    if (!interpretation) {
      request.status = 'needs_review';
      request.reason = aiError.message;
      store.save();
      return res.status(201).json({
        request,
        tasks: [],
        notes: [],
        needsReview: true,
        aiError,
        room: projectRoom(state(), room, today),
      });
    }

    const applied = applyInterpretation(state(), request, interpretation, {
      model: ai.model,
      at: now(),
    });
    store.save();

    res.status(201).json({
      request: applied.request,
      tasks: applied.tasks,
      notes: applied.notes,
      needsReview: applied.request.status === 'needs_review',
      aiError: null,
      room: projectRoom(state(), findRoom(state(), room.id), today),
    });
  }));

  router.post('/requests/:id/resolve', (req, res) => {
    const action = req.body?.action;
    if (!['task', 'note', 'dismiss'].includes(action)) {
      throw invalid('Choose what to do with this request: task, note or dismiss.', 'action');
    }
    const staffText =
      req.body?.text === undefined
        ? undefined
        : multiline(req.body.text, {
            field: 'text',
            label: 'Text',
            min: 2,
            max: action === 'task' ? 120 : 600,
          });

    const at = now();
    const { room, task, note } = resolveRequest(
      state(),
      req.params.id,
      { action, text: staffText },
      at,
    );
    store.save();
    res.json({ room: projectRoom(state(), room, isoDate(at)), task, note });
  });

  router.post('/events', (req, res) => {
    const at = now();
    const payload = Array.isArray(req.body) ? req.body : req.body?.events ?? req.body;
    const results = applyBookingEvents(state(), payload, at);
    store.save();
    res.json({ received: results.length, events: results });
  });

  return router;
}
