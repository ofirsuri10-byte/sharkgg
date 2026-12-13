import { io, type Socket } from "socket.io-client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { ClientTable } from "../../shared/protocol.ts";

process.env.NODE_ENV = "production";
delete process.env.DATABASE_URL;
delete process.env.CURSOR_APP_ID;
process.env.SHARK_TEST = "1";

const server = await import("../src/index.ts");
const players = await import("../src/players.ts");
const { clubFor } = await import("../src/club.ts");
const { start, allowNewAccount, rateLimitSize, resetRateLimit } = server;
type Running = server.Running;

const START = 4_866_000;
const BUY = 20_000;

describe("seat and session guards", () => {
  let running: Running;
  let base = "";
  const sockets: Socket[] = [];

  beforeAll(async () => {
    running = await start({ port: 0, mode: "test" });
    base = `http://127.0.0.1:${running.port}`;
    resetRateLimit();
  });

  afterAll(async () => {
    for (const socket of sockets) socket.close();
    await running.close();
  });

  it("rejects a second seat for the same player without taking the server down", async () => {
    const player = await guest(base);
    const socket = await connect(base, player.sessionKey);
    sockets.push(socket);
    const errors: string[] = [];
    const tables: ClientTable[] = [];
    socket.on("error", (payload: { message?: string }) => {
      if (payload?.message) errors.push(payload.message);
    });
    socket.on("table", (table: ClientTable) => tables.push(table));
    socket.emit("join", { tableId: "duo" });
    await waitFor(() => tables.some((table) => table.tableId === "duo"));
    socket.emit("sit", { tableId: "duo", seat: 0, buyIn: BUY });
    socket.emit("sit", { tableId: "duo", seat: 1, buyIn: BUY });
    await waitFor(() => errors.length > 0 && latest(tables, player.id) === 1);
    expect(latest(tables, player.id)).toBe(1);
    const health = await fetch(`${base}/api/health`);
    expect(health.ok).toBe(true);
    const view = tables.at(-1)!;
    expect(view.seats.filter((seat) => seat.playerId === player.id)).toHaveLength(1);
    socket.emit("stand", { tableId: "duo" });
    await waitFor(() => latest(tables, player.id) === 0);
  });

  it("credits a stack only once when stand is sent twice", async () => {
    const player = await guest(base);
    const socket = await connect(base, player.sessionKey);
    sockets.push(socket);
    const balances: number[] = [];
    socket.on("player", (payload: { balance: number }) => balances.push(payload.balance));
    socket.emit("join", { tableId: "duo" });
    socket.emit("sit", { tableId: "duo", seat: 0, buyIn: BUY });
    await waitFor(() => balances.some((balance) => balance === START - BUY));
    socket.emit("stand", { tableId: "duo" });
    socket.emit("stand", { tableId: "duo" });
    await waitFor(() => balances.at(-1) === START);
    expect(balances.at(-1)).toBe(START);
    expect(Math.max(...balances)).toBe(START);
  });

  it("does not keep rooms or watchers for unknown tables", async () => {
    const player = await guest(base);
    const socket = await connect(base, player.sessionKey);
    sockets.push(socket);
    const errors: string[] = [];
    socket.on("error", (payload: { message?: string }) => {
      if (payload?.message) errors.push(payload.message);
    });
    const roomsBefore = running.stats().rooms;
    const watchersBefore = clubFor("production", "test").watcherSets();
    for (let i = 0; i < 30; i++) socket.emit("join", { tableId: `missing-table-${i}` });
    await waitFor(() => errors.length >= 30);
    expect(running.stats().rooms).toBe(roomsBefore);
    expect(clubFor("production", "test").watcherSets()).toBe(watchersBefore);
    socket.disconnect();
    await waitFor(() => running.stats().sockets >= 0);
    expect(running.stats().rooms).toBe(roomsBefore);
    expect(clubFor("production", "test").watcherSets()).toBe(watchersBefore);
  });

  it("caps sockets opened with one key", async () => {
    const player = await guest(base);
    const opened: Socket[] = [];
    for (let i = 0; i < 3; i++) opened.push(await connect(base, player.sessionKey));
    sockets.push(...opened);
    await expect(connect(base, player.sessionKey)).rejects.toThrow(/too many connections/i);
  });

  it("ignores a spoofed forwarding header and forgets old limit entries", () => {
    resetRateLimit();
    let allowed = 0;
    for (let i = 0; i < 25; i++) if (allowNewAccount("203.0.113.9")) allowed += 1;
    expect(allowed).toBe(20);
    resetRateLimit();
    for (let i = 0; i < 3_000; i++) allowNewAccount(`198.51.100.${i}`);
    expect(rateLimitSize()).toBeLessThanOrEqual(2_001);
    resetRateLimit();
  });

  it("rate-limits new accounts from the socket address, not the first forwarding hop", async () => {
    resetRateLimit();
    let limited = 0;
    let ok = 0;
    for (let i = 0; i < 25; i++) {
      const response = await fetch(`${base}/api/guest`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-forwarded-for": `10.1.1.${i}` },
        body: "{}",
      });
      if (response.status === 429) limited += 1;
      else if (response.ok) ok += 1;
    }
    expect(ok).toBe(20);
    expect(limited).toBe(5);
    resetRateLimit();
  });

  it("expires a key and revokes it on sign-out", async () => {
    const player = await guest(base);
    await players.expireSessionForTests(player.sessionKey);
    expect(await players.playerBySession(player.sessionKey)).toBeNull();
    const fresh = await guest(base);
    const response = await fetch(`${base}/api/signout`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ sessionKey: fresh.sessionKey }),
    });
    expect(response.ok).toBe(true);
    expect(await players.playerBySession(fresh.sessionKey)).toBeNull();
    await players.revokeSession(fresh.sessionKey);
    await expect(connect(base, fresh.sessionKey)).rejects.toThrow(/unauthorized/i);
  });

  it("refuses a key that belongs to a different signed-in identity", () => {
    expect(players.keyAllowed({ identitySub: "user:a" }, { verified: true, sub: "user:a" }, true)).toBe(true);
    expect(players.keyAllowed({ identitySub: "user:a" }, { verified: true, sub: "user:b" }, true)).toBe(false);
    expect(players.keyAllowed({ identitySub: null }, { verified: true, sub: "user:b" }, true)).toBe(false);
    expect(players.keyAllowed({ identitySub: "user:a" }, { verified: true, sub: "user:b" }, false)).toBe(true);
  });

  it("logs unhandled rejections instead of leaving the process without a handler", () => {
    expect(process.listeners("unhandledRejection").length).toBeGreaterThan(0);
  });

  it("answers the health check and echoes only allowed cross-origin requests", async () => {
    const health = await fetch(`${base}/health`);
    expect(health.status).toBe(200);
    expect(await health.json()).toEqual({ ok: true });
    process.env.CORS_ORIGIN = "https://sharkgg.vercel.app,https://*.vercel.app";
    const allowed = await fetch(`${base}/api/health`, {
      method: "OPTIONS",
      headers: { origin: "https://sharkgg-git-main.vercel.app", "access-control-request-method": "GET" },
    });
    expect(allowed.status).toBe(204);
    expect(allowed.headers.get("access-control-allow-origin")).toBe("https://sharkgg-git-main.vercel.app");
    expect(allowed.headers.get("access-control-allow-credentials")).toBe("true");
    const blocked = await fetch(`${base}/api/health`, {
      method: "OPTIONS",
      headers: { origin: "https://evil.example", "access-control-request-method": "GET" },
    });
    expect(blocked.headers.get("access-control-allow-origin")).toBeNull();
    delete process.env.CORS_ORIGIN;
  });
});

async function guest(base: string): Promise<{ id: number; sessionKey: string }> {
  const response = await fetch(`${base}/api/guest`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "{}",
  });
  if (!response.ok) throw new Error(await response.text());
  return response.json() as Promise<{ id: number; sessionKey: string }>;
}

function connect(base: string, sessionKey: string): Promise<Socket> {
  return new Promise((resolve, reject) => {
    const socket = io(base, { auth: { sessionKey }, transports: ["websocket"], forceNew: true });
    const timer = setTimeout(() => reject(new Error("socket timeout")), 8_000);
    socket.on("connect", () => {
      clearTimeout(timer);
      resolve(socket);
    });
    socket.on("connect_error", (error) => {
      clearTimeout(timer);
      socket.close();
      reject(error);
    });
  });
}

async function waitFor(predicate: () => boolean): Promise<void> {
  const started = Date.now();
  while (!predicate()) {
    if (Date.now() - started > 8_000) throw new Error("timed out");
    await new Promise((resolve) => setTimeout(resolve, 30));
  }
}

function latest(tables: ClientTable[], playerId: number): number {
  const table = tables.at(-1);
  if (!table) return 0;
  return table.seats.filter((seat) => seat.playerId === playerId).length;
}
