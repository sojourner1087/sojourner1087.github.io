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
