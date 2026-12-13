import { AsyncLocalStorage } from "node:async_hooks";
import { randomInt } from "node:crypto";
import {
  advanceBlinds,
  fullDeck,
  lcg,
  PokerError,
  PokerHand,
  secureRng,
  type HandAction,
  type Variant,
} from "@sharkgg/engine";
import type {
  ClientTable,
  LobbyRow,
  LobbySnapshot,
  PreAction,
  ShownHand,
  WinnerView,
} from "../../shared/protocol.ts";
import { bbjFeeCents, graceDue, qualifiesBbj, splitBbj } from "./bbj.ts";
import { chooseBotAction } from "./bots.ts";
import {
  AGENT_CREDIT,
  claimBack,
  creditIsUnlimited,
  isClubRole,
  seedMembers,
  sendOut,
  showsCredit,
  totalAgentCredit,
  totalMemberChips,
  visibleMembers,
  type ChipTrade,
  type ClubMember,
  type ClubRole,
} from "./roles.ts";
import { claimSeat, clearTable, credit, creditRemovedSeat, debit, loadSeats, readBalance, saveHand, saveSeat } from "./players.ts";

const FLAGS = ["us", "br", "jp", "de", "gb", "ca", "au", "se", "kr", "mx", "fr", "it"];
const COLORS = ["#E85D4C", "#3B82F6", "#F59E0B", "#A855F7", "#14B8A6", "#F43F5E", "#6366F1", "#84CC16", "#FB7185", "#38BDF8"];
const BOT_NAMES = [
  "Nova", "Kira", "Dex", "Milo", "Aria", "Jun", "Rex", "Luna", "Omar", "Nico",
  "Vera", "Otto", "Ivy", "Cole", "Noa", "Remy", "Sable", "Quinn", "Wynn", "Jade",
  "Beck", "Hana", "Rico", "Tess", "Hugo", "Nia", "Paul", "Yuki", "Ezra", "Cleo",
];

export interface TableSpec {
  id: string;
  name: string;
  variant: Variant;
  bettingMode: "normal" | "aof";
  category: string;
  stripe: "NLH" | "PLO" | "MTT";
  label: string;
  sb: number;
  bb: number;
  ante: number;
  maxSeats: number;
  minBuy: number;
  maxBuy: number;
  bots: number;
  vpip: number | null;
  speed: string;
  jackpot: boolean;
  pinned: boolean;
  prize: number;
  tournament: boolean;
  rakeBps: number;
  rakeCap: number;
}

interface Occupant {
  playerId: number | null;
  bot: boolean;
  name: string;
  stack: number;
  sittingOut: boolean;
  connected: boolean;
  vpip: number;
  flag: string;
  color: string;
  timeBankMs: number;
  timeouts: number;
  preaction: PreAction;
  busted: boolean;
  hands: number;
  vpipHands: number;
  disconnectedAt: number | null;
  bustedAt: number | null;
  awaySince: number | null;
}

interface Live {
  spec: TableSpec;
  seats: (Occupant | null)[];
  button: number;
  lastBb: number | null;
  hand: PokerHand | null;
  handNumber: number;
  frozen: boolean;
  nextHandAt: number;
  streetAt: number;
  botAt: number;
  turnEndsAt: number | null;
  turnBudgetMs: number;
  usingBank: boolean;
  resultUntil: number;
  message: string | null;
  preChecked: number | null;
  startAt: number;
  started: boolean;
  over: boolean;
}

const CLUB_TABLES: TableSpec[] = [
  spec("mtt-shark-cup", "Shark Cup", "NLH", "normal", "MTT", "MTT", "MTT", 500, 1000, 0, 6, 1_000_000, 1_000_000, 0, null, "Reg", false, true, 8_000_000, true),
  spec("nlh-45", "Shark Tank_45", "NLH", "normal", "NLH", "NLH", "NLH", 500, 1000, 0, 6, 50_000, 200_000, 4, 25, "Unlimited", true, false, 0, false),
  spec("nlh-12", "Shark Tank_12", "NLH", "normal", "NLH", "NLH", "NLH", 100, 200, 40, 6, 20_000, 80_000, 3, 32, "Unlimited", true, false, 0, false),
  spec("nlh-deep", "Deep 6_03", "NLH", "normal", "NLH", "NLH", "NLH", 200, 400, 0, 6, 40_000, 160_000, 5, 28, "Unlimited", false, false, 0, false),
  spec("nlh-full", "Shark Tank_02", "NLH", "normal", "NLH", "NLH", "NLH", 500, 1000, 0, 6, 50_000, 200_000, 6, 41, "Unlimited", true, false, 0, false),
  spec("nlh-9", "Night 9_01", "NLH", "normal", "NLH", "NLH", "NLH", 500, 1000, 0, 9, 50_000, 250_000, 6, 22, "Unlimited", false, false, 0, false),
  spec("nlh-micro", "Micro_07", "NLH", "normal", "NLH", "NLH", "NLH", 50, 100, 0, 6, 10_000, 40_000, 3, 36, "Unlimited", false, false, 0, false),
  spec("nlh-turbo", "Turbo_18", "NLH", "normal", "NLH", "NLH", "NLH", 1_000, 2_000, 0, 6, 100_000, 400_000, 4, 19, "15s", true, false, 0, false),
  spec("plo-21", "Omaha_21", "PLO4", "normal", "PLO", "PLO", "PLO", 500, 1000, 0, 6, 50_000, 200_000, 4, 40, "Unlimited", true, false, 0, false),
  spec("plo-11", "Twin_11", "PLO4", "normal", "PLO", "PLO", "PLO", 100, 200, 0, 6, 20_000, 80_000, 3, 33, "Unlimited", false, false, 0, false),
  spec("plo5-05", "Ocean_05", "PLO5", "normal", "PLO", "PLO", "PLO5", 200, 400, 0, 6, 40_000, 160_000, 4, 38, "Unlimited", true, false, 0, false),
  spec("plo5-09", "High_09", "PLO5", "normal", "PLO", "PLO", "PLO5", 500, 1000, 0, 6, 80_000, 300_000, 3, 29, "Unlimited", false, false, 0, false),
  spec("plo6-03", "Six_03", "PLO6", "normal", "PLO", "PLO", "PLO6", 200, 400, 0, 5, 40_000, 160_000, 3, 30, "Unlimited", false, false, 0, false),
  spec("aof-02", "Flip_02", "NLH", "aof", "AOF", "NLH", "AOF", 100, 200, 0, 6, 20_000, 20_000, 4, 45, "Fast", false, false, 0, false),
  spec("sd-06", "Short_06", "SD6", "normal", "6+", "NLH", "6+", 200, 400, 0, 6, 40_000, 160_000, 4, 27, "Unlimited", false, false, 0, false),
  spec("sng-1", "Sit & Go_1", "NLH", "normal", "SNG", "MTT", "SNG", 500, 1000, 0, 6, 1_000_000, 1_000_000, 0, null, "Reg", false, false, 6_000_000, true),
  spec("nlh-open", "Open_08", "NLH", "normal", "NLH", "NLH", "NLH", 100, 200, 0, 6, 20_000, 80_000, 0, null, "Unlimited", false, false, 0, false),
];

function spec(
  id: string,
  name: string,
  variant: Variant,
  bettingMode: "normal" | "aof",
  category: string,
  stripe: "NLH" | "PLO" | "MTT",
  label: string,
  sb: number,
  bb: number,
  ante: number,
  maxSeats: number,
  minBuy: number,
  maxBuy: number,
  bots: number,
  vpip: number | null,
  speed: string,
  jackpot: boolean,
  pinned: boolean,
  prize: number,
  tournament: boolean,
): TableSpec {
  return {
    id, name, variant, bettingMode, category, stripe, label, sb, bb, ante, maxSeats, minBuy, maxBuy,
    bots, vpip, speed, jackpot, pinned, prize, tournament,
    rakeBps: tournament ? 0 : 500,
    rakeCap: tournament ? 0 : bb * 5,
  };
}

const lockDepth = new AsyncLocalStorage<Set<string>>();

export class Club {
  readonly tables = new Map<string, Live>();
  jackpot = 131_035_910;
  handsDealt = 0;
  notice = "ברוכים הבאים לקלאב הכריש 🦈\n054-937-3875 · 054-537-8494";
  private readonly viewerRole = new Map<number, ClubRole>();
  private readonly viewerCredit = new Map<number, number>();
  private members: ClubMember[] = seedMembers();
  private trades: ChipTrade[] = [];
  private tradeSeq = 1;
  private readonly watchers = new Map<string, Set<number>>();
  private readonly chains = new Map<string, Promise<unknown>>();
  private readonly turnMs: number;
  private readonly streetMs: number;
  private readonly holdMs: number;
  private botCursor = 0;

  constructor(
    readonly stage: string,
    readonly mode: "club" | "test",
  ) {
    this.turnMs = mode === "test" ? 60_000 : 15_000;
    this.streetMs = mode === "test" ? 40 : 780;
    this.holdMs = mode === "test" ? 200 : 3_200;
    const list = mode === "test" ? [testTable()] : CLUB_TABLES;
    for (const item of list) this.tables.set(item.id, this.make(item));
  }

  async hydrate(): Promise<void> {
    if (this.mode === "test") return;
    const saved = await loadSeats(this.stage);
    for (const row of saved) {
      const live = this.tables.get(row.tableId);
      if (!live || row.seat < 0 || row.seat >= live.spec.maxSeats) continue;
      if (live.seats[row.seat]?.bot) live.seats[row.seat] = null;
      live.seats[row.seat] = humanSeat(row.name, row.playerId, row.stack, row.sittingOut);
    }
  }

  tick(now = Date.now()): string[] {
    const changed: string[] = [];
    for (const live of this.tables.values()) {
      if (live.frozen) continue;
      if (this.step(live, now)) changed.push(live.spec.id);
    }
    return changed;
  }

  roleOf(playerId: number): ClubRole {
    return this.viewerRole.get(playerId) ?? "owner";
  }

  setRole(playerId: number, role: string): string | null {
    if (!isClubRole(role)) return "Unknown role.";
    this.viewerRole.set(playerId, role);
    if ((role === "agent" || role === "super") && !this.viewerCredit.has(playerId)) {
      this.viewerCredit.set(playerId, role === "super" ? 8_000_000 : AGENT_CREDIT);
    }
    return null;
  }

  sendChips(playerId: number, name: string, memberId: number, amount: number): string | null {
    const role = this.roleOf(playerId);
    const result = sendOut({
      role,
      credit: this.viewerCredit.get(playerId) ?? AGENT_CREDIT,
      members: this.members,
      memberId,
      amount,
      actor: name,
    });
    if ("error" in result) return result.error;
    this.members = result.members;
    if (!creditIsUnlimited(role)) this.viewerCredit.set(playerId, result.credit);
    this.trades.unshift({ ...result.trade, id: this.tradeSeq++, at: Date.now() });
    return null;
  }

  claimChips(playerId: number, name: string, memberId: number, amount: number): string | null {
    const role = this.roleOf(playerId);
    const result = claimBack({
      role,
      credit: this.viewerCredit.get(playerId) ?? AGENT_CREDIT,
      members: this.members,
      memberId,
      amount,
      actor: name,
    });
    if ("error" in result) return result.error;
    this.members = result.members;
    if (!creditIsUnlimited(role)) this.viewerCredit.set(playerId, result.credit);
    this.trades.unshift({ ...result.trade, id: this.tradeSeq++, at: Date.now() });
    return null;
  }

  requestChips(playerId: number, name: string, amount: number): string | null {
    if (this.roleOf(playerId) !== "player") return "Only a player requests chips.";
    if (!Number.isInteger(amount) || amount <= 0) return "Enter a chip amount.";
    this.trades.unshift({
      id: this.tradeSeq++,
      at: Date.now(),
      actor: name,
      target: "Agent",
      kind: "request",
      amount,
      status: "open",
    });
    return null;
  }

  setNotice(playerId: number, text: string): string | null {
    const role = this.roleOf(playerId);
    if (role !== "owner" && role !== "manager") return "Only the club master can edit the notice.";
    const next = text.replace(/\s+$/g, "").slice(0, 280);
    if (next.length < 2) return "Notice is too short.";
    this.notice = next;
    return null;
  }

  addJackpot(playerId: number, amount: number): string | null {
    const role = this.roleOf(playerId);
    if (role !== "owner" && role !== "manager") return "Only the club master can change the bad beat.";
    if (!Number.isInteger(amount) || amount <= 0) return "Enter a chip amount.";
    this.jackpot += amount;
    return null;
  }

  lobby(playerId: number, balance: number, name: string): LobbySnapshot {
    const rows = [...this.tables.values()]
      .filter((live) => !live.spec.id.startsWith("qa-") && live.spec.id !== "duo")
      .map((live) => this.row(live));
    const players = rows.reduce((sum, row) => sum + row.seated, 0);
    const role = this.roleOf(playerId);
    const credit = showsCredit(role) ? (creditIsUnlimited(role) ? null : (this.viewerCredit.get(playerId) ?? AGENT_CREDIT)) : null;
    const members = visibleMembers(role, this.members).map((member) => ({
      id: member.id,
      name: member.name,
      role: member.role,
      chips: member.chips,
      credit: member.role === "agent" || member.role === "super" ? member.credit : null,
    }));
    return {
      clubId: "365574",
      level: 2,
      players,
      tableCount: rows.length,
      jackpot: this.jackpot,
      balance,
      bonus: 0,
      role,
      credit,
      displayName: name,
      notice: this.notice,
      rows,
      handsDealt: this.handsDealt,
      members,
      trades: this.trades.slice(0, 20).map((trade) => ({
        id: trade.id,
        actor: trade.actor,
        target: trade.target,
        kind: trade.kind,
        amount: trade.amount,
        status: trade.status,
      })),
      agentCredit: totalAgentCredit(this.members, role, this.viewerCredit.get(playerId) ?? 0),
      memberChips: totalMemberChips(this.members, balance),
    };
  }

  createCash(kind: string): string {
    const variant = kind === "PLO5" ? "PLO5" : kind === "PLO4" || kind === "PLO" ? "PLO4" : "NLH";
    const category = variant === "NLH" ? "NLH" : "PLO";
    const stripe = variant === "NLH" ? "NLH" : "PLO";
    const label = variant === "PLO5" ? "PLO5" : variant === "PLO4" ? "PLO" : "NLH";
    const id = `room-${(this.tables.size + 1).toString(36)}`;
    const name = variant === "NLH" ? `Shark Tank_${20 + this.tables.size}` : `Ocean_${10 + this.tables.size}`;
    const item = spec(id, name, variant, "normal", category, stripe, label, 100, 200, 0, 6, 20_000, 80_000, 3, 25, "45s", true, false, 0, false);
    this.tables.set(id, this.make(item));
    return id;
  }

  view(tableId: string, playerId: number | null, now = Date.now()): ClientTable | null {
    const live = this.tables.get(tableId);
    if (!live) return null;
    return this.toClient(live, playerId, now);
  }

  hasTable(tableId: string): boolean {
    return this.tables.has(tableId);
  }

  watcherSets(): number {
    return this.watchers.size;
  }

  watch(tableId: string, playerId: number): void {
    if (!this.tables.has(tableId)) return;
    let set = this.watchers.get(tableId);
    if (!set) {
      set = new Set();
      this.watchers.set(tableId, set);
    }
    set.add(playerId);
  }

  unwatch(tableId: string, playerId: number): void {
    const set = this.watchers.get(tableId);
    if (!set) return;
    set.delete(playerId);
    if (set.size === 0) this.watchers.delete(tableId);
  }

  findSeat(playerId: number, tableId: string): number {
    const live = this.tables.get(tableId);
    if (!live) return -1;
    return live.seats.findIndex((seat) => seat?.playerId === playerId);
  }

  async sit(playerId: number, name: string, tableId: string, seat: number, buyIn: number): Promise<string | null> {
    const live = this.tables.get(tableId);
    if (!live) return "That table is closed.";
    if (!Number.isInteger(seat) || seat < 0 || seat >= live.spec.maxSeats) return "Pick an open seat.";
    if (!Number.isInteger(buyIn) || buyIn < live.spec.minBuy || buyIn > live.spec.maxBuy) return "Buy-in is outside the table limits.";
    return this.withLock(tableId, async () => {
      if (live.seats[seat]) return "That seat is taken.";
      if (live.seats.some((occ) => occ?.playerId === playerId)) return "You are already seated here.";
      const claimed = await claimSeat(this.stage, tableId, seat, playerId, buyIn);
      if (claimed === "broke") return "Not enough club chips for that buy-in.";
      if (claimed !== "seated") return "That seat is taken.";
      live.seats[seat] = humanSeat(name, playerId, buyIn, false);
      if (live.spec.tournament && !live.started) {
        this.fillBots(live, live.spec.maxSeats - 1);
        live.startAt = Date.now() + 8_000;
        live.nextHandAt = live.startAt;
      }
      return null;
    });
  }

  async stand(playerId: number, tableId: string): Promise<string | null> {
    const live = this.tables.get(tableId);
    if (!live) return "That table is closed.";
    return this.withLock(tableId, async () => {
      const seat = this.findSeat(playerId, tableId);
      if (seat < 0) return null;
      const inHand = live.hand && !live.hand.isDone() && live.hand.seats().some((row) => row.seat === seat && !row.folded);
      if (inHand && live.hand) {
        if (live.hand.toAct() === seat) {
          const legal = live.hand.legal(seat);
          live.hand.act(seat, legal.check ? { type: "check" } : { type: "fold" });
          this.afterAct(live, Date.now());
        }
        live.seats[seat]!.sittingOut = true;
        live.message = "You will stand up when the hand ends.";
        return null;
      }
      await this.cashOutUnlocked(live, seat);
      return null;
    });
  }

  act(playerId: number, tableId: string, action: HandAction, turnSeq?: number): string | null {
    const live = this.tables.get(tableId);
    if (!live?.hand || live.hand.isDone()) return "No hand in progress.";
    const seat = this.findSeat(playerId, tableId);
    if (seat < 0) return "You are not seated.";
    if (live.hand.toAct() !== seat) return "It is not your turn.";
    try {
      live.hand.act(seat, action, turnSeq);
    } catch (error) {
      return error instanceof PokerError ? error.message : "That action is not allowed.";
    }
    const occ = live.seats[seat];
    if (occ) occ.timeouts = 0;
    this.afterAct(live, Date.now());
    return null;
  }

  setPreaction(playerId: number, tableId: string, mode: PreAction): void {
    const live = this.tables.get(tableId);
    const seat = this.findSeat(playerId, tableId);
    if (!live || seat < 0 || !live.seats[seat]) return;
    live.seats[seat]!.preaction = mode;
  }

  async rebuy(playerId: number, tableId: string, amount: number): Promise<string | null> {
    const live = this.tables.get(tableId);
    if (!live) return "You are not seated.";
    return this.withLock(tableId, async () => {
      const seat = this.findSeat(playerId, tableId);
      if (seat < 0 || !live.seats[seat]) return "You are not seated.";
      if (live.hand && !live.hand.isDone() && live.hand.seats().some((row) => row.seat === seat)) {
        return "Rebuy is only available between hands.";
      }
      if (!Number.isInteger(amount) || amount < live.spec.minBuy || amount > live.spec.maxBuy) return "That rebuy is outside the limits.";
      const occ = live.seats[seat]!;
      if (occ.stack > 0 && !occ.busted) return "You still have chips.";
      const paid = await debit(playerId, this.stage, amount);
      if (paid == null) return "Not enough club chips.";
      try {
        occ.stack = amount;
        occ.busted = false;
        occ.sittingOut = false;
        await saveSeat(this.stage, tableId, seat, playerId, occ.stack, false);
      } catch (error) {
        occ.stack = 0;
        occ.busted = true;
        await credit(playerId, this.stage, amount);
        throw error;
      }
      return null;
    });
  }

  async topUp(playerId: number, tableId: string, amount: number): Promise<string | null> {
    const live = this.tables.get(tableId);
    if (!live) return "You are not seated.";
    return this.withLock(tableId, async () => {
      const seat = this.findSeat(playerId, tableId);
      if (seat < 0 || !live.seats[seat]) return "You are not seated.";
      if (live.hand && !live.hand.isDone()) return "Top up between hands.";
      if (!Number.isInteger(amount) || amount <= 0) return "Enter a chip amount.";
      const occ = live.seats[seat]!;
      const room = live.spec.maxBuy - occ.stack;
      const add = Math.min(amount, room);
      if (add <= 0) return "You are already at the max buy-in.";
      const before = occ.stack;
      const paid = await debit(playerId, this.stage, add);
      if (paid == null) return "Not enough club chips.";
      try {
        occ.stack += add;
        await saveSeat(this.stage, tableId, seat, playerId, occ.stack, occ.sittingOut);
      } catch (error) {
        occ.stack = before;
        await credit(playerId, this.stage, add);
        throw error;
      }
      return null;
    });
  }

  async sitOut(playerId: number, tableId: string, out: boolean): Promise<void> {
    const live = this.tables.get(tableId);
    if (!live) return;
    await this.withLock(tableId, async () => {
      const seat = this.findSeat(playerId, tableId);
      if (seat < 0 || !live.seats[seat]) return;
      live.seats[seat]!.sittingOut = out;
      if (out && live.hand?.toAct() === seat) {
        const legal = live.hand.legal(seat);
        live.hand.act(seat, legal.check ? { type: "check" } : { type: "fold" });
        this.afterAct(live, Date.now());
      }
      const occ = live.seats[seat];
      if (occ?.playerId) await saveSeat(this.stage, tableId, seat, occ.playerId, occ.stack, out);
    });
  }

  connect(playerId: number, connected: boolean): void {
    for (const live of this.tables.values()) {
      for (const occ of live.seats) {
        if (occ?.playerId === playerId) {
          occ.connected = connected;
          occ.disconnectedAt = connected ? null : occ.disconnectedAt ?? Date.now();
          if (connected) occ.awaySince = null;
        }
      }
    }
  }

  rename(playerId: number, name: string): void {
    for (const live of this.tables.values()) {
      for (const occ of live.seats) {
        if (occ?.playerId === playerId) occ.name = name;
      }
    }
  }

  async prepareScenario(playerId: number, name: string, displayName: string): Promise<string> {
    const id = `qa-${name}`;
    const base = name === "plo5"
      ? spec(id, "Ocean_05", "PLO5", "normal", "PLO", "PLO", "PLO5", 200, 400, 0, 6, 40_000, 160_000, 0, 34, "Unlimited", true, false, 0, false)
      : spec(id, "Shark Tank_45", "NLH", "normal", "NLH", "NLH", "NLH", 500, 1000, 0, 6, 50_000, 200_000, 0, 34, "Unlimited", true, false, 0, false);
    let live = this.tables.get(id);
    if (!live) {
      live = this.make(base, true);
      this.tables.set(id, live);
    }
    live.frozen = true;
    live.hand = null;
    live.message = null;
    for (let seat = 0; seat < live.seats.length; seat++) {
      if (live.seats[seat]?.playerId) await this.cashOut(live, seat);
      live.seats[seat] = null;
    }
    await clearTable(this.stage, id);
    const buyIn = name === "plo5" ? 80_000 : 100_000;
    const balance = await readBalance(playerId, this.stage);
    if (balance < buyIn) await credit(playerId, this.stage, buyIn);
    const sitError = await this.sit(playerId, displayName, id, 0, buyIn);
    if (sitError) throw new Error(sitError);
    this.seatBotsForShot(live, name);
    this.scriptScenario(live, name);
    live.frozen = true;
    return id;
  }

  private scriptScenario(live: Live, name: string): void {
    const hero = 0;
    if (name === "showdown") {
      live.seats[1]!.sittingOut = false;
      for (let seat = 2; seat < 6; seat++) if (live.seats[seat]) live.seats[seat]!.sittingOut = true;
      const deck = deckStarting([12, 11, 25, 37, 39, 18, 33, 2, 22]);
      this.openHand(live, { button: 0, sb: 0, bb: 1, seats: [0, 1], deck });
      live.hand!.act(0, { type: "allin" });
      live.hand!.act(1, { type: "allin" });
      let guard = 0;
      while (live.hand && !live.hand.isDone() && guard++ < 12) live.hand.advance();
      live.message = "Showdown";
      return;
    }
    if (name === "preflop") {
      this.openHand(live, { button: 0, sb: 1, bb: 2, seats: [0, 1, 2, 3, 4, 5] });
      live.message = null;
      return;
    }
    const seats = [0, 1, 2, 3, 4, 5];
    this.openHand(live, { button: 0, sb: 1, bb: 2, seats });
    let guard = 0;
    while (live.hand && !live.hand.isDone() && guard++ < 80) {
      const seat = live.hand.toAct();
      if (seat === null) {
        if (name === "plo5" && live.hand.streetName() === "FLOP") return;
        if (name === "turn" && live.hand.streetName() === "TURN" && live.hand.boardCards().length === 4) {
          /* keep going until hero faces the bet */
        }
        live.hand.advance();
        continue;
      }
      if (seat === hero && name === "plo5" && live.hand.streetName() === "FLOP") return;
      if (seat === hero && name === "turn" && live.hand.streetName() === "TURN") return;
      live.hand.act(seat, scripted(name, live.hand, seat));
    }
  }

  private openHand(live: Live, opts: { button: number; sb: number; bb: number; seats: number[]; deck?: number[] }): void {
    const players = opts.seats.map((seat) => {
      const occ = live.seats[seat]!;
      return {
        seat,
        id: occ.playerId != null ? `p${occ.playerId}` : `b${seat}`,
        name: occ.name,
        stack: occ.stack,
      };
    });
    live.button = opts.button;
    live.lastBb = opts.bb;
    live.handNumber += 1;
    live.hand = new PokerHand(players, {
      variant: live.spec.variant,
      smallBlind: live.spec.sb,
      bigBlind: live.spec.bb,
      ante: live.spec.ante,
      buttonSeat: opts.button,
      sbSeat: opts.sb,
      bbSeat: opts.bb,
      maxSeats: live.spec.maxSeats,
      rakeBps: 0,
      rakeCap: 0,
      noFlopNoDrop: true,
      bettingMode: live.spec.bettingMode,
      computeEquity: true,
      rng: secureRng(),
      deck: opts.deck,
    });
    live.turnEndsAt = null;
  }

  private seatBotsForShot(live: Live, name: string): void {
    const count = name === "showdown" ? 2 : 5;
    for (let i = 0; i < count; i++) {
      const seat = i + 1;
      const occ = botSeat(live, this.botCursor++, seat);
      occ.stack = live.spec.bb * 100;
      live.seats[seat] = occ;
    }
  }

  private step(live: Live, now: number): boolean {
    if (live.over) return false;
    for (let seat = 0; seat < live.seats.length; seat++) {
      const occ = live.seats[seat];
      if (!occ || occ.bot) continue;
      if (graceDue(occ.disconnectedAt, now, 60_000)) occ.sittingOut = true;
      if (occ.stack === 0 && occ.bustedAt == null) occ.bustedAt = now;
      if (occ.stack > 0) occ.bustedAt = null;
      if (graceDue(occ.bustedAt, now, 30_000)) {
        occ.sittingOut = true;
        occ.bustedAt = null;
      }
      if (occ.sittingOut && occ.awaySince == null) occ.awaySince = now;
      if (!occ.sittingOut) occ.awaySince = null;
      if (graceDue(occ.awaySince, now, 15 * 60_000) && (!live.hand || live.hand.isDone())) {
        void this.cashOut(live, seat);
        return true;
      }
    }
    if (live.spec.tournament && !live.started && now < live.startAt) return false;
    if (!live.hand) {
      if (now < live.nextHandAt) return false;
      return this.startHand(live, now);
    }
    if (live.hand.isDone()) {
      if (now >= live.resultUntil) {
        void this.finishHand(live, now);
        return true;
      }
      return false;
    }
    const seat = live.hand.toAct();
    if (seat === null) {
      if (now >= live.streetAt) {
        live.hand.advance();
        this.afterAct(live, now);
        return true;
      }
      return false;
    }
    const occ = live.seats[seat];
    if (!occ) return false;
    if (occ.bot) {
      if (now >= live.botAt) {
        try {
          live.hand.act(seat, chooseBotAction(live.hand, seat));
        } catch {
          const legal = live.hand.legal(seat);
          live.hand.act(seat, legal.check ? { type: "check" } : legal.fold ? { type: "fold" } : { type: "call" });
        }
        this.afterAct(live, now);
        return true;
      }
      return false;
    }
    if (live.preChecked !== seat) {
      live.preChecked = seat;
      if (this.applyPreaction(live, seat)) {
        this.afterAct(live, now);
        return true;
      }
    }
    if (live.turnEndsAt != null && now >= live.turnEndsAt) {
      if (!live.usingBank && occ.timeBankMs > 0) {
        live.usingBank = true;
        live.turnBudgetMs = occ.timeBankMs;
        live.turnEndsAt = now + occ.timeBankMs;
        occ.timeBankMs = 0;
        return true;
      }
      const legal = live.hand.legal(seat);
      live.hand.act(seat, legal.check ? { type: "check" } : { type: "fold" });
      occ.timeouts += 1;
      if (occ.timeouts >= 2) occ.sittingOut = true;
      this.afterAct(live, now);
      return true;
    }
    return false;
  }

  private applyPreaction(live: Live, seat: number): boolean {
    const occ = live.seats[seat];
    const hand = live.hand;
    if (!occ?.preaction || !hand) return false;
    const legal = hand.legal(seat);
    if (occ.preaction === "checkfold") {
      hand.act(seat, legal.check ? { type: "check" } : { type: "fold" });
      return true;
    }
    if (occ.preaction === "check" && legal.check) {
      hand.act(seat, { type: "check" });
      return true;
    }
    if (occ.preaction === "callany" && (legal.call || legal.allIn)) {
      hand.act(seat, legal.call ? { type: "call" } : { type: "allin" });
      return true;
    }
    if (occ.preaction === "check" && !legal.check) occ.preaction = null;
    return false;
  }

  private startHand(live: Live, now: number): boolean {
    if (live.spec.tournament && now < live.startAt) return false;
    live.started = true;
    const liveSeats = live.seats
      .map((occ, seat) => ({ occ, seat }))
      .filter((row) => row.occ && row.occ.stack > 0 && !row.occ.sittingOut && !row.occ.busted);
    if (liveSeats.length < 2) return false;
    if (live.spec.tournament) this.maybeLevel(live);
    const indexes = liveSeats.map((row) => row.seat);
    const assigned = advanceBlinds(live.spec.maxSeats, live.button, indexes, live.lastBb);
    live.button = assigned.button;
    live.lastBb = assigned.bb;
    const players = liveSeats.map((row) => ({
      seat: row.seat,
      id: row.occ!.playerId != null ? `p${row.occ!.playerId}` : `b${row.seat}`,
      name: row.occ!.name,
      stack: row.occ!.stack,
    }));
    live.handNumber += 1;
    live.hand = new PokerHand(players, {
      variant: live.spec.variant,
      smallBlind: live.spec.sb,
      bigBlind: live.spec.bb,
      ante: live.spec.ante,
      buttonSeat: assigned.button,
      sbSeat: assigned.sb,
      bbSeat: assigned.bb,
      maxSeats: live.spec.maxSeats,
      rakeBps: live.spec.rakeBps,
      rakeCap: live.spec.rakeCap,
      noFlopNoDrop: true,
      bettingMode: live.spec.bettingMode,
      computeEquity: true,
      rng: secureRng(),
    });
    live.message = null;
    this.afterAct(live, now);
    return true;
  }

  private maybeLevel(live: Live): void {
    if (live.handNumber > 0 && live.handNumber % 8 === 0) {
      live.spec.sb *= 2;
      live.spec.bb *= 2;
      if (live.spec.bb >= 800) live.spec.ante = Math.floor(live.spec.bb / 10);
    }
  }

  private afterAct(live: Live, now: number): void {
    const hand = live.hand;
    if (!hand) return;
    if (hand.isDone()) {
      live.resultUntil = now + this.holdMs;
      live.turnEndsAt = null;
      const result = hand.result();
      if (result?.winners[0]) {
        const occ = live.seats[result.winners[0].seat];
        live.message = occ ? `${occ.name} wins` : "Pot awarded";
      }
      return;
    }
    const seat = hand.toAct();
    if (seat === null) {
      live.streetAt = now + (hand.isRunout() ? this.streetMs : 280);
      live.turnEndsAt = null;
      return;
    }
    const occ = live.seats[seat];
    if (occ?.bot) {
      live.botAt = now + 650 + randomInt(0, 900);
      live.turnEndsAt = null;
      return;
    }
    live.usingBank = false;
    live.turnBudgetMs = this.turnMs;
    live.turnEndsAt = now + this.turnMs;
    live.preChecked = null;
  }

  private async finishHand(live: Live, now: number): Promise<void> {
    const hand = live.hand;
    if (!hand?.isDone()) return;
    live.hand = null;
    const result = hand.result();
    if (!result) return;
    const potTotal = result.pots.reduce((sum, pot) => sum + pot.amount, 0) + result.rake;
    for (const row of result.stacks) {
      const occ = live.seats[row.seat];
      if (occ) occ.stack = row.stack;
    }
    for (const action of hand.actions()) {
      if (action.street !== "PREFLOP" || action.type === "fold" || action.type === "check") continue;
      const occ = live.seats[action.seat];
      if (occ) occ.vpipHands += 1;
    }
    for (const occ of live.seats) {
      if (!occ) continue;
      occ.hands += 1;
      if (occ.hands > 0) occ.vpip = Math.round((occ.vpipHands * 100) / occ.hands);
    }
    this.handsDealt += 1;
    const dealt = hand.seats().filter((row) => row.hole.length > 0).length;
    const fee = live.spec.jackpot ? bbjFeeCents(potTotal, live.spec.bb) : 0;
    if (fee > 0) this.jackpot += fee;
    const loser = result.shown.slice().sort((a, b) => a.score - b.score)[0];
    const winner = result.winners[0];
    if (loser && winner && loser.seat !== winner.seat && qualifiesBbj(live.spec.variant, loser.hole, result.board, dealt)) {
      const others = Math.max(1, dealt - 2);
      const split = splitBbj(this.jackpot, others);
      const loserOcc = live.seats[loser.seat];
      const winnerOcc = live.seats[winner.seat];
      if (loserOcc) loserOcc.stack += split.loser;
      if (winnerOcc) winnerOcc.stack += split.winner;
      for (const row of result.shown) {
        if (row.seat === loser.seat || row.seat === winner.seat) continue;
        const occ = live.seats[row.seat];
        if (occ) occ.stack += split.eachOther;
      }
      this.jackpot = split.reseed;
    }
    const summary = {
      winners: result.winners.map((winner) => ({
        name: live.seats[winner.seat]?.name ?? "Player",
        amount: winner.amount,
        hand: winner.name,
      })),
      shown: result.shown,
    };
    await saveHand(this.stage, live.spec.id, result.board, potTotal, result.rake, summary).catch(() => undefined);
    for (let seat = 0; seat < live.seats.length; seat++) {
      const occ = live.seats[seat];
      if (!occ) continue;
      if (occ.bot && occ.stack === 0 && !live.spec.tournament) {
        occ.stack = live.spec.bb * 100;
        occ.busted = false;
      }
      if (!occ.bot && occ.stack === 0) occ.busted = true;
      if (occ.playerId != null) {
        await saveSeat(this.stage, live.spec.id, seat, occ.playerId, occ.stack, occ.sittingOut || occ.busted).catch(() => undefined);
        if (occ.sittingOut && occ.stack > 0 && live.message?.includes("stand up")) {
          await this.cashOut(live, seat);
        }
      }
    }
    const alive = live.seats.filter((occ) => occ && occ.stack > 0 && !occ.sittingOut);
    if (live.spec.tournament && alive.length <= 1) {
      live.over = true;
      live.message = alive[0] ? `${alive[0]!.name} wins the tournament` : "Tournament over";
    }
    live.nextHandAt = now + (this.mode === "test" ? 200 : 1_400);
  }

  private async cashOut(live: Live, seat: number): Promise<void> {
    await this.withLock(live.spec.id, () => this.cashOutUnlocked(live, seat));
  }

  private async cashOutUnlocked(live: Live, seat: number): Promise<void> {
    const occ = live.seats[seat];
    if (!occ?.playerId) {
      live.seats[seat] = null;
      return;
    }
    const snapshot = occ;
    live.seats[seat] = null;
    try {
      await creditRemovedSeat(this.stage, live.spec.id, snapshot.playerId);
    } catch (error) {
      if (live.seats[seat] == null) live.seats[seat] = snapshot;
      throw error;
    }
  }

  private withLock<T>(tableId: string, fn: () => Promise<T>): Promise<T> {
    const held = lockDepth.getStore();
    if (held?.has(tableId)) return fn();
    const prev = this.chains.get(tableId) ?? Promise.resolve();
    const run = prev.catch(() => undefined).then(() => {
      const scope = new Set(held);
      scope.add(tableId);
      return lockDepth.run(scope, fn);
    });
    this.chains.set(tableId, run);
    void run.finally(() => {
      if (this.chains.get(tableId) === run) this.chains.delete(tableId);
    });
    return run;
  }

  private make(item: TableSpec, empty = false): Live {
    const live: Live = {
      spec: { ...item },
      seats: Array.from({ length: item.maxSeats }, () => null),
      button: 0,
      lastBb: null,
      hand: null,
      handNumber: 0,
      frozen: false,
      nextHandAt: item.tournament ? Number.MAX_SAFE_INTEGER : Date.now() + 400,
      streetAt: 0,
      botAt: 0,
      turnEndsAt: null,
      turnBudgetMs: this.turnMs,
      usingBank: false,
      resultUntil: 0,
      message: null,
      preChecked: null,
      startAt: item.tournament ? Date.now() + 312_000 : 0,
      started: false,
      over: false,
    };
    if (!empty && item.bots > 0) this.fillBots(live, item.bots);
    return live;
  }

  private fillBots(live: Live, count: number): void {
    let placed = 0;
    for (let seat = 0; seat < live.spec.maxSeats && placed < count; seat++) {
      if (live.seats[seat]) continue;
      const occ = botSeat(live, this.botCursor++, seat);
      const rng = lcg(live.spec.id.length * 1000 + seat * 17 + this.botCursor);
      occ.stack = live.spec.bb * (80 + rng.nextInt(70));
      live.seats[seat] = occ;
      placed += 1;
    }
  }

  private row(live: Live): LobbyRow {
    const seated = live.seats.filter(Boolean).length;
    const countdownSec = live.spec.tournament && !live.started
      ? Math.max(0, Math.ceil((live.startAt - Date.now()) / 1000))
      : 0;
    return {
      id: live.spec.id,
      name: live.spec.name,
      variant: live.spec.tournament && live.spec.category === "MTT" ? "MTT" : live.spec.category === "SNG" ? "SNG" : live.spec.variant,
      stripe: live.spec.stripe,
      label: live.spec.label,
      smallBlind: live.spec.sb,
      bigBlind: live.spec.bb,
      ante: live.spec.ante,
      seated,
      maxSeats: live.spec.maxSeats,
      buyIn: live.spec.minBuy,
      vpip: live.spec.vpip,
      jackpot: live.spec.jackpot,
      speed: live.spec.speed,
      pinned: live.spec.pinned,
      running: seated >= 2,
      registering: live.spec.tournament && !live.started,
      countdownSec,
      prize: live.spec.prize,
      category: live.spec.category,
    };
  }

  private toClient(live: Live, playerId: number | null, now: number): ClientTable {
    const hand = live.hand;
    const heroSeat = playerId == null ? -1 : live.seats.findIndex((occ) => occ?.playerId === playerId);
    const reveal = Boolean(hand && (hand.holesRevealed() || hand.isDone()));
    const equity = hand ? hand.equity() : {};
    const shown: ShownHand[] = hand?.result()?.shown.map((row) => ({ seat: row.seat, hole: row.hole.slice(), name: row.name })) ?? [];
    const winners: WinnerView[] = hand?.isDone()
      ? (hand.result()?.winners.map((winner) => ({
          seat: winner.seat,
          amount: winner.amount,
          name: hand.result()?.shown.find((row) => row.seat === winner.seat)?.name ?? winner.name,
        })) ?? [])
      : [];
    const seats = live.seats.map((occ, seat) => {
      const inHand = hand?.seats().find((row) => row.seat === seat) ?? null;
      const mine = occ?.playerId != null && occ.playerId === playerId;
      let holeCards: number[] | null = null;
      if (hand && inHand && !inHand.folded && mine) holeCards = hand.hole(seat).slice();
      else if (hand && mine && inHand) holeCards = hand.hole(seat).slice();
      if (reveal && hand && inHand && !inHand.folded) {
        if (hand.isDone()) {
          holeCards = shown.find((row) => row.seat === seat)?.hole.slice() ?? (mine ? hand.hole(seat).slice() : null);
        } else holeCards = hand.hole(seat).slice();
      }
      if (!mine && hand && inHand?.folded) holeCards = null;
      return {
        seat,
        playerId: occ?.playerId ?? null,
        name: occ?.name ?? null,
        stack: inHand ? inHand.stack : occ?.stack ?? 0,
        bet: inHand?.streetBet ?? 0,
        folded: inHand?.folded ?? false,
        allIn: inHand?.allIn ?? false,
        sittingOut: occ?.sittingOut ?? false,
        holeCards,
        equity: inHand && !inHand.folded && equity[seat] != null ? equity[seat]! : null,
        vpip: occ ? occ.vpip : null,
        flag: occ?.flag ?? "",
        color: occ?.color ?? "#334155",
        isTurn: hand?.toAct() === seat,
        connected: occ?.connected ?? false,
        isHero: mine,
        isBot: occ?.bot ?? false,
        lastAction: actionBadge(hand, seat, inHand),
      };
    });
    const hero = heroSeat >= 0 ? live.seats[heroSeat] : null;
    const watchers = this.watchers.get(live.spec.id);
    const observing = watchers ? [...watchers].filter((id) => !live.seats.some((occ) => occ?.playerId === id)).length : 0;
    return {
      tableId: live.spec.id,
      name: live.spec.name,
      variant: live.spec.variant,
      bettingMode: live.spec.bettingMode,
      category: live.spec.category,
      smallBlind: live.spec.sb,
      bigBlind: live.spec.bb,
      ante: live.spec.ante,
      maxSeats: live.spec.maxSeats,
      buttonSeat: hand ? hand.buttonSeat : live.button,
      sbSeat: hand ? hand.sbSeat : -1,
      bbSeat: hand ? hand.bbSeat : -1,
      street: hand ? hand.streetName() : "WAITING",
      board: hand ? hand.boardCards().slice() : [],
      pot: hand ? potShown(hand) : 0,
      seats,
      heroSeat: heroSeat >= 0 ? heroSeat : null,
      legal: hand && heroSeat >= 0 && hand.toAct() === heroSeat ? hand.legal(heroSeat) : null,
      reveal,
      runout: Boolean(hand?.isRunout()),
      winners,
      shown,
      yourTurn: Boolean(hand && heroSeat >= 0 && hand.toAct() === heroSeat),
      turnEndsAt: live.turnEndsAt,
      turnBudgetMs: live.turnBudgetMs,
      timeBankMs: hero?.timeBankMs ?? 60_000,
      serverNow: now,
      busted: hero?.busted ?? false,
      sittingOut: hero?.sittingOut ?? false,
      between: !hand || hand.isDone(),
      handNumber: live.handNumber,
      observing,
      message: live.message,
      turnSeq: hand ? hand.turnSeq() : 0,
      minBuy: live.spec.minBuy,
      maxBuy: live.spec.maxBuy,
      tournament: live.spec.tournament,
    };
  }
}

function humanSeat(name: string, playerId: number, stack: number, sittingOut: boolean): Occupant {
  return {
    playerId,
    bot: false,
    name,
    stack,
    sittingOut,
    connected: true,
    vpip: 0,
    flag: "us",
    color: "#00B86B",
    timeBankMs: 60_000,
    timeouts: 0,
    preaction: null,
    busted: false,
    hands: 0,
    vpipHands: 0,
    disconnectedAt: null,
    bustedAt: null,
    awaySince: null,
  };
}

function botSeat(live: Live, n: number, seat: number): Occupant {
  return {
    playerId: null,
    bot: true,
    name: BOT_NAMES[(n + seat) % BOT_NAMES.length]!,
    stack: 0,
    sittingOut: false,
    connected: true,
    vpip: 18 + ((n * 7 + seat * 3) % 30),
    flag: FLAGS[(n + seat) % FLAGS.length]!,
    color: COLORS[(n + seat) % COLORS.length]!,
    timeBankMs: 0,
    timeouts: 0,
    preaction: null,
    busted: false,
    hands: 12 + n,
    vpipHands: 4,
    disconnectedAt: null,
    bustedAt: null,
    awaySince: null,
  };
}

function potShown(hand: PokerHand): number {
  if (!hand.isDone()) return hand.displayPot();
  const result = hand.result();
  if (!result) return 0;
  return result.pots.reduce((sum, pot) => sum + pot.amount, 0) + result.rake;
}

function testTable(): TableSpec {
  return spec("duo", "Duo", "NLH", "normal", "NLH", "NLH", "NLH", 100, 200, 0, 6, 4_000, 100_000, 0, null, "Unlimited", false, false, 0, false);
}

function deckStarting(front: number[]): number[] {
  const used = new Set(front);
  return [...front, ...fullDeck(false).filter((card) => !used.has(card))];
}

function scripted(name: string, hand: PokerHand, _seat: number): HandAction {
  const legal = hand.legal(hand.toAct()!);
  if (name === "turn" && hand.streetName() === "TURN") {
    if (legal.bet) return { type: "bet", to: Math.min(legal.maxTo, Math.max(legal.minTo, hand.displayPot())) };
    if (legal.fold) return { type: "fold" };
  }
  if (legal.check) return { type: "check" };
  if (legal.call) return { type: "call" };
  if (legal.fold) return { type: "fold" };
  return { type: "allin" };
}

function actionBadge(
  hand: PokerHand | null,
  seat: number,
  inHand: { folded: boolean; allIn: boolean; streetBet: number } | null,
): string | null {
  if (!hand || !inHand) return null;
  if (inHand.folded) return "FOLD";
  if (inHand.allIn) return "ALL-IN";
  const street = hand.streetName();
  const recent = [...hand.actions()].reverse().find((row) => row.seat === seat && row.street === street);
  if (recent?.type === "check") return "CHECK";
  if (recent?.type === "call") return "CALL";
  if (recent?.type === "bet") return "BET";
  if (recent?.type === "raise") return "RAISE";
  if (recent?.type === "fold") return "FOLD";
  if (recent?.type === "allin") return "ALL-IN";
  if (street === "PREFLOP" && inHand.streetBet > 0) {
    if (seat === hand.sbSeat) return "SB";
    if (seat === hand.bbSeat) return "BB";
  }
  return null;
}

const worlds = new Map<string, Club>();

export function activeClubs(): Club[] {
  return [...worlds.values()];
}

export function clubFor(stage: string, mode: "club" | "test"): Club {
  const key = `${mode}:${stage}`;
  let club = worlds.get(key);
  if (!club) {
    club = new Club(stage, mode);
    worlds.set(key, club);
  }
  return club;
}

const hydrated = new Set<string>();

export async function readyClub(stage: string, mode: "club" | "test"): Promise<Club> {
  const club = clubFor(stage, mode);
  const key = `${mode}:${stage}`;
  if (!hydrated.has(key)) {
    hydrated.add(key);
    await club.hydrate();
  }
  return club;
}
