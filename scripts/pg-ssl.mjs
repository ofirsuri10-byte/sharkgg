/** SSL for remote Postgres. Internal Render hosts (no dot) stay plain. */
export function postgresSsl(connectionString) {
  if (process.env.DATABASE_SSL === "false") return undefined;
  if (process.env.DATABASE_SSL === "true") return { rejectUnauthorized: false };
  let host = "";
  let sslmode = "";
  try {
    const url = new URL(connectionString);
    host = url.hostname;
    sslmode = url.searchParams.get("sslmode") ?? "";
  } catch {
    return undefined;
  }
  if (host === "" || host === "localhost" || host === "127.0.0.1" || host === "::1") return undefined;
  const external = host.endsWith(".render.com") || host.includes(".");
  const requested = sslmode === "require" || sslmode === "prefer" || sslmode === "verify-ca" || sslmode === "verify-full";
  if (process.env.NODE_ENV === "production" && (external || requested)) return { rejectUnauthorized: false };
  if (requested || host.endsWith(".render.com")) return { rejectUnauthorized: false };
  return undefined;
}
