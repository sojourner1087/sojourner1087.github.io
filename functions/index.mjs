import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { initializeApp } from 'firebase-admin/app';
import { FieldValue, getFirestore, Timestamp } from 'firebase-admin/firestore';
import { onRequest } from 'firebase-functions/v2/https';
import { RULESET_VERSION } from './simulation.mjs';
import { LeaderboardError, insertScore, normalizeInitials, qualifies, replayDigest, verifyReplay } from './replay.mjs';

initializeApp();
const db = getFirestore();
// Keep the original board intact. Only the current ruleset can write here.
const board = db.doc('leaderboards/top10-v' + RULESET_VERSION);
const runPeriod = 30 * 60 * 1000;
const retention = 24 * 60 * 60 * 1000;
const hash = token => createHash('sha256').update(token).digest('hex');
const rowsFrom = snapshot => snapshot.get('rows') ?? [];

async function startRun({ version }) {
  if (version !== RULESET_VERSION) throw new LeaderboardError(409, 'Refresh the game to start a ranked run.');
  const runId = randomBytes(16).toString('base64url');
  const token = randomBytes(32).toString('base64url');
  const seed = randomBytes(4).readUInt32BE();
  const now = Date.now();
  await db.doc('runs/' + runId).create({
    tokenHash: hash(token),
    seed,
    version: RULESET_VERSION,
    issuedAt: FieldValue.serverTimestamp(),
    expiresAt: Timestamp.fromMillis(now + runPeriod),
    deleteAt: Timestamp.fromMillis(now + retention),
    status: 'open'
  });
  return { runId, token, seed, version: RULESET_VERSION };
}

function runAccess({ runId, token }) {
  if (typeof runId !== 'string' || !/^[\w-]{22}$/.test(runId) ||
      typeof token !== 'string' || !/^[\w-]{43}$/.test(token)) {
    throw new LeaderboardError(401, 'Invalid ranked run.');
  }
  return { ref: db.doc('runs/' + runId), tokenHash: Buffer.from(hash(token), 'hex') };
}

function authorize(access, snapshot) {
  const run = snapshot.data();
  if (!run || !timingSafeEqual(access.tokenHash, Buffer.from(run.tokenHash, 'hex'))) {
    throw new LeaderboardError(401, 'Invalid ranked run.');
  }
  if (run.version !== RULESET_VERSION) throw new LeaderboardError(409, 'The scoring rules changed. Start a new ranked run.');
  return run;
}

function checkExpiry(run) {
  if (Date.now() >= run.expiresAt.toMillis()) {
    throw new LeaderboardError(410, 'This ranked run has expired.');
  }
}

function finishResult(run, digest) {
  if (run.digest !== digest) throw new LeaderboardError(409, 'This run already has a verified replay.');
  return { score: run.score, status: run.status };
}

function matchSegment(run, circuit, digest, advancing) {
  const expected = run.checkpoint?.circuit ?? 1;
  if (advancing && expected === circuit + 1 && run.checkpointDigest === digest) {
    return { status: 'advanced', circuit: expected };
  }
  if (circuit !== expected) throw new LeaderboardError(409, 'Replay circuits arrived out of order.');
  if (run.status !== 'open') return finishResult(run, digest);
  checkExpiry(run);
  return null;
}

async function finishRun(data, advancing = false) {
  const access = runAccess(data);
  const { circuit, terminalTick, changes } = data;
  const digest = replayDigest(terminalTick, changes);
  const run = authorize(access, await access.ref.get());
  const duplicate = matchSegment(run, circuit, digest, advancing);
  if (duplicate) return duplicate;
  const totalTicks = (run.checkpoint?.tick ?? 0) + terminalTick;
  if (totalTicks * 1000 / 60 > Date.now() - run.issuedAt.toMillis() + 1000) {
    throw new LeaderboardError(400, 'The replay is longer than the time since launch.');
  }
  const result = verifyReplay(run.seed, terminalTick, changes, run.checkpoint, advancing);
  return db.runTransaction(async transaction => {
    const current = authorize(access, await transaction.get(access.ref));
    const response = matchSegment(current, circuit, digest, advancing);
    if (response) return response;
    if (advancing) {
      const now = Date.now();
      transaction.update(access.ref, {
        checkpoint: result, checkpointDigest: digest,
        expiresAt: Timestamp.fromMillis(now + runPeriod), deleteAt: Timestamp.fromMillis(now + retention)
      });
      return { status: 'advanced', circuit: result.circuit };
    }
    const status = qualifies(result.score, rowsFrom(await transaction.get(board))) ? 'qualified' : 'outside';
    transaction.update(access.ref, { ...result, digest, status });
    return { score: result.score, status };
  });
}

async function submitScore(data) {
  const access = runAccess(data);
  const initials = normalizeInitials(data.initials);
  return db.runTransaction(async transaction => {
    const [snapshot, boardSnapshot] = await transaction.getAll(access.ref, board);
    const run = authorize(access, snapshot);
    const rows = rowsFrom(boardSnapshot);
    if (run.status === 'accepted' || run.status === 'outside') {
      return { status: run.status, rank: run.rank ?? null, rows };
    }
    if (run.status !== 'qualified') throw new LeaderboardError(409, 'Finish a qualifying run first.');
    checkExpiry(run);
    if (!qualifies(run.score, rows)) {
      transaction.update(access.ref, { status: 'outside' });
      return { status: 'outside', rows };
    }
    const ranked = insertScore(rows, { initials, score: run.score });
    transaction.set(board, { rows: ranked.rows });
    transaction.update(access.ref, {
      status: 'accepted', initials, rank: ranked.rank, acceptedAt: FieldValue.serverTimestamp()
    });
    return { status: 'accepted', ...ranked };
  });
}

export const leaderboard = onRequest({
  region: 'us-west1', invoker: 'public', maxInstances: 3, concurrency: 16, timeoutSeconds: 30,
  memory: '256MiB'
}, async (req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    if (req.method === 'GET') {
      const rows = rowsFrom(await board.get());
      res.set('Cache-Control', 'public, max-age=5, s-maxage=15');
      return res.json({ rows, version: RULESET_VERSION });
    }
    if (req.method !== 'POST') {
      res.set('Allow', 'GET, POST');
      throw new LeaderboardError(405, 'Method unavailable.');
    }
    if (!req.is('application/json') || !req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
      throw new LeaderboardError(400, 'Send a JSON object.');
    }
    if (req.rawBody?.length > 512 * 1024) throw new LeaderboardError(413, 'Replay is too large.');
    switch (req.body.action) {
      case 'start': return res.json(await startRun(req.body));
      case 'checkpoint': return res.json(await finishRun(req.body, true));
      case 'finish': return res.json(await finishRun(req.body));
      case 'submit': return res.json(await submitScore(req.body));
      default: throw new LeaderboardError(400, 'Unknown leaderboard action.');
    }
  } catch (error) {
    if (!(error instanceof LeaderboardError)) console.error('Leaderboard request failed:', error);
    return res.status(error instanceof LeaderboardError ? error.status : 500)
      .json({ error: error instanceof LeaderboardError ? error.message : 'The leaderboard is temporarily unavailable.' });
  }
});
