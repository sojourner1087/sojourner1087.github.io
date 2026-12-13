export function recordInput(changes, tick, { x, y, fire }) {
  const previous = changes.at(-1);
  const firing = Number(fire);
  if (x === (previous?.[1] ?? 0) && y === (previous?.[2] ?? 0) && firing === (previous?.[3] ?? 0)) return;
  changes.push([tick, x, y, firing]);
}

export async function leaderboardRequest(action, payload = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), action === 'start' ? 8000 : 12000);
  try {
    const options = { signal: controller.signal };
    if (action) {
      options.method = 'POST';
      options.headers = { 'Content-Type': 'application/json' };
      options.body = JSON.stringify({ action, ...payload });
    }
    const response = await fetch('/api/leaderboard', options);
    const result = await response.json();
    if (!response.ok) throw Object.assign(new Error(result.error), { status: response.status });
    return result;
  } finally {
    clearTimeout(timer);
  }
}

// Queue verified boundaries without pausing play for a network round trip.
// Keep an unacknowledged segment for retry, including lost responses.
export function rankedFlight(ticket, request = leaderboardRequest) {
  const pending = [];
  const {runId, token} = ticket;
  let start = 0, changes = [], syncing;
  function flush() {
    if (!syncing) {
      syncing = (async () => {
        while (pending.length) {
          const segment = pending[0];
          const ack = await request('checkpoint', segment);
          if (ack.status !== 'advanced' || ack.circuit !== segment.circuit + 1) {
            throw new Error('Unconfirmed circuit.');
          }
          pending.shift();
        }
      })().finally(() => { syncing = null; });
    }
    return syncing;
  }
  return {
    runId, token,
    record(tick, control) { recordInput(changes, tick-start, control); },
    advance(run) {
      pending.push({runId, token, circuit:run.circuit-1, terminalTick:run.tick-start, changes});
      start = run.tick;
      changes = [];
      flush().catch(() => { /* Retry on the next circuit or at results. */ });
    },
    async finish(run) {
      const segment = {runId, token, circuit:run.circuit, terminalTick:run.tick-start, changes};
      await flush();
      return request('finish', segment);
    }
  };
}
