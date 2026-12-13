import { asInt, sql } from "./db.ts";

const RANK: Record<string, number> = { owner: 4, manager: 3, super: 2, agent: 1, player: 0 };

export async function ensureClub(stage: string, playerId: number): Promise<number> {
  const existing = await sql<{ id: number | string }>(`select id from clubs where stage = $1 limit 1`, [stage]);
  let clubId = existing[0] ? asInt(existing[0].id) : 0;
  if (!clubId) {
    const created = await sql<{ id: number | string }>(
      `insert into clubs (stage, display_id, name, owner_player_id, level, notice)
       values ($1, '365574', 'SharkGG', $2, 2, $3)
       returning id`,
      [stage, playerId, "ברוכים הבאים לקלאב הכריש 🦈"],
    );
    clubId = asInt(created[0]!.id);
  }
  const member = await sql<{ id: number | string }>(
    `select id from club_members where club_id = $1 and player_id = $2`,
    [clubId, playerId],
  );
  if (!member[0]) {
    const owners = await sql(`select id from club_members where club_id = $1 and role = 'owner'`, [clubId]);
    const role = owners.length === 0 ? "owner" : "player";
    const balance = await sql<{ balance: number | string }>(`select balance from players where id = $1`, [playerId]);
    const chips = balance[0] ? asInt(balance[0].balance) : 0;
    await sql(
      `insert into club_members (club_id, player_id, role, chips_cents, credit_cents)
       values ($1, $2, $3, $4, $5)`,
      [clubId, playerId, role, chips, role === "owner" || role === "manager" ? null : 0],
    );
  }
  return clubId;
}

export async function memberRole(stage: string, playerId: number): Promise<string> {
  const rows = await sql<{ role: string }>(
    `select m.role from club_members m join clubs c on c.id = m.club_id
     where c.stage = $1 and m.player_id = $2 limit 1`,
    [stage, playerId],
  );
  return rows[0]?.role ?? "player";
}

export function canMint(role: string): boolean {
  return role === "owner" || role === "manager";
}

export function outranks(actor: string, target: string): boolean {
  return (RANK[actor] ?? 0) > (RANK[target] ?? 0);
}

/** Owner mint or agent credit spend. Both sides of the ledger are written together. */
export async function transferChips(input: {
  stage: string;
  actorId: number;
  targetId: number;
  amount: number;
  kind: "send" | "claim";
}): Promise<string | null> {
  if (!Number.isInteger(input.amount) || input.amount <= 0) return "Enter a chip amount.";
  const clubId = await ensureClub(input.stage, input.actorId);
  await ensureClub(input.stage, input.targetId);
  const actor = await sql<{ role: string; credit_cents: number | string | null }>(
    `select role, credit_cents from club_members where club_id = $1 and player_id = $2`,
    [clubId, input.actorId],
  );
  const role = actor[0]?.role ?? "player";
  if (role === "player") return "Players request chips from their agent.";
  const unlimited = role === "owner" || role === "manager";
  if (input.kind === "send") {
    if (!unlimited) {
      const credit = actor[0]?.credit_cents == null ? 0 : asInt(actor[0].credit_cents);
      if (credit < input.amount) return "Not enough credit.";
      await sql(
        `update club_members set credit_cents = credit_cents - $1 where club_id = $2 and player_id = $3 and credit_cents >= $1`,
        [input.amount, clubId, input.actorId],
      );
    }
    await sql(`update players set balance = balance + $1, updated_at = now() where id = $2`, [input.amount, input.targetId]);
    await sql(`update club_members set chips_cents = chips_cents + $1 where club_id = $2 and player_id = $3`, [
      input.amount,
      clubId,
      input.targetId,
    ]);
  } else {
    const paid = await sql(
      `update players set balance = balance - $1, updated_at = now() where id = $2 and balance >= $1 returning id`,
      [input.amount, input.targetId],
    );
    if (!paid[0]) return "That player does not have enough club chips.";
    await sql(`update club_members set chips_cents = greatest(0, chips_cents - $1) where club_id = $2 and player_id = $3`, [
      input.amount,
      clubId,
      input.targetId,
    ]);
    if (!unlimited) {
      await sql(`update club_members set credit_cents = coalesce(credit_cents, 0) + $1 where club_id = $2 and player_id = $3`, [
        input.amount,
        clubId,
        input.actorId,
      ]);
    }
  }
  const signed = input.kind === "send" ? input.amount : -input.amount;
  await sql(
    `insert into tx_ledger (club_id, player_id, amount_cents, kind, memo, actor_id) values ($1, $2, $3, $4, $5, $6)`,
    [clubId, input.targetId, signed, unlimited ? "COUNTER_MINT" : "TRANSFER", input.kind, input.actorId],
  );
  await sql(
    `insert into trade_records (club_id, actor_id, target_id, kind, amount_cents) values ($1, $2, $3, $4, $5)`,
    [clubId, input.actorId, input.targetId, input.kind, input.amount],
  );
  return null;
}
