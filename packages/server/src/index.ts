import { createReadStream, existsSync } from "node:fs";
import { stat } from "node:fs/promises";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Server } from "socket.io";
import { getIdentity } from "../../../cursor/identity.js";
import type { PlayerSnapshot } from "../../shared/protocol.ts";
import { activeClubs, readyClub, type Club } from "./club.ts";
import { clientAddress, originAllowed } from "./cors.ts";
import { ensureClub } from "./economy.ts";
import {
  cleanName,
  createGuest,
  createOrResumeIdentity,
  identityHeaderPresent,
  keyAllowed,
  playerBySession,
  pokerNick,
  readBalance,
  recentHands,
  renamePlayer,
  resumeSession,
  revokeSession,
  snapshot,
  type PlayerRow,
} from "./players.ts";

function staticRoot(): string {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const publicDir = path.resolve(here, "../../../public");
  const webDist = path.resolve(here, "../../../apps/web/dist");
  if (existsSync(path.join(publicDir, "index.html"))) return publicDir;
  return webDist;
}

const ROOT = staticRoot();
const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webp": "image/webp",
  ".json": "application/json; charset=utf-8",
  ".woff2": "font/woff2",
  ".ico": "image/x-icon",
};

interface IdentityLike {
  verified: boolean;
  stage?: string;
  kind?: string;
  sub?: string;
  name?: string;
}

export interface Running {
  port: number;
  close: () => Promise<void>;
  stats: () => { rooms: number; sockets: number };
}

const MAX_SOCKETS_PER_PLAYER = 3;

export async function start(options: { port?: number; mode?: "club" | "test" } = {}): Promise<Running> {
  installProcessHooks();
  const mode = options.mode ?? (process.env.SHARK_TEST === "1" ? "test" : "club");
  const port = options.port ?? Number(process.env.PORT ?? 3001);
  await readyClub(mode === "test" ? "production" : "production", mode);
  const httpServer = createServer((req, res) => {
    void handle(req, res, mode).catch((error: unknown) => {
      const message = error instanceof Error ? error.message : "error";
      console.error(safeError(error));
      if (!res.headersSent) sendJson(res, 500, { error: message === "body too large" ? message : "Something went wrong." });
    });
  });
  const io = new Server(httpServer, {
    cors: socketCors(),
    maxHttpBufferSize: 20_000,
  });
  const socketsByPlayer = new Map<string, Set<import("socket.io").Socket>>();
  io.use(async (socket, next) => {
    try {
      const key = socket.handshake.auth?.sessionKey;
      if (typeof key !== "string" || key.length < 20 || key.length > 200) {
        next(new Error("unauthorized"));
        return;
      }
      const player = await playerBySession(key);
      if (!player) {
        next(new Error("unauthorized"));
        return;
      }
      const headerOn = identityHeaderPresent(socket.request.headers);
      if (headerOn) {
        const identity = (await getIdentity(socket.request)) as IdentityLike;
        if (!keyAllowed(player, identity, true)) {
          next(new Error("unauthorized"));
          return;
        }
      }
      const bucket = `${player.stage}:${player.id}`;
      const open = socketsByPlayer.get(bucket);
      if (open && open.size >= MAX_SOCKETS_PER_PLAYER) {
        next(new Error("too many connections"));
        return;
      }
      socket.data.playerId = player.id;
      socket.data.stage = player.stage;
      socket.data.name = player.name;
      socket.data.balance = player.balance;
      socket.data.bucket = bucket;
      next();
    } catch {
      next(new Error("unauthorized"));
    }
  });

  const tables = new Map<string, Set<import("socket.io").Socket>>();
  const joined = new Map<string, string>();

  const pushTable = (club: Club, tableId: string): void => {
    const room = tables.get(`${club.stage}:${tableId}`);
    if (!room) return;
    for (const socket of room) {
      const view = club.view(tableId, socket.data.playerId as number);
      if (view) socket.emit("table", view);
    }
  };
  const lobbySoon = new Map<string, ReturnType<typeof setTimeout>>();
  const emitLobby = (club: Club, socket: import("socket.io").Socket): void => {
    socket.emit(
      "lobby",
      club.lobby(socket.data.playerId as number, Number(socket.data.balance ?? 0), String(socket.data.name ?? "")),
    );
  };
  const scheduleLobby = (club: Club): void => {
    if (lobbySoon.has(club.stage)) return;
    lobbySoon.set(
      club.stage,
      setTimeout(() => {
        lobbySoon.delete(club.stage);
        for (const socket of io.sockets.sockets.values()) {
          if (socket.data.stage === club.stage) emitLobby(club, socket);
        }
      }, 400),
    );
  };
  const rememberBalance = async (socket: import("socket.io").Socket, playerId: number, stage: string) => {
    const balance = await readBalance(playerId, stage);
    socket.data.balance = balance;
    socket.emit("player", { id: playerId, name: socket.data.name, balance, bonus: 0 });
    return balance;
  };

  const dropRoom = (tableStage: string, tableId: string, socket: import("socket.io").Socket): void => {
    const key = `${tableStage}:${tableId}`;
    const room = tables.get(key);
    if (!room) return;
    room.delete(socket);
    if (room.size === 0) tables.delete(key);
  };

  io.on("connection", (socket) => {
    const stage = socket.data.stage as string;
    const playerId = socket.data.playerId as number;
    const bucket = String(socket.data.bucket ?? `${stage}:${playerId}`);
    const open = socketsByPlayer.get(bucket) ?? new Set();
    if (open.size >= MAX_SOCKETS_PER_PLAYER) {
      socket.disconnect(true);
      return;
    }
    open.add(socket);
    socketsByPlayer.set(bucket, open);
    const club = () => readyClub(stage, mode);
    const on = (event: string, handler: (body: Record<string, unknown>) => Promise<void> | void) => {
      socket.on(event, (body: Record<string, unknown>) => {
        void Promise.resolve(handler(body ?? {})).catch((error: unknown) => {
          console.error(`socket ${event}: ${safeError(error)}`);
          socket.emit("error", { message: "Something went wrong." });
        });
      });
    };
    void club()
      .then(async (live) => {
        live.connect(playerId, true);
        await ensureClub(stage, playerId).catch(() => undefined);
        socket.data.balance = await readBalance(playerId, stage);
        socket.emit("player", { id: playerId, name: socket.data.name, balance: socket.data.balance, bonus: 0 });
        emitLobby(live, socket);
      })
      .catch((error: unknown) => {
        console.error(`socket welcome: ${safeError(error)}`);
      });

    on("setRole", async (body) => {
      const live = await club();
      const error = live.setRole(playerId, typeof body.role === "string" ? body.role : "");
      if (error) socket.emit("error", { message: error });
      emitLobby(live, socket);
    });

    on("sendOut", async (body) => {
      const live = await club();
      const error = live.sendChips(playerId, String(socket.data.name ?? "Player"), Number(body.memberId), Number(body.amount));
      if (error) socket.emit("error", { message: error });
      emitLobby(live, socket);
    });

    on("claimBack", async (body) => {
      const live = await club();
      const error = live.claimChips(playerId, String(socket.data.name ?? "Player"), Number(body.memberId), Number(body.amount));
      if (error) socket.emit("error", { message: error });
      emitLobby(live, socket);
    });

    on("chipRequest", async (body) => {
      const live = await club();
      const error = live.requestChips(playerId, String(socket.data.name ?? "Player"), Number(body.amount));
      if (error) socket.emit("error", { message: error });
      emitLobby(live, socket);
    });

    on("notice", async (body) => {
      const live = await club();
      const error = live.setNotice(playerId, typeof body.text === "string" ? body.text : "");
      if (error) socket.emit("error", { message: error });
      emitLobby(live, socket);
    });

    on("jackpot", async (body) => {
      const live = await club();
      const error = live.addJackpot(playerId, Number(body.amount));
      if (error) socket.emit("error", { message: error });
      emitLobby(live, socket);
    });

    on("create", async (body) => {
      const live = await club();
      const kind = typeof body.variant === "string" ? body.variant : "NLH";
      live.createCash(kind);
      scheduleLobby(live);
    });

    on("join", async (body) => {
      const tableId = cleanId(body.tableId);
      if (!tableId) return;
      const live = await club();
      if (!live.hasTable(tableId)) {
        socket.emit("error", { message: "That table is not open." });
        return;
      }
      const previous = joined.get(socket.id);
      if (previous && previous !== tableId) {
        dropRoom(stage, previous, socket);
        live.unwatch(previous, playerId);
      }
      joined.set(socket.id, tableId);
      let room = tables.get(`${stage}:${tableId}`);
      if (!room) {
        room = new Set();
        tables.set(`${stage}:${tableId}`, room);
      }
      room.add(socket);
      live.watch(tableId, playerId);
      const view = live.view(tableId, playerId);
      if (view) socket.emit("table", view);
    });

    on("sit", async (body) => {
      const live = await club();
      const tableId = cleanId(body.tableId) ?? joined.get(socket.id);
      if (!tableId || !live.hasTable(tableId)) return;
      const error = await live.sit(playerId, socket.data.name as string, tableId, Number(body.seat), Number(body.buyIn));
      if (error) socket.emit("error", { message: error });
      await rememberBalance(socket, playerId, stage);
      pushTable(live, tableId);
      scheduleLobby(live);
    });

    on("stand", async (body) => {
      const live = await club();
      const tableId = cleanId(body.tableId) ?? joined.get(socket.id);
      if (!tableId || !live.hasTable(tableId)) return;
      const error = await live.stand(playerId, tableId);
      if (error) socket.emit("error", { message: error });
      await rememberBalance(socket, playerId, stage);
      pushTable(live, tableId);
      scheduleLobby(live);
    });

    on("action", async (body) => {
      const live = await club();
      const tableId = cleanId(body.tableId) ?? joined.get(socket.id);
      if (!tableId || typeof body.type !== "string" || !live.hasTable(tableId)) return;
      const action = body.type === "bet" || body.type === "raise"
        ? { type: body.type as "bet" | "raise", to: Number(body.to) }
        : { type: body.type as "fold" | "check" | "call" | "allin" };
      if (typeof body.turnSeq !== "number" || !Number.isInteger(body.turnSeq)) {
        socket.emit("error", { message: "BAD_REQUEST" });
        return;
      }
      const error = live.act(playerId, tableId, action, body.turnSeq);
      if (error) socket.emit("error", { message: error });
      pushTable(live, tableId);
    });

    on("preaction", async (body) => {
      const live = await club();
      const tableId = cleanId(body.tableId) ?? joined.get(socket.id);
      if (!tableId || !live.hasTable(tableId)) return;
      const modeName = body.mode === "checkfold" || body.mode === "check" || body.mode === "callany" ? body.mode : null;
      live.setPreaction(playerId, tableId, modeName);
      pushTable(live, tableId);
    });

    on("rebuy", async (body) => {
      const live = await club();
      const tableId = cleanId(body.tableId) ?? joined.get(socket.id);
      if (!tableId || !live.hasTable(tableId)) return;
      const error = await live.rebuy(playerId, tableId, Number(body.amount));
      if (error) socket.emit("error", { message: error });
      await rememberBalance(socket, playerId, stage);
      pushTable(live, tableId);
    });

    on("topup", async (body) => {
      const live = await club();
      const tableId = cleanId(body.tableId) ?? joined.get(socket.id);
      if (!tableId || !live.hasTable(tableId)) return;
      const error = await live.topUp(playerId, tableId, Number(body.amount));
      if (error) socket.emit("error", { message: error });
      await rememberBalance(socket, playerId, stage);
      pushTable(live, tableId);
    });

    on("sitout", async (body) => {
      const live = await club();
      const tableId = cleanId(body.tableId) ?? joined.get(socket.id);
      if (!tableId || !live.hasTable(tableId)) return;
      await live.sitOut(playerId, tableId, Boolean(body.out));
      pushTable(live, tableId);
    });

    on("rename", async (body) => {
      if (typeof body.name !== "string") return;
      const player = await playerBySessionKey(socket);
      if (!player) return;
      const updated = await renamePlayer(player, body.name);
      socket.data.name = updated.name;
      socket.data.balance = updated.balance;
      const live = await club();
      live.rename(playerId, updated.name);
      socket.emit("player", { id: updated.id, name: updated.name, balance: updated.balance, bonus: updated.bonus });
    });

    on("disconnect", async () => {
      open.delete(socket);
      if (open.size === 0) socketsByPlayer.delete(bucket);
      const live = await club();
      live.connect(playerId, false);
      const tableId = joined.get(socket.id);
      if (tableId) {
        dropRoom(stage, tableId, socket);
        live.unwatch(tableId, playerId);
        if (live.hasTable(tableId)) pushTable(live, tableId);
      }
      joined.delete(socket.id);
    });
  });

  const timer = setInterval(() => {
    for (const club of activeClubs()) {
      if (club.mode !== mode) continue;
      const changed = club.tick();
      for (const tableId of changed) pushTable(club, tableId);
    }
  }, mode === "test" ? 40 : 200);
  const lobbyTimer = setInterval(() => {
    for (const club of activeClubs()) {
      if (club.mode !== mode) continue;
      for (const socket of io.sockets.sockets.values()) {
        if (socket.data.stage === club.stage) emitLobby(club, socket);
      }
    }
  }, 5_000);

  await new Promise<void>((resolve) => httpServer.listen(port, "0.0.0.0", resolve));
  const address = httpServer.address();
  const bound = typeof address === "object" && address ? address.port : port;
  return {
    port: bound,
      close: async () => {
        clearInterval(timer);
        clearInterval(lobbyTimer);
        for (const pending of lobbySoon.values()) clearTimeout(pending);
        lobbySoon.clear();
        await new Promise<void>((resolve) => io.close(() => resolve()));
        if (httpServer.listening) {
          await new Promise<void>((resolve) => httpServer.close(() => resolve()));
        }
      },
      stats: () => ({ rooms: tables.size, sockets: io.sockets.sockets.size }),
  };

  async function playerBySessionKey(socket: import("socket.io").Socket): Promise<PlayerRow | null> {
    const key = socket.handshake.auth?.sessionKey;
    if (typeof key !== "string") return null;
    return playerBySession(key);
  }
}

async function handle(req: IncomingMessage, res: ServerResponse, mode: "club" | "test"): Promise<void> {
  const url = new URL(req.url ?? "/", "http://localhost");
  const cors = applyCors(req, res);
  if (req.method === "OPTIONS") {
    if (cors) {
      res.setHeader("Access-Control-Allow-Methods", "GET, HEAD, POST, OPTIONS");
      res.setHeader("Access-Control-Allow-Headers", "content-type, x-session-key");
    }
    res.writeHead(204);
    res.end();
    return;
  }
  if ((req.method === "GET" || req.method === "HEAD") && (url.pathname === "/api/health" || url.pathname === "/health")) {
    sendJson(res, 200, { ok: true });
    return;
  }
  if (req.method === "POST" && (url.pathname === "/api/session" || url.pathname === "/api/guest")) {
    if (limited(req)) {
      sendJson(res, 429, { error: "Too many new seats. Wait a moment." });
      return;
    }
    const identity = (await getIdentity(req)) as IdentityLike;
    const stage = identity.verified && identity.stage ? identity.stage : process.env.CURSOR_APP_ID ? "production" : "local";
    await readyClub(stage, mode);
    const body = (await readJson(req)) as { sessionKey?: string };
    const headerOn = identityHeaderPresent(req.headers);
    let payload: PlayerSnapshot;
    if (url.pathname === "/api/guest") {
      const created = await createGuest(stage);
      payload = snapshot(created.player, created.sessionKey);
    } else if (typeof body.sessionKey === "string" && body.sessionKey.length >= 20) {
      const resumed = await resumeSession(body.sessionKey);
      if (resumed && resumed.player.stage === stage && keyAllowed(resumed.player, identity, headerOn)) {
        payload = snapshot(resumed.player, resumed.sessionKey);
      } else payload = await openAccount(identity, stage);
    } else {
      payload = await openAccount(identity, stage);
    }
    sendJson(res, 200, payload);
    return;
  }
  if (req.method === "POST" && url.pathname === "/api/signout") {
    const body = (await readJson(req)) as { sessionKey?: string };
    if (typeof body.sessionKey === "string" && body.sessionKey.length >= 20) await revokeSession(body.sessionKey);
    sendJson(res, 200, { ok: true });
    return;
  }
  if (req.method === "POST" && url.pathname === "/api/qa/scenario") {
    if (process.env.QA_TOOLS !== "1" || process.env.CURSOR_APP_ID) {
      sendJson(res, 404, { error: "Not found" });
      return;
    }
    const body = (await readJson(req)) as { name?: string; sessionKey?: string };
    const name = body.name;
    if (name !== "preflop" && name !== "turn" && name !== "plo5" && name !== "showdown") {
      sendJson(res, 400, { error: "Unknown scenario" });
      return;
    }
    if (typeof body.sessionKey !== "string") {
      sendJson(res, 401, { error: "unauthorized" });
      return;
    }
    const player = await playerBySession(body.sessionKey);
    if (!player) {
      sendJson(res, 401, { error: "unauthorized" });
      return;
    }
    const club = await readyClub(player.stage, mode);
    const tableId = await club.prepareScenario(player.id, name, player.name);
    sendJson(res, 200, { tableId });
    return;
  }
  if (req.method === "GET" && url.pathname === "/api/history") {
    const header = req.headers["x-session-key"];
    const key = Array.isArray(header) ? header[0] : header;
    if (!key) {
      sendJson(res, 401, { error: "unauthorized" });
      return;
    }
    const player = await playerBySession(key);
    if (!player) {
      sendJson(res, 401, { error: "unauthorized" });
      return;
    }
    const tableId = cleanId(url.searchParams.get("tableId"));
    if (!tableId) {
      sendJson(res, 400, { error: "Missing table" });
      return;
    }
    const rows = await recentHands(player.stage, tableId);
    sendJson(res, 200, {
      hands: rows.map((row) => ({
        id: row.id,
        tableId,
        playedAt: row.playedAt,
        board: row.board,
        pot: row.pot,
        rake: row.rake,
        winners: row.summary,
      })),
    });
    return;
  }
  if (req.method === "GET") {
    await serveStatic(url.pathname, res);
    return;
  }
  sendJson(res, 404, { error: "Not found" });
}

async function openAccount(identity: IdentityLike, stage: string): Promise<PlayerSnapshot> {
  if (identity.verified && identity.sub && identity.kind === "person") {
    const created = await createOrResumeIdentity(stage, identity.sub, pokerNick());
    return snapshot(created.player, created.sessionKey);
  }
  if (identity.verified && identity.sub && identity.kind === "key") {
    const created = await createOrResumeIdentity(stage, identity.sub, cleanName(identity.name || "Caller"));
    return snapshot(created.player, created.sessionKey);
  }
  const created = await createGuest(stage);
  return snapshot(created.player, created.sessionKey);
}

const hits = new Map<string, { n: number; t: number }>();
const RATE_WINDOW_MS = 60_000;
const RATE_LIMIT = 20;
const RATE_MAP_MAX = 2_000;

export function resetRateLimit(): void {
  hits.clear();
}

export function rateLimitSize(): number {
  return hits.size;
}

export function allowNewAccount(remoteAddress: string): boolean {
  const now = Date.now();
  for (const [key, row] of hits) {
    if (now - row.t > RATE_WINDOW_MS) hits.delete(key);
  }
  while (hits.size > RATE_MAP_MAX) {
    const oldest = hits.keys().next().value;
    if (oldest === undefined) break;
    hits.delete(oldest);
  }
  const key = remoteAddress.slice(0, 64) || "local";
  const row = hits.get(key);
  if (!row || now - row.t > RATE_WINDOW_MS) {
    hits.set(key, { n: 1, t: now });
    return true;
  }
  row.n += 1;
  return row.n <= RATE_LIMIT;
}

function limited(req: IncomingMessage): boolean {
  return !allowNewAccount(clientAddress(req));
}

function socketCors(): { origin: false } | { origin: (origin: string | undefined, callback: (err: Error | null, ok?: boolean) => void) => void; credentials: true } {
  const configured = process.env.CORS_ORIGIN?.trim() ?? "";
  if (configured === "") return { origin: false };
  return {
    origin(origin, callback) {
      callback(null, originAllowed(origin, configured));
    },
    credentials: true,
  };
}

function applyCors(req: IncomingMessage, res: ServerResponse): boolean {
  const configured = process.env.CORS_ORIGIN?.trim() ?? "";
  if (configured === "") return false;
  const origin = req.headers.origin;
  if (typeof origin !== "string" || !originAllowed(origin, configured)) return false;
  res.setHeader("Access-Control-Allow-Origin", origin);
  res.setHeader("Access-Control-Allow-Credentials", "true");
  res.setHeader("Vary", "Origin");
  return true;
}

function safeError(error: unknown): string {
  const message = error instanceof Error ? `${error.name}: ${error.message}` : "unknown error";
  return message.replace(/[A-Za-z0-9_-]{24,}/g, "[redacted]").slice(0, 180);
}

let processHooksInstalled = false;
function installProcessHooks(): void {
  if (processHooksInstalled) return;
  processHooksInstalled = true;
  process.on("unhandledRejection", (reason) => {
    console.error(`unhandled rejection: ${safeError(reason)}`);
  });
  process.on("uncaughtException", (error) => {
    console.error(`uncaught exception: ${safeError(error)}`);
  });
}

function cleanId(value: unknown): string | null {
  if (typeof value !== "string") return null;
  return /^[a-z0-9-]{1,40}$/.test(value) ? value : null;
}

async function readJson(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buf.length;
    if (size > 8_000) throw new Error("body too large");
    chunks.push(buf);
  }
  if (size === 0) return {};
  return JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown;
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "private, no-store",
    "content-length": Buffer.byteLength(payload),
  });
  res.end(payload);
}

async function serveStatic(pathname: string, res: ServerResponse): Promise<void> {
  const requested = pathname === "/" ? "/index.html" : pathname;
  const decoded = decodeURIComponent(requested);
  const full = path.resolve(ROOT, `.${decoded}`);
  if (!full.startsWith(ROOT)) {
    sendJson(res, 404, { error: "Not found" });
    return;
  }
  let file = full;
  try {
    const info = await stat(file);
    if (info.isDirectory()) file = path.join(file, "index.html");
    await stat(file);
  } catch {
    file = path.join(ROOT, "index.html");
  }
  if (!file.startsWith(ROOT)) {
    sendJson(res, 404, { error: "Not found" });
    return;
  }
  const type = TYPES[path.extname(file)] ?? "application/octet-stream";
  res.writeHead(200, { "content-type": type, "cache-control": "no-cache" });
  createReadStream(file).pipe(res);
}

const isDirect = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname);
if (isDirect) {
  start()
    .then((running) => {
      console.log(`SharkGG listening on ${running.port}`);
    })
    .catch((error: unknown) => {
      console.error(error instanceof Error ? error.message : "failed to start");
      process.exitCode = 1;
    });
}
