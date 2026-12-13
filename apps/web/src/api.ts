/** Empty base keeps requests on the page origin (Grok Build and local `npm start`). */
export function resolveApiUrl(path: string, apiBase?: string): string {
  const root = (apiBase ?? "").trim().replace(/\/$/, "");
  return `${root}${path}`;
}

/** Socket URL falls back to the API URL, then to same-origin when both are unset. */
export function resolveSocketUrl(apiBase?: string, socketBase?: string): string {
  return (socketBase ?? apiBase ?? "").trim().replace(/\/$/, "");
}

const apiBase = import.meta.env?.VITE_API_URL;
const socketBase = import.meta.env?.VITE_SOCKET_URL;

export function apiUrl(path: string): string {
  return resolveApiUrl(path, apiBase);
}

export function socketUrl(): string {
  return resolveSocketUrl(apiBase, socketBase);
}
