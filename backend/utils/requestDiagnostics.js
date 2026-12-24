const { randomUUID } = require("node:crypto");
const { performance } = require("node:perf_hooks");

// Never log database URIs, raw error messages, URLs with parameters, headers,
// tokens, request bodies or the client IP.
function safeLabel(value) {
  return typeof value === "string" && /^[A-Za-z0-9_.-]{1,80}$/.test(value) ? value : undefined;
}

function errorMetadata(error) {
  const code = Number.isSafeInteger(error?.code) ? error.code : safeLabel(error?.code);
  return { name: safeLabel(error?.name) || "Error", ...(code === undefined ? {} : { code }) };
}

function requestDiagnostics(req, res, next) {
  const started = performance.now();
  const requestId = randomUUID();
  res.set("X-Request-Id", requestId);
  res.locals.requestId = requestId;
  function log(outcome) {
    const elapsedMs = Math.round(performance.now() - started);
    if (outcome !== "aborted" && res.statusCode < 500 && elapsedMs < 1000) return;
    const record = {
      event: "http.request",
      requestId,
      method: req.method,
      route: typeof req.route?.path === "string" ? req.route.path : "unmatched",
      status: outcome === "aborted" && !res.headersSent ? null : res.statusCode,
      elapsedMs,
      outcome,
      ...(res.locals.apiError ? { error: res.locals.apiError } : {}),
    };
    if (res.statusCode >= 500) console.error(JSON.stringify(record));
    else console.warn(JSON.stringify(record));
  }
  res.once("finish", () => log("completed"));
  res.once("close", () => { if (!res.writableFinished) log("aborted"); });
  next();
}

module.exports = { requestDiagnostics, errorMetadata };
