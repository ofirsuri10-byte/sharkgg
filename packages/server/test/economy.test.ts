import { describe, expect, it } from "vitest";
import { sql } from "../src/db.ts";
import { canMint, ensureClub, memberRole, outranks, transferChips } from "../src/economy.ts";
import { createGuest, readBalance } from "../src/players.ts";

describe("club ledger", () => {
  it("lets only the owner mint, and a player cannot send chips", async () => {
    const stage = "local";
    const owner = await createGuest(stage, "Mint");
    const guest = await createGuest(stage, "Recv");
    await ensureClub(stage, owner.player.id);
    await ensureClub(stage, guest.player.id);
    await sql(`update club_members set role = 'owner', credit_cents = null where player_id = $1`, [owner.player.id]);
    expect(await memberRole(stage, owner.player.id)).toBe("owner");
    expect(canMint("owner")).toBe(true);
    expect(canMint("agent")).toBe(false);
    expect(outranks("manager", "agent")).toBe(true);
    expect(outranks("player", "agent")).toBe(false);
    const refused = await transferChips({
      stage,
      actorId: guest.player.id,
      targetId: owner.player.id,
      amount: 100,
      kind: "send",
    });
    expect(refused).toMatch(/request/i);
    const before = await readBalance(guest.player.id, stage);
    expect(await transferChips({
      stage,
      actorId: owner.player.id,
      targetId: guest.player.id,
      amount: 2_500,
      kind: "send",
    })).toBeNull();
    expect(await readBalance(guest.player.id, stage)).toBe(before + 2_500);
  });
});