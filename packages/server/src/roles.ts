export type ClubRole = "owner" | "manager" | "super" | "agent" | "player";

export interface ClubMember {
  id: number;
  name: string;
  role: ClubRole;
  chips: number;
  credit: number;
  agentId: number | null;
}

export interface ChipTrade {
  id: number;
  at: number;
  actor: string;
  target: string;
  kind: "send" | "claim" | "request";
  amount: number;
  status: "done" | "open";
}

export const VIEWER_DOWNLINE = 0;
export const AGENT_CREDIT = 5_108_565;

const ROLES: ClubRole[] = ["owner", "manager", "super", "agent", "player"];

export function isClubRole(value: string): value is ClubRole {
  return (ROLES as string[]).includes(value);
}

export function showsCredit(role: ClubRole): boolean {
  return role !== "player";
}

export function creditIsUnlimited(role: ClubRole): boolean {
  return role === "owner" || role === "manager";
}

export function canTrade(role: ClubRole): boolean {
  return role === "owner" || role === "manager" || role === "super" || role === "agent";
}

export function seedMembers(): ClubMember[] {
  return [
    { id: 1, name: "Rina", role: "manager", chips: 1_200_000, credit: 0, agentId: null },
    { id: 2, name: "Milo", role: "super", chips: 250_000, credit: 8_000_000, agentId: null },
    { id: 3, name: "Nico", role: "agent", chips: 180_000, credit: 2_500_000, agentId: 2 },
    { id: 4, name: "Nova", role: "player", chips: 50_000, credit: 0, agentId: VIEWER_DOWNLINE },
    { id: 5, name: "Ezra", role: "player", chips: 12_500, credit: 0, agentId: VIEWER_DOWNLINE },
    { id: 6, name: "Paul", role: "player", chips: 0, credit: 0, agentId: VIEWER_DOWNLINE },
    { id: 7, name: "Cleo", role: "player", chips: 80_000, credit: 0, agentId: 2 },
  ];
}

export function visibleMembers(role: ClubRole, members: readonly ClubMember[]): ClubMember[] {
  if (role === "owner" || role === "manager") return members.map((member) => ({ ...member }));
  if (role === "super") return members.filter((member) => member.role !== "manager").map((member) => ({ ...member }));
  if (role === "agent") return members.filter((member) => member.agentId === VIEWER_DOWNLINE).map((member) => ({ ...member }));
  return [];
}

export function totalAgentCredit(members: readonly ClubMember[], viewerRole: ClubRole, viewerCredit: number): number {
  const roster = members.filter((member) => member.role === "agent" || member.role === "super").reduce((sum, member) => sum + member.credit, 0);
  if (viewerRole === "agent" || viewerRole === "super") return roster + viewerCredit;
  return roster;
}

export function totalMemberChips(members: readonly ClubMember[], viewerChips: number): number {
  return members.reduce((sum, member) => sum + member.chips, 0) + viewerChips;
}

function chipsOf(amount: number): string | null {
  if (!Number.isInteger(amount) || amount <= 0) return "Enter a chip amount.";
  return null;
}

export function sendOut(input: {
  role: ClubRole;
  credit: number;
  members: ClubMember[];
  memberId: number;
  amount: number;
  actor: string;
}): { credit: number; members: ClubMember[]; trade: Omit<ChipTrade, "id" | "at"> } | { error: string } {
  if (!canTrade(input.role)) return { error: "Players request chips from their agent." };
  const bad = chipsOf(input.amount);
  if (bad) return { error: bad };
  const allowed = new Set(visibleMembers(input.role, input.members).map((member) => member.id));
  if (!allowed.has(input.memberId)) return { error: "That member is outside your downline." };
  if (!creditIsUnlimited(input.role) && input.credit < input.amount) return { error: "Not enough credit." };
  const members = input.members.map((member) => ({ ...member }));
  const target = members.find((member) => member.id === input.memberId);
  if (!target) return { error: "That member is outside your downline." };
  target.chips += input.amount;
  const credit = creditIsUnlimited(input.role) ? input.credit : input.credit - input.amount;
  return {
    credit,
    members,
    trade: { actor: input.actor, target: target.name, kind: "send", amount: input.amount, status: "done" },
  };
}

export function claimBack(input: {
  role: ClubRole;
  credit: number;
  members: ClubMember[];
  memberId: number;
  amount: number;
  actor: string;
}): { credit: number; members: ClubMember[]; trade: Omit<ChipTrade, "id" | "at"> } | { error: string } {
  if (!canTrade(input.role)) return { error: "Players request chips from their agent." };
  const bad = chipsOf(input.amount);
  if (bad) return { error: bad };
  const allowed = new Set(visibleMembers(input.role, input.members).map((member) => member.id));
  if (!allowed.has(input.memberId)) return { error: "That member is outside your downline." };
  const members = input.members.map((member) => ({ ...member }));
  const target = members.find((member) => member.id === input.memberId);
  if (!target) return { error: "That member is outside your downline." };
  if (target.chips < input.amount) return { error: "That player does not have enough club chips." };
  target.chips -= input.amount;
  const credit = creditIsUnlimited(input.role) ? input.credit : input.credit + input.amount;
  return {
    credit,
    members,
    trade: { actor: input.actor, target: target.name, kind: "claim", amount: input.amount, status: "done" },
  };
}
