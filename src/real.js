// Real matches from CricketData.org. The key stays on the server.
// Free plan is 100 hits/day, so cache for 15 minutes.
let cache = { at: 0, data: { matches: [] } };
export async function realMatches() {
  const key = process.env.CRICKET_API_KEY;
  if (!key) return { matches: [], note: 'Add CRICKET_API_KEY to .env to see real matches.' };
  if (Date.now() - cache.at < 15 * 60e3) return cache.data;
  cache.at = Date.now();
  try {
    const res = await fetch(`https://api.cricapi.com/v1/currentMatches?apikey=${encodeURIComponent(key)}&offset=0`,
      { signal: AbortSignal.timeout(5000) });
    const json = await res.json();
    if (json.status !== 'success') throw new Error(json.reason || 'API error');
    cache.data = { updated: cache.at, matches: (json.data || []).slice(0, 6).map(m => ({
      name: m.name, status: m.status, venue: m.venue,
      score: (m.score || []).map(s => `${s.inning}: ${s.r}/${s.w} (${s.o} ov)`) })) };
  } catch (e) {
    console.error('Cricket API:', e.message);
    cache.data = { ...cache.data, note: 'Real match data is unavailable right now.' };
  }
  return cache.data;
}
