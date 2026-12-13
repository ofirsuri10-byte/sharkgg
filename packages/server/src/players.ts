import { createHash, randomBytes, randomInt } from "node:crypto";
import type { IncomingHttpHeaders } from "node:http";
import type { PlayerSnapshot } from "../../shared/protocol.ts";
import { asInt, sql } from "./db.ts";

const START_BALANCE = 4_866_000;

const NICKS = [
  "Reef", "Nova", "Kira", "Milo", "Aria", "Jun", "Rex", "Luna", "Nico", "Vera",
  "Otto", "Ivy", "Cole", "Noa", "Remy", "Sable", "Quinn", "Wynn", "Jade", "Beck",
];

export interface PlayerRow {
  id: number;
  stage: string;
  name: string;
  balance: number;
  bonus: number;
  identitySub: string | null;
}

export function hashSession(key: string): string {
  return createHash("sha256").update(key).digest("hex");
}

export function mintSessionKey(): string {
  return randomBytes(32).toString("base64url");
}

export function pokerNick(): string {
  return `${NICKS[randomInt(0, NICKS.length)]} ${randomInt(10, 99)}`;
}

export function cleanName(input: string): string {
  const cleaned = input.replace(/[^\p{L}\p{N} _.'-]/gu, "").trim().slice(0, 14);
  return cleaned.length >= 2 ? cleaned : pokerNick();
}

function mapPlayer(row: Record<string, unknown>): PlayerRow {
  return {
    id: asInt(row.id),
    stage: String(row.stage),
    name: String(row.display_name),
    balance: asInt(row.balance),
    bonus: asInt(row.bonus_balance),
    identitySub: row.identity_sub == null ? null : String(row.identity_sub),
  };
}

export function snapshot(player: PlayerRow, sessionKey: string): PlayerSnapshot {
  return {
    id: player.id,
    name: player.name,
    balance: player.balance,
    bonus: player.bonus,
    sessionKey,
  };
}

const SESSION_TTL = "30 days";

/** A key may be used for this caller. Identity headers must match the account that owns the key. */
export function keyAllowed(
  player: { identitySub: string | null },
  identity: { verified: boolean; sub?: string },
  identityHeaderPresent: boolean,
): boolean {
  if (!identityHeaderPresent) return true;
  if (!identity.verified || !identity.sub) return false;
  return player.identitySub === identity.sub;
}

export function identityHeaderPresent(headers: IncomingHttpHeaders | undefined): boolean {
  if (!headers) return false;
  const v2 = headers["x-cursor-identity-v2"];
  const v1 = headers["x-cursor-identity"];
  const value = (Array.isArray(v2) ? v2[0] : v2) || (Array.isArray(v1) ? v1[0] : v1);
  return typeof value === "string" && value.length > 0;
}

export async function playerBySession(key: string): Promise<PlayerRow | null> {
  const rows = await sql(
    `select p.id, p.stage, p.display_name, p.balance, p.bonus_balance, p.identity_sub
     from session_keys k
     join players p on p.id = k.player_id
     where k.key_hash = $1 and k.expires_at > now()`,
    [hashSession(key)],
  );
  return rows[0] ? mapPlayer(rows[0]) : null;
}

/** Sliding renewal. Keys older than 7 days are rotated; the previous key stops working. */
export async function resumeSession(key: string): Promise<{ player: PlayerRow; sessionKey: string } | null> {
  const player = await playerBySession(key);
  if (!player) return null;
  const age = await sql<{ created_at: string }>(
    `select created_at from session_keys where key_hash = $1 and expires_at > now()`,
    [hashSession(key)],
  );
  const created = age[0] ? new Date(String(age[0].created_at)).getTime() : Date.now();
  if (Date.now() - created > 7 * 24 * 60 * 60 * 1000) {
    const rotated = await rotateSession(key);
    if (rotated) return { player, sessionKey: rotated };
    return null;
  }
  await sql(
    `update session_keys set expires_at = now() + interval '${SESSION_TTL}'
     where key_hash = $1 and expires_at > now()`,
    [hashSession(key)],
  );
  return { player, sessionKey: key };
}

async function rotateSession(key: string): Promise<string | null> {
  const next = mintSessionKey();
  const rows = await sql(
    `with deleted as (
       delete from session_keys
       where key_hash = $1 and expires_at > now()
       returning player_id
     )
     insert into session_keys (key_hash, player_id, expires_at)
     select $2, player_id, now() + interval '${SESSION_TTL}' from deleted
     returning player_id`,
    [hashSession(key), hashSession(next)],
  );
  return rows[0] ? next : null;
}

export async function revokeSession(key: string): Promise<void> {
  await sql(`delete from session_keys where key_hash = $1`, [hashSession(key)]);
}

export async function expireSessionForTests(key: string): Promise<void> {
  await sql(
    `update session_keys set expires_at = now() - interval '1 minute' where key_hash = $1`,
    [hashSession(key)],
  );
}

export async function createGuest(stage: string, name = pokerNick()): Promise<{ player: PlayerRow; sessionKey: string }> {
  const sessionKey = mintSessionKey();
  const inserted = await sql(
    `insert into players (stage, identity_sub, display_name, balance, bonus_balance)
     values ($1, null, $2, $3, 0)
     returning id, stage, display_name, balance, bonus_balance, identity_sub`,
    [stage, cleanName(name), START_BALANCE],
  );
  const player = mapPlayer(inserted[0]!);
  await sql(
    `insert into session_keys (key_hash, player_id, expires_at) values ($1, $2, now() + interval '30 days')`,
    [hashSession(sessionKey), player.id],
  );
  return { player, sessionKey };
}

export async function createOrResumeIdentity(
  stage: string,
  identitySub: string,
  suggestedName: string,
): Promise<{ player: PlayerRow; sessionKey: string }> {
  const existing = await sql(
    `select id, stage, display_name, balance, bonus_balance, identity_sub
     from players where identity_sub = $1 and stage = $2`,
    [identitySub, stage],
  );
  const sessionKey = mintSessionKey();
  let player: PlayerRow;
  if (existing[0]) {
    player = mapPlayer(existing[0]);
  } else {
    const inserted = await sql(
      `insert into players (stage, identity_sub, display_name, balance, bonus_balance)
       values ($1, $2, $3, $4, 0)
       returning id, stage, display_name, balance, bonus_balance, identity_sub`,
      [stage, identitySub, cleanName(suggestedName), START_BALANCE],
    );
    player = mapPlayer(inserted[0]!);
  }
  await sql(
    `insert into session_keys (key_hash, player_id, expires_at) values ($1, $2, now() + interval '30 days')`,
    [hashSession(sessionKey), player.id],
  );
  return { player, sessionKey };
}

export async function renamePlayer(player: PlayerRow, name: string): Promise<PlayerRow> {
  const rows = await sql(
    `update players set display_name = $1, updated_at = now()
     where id = $2 and stage = $3
     returning id, stage, display_name, balance, bonus_balance, identity_sub`,
    [cleanName(name), player.id, player.stage],
  );
  return mapPlayer(rows[0]!);
}

export async function debit(playerId: number, stage: string, amount: number): Promise<number | null> {
  if (!Number.isInteger(amount) || amount <= 0) return null;
  const rows = await sql(
    `update players set balance = balance - $1, updated_at = now()
     where id = $2 and stage = $3 and balance >= $1
     returning balance`,
    [amount, playerId, stage],
  );
  return rows[0] ? asInt(rows[0].balance) : null;
}

export async function credit(playerId: number, stage: string, amount: number): Promise<number> {
  if (!Number.isInteger(amount) || amount < 0) throw new Error("bad credit");
  const rows = await sql(
    `update players set balance = balance + $1, updated_at = now()
     where id = $2 and stage = $3
     returning balance`,
    [amount, playerId, stage],
  );
  if (!rows[0]) throw new Error("player missing");
  return asInt(rows[0].balance);
}

export async function readBalance(playerId: number, stage: string): Promise<number> {
  const rows = await sql(`select balance from players where id = $1 and stage = $2`, [playerId, stage]);
  if (!rows[0]) throw new Error("player missing");
  return asInt(rows[0].balance);
}

export async function saveSeat(stage: string, tableId: string, seat: number, playerId: number, stack: number, sittingOut: boolean): Promise<void> {
  await sql(
    `insert into table_seats (stage, table_id, seat, player_id, stack, sitting_out)
     values ($1, $2, $3, $4, $5, $6)
     on conflict (stage, table_id, seat)
     do update set stack = excluded.stack, sitting_out = excluded.sitting_out, updated_at = now()
     where table_seats.player_id = excluded.player_id`,
    [stage, tableId, seat, playerId, stack, sittingOut],
  );
}

export type SeatClaim = "seated" | "broke" | "taken";

/** Debit the buy-in and insert the seat in one statement. A lost race refunds and seats nobody. */
export async function claimSeat(stage: string, tableId: string, seat: number, playerId: number, buyIn: number): Promise<SeatClaim> {
  const rows = await sql<{ paid: number | string; seated: number | string }>(
    `with paid as (
       update players set balance = balance - $1, updated_at = now()
       where id = $2 and stage = $3 and balance >= $1
       returning id
     ),
     inserted as (
       insert into table_seats (stage, table_id, seat, player_id, stack, sitting_out)
       select $3, $4, $5, id, $1, false from paid
       where not exists (
         select 1 from table_seats s
         where s.stage = $3 and s.table_id = $4 and (s.seat = $5 or s.player_id = $2)
       )
       on conflict do nothing
       returning player_id
     ),
     refund as (
       update players set balance = balance + $1, updated_at = now()
       where id = $2
         and exists (select 1 from paid)
         and not exists (select 1 from inserted)
       returning id
     )
     select
       (select count(*)::int from paid) as paid,
       (select count(*)::int from inserted) as seated,
       (select count(*)::int from refund) as refunded`,
    [buyIn, playerId, stage, tableId, seat],
  );
  const seated = asInt(rows[0]?.seated ?? 0);
  const paid = asInt(rows[0]?.paid ?? 0);
  if (seated === 1) return "seated";
  if (paid === 0) return "broke";
  return "taken";
}

/** Delete the seat and credit its stack once. A second call finds nothing to credit. */
export async function creditRemovedSeat(stage: string, tableId: string, playerId: number): Promise<number> {
  const rows = await sql<{ stack: number | string }>(
    `with removed as (
       delete from table_seats
       where stage = $1 and table_id = $2 and player_id = $3
       returning stack, player_id
     ),
     credited as (
       update players p
       set balance = p.balance + removed.stack, updated_at = now()
       from removed
       where p.id = removed.player_id
       returning removed.stack as stack
     )
     select stack from credited`,
    [stage, tableId, playerId],
  );
  return rows[0] ? asInt(rows[0].stack) : 0;
}

export async function clearTable(stage: string, tableId: string): Promise<void> {
  await sql(`delete from table_seats where stage = $1 and table_id = $2`, [stage, tableId]);
}

export async function removeSeat(stage: string, tableId: string, playerId: number): Promise<void> {
  await sql(`delete from table_seats where stage = $1 and table_id = $2 and player_id = $3`, [stage, tableId, playerId]);
}

export async function loadSeats(stage: string): Promise<{ tableId: string; seat: number; playerId: number; stack: number; sittingOut: boolean; name: string }[]> {
  const rows = await sql(
    `select s.table_id, s.seat, s.player_id, s.stack, s.sitting_out, p.display_name
     from table_seats s
     join players p on p.id = s.player_id
     where s.stage = $1`,
    [stage],
  );
  return rows.map((row) => ({
    tableId: String(row.table_id),
    seat: asInt(row.seat),
    playerId: asInt(row.player_id),
    stack: asInt(row.stack),
    sittingOut: Boolean(row.sitting_out),
    name: String(row.display_name),
  }));
}

export async function saveHand(stage: string, tableId: string, board: number[], pot: number, rake: number, summary: unknown): Promise<void> {
  await sql(
    `insert into hand_histories (stage, table_id, board, pot, rake, summary)
     values ($1, $2, $3::jsonb, $4, $5, $6::jsonb)`,
    [stage, tableId, JSON.stringify(board), pot, rake, JSON.stringify(summary)],
  );
}

export async function recentHands(stage: string, tableId: string): Promise<{ id: number; playedAt: string; board: number[]; pot: number; rake: number; summary: string }[]> {
  const rows = await sql(
    `select id, played_at, board, pot, rake, summary
     from hand_histories
     where stage = $1 and table_id = $2
     order by played_at desc
     limit 20`,
    [stage, tableId],
  );
  return rows.map((row) => ({
    id: asInt(row.id),
    playedAt: new Date(String(row.played_at)).toISOString(),
    board: Array.isArray(row.board) ? (row.board as number[]) : [],
    pot: asInt(row.pot),
    rake: asInt(row.rake),
    summary: typeof row.summary === "string" ? row.summary : JSON.stringify(row.summary),
  }));
}
