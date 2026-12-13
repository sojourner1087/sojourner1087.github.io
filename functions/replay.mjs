import { createHash } from 'node:crypto';
import { CIRCUIT_PAUSE, newRun, STATIONS, step } from './simulation.mjs';

export const MAX_SEGMENT_TICKS = CIRCUIT_PAUSE + 60 * (STATIONS.reduce((sum, station) => sum + station.seconds, 0) + 2 * (STATIONS.length - 1));
const neutral = { x: 0, y: 0, fire: false };

export class LeaderboardError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function replayDigest(terminalTick, changes) {
  if (!Number.isSafeInteger(terminalTick) || terminalTick <= 0 || terminalTick > MAX_SEGMENT_TICKS ||
      !Array.isArray(changes) || changes.length > terminalTick) {
    throw new LeaderboardError(400, 'Invalid replay length.');
  }
  let previous = -1;
  for (const change of changes) {
    if (!Array.isArray(change) || change.length !== 4) {
      throw new LeaderboardError(400, 'Invalid replay input.');
    }
    const [tick, x, y, fire] = change;
    if (!Number.isInteger(tick) || tick <= previous || tick >= terminalTick ||
        !Number.isInteger(x) || !Number.isInteger(y) || x * x + y * y > 127 ** 2 ||
        (fire !== 0 && fire !== 1)) {
      throw new LeaderboardError(400, 'Invalid replay input.');
    }
    previous = tick;
  }
  return createHash('sha256').update(JSON.stringify([terminalTick, changes])).digest('hex');
}

// Replays are bounded to one circuit. The next starting state only comes
// from the last verified server snapshot, never from a request payload.
export function verifyReplay(seed, terminalTick, changes, checkpoint = null, advancing = false) {
  const run = newRun(seed);
  if (checkpoint) Object.assign(run, checkpoint, { interlude: CIRCUIT_PAUSE });
  const start = run.tick, circuit = run.circuit;
  let input = neutral;
  let next = 0;
  while (run.tick - start < terminalTick && !run.end && run.circuit === circuit) {
    if (changes[next]?.[0] === run.tick - start) {
      const [, x, y, fire] = changes[next++];
      input = { x, y, fire: fire === 1 };
    }
    step(run, input);
  }
  if (run.tick - start !== terminalTick || (advancing ? run.circuit !== circuit + 1 : !run.end)) {
    throw new LeaderboardError(400, 'This replay does not end at the recorded tick.');
  }
  if (advancing) {
    const { tick, seed, circuit, score, lives, express, double, seal } = run;
    return { tick, seed, circuit, score, lives, express, double, seal };
  }
  return { score: run.score, end: run.end };
}

export function normalizeInitials(value) {
  const initials = typeof value === 'string' ? value.trim() : '';
  if (!/^[A-Za-z]{1,3}$/.test(initials)) {
    throw new LeaderboardError(400, 'Enter one to three letters.');
  }
  return initials.toUpperCase();
}

export function qualifies(score, rows) {
  return rows.length < 10 || score > rows[9].score;
}

export function insertScore(rows, entry) {
  const before = rows.findIndex(row => row.score < entry.score);
  const rank = before === -1 ? rows.length + 1 : before + 1;
  const updated = rows.slice();
  updated.splice(rank - 1, 0, entry);
  return { rows: updated.slice(0, 10), rank };
}
