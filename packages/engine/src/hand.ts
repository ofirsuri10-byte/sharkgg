import { assertChip, fullDeck, shuffleInPlace, type IntRng } from "./cards.js";
import { bestHand, handTitle, holeCount, type HandValue, type Variant } from "./eval.js";
import { equityHundredths } from "./equity.js";
import { secureRng } from "./button.js";

export type Street = "PREFLOP" | "FLOP" | "TURN" | "RIVER";
export type BettingMode = "normal" | "aof";

export interface HandPlayer {
  seat: number;
  id: string;
  name: string;
  stack: number;
}

export interface HandConfig {
  variant: Variant;
  smallBlind: number;
  bigBlind: number;
  ante: number;
  /** Physical button. May be an empty seat (dead button) when 3+ handed. */
  buttonSeat: number;
  /** -1 if the small blind is dead. */
  sbSeat: number;
  bbSeat: number;
  maxSeats: number;
  /** 500 = 5.00%. Integer basis points. */
  rakeBps: number;
  rakeCap: number;
  noFlopNoDrop: boolean;
  bettingMode?: BettingMode;
  rng?: IntRng;
  /** If set, cards are dealt from the front of this array. No shuffle. */
  deck?: number[];
  /** Live all-in percentages. Off in fuzz tests so 5,000 hands stay fast. */
  computeEquity?: boolean;
}

export interface LegalActions {
  fold: boolean;
  check: boolean;
  call: boolean;
  callAmount: number;
  callAllIn: boolean;
  bet: boolean;
  raise: boolean;
  allIn: boolean;
  minTo: number;
  maxTo: number;
  allInTo: number;
}

export type HandAction =
  | { type: "fold" }
  | { type: "check" }
  | { type: "call" }
  | { type: "bet"; to: number }
  | { type: "raise"; to: number }
  | { type: "allin" };

export interface SeatView {
  seat: number;
  id: string;
  name: string;
  stack: number;
  streetBet: number;
  committed: number;
  folded: boolean;
  allIn: boolean;
  hole: number[];
}

export interface PotAward {
  amount: number;
  eligible: number[];
  winners: number[];
  shares: { seat: number; amount: number }[];
}

export interface HandResult {
  pots: PotAward[];
  rake: number;
  board: number[];
  shown: { seat: number; hole: number[]; name: string; score: number }[];
  mucked: number[];
  winners: { seat: number; amount: number; name: string }[];
  stacks: { seat: number; stack: number }[];
  sawFlop: boolean;
  foldedWin: boolean;
  equities: Record<number, number>;
}

interface P {
  seat: number;
  id: string;
  name: string;
  stack: number;
  streetBet: number;
  committed: number;
  folded: boolean;
  allIn: boolean;
  needsAction: boolean;
  canRaise: boolean;
  hole: number[];
}

export class PokerError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PokerError";
  }
}

/**
 * One hand. Chips are integers. Call `advance()` when `toAct()` is null and the
 * hand is not done — that deals the next street or runs the all-in cards.
 */
export class PokerHand {
  readonly variant: Variant;
  readonly maxSeats: number;
  readonly buttonSeat: number;
  readonly sbSeat: number;
  readonly bbSeat: number;
  private readonly smallBlind: number;
  private readonly bigBlind: number;
  private readonly ante: number;
  private readonly rakeBps: number;
  private readonly rakeCap: number;
  private readonly noFlopNoDrop: boolean;
  private readonly bettingMode: BettingMode;
  private readonly rng: IntRng;
  private readonly computeEquity: boolean;
  private deck: number[];
  private players: P[];
  private bySeat = new Map<number, P>();
  private pot = 0;
  private rake = 0;
  private currentBet = 0;
  private minRaiseIncrement: number;
  private lastAggressor: number | null = null;
  private street: Street = "PREFLOP";
  private board: number[] = [];
  private phase: "betting" | "between" | "done" = "betting";
  private toActSeat: number | null = null;
  private runout = false;
  private reveal = false;
  private sawFlop = false;
  private equities: Record<number, number> = {};
  private hasEquity = false;
  private startingChips = 0;
  private handResult: HandResult | null = null;
  private actionLog: { seat: number; type: string; to?: number; street: Street }[] = [];
  private turnSeqValue = 0;

  constructor(setup: HandPlayer[], config: HandConfig) {
    this.variant = config.variant;
    this.maxSeats = config.maxSeats;
    this.buttonSeat = config.buttonSeat;
    this.sbSeat = config.sbSeat;
    this.bbSeat = config.bbSeat;
    this.smallBlind = config.smallBlind;
    this.bigBlind = config.bigBlind;
    this.ante = config.ante;
    this.rakeBps = config.rakeBps;
    this.rakeCap = config.rakeCap;
    this.noFlopNoDrop = config.noFlopNoDrop;
    this.bettingMode = config.bettingMode ?? "normal";
    this.rng = config.rng ?? secureRng();
    this.computeEquity = config.computeEquity ?? false;
    this.minRaiseIncrement = config.bigBlind;
    for (const n of [config.smallBlind, config.bigBlind, config.ante, config.rakeBps, config.rakeCap, config.maxSeats]) {
      assertChip(n, "config");
    }
    if (config.bigBlind < config.smallBlind) throw new PokerError("big blind below small blind");
    if (config.bbSeat < 0) throw new PokerError("missing big blind");

    this.players = setup
      .filter((p) => p.stack > 0)
      .map((p) => {
        assertChip(p.stack, "stack");
        if (p.seat < 0 || p.seat >= config.maxSeats) throw new PokerError("seat out of range");
        return {
          seat: p.seat,
          id: p.id,
          name: p.name,
          stack: p.stack,
          streetBet: 0,
          committed: 0,
          folded: false,
          allIn: false,
          needsAction: false,
          canRaise: true,
          hole: [],
        };
      });
    if (this.players.length < 2) throw new PokerError("need two players");
    for (const p of this.players) {
      if (this.bySeat.has(p.seat)) throw new PokerError("duplicate seat");
      this.bySeat.set(p.seat, p);
    }
    if (!this.bySeat.has(config.bbSeat)) throw new PokerError("big blind is not in the hand");
    if (config.sbSeat >= 0 && !this.bySeat.has(config.sbSeat)) throw new PokerError("small blind is not in the hand");
    this.startingChips = this.players.reduce((sum, p) => sum + p.stack, 0);

    if (config.deck) {
      this.deck = config.deck.slice();
    } else {
      this.deck = fullDeck(config.variant === "SD6");
      shuffleInPlace(this.deck, this.rng);
    }
    this.start();
  }

  mode(): "normal" | "aof" {
    return this.bettingMode;
  }

  isDone(): boolean {
    return this.phase === "done";
  }

  turnSeq(): number {
    return this.turnSeqValue;
  }

  toAct(): number | null {
    return this.phase === "betting" ? this.toActSeat : null;
  }

  streetName(): Street {
    return this.street;
  }

  boardCards(): readonly number[] {
    return this.board;
  }

  /** Pot plus unmatched street bets. Display total. */
  displayPot(): number {
    return this.pot + this.players.reduce((sum, p) => sum + p.streetBet, 0);
  }

  collectedPot(): number {
    return this.pot;
  }

  currentWager(): number {
    return this.currentBet;
  }

  isRunout(): boolean {
    return this.runout;
  }

  holesRevealed(): boolean {
    return this.reveal;
  }

  equity(): Record<number, number> {
    return { ...this.equities };
  }

  hole(seat: number): readonly number[] {
    return this.bySeat.get(seat)?.hole ?? [];
  }

  seats(): SeatView[] {
    return this.players.map((p) => ({
      seat: p.seat,
      id: p.id,
      name: p.name,
      stack: p.stack,
      streetBet: p.streetBet,
      committed: p.committed,
      folded: p.folded,
      allIn: p.allIn,
      hole: p.hole.slice(),
    }));
  }

  result(): HandResult | null {
    return this.handResult;
  }

  actions(): readonly { seat: number; type: string; to?: number; street: Street }[] {
    return this.actionLog;
  }

  legal(seat: number): LegalActions {
    const none: LegalActions = {
      fold: false,
      check: false,
      call: false,
      callAmount: 0,
      callAllIn: false,
      bet: false,
      raise: false,
      allIn: false,
      minTo: 0,
      maxTo: 0,
      allInTo: 0,
    };
    const p = this.bySeat.get(seat);
    if (!p || this.phase !== "betting" || this.toActSeat !== seat || p.folded || p.allIn) return none;
    const owed = Math.max(0, this.currentBet - p.streetBet);
    const cap = this.maxTo(p);
    const minTo = this.minRaiseTo(p);
    const allInTo = Math.min(p.streetBet + p.stack, cap);
    if (this.bettingMode === "aof") {
      return {
        ...none,
        fold: true,
        allIn: p.stack > 0,
        allInTo,
        minTo: allInTo,
        maxTo: allInTo,
        call: false,
      };
    }
    const canMatch = owed === 0;
    const canVoluntaryRaise = p.canRaise && allInTo > this.currentBet && (allInTo >= minTo || allInTo === p.streetBet + p.stack);
    return {
      fold: true,
      check: canMatch,
      call: owed > 0 && p.stack > 0,
      callAmount: Math.min(owed, p.stack),
      callAllIn: owed > 0 && p.stack <= owed,
      bet: canMatch && canVoluntaryRaise && this.currentBet === 0,
      raise: !canMatch && canVoluntaryRaise && this.currentBet > 0,
      allIn: canVoluntaryRaise && allInTo > this.currentBet,
      minTo: canVoluntaryRaise ? Math.min(minTo, allInTo) : 0,
      maxTo: canVoluntaryRaise ? allInTo : 0,
      allInTo,
    };
  }

  act(seat: number, action: HandAction, turnSeq?: number): void {
    if (turnSeq !== undefined && turnSeq !== this.turnSeqValue) throw new PokerError("stale action");
    if (this.phase !== "betting" || this.toActSeat !== seat) throw new PokerError("not this seat's turn");
    const p = this.must(seat);
    const legal = this.legal(seat);
    if (action.type === "fold") {
      if (!legal.fold) throw new PokerError("cannot fold");
      p.folded = true;
      p.needsAction = false;
    } else if (action.type === "check") {
      if (!legal.check) throw new PokerError("cannot check");
      p.needsAction = false;
    } else if (action.type === "call") {
      if (!legal.call) throw new PokerError("cannot call");
      this.pay(p, legal.callAmount);
      p.needsAction = false;
    } else if (action.type === "allin") {
      if (this.bettingMode !== "aof" && !legal.allIn && !legal.callAllIn) throw new PokerError("cannot all-in");
      const full = p.streetBet + p.stack;
      const target = Math.min(full, this.maxTo(p));
      if (target <= this.currentBet) {
        this.pay(p, Math.min(p.stack, Math.max(0, this.currentBet - p.streetBet)));
        p.needsAction = false;
      } else if (target < this.minRaiseTo(p) && target !== full) {
        const owed = Math.max(0, this.currentBet - p.streetBet);
        if (owed <= 0) throw new PokerError("cannot all-in");
        this.pay(p, Math.min(owed, p.stack));
        p.needsAction = false;
      } else {
        this.wager(p, target);
      }
    } else if (action.type === "bet" || action.type === "raise") {
      if (!legal.bet && !legal.raise) throw new PokerError("cannot raise");
      if (!Number.isInteger(action.to)) throw new PokerError("bet must be an integer");
      this.wager(p, action.to);
    } else {
      throw new PokerError("unknown action");
    }
    this.actionLog.push({
      seat,
      type: action.type,
      to: "to" in action ? action.to : undefined,
      street: this.street,
    });
    this.follow(seat);
    this.assertInvariant();
  }

  /** Deal the next street, or close the hand when a runout / showdown is ready. */
  advance(): void {
    if (this.phase === "done") throw new PokerError("hand is over");
    if (this.phase === "betting") throw new PokerError("betting is open");
    if (this.runout && this.board.length >= 5) {
      this.finish(false);
      this.assertInvariant();
      return;
    }
    this.collectStreet();
    this.dealNext();
    if (this.runout) {
      if (this.board.length < 5) this.updateEquity();
      else this.finish(false);
      this.assertInvariant();
      return;
    }
    this.currentBet = 0;
    this.minRaiseIncrement = this.bigBlind;
    this.lastAggressor = null;
    for (const p of this.players) {
      if (p.folded || p.allIn || p.stack === 0) {
        p.needsAction = false;
        continue;
      }
      p.needsAction = true;
      p.canRaise = true;
    }
    const actors = this.players.filter((p) => p.needsAction);
    if (actors.length <= 1) {
      this.runout = true;
      this.reveal = true;
      this.phase = "between";
      this.toActSeat = null;
      this.updateEquity();
      this.assertInvariant();
      return;
    }
    this.phase = "betting";
    this.assignActor(this.nextActor(this.buttonSeat));
    if (this.toActSeat === null) this.closeBetting();
    this.assertInvariant();
  }

  private start(): void {
    for (const p of this.players) this.postAnte(p);
    if (this.sbSeat >= 0) this.postBlind(this.must(this.sbSeat), this.smallBlind);
    this.postBlind(this.must(this.bbSeat), this.bigBlind);
    this.currentBet = this.players.reduce((max, p) => Math.max(max, p.streetBet), 0);
    this.minRaiseIncrement = this.bigBlind;
    const count = holeCount(this.variant);
    const first = this.sbSeat >= 0 ? this.sbSeat : this.bbSeat;
    const order = this.clockwise(first);
    for (let round = 0; round < count; round++) {
      for (const p of order) this.give(p);
    }
    for (const p of this.players) {
      p.needsAction = !p.folded && !p.allIn && p.stack > 0;
      p.canRaise = true;
    }
    this.phase = "betting";
    this.assignActor(this.nextActor(this.bbSeat));
    if (this.toActSeat === null) this.closeBetting();
    this.assertInvariant();
  }

  private assignActor(seat: number | null): void {
    this.toActSeat = seat;
    if (seat !== null) this.turnSeqValue += 1;
  }

  private follow(from: number): void {
    const live = this.players.filter((p) => !p.folded);
    if (live.length <= 1) {
      this.closeBetting();
      return;
    }
    this.assignActor(this.nextActor(from));
    if (this.toActSeat === null) this.closeBetting();
  }

  private closeBetting(): void {
    this.returnUncalled();
    const live = this.players.filter((p) => !p.folded);
    this.toActSeat = null;
    if (live.length <= 1 || this.street === "RIVER") {
      this.finish(live.length <= 1);
      return;
    }
    const actors = live.filter((p) => !p.allIn && p.stack > 0);
    this.runout = actors.length <= 1;
    this.phase = "between";
    if (this.runout) {
      this.reveal = true;
      this.updateEquity();
    }
  }

  private finish(foldedWin: boolean): void {
    if (this.phase === "done") return;
    this.returnUncalled();
    this.collectStreet();
    const built = this.buildPots();
    const rake = this.takeRake(built);
    const values = new Map<number, HandValue>();
    if (!foldedWin) {
      for (const p of this.players) {
        if (!p.folded) values.set(p.seat, bestHand(this.variant, p.hole, this.board));
      }
    }
    const awards: PotAward[] = [];
    const won = new Map<number, number>();
    for (const pot of built) {
      if (pot.amount === 0) continue;
      let winners: P[];
      if (foldedWin) {
        winners = this.players.filter((p) => !p.folded && pot.eligible.includes(p.seat));
        if (winners.length === 0) winners = this.players.filter((p) => !p.folded);
      } else {
        let best = -1;
        for (const seat of pot.eligible) {
          const score = values.get(seat)?.score ?? -1;
          if (score > best) best = score;
        }
        winners = pot.eligible
          .map((seat) => this.must(seat))
          .filter((p) => (values.get(p.seat)?.score ?? -1) === best);
      }
      const shares = this.split(pot.amount, winners);
      for (const share of shares) {
        this.must(share.seat).stack += share.amount;
        won.set(share.seat, (won.get(share.seat) ?? 0) + share.amount);
      }
      awards.push({
        amount: pot.amount,
        eligible: pot.eligible,
        winners: winners.map((p) => p.seat),
        shares,
      });
    }

    const winnerSeats = new Set<number>();
    for (const [seat, amount] of won) if (amount > 0) winnerSeats.add(seat);
    const shown: HandResult["shown"] = [];
    const mucked: number[] = [];
    const showAll = this.reveal || this.players.filter((p) => !p.folded).every((p) => p.allIn);
    for (const p of this.players) {
      if (p.hole.length === 0) continue;
      const mustShow =
        !foldedWin &&
        !p.folded &&
        (showAll || winnerSeats.has(p.seat) || p.seat === this.lastAggressor);
      if (mustShow) {
        const value = values.get(p.seat) ?? bestHand(this.variant, p.hole, this.board);
        shown.push({ seat: p.seat, hole: p.hole.slice(), name: handTitle(value), score: value.score });
        this.reveal = true;
      } else {
        mucked.push(p.seat);
      }
    }

    const winners = [...won.entries()]
      .filter(([, amount]) => amount > 0)
      .map(([seat, amount]) => ({
        seat,
        amount,
        name: shown.find((row) => row.seat === seat)?.name ?? (foldedWin ? "Fold" : "Won"),
      }));

    this.handResult = {
      pots: awards,
      rake,
      board: this.board.slice(),
      shown,
      mucked,
      winners,
      stacks: this.players.map((p) => ({ seat: p.seat, stack: p.stack })),
      sawFlop: this.sawFlop,
      foldedWin,
      equities: { ...this.equities },
    };
    this.phase = "done";
    this.toActSeat = null;
    this.pot = 0;
  }

  private split(amount: number, winners: P[]): { seat: number; amount: number }[] {
    if (winners.length === 0) throw new PokerError("pot has no winner");
    const ordered = winners.slice().sort((a, b) => this.oddChipKey(a.seat) - this.oddChipKey(b.seat));
    const share = Math.floor(amount / ordered.length);
    let rem = amount - share * ordered.length;
    return ordered.map((p) => {
      const extra = rem > 0 ? 1 : 0;
      if (rem > 0) rem -= 1;
      return { seat: p.seat, amount: share + extra };
    });
  }

  /** First odd chip goes to the first winner clockwise from the button. */
  private oddChipKey(seat: number): number {
    return (seat - this.buttonSeat - 1 + this.maxSeats * 4) % this.maxSeats;
  }

  private buildPots(): { amount: number; eligible: number[] }[] {
    const rows = this.players.map((p) => ({ seat: p.seat, left: p.committed, folded: p.folded }));
    const pots: { amount: number; eligible: number[] }[] = [];
    let guard = 0;
    while (rows.some((row) => row.left > 0)) {
      if (++guard > 30) throw new PokerError("side pot deadlock");
      const min = Math.min(...rows.filter((row) => row.left > 0).map((row) => row.left));
      let amount = 0;
      const eligible: number[] = [];
      for (const row of rows) {
        if (row.left <= 0) continue;
        amount += min;
        row.left -= min;
        if (!row.folded) eligible.push(row.seat);
      }
      if (eligible.length === 0) throw new PokerError("pot with nobody eligible");
      const prev = pots[pots.length - 1];
      if (prev && sameSeats(prev.eligible, eligible)) prev.amount += amount;
      else pots.push({ amount, eligible });
    }
    return pots;
  }

  private takeRake(pots: { amount: number }[]): number {
    if (this.rakeBps <= 0) return 0;
    if (this.noFlopNoDrop && !this.sawFlop) return 0;
    const total = pots.reduce((sum, pot) => sum + pot.amount, 0);
    let rake = Math.floor((total * this.rakeBps) / 10000);
    if (rake > this.rakeCap) rake = this.rakeCap;
    let left = rake;
    for (const pot of pots) {
      const take = Math.min(pot.amount, left);
      pot.amount -= take;
      left -= take;
    }
    this.rake += rake - left;
    return rake - left;
  }

  private wager(p: P, raiseTo: number): void {
    const oldCurrent = this.currentBet;
    const cap = this.maxTo(p);
    if (!Number.isInteger(raiseTo) || raiseTo > cap || raiseTo <= oldCurrent) {
      throw new PokerError(
        `illegal raise size to ${raiseTo} cap ${cap} stack ${p.streetBet}+${p.stack} current ${oldCurrent} canRaise ${p.canRaise}`,
      );
    }
    const pay = raiseTo - p.streetBet;
    if (pay <= 0 || pay > p.stack) throw new PokerError("illegal raise payment");
    const minTo = this.minRaiseTo(p);
    const short = raiseTo < minTo;
    if (short && pay !== p.stack) throw new PokerError("below minimum raise");
    if (!p.canRaise && this.bettingMode !== "aof") throw new PokerError("betting is not reopened");
    const alreadyActed = new Set(
      this.players.filter((o) => o.seat !== p.seat && !o.needsAction).map((o) => o.seat),
    );
    this.pay(p, pay);
    p.needsAction = false;
    const increment = raiseTo - oldCurrent;
    const full = !short && increment >= this.minRaiseIncrement;
    this.currentBet = raiseTo;
    this.lastAggressor = p.seat;
    if (full) this.minRaiseIncrement = increment;
    for (const other of this.players) {
      if (other.seat === p.seat || other.folded || other.allIn) continue;
      if (other.streetBet < this.currentBet || full) {
        other.needsAction = true;
        if (full) other.canRaise = true;
        else if (alreadyActed.has(other.seat)) other.canRaise = false;
      }
    }
  }

  private pay(p: P, amount: number): void {
    assertChip(amount, "payment");
    if (amount > p.stack) throw new PokerError("not enough chips");
    p.stack -= amount;
    p.streetBet += amount;
    p.committed += amount;
    if (p.stack === 0) p.allIn = true;
  }

  private postBlind(p: P, amount: number): void {
    this.pay(p, Math.min(amount, p.stack));
  }

  private postAnte(p: P): void {
    if (this.ante <= 0 || p.stack <= 0) return;
    const pay = Math.min(this.ante, p.stack);
    p.stack -= pay;
    p.committed += pay;
    this.pot += pay;
    if (p.stack === 0) p.allIn = true;
  }

  private returnUncalled(): void {
    let max = 0;
    let second = 0;
    let maxSeat = -1;
    for (const p of this.players) {
      if (p.streetBet > max) {
        second = max;
        max = p.streetBet;
        maxSeat = p.seat;
      } else if (p.streetBet > second) second = p.streetBet;
    }
    const excess = max - second;
    if (excess <= 0 || maxSeat < 0) return;
    const p = this.must(maxSeat);
    p.streetBet -= excess;
    p.stack += excess;
    p.committed -= excess;
    this.currentBet = second;
    if (p.stack > 0) p.allIn = false;
  }

  private collectStreet(): void {
    for (const p of this.players) {
      this.pot += p.streetBet;
      p.streetBet = 0;
    }
    this.currentBet = 0;
  }

  private dealNext(): void {
    if (this.street === "PREFLOP") {
      this.street = "FLOP";
      this.giveBoard(3);
      this.sawFlop = true;
    } else if (this.street === "FLOP") {
      this.street = "TURN";
      this.giveBoard(1);
    } else if (this.street === "TURN") {
      this.street = "RIVER";
      this.giveBoard(1);
    } else {
      throw new PokerError("no more streets");
    }
  }

  private giveBoard(count: number): void {
    for (let i = 0; i < count; i++) this.board.push(this.draw());
  }

  private give(p: P): void {
    p.hole.push(this.draw());
  }

  private draw(): number {
    const card = this.deck.shift();
    if (card === undefined) throw new PokerError("deck exhausted");
    return card;
  }

  private updateEquity(): void {
    if (!this.computeEquity) return;
    if (this.board.length >= 5 && this.hasEquity) return;
    const live = this.players.filter((p) => !p.folded);
    this.equities = equityHundredths(
      this.variant,
      live.map((p) => ({ seat: p.seat, hole: p.hole })),
      this.board,
      this.deck,
      this.rng,
    );
    this.hasEquity = true;
  }

  /** Pot-limit cap. Matches the spec when the actor has nothing in this street. */
  private maxTo(p: P): number {
    const stackTo = p.streetBet + p.stack;
    if (this.variant !== "PLO4" && this.variant !== "PLO5" && this.variant !== "PLO6") return stackTo;
    const toCall = Math.max(0, this.currentBet - p.streetBet);
    const streetBets = this.players.reduce((sum, row) => sum + row.streetBet, 0);
    // currentPot + totalBetsOnTable + amountToCall + amountToCall, plus chips
    // the actor already has in (so a blind can still raise the full pot).
    const spec = this.pot + streetBets + toCall + toCall;
    return Math.min(stackTo, spec + p.streetBet);
  }

  private minRaiseTo(p: P): number {
    if (this.currentBet === 0) {
      return Math.min(this.bigBlind, p.streetBet + p.stack);
    }
    return this.currentBet + this.minRaiseIncrement;
  }

  private nextActor(from: number): number | null {
    for (let step = 1; step <= this.maxSeats; step++) {
      const seat = (from + step) % this.maxSeats;
      const p = this.bySeat.get(seat);
      if (p && p.needsAction && !p.folded && !p.allIn && p.stack > 0) return seat;
    }
    return null;
  }

  private clockwise(start: number): P[] {
    const out: P[] = [];
    for (let step = 0; step < this.maxSeats; step++) {
      const seat = (start + step) % this.maxSeats;
      const p = this.bySeat.get(seat);
      if (p) out.push(p);
    }
    return out;
  }

  private must(seat: number): P {
    const p = this.bySeat.get(seat);
    if (!p) throw new PokerError(`empty seat ${seat}`);
    return p;
  }

  private assertInvariant(): void {
    let sum = this.rake + this.pot;
    const seen = new Set<number>(this.board);
    for (const p of this.players) {
      assertChip(p.stack, "stack");
      assertChip(p.streetBet, "street bet");
      assertChip(p.committed, "committed");
      sum += p.stack + p.streetBet;
      for (const card of p.hole) {
        if (seen.has(card) || card < 0 || card > 51) throw new PokerError("card collision");
        seen.add(card);
      }
    }
    for (const card of this.board) {
      if (card < 0 || card > 51) throw new PokerError("bad board card");
    }
    if (sum !== this.startingChips) {
      throw new PokerError(`chip leak ${sum} != ${this.startingChips}`);
    }
  }
}

function sameSeats(a: number[], b: number[]): boolean {
  if (a.length !== b.length) return false;
  const sb = new Set(b);
  return a.every((seat) => sb.has(seat));
}

/** Drive a hand to completion. Throws if it cannot finish. */
export function runHand(
  hand: PokerHand,
  policy: (hand: PokerHand, seat: number) => HandAction,
): HandResult {
  let guard = 0;
  while (!hand.isDone()) {
    if (++guard > 500) throw new PokerError("deadlock");
    const seat = hand.toAct();
    if (seat === null) hand.advance();
    else hand.act(seat, policy(hand, seat));
  }
  const result = hand.result();
  if (!result) throw new PokerError("missing result");
  return result;
}
