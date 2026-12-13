/** Cross-origin allow list. Unset means same-origin only. */
export function originAllowed(origin: string | undefined, configured: string | undefined): boolean {
  const raw = configured?.trim() ?? "";
  if (raw === "") return false;
  if (!origin) return true;
  return raw
    .split(",")
    .map((item) => item.trim())
    .filter((item) => item !== "")
    .some((pattern) => matchOrigin(pattern, origin));
}

function matchOrigin(pattern: string, origin: string): boolean {
  if (pattern === origin) return true;
  if (!pattern.includes("*")) return false;
  const escaped = pattern.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, "[^/]*");
  return new RegExp(`^${escaped}$`).test(origin);
}

type HeaderSource = {
  socket?: { remoteAddress?: string | null };
  headers?: Record<string, string | string[] | undefined>;
};

/**
 * Direct socket address by default. Behind Render, use the last X-Forwarded-For
 * hop (the one Render appended), never the client-supplied first hop.
 */
export function clientAddress(req: HeaderSource): string {
  const remote = req.socket?.remoteAddress || "local";
  const trust = process.env.RENDER === "true" || process.env.TRUST_PROXY === "true";
  if (!trust) return remote;
  const forwarded = req.headers?.["x-forwarded-for"];
  const raw = Array.isArray(forwarded) ? forwarded.join(",") : forwarded;
  if (!raw) return remote;
  const parts = raw.split(",").map((part) => part.trim()).filter((part) => part !== "");
  return parts[parts.length - 1] || remote;
}
