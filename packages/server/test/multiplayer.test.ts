import { io, type Socket } from "socket.io-client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { ClientTable } from "../../shared/protocol.ts";

process.env.NODE_ENV = "production";
delete process.env.DATABASE_URL;
delete process.env.CURSOR_APP_ID;
process.env.SHARK_TEST = "1";

const { start } = await import("../src/index.ts");

interface Guest {
  id: number;
  sessionKey: string;
  name: string;
}

describe("multiplayer reconnect", () => {
  let base = "";
  let close: (() => Promise<void>) | null = null;
  const sockets: Socket[] = [];

  beforeAll(async () => {
    const running = await start({ port: 0, mode: "test" });
    base = `http://127.0.0.1:${running.port}`;
    close = running.close;
  });

  afterAll(async () => {
    for (const socket of sockets) socket.close();
    await close?.();
  });

  it("restores a mid-hand seat and hides opponent hole cards", async () => {
    const alpha = await guest(base);
    const bravo = await guest(base);
    expect(alpha.id).not.toBe(bravo.id);

    const socketA = await connect(base, alpha.sessionKey);
    const socketB = await connect(base, bravo.sessionKey);
    sockets.push(socketA, socketB);

    const seenA = waitFor(socketA, (table) => holeCount(table, alpha.id) === 2);
    const seenB = waitFor(socketB, (table) => holeCount(table, bravo.id) === 2);
    socketA.emit("join", { tableId: "duo" });
    socketB.emit("join", { tableId: "duo" });
    socketA.emit("sit", { tableId: "duo", seat: 0, buyIn: 20_000 });
    socketB.emit("sit", { tableId: "duo", seat: 1, buyIn: 20_000 });

    const firstA = await seenA;
    const firstB = await seenB;
    const heroA = firstA.seats.find((seat) => seat.playerId === alpha.id);
    const heroB = firstB.seats.find((seat) => seat.playerId === bravo.id);
    expect(heroA?.holeCards).toHaveLength(2);
    expect(heroB?.holeCards).toHaveLength(2);
    expect(firstA.seats.find((seat) => seat.playerId === bravo.id)?.holeCards).toBeNull();
    expect(firstB.seats.find((seat) => seat.playerId === alpha.id)?.holeCards).toBeNull();
    expect(firstA.street).toBe("PREFLOP");
    expect(firstA.board).toEqual([]);
    expect(JSON.stringify(firstA).includes(JSON.stringify(heroB?.holeCards))).toBe(false);

    socketA.disconnect();
    const again = await connect(base, alpha.sessionKey);
    sockets.push(again);
    const restored = waitFor(
      again,
      (table) => holeCount(table, alpha.id) === 2 && table.street === firstA.street,
    );
    again.emit("join", { tableId: "duo" });
    const back = await restored;
    expect(back.seats.find((seat) => seat.playerId === alpha.id)?.holeCards).toEqual(heroA?.holeCards);
    expect(back.seats.find((seat) => seat.playerId === bravo.id)?.holeCards).toBeNull();
    expect(back.pot).toBe(firstA.pot);
    expect(back.board).toEqual(firstA.board);
    expect(back.street).toBe(firstA.street);
    expect(back.seats.find((seat) => seat.playerId === alpha.id)?.stack).toBe(heroA?.stack);
  });
});

async function guest(base: string): Promise<Guest> {
  const response = await fetch(`${base}/api/guest`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "{}",
  });
  if (!response.ok) throw new Error(await response.text());
  return response.json() as Promise<Guest>;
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
      reject(error);
    });
  });
}

function waitFor(socket: Socket, predicate: (table: ClientTable) => boolean): Promise<ClientTable> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("timed out waiting for table state")), 8_000);
    const onTable = (table: ClientTable) => {
      if (!predicate(table)) return;
      clearTimeout(timer);
      socket.off("table", onTable);
      resolve(table);
    };
    socket.on("table", onTable);
  });
}

function holeCount(table: ClientTable, playerId: number): number {
  return table.seats.find((seat) => seat.playerId === playerId)?.holeCards?.length ?? 0;
}
