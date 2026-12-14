import fs from 'node:fs';
import path from 'node:path';
import { createSeed } from './seed.js';

/**
 * Tiny JSON-file store.
 *
 * The board is a handful of records for a single hotel, so a file with atomic
 * writes is enough and keeps the deployment to one process with no database to
 * provision. The rest of the app only sees plain arrays, so swapping this for
 * SQLite or Postgres means rewriting this file and nothing else.
 */
export function openStore({ file, seed = createSeed } = {}) {
  const inMemory = !file || file === ':memory:';
  let state;

  if (inMemory) {
    state = seed();
  } else {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    state = readOrSeed(file, seed);
  }

  function readOrSeed(target, makeSeed) {
    try {
      const raw = fs.readFileSync(target, 'utf8');
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed?.rooms) || !Array.isArray(parsed?.tasks)) {
        throw new Error('Unexpected shape');
      }
      return parsed;
    } catch (err) {
      if (err.code !== 'ENOENT') {
        // Keep the broken file for inspection instead of deleting data.
        const backup = `${target}.corrupt-${Date.now()}`;
        try {
          fs.renameSync(target, backup);
          console.warn(`[store] ${target} was unreadable (${err.message}); moved to ${backup}`);
        } catch {
          console.warn(`[store] ${target} was unreadable (${err.message}); starting fresh`);
        }
      }
      const fresh = makeSeed();
      writeAtomic(target, fresh);
      return fresh;
    }
  }

  function writeAtomic(target, value) {
    const tmp = `${target}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, `${JSON.stringify(value, null, 2)}\n`);
    fs.renameSync(tmp, target);
  }

  return {
    get state() {
      return state;
    },
    /** Persist the current state. Synchronous on purpose: mutations are tiny. */
    save() {
      if (!inMemory) writeAtomic(file, state);
    },
    reset() {
      state = seed();
      this.save();
      return state;
    },
  };
}
