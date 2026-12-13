import { describe, expect, it } from "vitest";
import {
  advanceBlinds,
  holeCount,
  lcg,
  PokerHand,
  runHand,
  type HandAction,
  type Variant,
} from "../src/index.js";

describe("fuzz", () => {
  it("conserves chips across 5000 randomized hands", () => {
    const rng = lcg(0x5a4a11);
    let played = 0;
    let guardSessions = 0;
    while (played < 5000) {
      if (++guardSessions > 2000) throw new Error(`only played ${played}`);
      played += playSession(rng, played);
    }
    expect(played).toBeGreaterThanOrEqual(5000);
  });
});

function playSession(rng: ReturnType<typeof lcg>, serial: number): number {
  const count = 2 + rng.nextInt(8);
  const variant = pickVariant(rng);
  const maxSeats = count === 2 ? 2 : Math.min(9, count + rng.nextInt(3));
  const seats = pickSeats(maxSeats, count, rng);
  const stacks = new Map<number, number>();
  for (const seat of seats) stacks.set(seat, 20 + rng.nextInt(4000));
  let button = seats[0]!;
  let lastBb: number | null = null;
  const sittingOut = new Set<number>();
  let hands = 0;
  for (let n = 0; n < 25; n++) {
    if (rng.nextInt(5) === 0 && seats.length > 2) {
      const seat = seats[rng.nextInt(seats.length)]!;
      if (sittingOut.has(seat)) sittingOut.delete(seat);
      else sittingOut.add(seat);
      if (seats.filter((s) => !sittingOut.has(s) && (stacks.get(s) ?? 0) > 0).length < 2) {
        sittingOut.delete(seat);
      }
    }
    const live = seats.filter((seat) => !sittingOut.has(seat) && (stacks.get(seat) ?? 0) > 0);
    if (live.length < 2) break;
    const blinds = advanceBlinds(maxSeats, button, live, lastBb);
    button = blinds.button;
    lastBb = blinds.bb;
    const sb = blinds.sb;
    const bb = blinds.bb;
    const big = 20 + rng.nextInt(80);
    const small = Math.max(1, Math.floor(big / 2));
    const ante = rng.nextInt(4) === 0 ? rng.nextInt(5) : 0;
    const rake = rng.nextInt(3) === 0;
    const before = live.reduce((sum, seat) => sum + (stacks.get(seat) ?? 0), 0);
    const hand = new PokerHand(
      live.map((seat) => ({
        seat,
        id: `s${seat}`,
        name: `S${seat}`,
        stack: stacks.get(seat) ?? 0,
      })),
      {
        variant,
        smallBlind: small,
        bigBlind: big,
        ante,
        buttonSeat: button,
        sbSeat: sb,
        bbSeat: bb,
        maxSeats,
        rakeBps: rake ? 500 : 0,
        rakeCap: rake ? big * 5 : 0,
        noFlopNoDrop: true,
        bettingMode: (variant === "NLH" || variant === "SD6") && rng.nextInt(8) === 0 ? "aof" : "normal",
        computeEquity: false,
        rng,
      },
    );
    let result;
    let lastAction = "";
    try {
      result = runHand(hand, (current, seat) => {
        const action = policy(current, seat, rng);
        lastAction = `${seat} ${JSON.stringify(action)} legal ${JSON.stringify(current.legal(seat))} wager ${current.currentWager()} street ${current.streetName()}`;
        return action;
      });
    } catch (error) {
      throw new Error(`seed-serial ${serial} hand ${hands} ${variant} seats ${live.join(",")} :: ${lastAction} :: ${String(error)}`);
    }
    let after = result.rake;
    for (const row of result.stacks) {
      if (!Number.isInteger(row.stack) || row.stack < 0) {
        throw new Error(`bad stack ${row.stack}`);
      }
      stacks.set(row.seat, row.stack);
      after += row.stack;
    }
    if (after !== before) {
      throw new Error(`conservation ${after} != ${before} rake ${result.rake}`);
    }
    const seen = new Set<number>(result.board);
    if (result.board.length !== 0 && result.board.length !== 5 && result.foldedWin) {
      // fold can happen before the board, or on a later street with a partial board
    }
    if (!result.foldedWin && result.board.length !== 5) {
      throw new Error("showdown without a full board");
    }
    for (const card of result.board) {
      if (seen.size !== result.board.length) throw new Error("duplicate board card");
    }
    for (const shown of result.shown) {
      if (shown.hole.length !== holeCount(variant)) throw new Error("wrong hole count");
      for (const card of shown.hole) {
        if (seen.has(card)) throw new Error("duplicate hole card");
        seen.add(card);
      }
    }
    hands += 1;
  }
  return hands;
}

function policy(hand: PokerHand, seat: number, rng: ReturnType<typeof lcg>): HandAction {
  const legal = hand.legal(seat);
  const roll = rng.nextInt(100);
  if (legal.allIn && roll < 32) return { type: "allin" };
  if ((legal.bet || legal.raise) && legal.maxTo > hand.currentWager() && roll < 62) {
    const min = Math.max(legal.minTo, hand.currentWager() + 1);
    const max = legal.maxTo;
    if (max >= min) {
      const to = min + rng.nextInt(max - min + 1);
      return { type: legal.bet ? "bet" : "raise", to };
    }
  }
  if (legal.check && (roll < 88 || !legal.call)) return { type: "check" };
  if (legal.call && roll < 90) return { type: "call" };
  if (legal.check) return { type: "check" };
  if (legal.fold) return { type: "fold" };
  if (legal.call) return { type: "call" };
  if (legal.allIn) return { type: "allin" };
  throw new Error("no legal action");
}

function pickVariant(rng: ReturnType<typeof lcg>): Variant {
  const roll = rng.nextInt(10);
  if (roll < 5) return "NLH";
  if (roll < 7) return "PLO4";
  if (roll < 9) return "PLO5";
  return "SD6";
}

function pickSeats(maxSeats: number, count: number, rng: ReturnType<typeof lcg>): number[] {
  const all = Array.from({ length: maxSeats }, (_, seat) => seat);
  for (let i = all.length - 1; i > 0; i--) {
    const j = rng.nextInt(i + 1);
    const tmp = all[i]!;
    all[i] = all[j]!;
    all[j] = tmp;
  }
  return all.slice(0, count).sort((a, b) => a - b);
}
