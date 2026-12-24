// Cache only the two public homepage feeds at their standard page size.
// Unfiltered health-monitor probes, search and cursor requests always reach MongoDB.
function commonFeedKey(query) {
  if (!["image", "video"].includes(query.mediaType)) return null;
  if (query.limit !== undefined && query.limit !== "24") return null;
  if (Object.keys(query).some(key => key !== "mediaType" && key !== "limit")) return null;
  return query.mediaType;
}

function createFeedCache({ ttlMs = 30000, now = Date.now } = {}) {
  const entries = new Map();
  function get(query, load) {
    const key = commonFeedKey(query);
    if (key === null) return load();
    const existing = entries.get(key);
    if (existing?.pending) return existing.pending;
    if (existing && existing.expires > now()) return Promise.resolve(existing.data);

    const entry = {};
    entry.pending = Promise.resolve().then(load).then(data => {
      // Do not repopulate the cache if a write invalidated it while loading.
      if (entries.get(key) === entry) {
        entry.data = data;
        entry.expires = now() + ttlMs;
        delete entry.pending;
      }
      return data;
    }, error => {
      if (entries.get(key) === entry) entries.delete(key);
      throw error;
    });
    entries.set(key, entry);
    return entry.pending;
  }
  return { get, clear: () => entries.clear() };
}

module.exports = { createFeedCache };
