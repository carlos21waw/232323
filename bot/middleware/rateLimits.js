const buckets = new Map();

export function checkRateLimit(key, maxHits = 5, windowMs = 10000) {
  const now = Date.now();
  const entry = buckets.get(key) || { count: 0, resetAt: now + windowMs };
  if (now > entry.resetAt) {
    entry.count = 0;
    entry.resetAt = now + windowMs;
  }
  entry.count += 1;
  buckets.set(key, entry);
  return {
    limited: entry.count > maxHits,
    remaining: Math.max(0, maxHits - entry.count),
    resetAt: entry.resetAt,
  };
}

export function pruneRateLimitBuckets(now = Date.now()) {
  let removed = 0;
  for (const [key, entry] of buckets.entries()) {
    if (now > entry.resetAt + 60000) {
      buckets.delete(key);
      removed += 1;
    }
  }
  return removed;
}
