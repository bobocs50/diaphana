// The MRI routes have no login, and a call spends Gemini or runs a reader for seconds to minutes, so one address gets
// a fixed number of calls in a window, as the F13 drawing route does (Aikido AI pentest 64455773).
export function budget(limit, windowMs = 10 * 60_000) {
  const by = new Map();
  return (ip, now = Date.now()) => {
    const recent = (by.get(ip) || []).filter((t) => now - t < windowMs);
    if (recent.length >= limit) { by.set(ip, recent); return true; }
    recent.push(now); by.set(ip, recent);
    if (by.size > 5_000) by.delete(by.keys().next().value); // the table itself must not grow without end
    return false;
  };
}
export const caller = (req) => req.socket?.remoteAddress || "unknown";
export const TOO_MANY = { error: { code: "too_many_scans", message: "Too many scans from this address. Try again in a few minutes." } };
