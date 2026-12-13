import { describe, expect, it } from "vitest";
import { claimBack, creditIsUnlimited, seedMembers, sendOut, showsCredit, visibleMembers } from "../src/roles.ts";

describe("club roles and credit", () => {
  it("shows unlimited credit for the owner and hides credit from a player", () => {
    expect(creditIsUnlimited("owner")).toBe(true);
    expect(creditIsUnlimited("manager")).toBe(true);
    expect(showsCredit("player")).toBe(false);
    expect(showsCredit("agent")).toBe(true);
    expect(visibleMembers("agent", seedMembers()).map((member) => member.name)).toEqual(["Nova", "Ezra", "Paul"]);
  });

  it("moves credit into club chips on send and back again on claim", () => {
    const members = seedMembers();
    const sent = sendOut({ role: "agent", credit: 5_108_565, members, memberId: 4, amount: 10_000, actor: "Jun" });
    if ("error" in sent) throw new Error(sent.error);
    expect(sent.credit).toBe(5_098_565);
    expect(sent.members.find((member) => member.id === 4)?.chips).toBe(60_000);
    const claimed = claimBack({ role: "agent", credit: sent.credit, members: sent.members, memberId: 4, amount: 10_000, actor: "Jun" });
    if ("error" in claimed) throw new Error(claimed.error);
    expect(claimed.credit).toBe(5_108_565);
    expect(claimed.members.find((member) => member.id === 4)?.chips).toBe(50_000);
  });

  it("lets the owner send without a credit balance and blocks a player", () => {
    const sent = sendOut({ role: "owner", credit: 0, members: seedMembers(), memberId: 6, amount: 2_500, actor: "Jun" });
    if ("error" in sent) throw new Error(sent.error);
    expect(sent.credit).toBe(0);
    expect(sent.members.find((member) => member.id === 6)?.chips).toBe(2_500);
    expect(sendOut({ role: "player", credit: 0, members: seedMembers(), memberId: 4, amount: 100, actor: "Jun" })).toEqual({
      error: "Players request chips from their agent.",
    });
    expect(claimBack({ role: "agent", credit: 100, members: seedMembers(), memberId: 6, amount: 100, actor: "Jun" })).toEqual({
      error: "That player does not have enough club chips.",
    });
  });
});