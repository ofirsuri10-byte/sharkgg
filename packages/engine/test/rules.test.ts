import { describe, expect, it } from "vitest";
import {
  advanceBlinds,
  bestHand,
  bestOmaha,
  evaluate5,
  handTitle,
  lcg,
  PokerHand,
  runHand,
  type HandAction,
  type HandPlayer,
} from "../src/index.js";

const ranks = "23456789TJQKA";
const suits = "shdc";

function card(text: string): number {
  const rank = ranks.indexOf(text[0]!);
  const suit = suits.indexOf(text[1]!);
  if (rank < 0 || suit < 0) throw new Error(text);
  return suit * 13 + rank;
}

function cards(text: string): number[] {
  return text.trim().split(/\s+/).map(card);
}

function players(stacks: number[]): HandPlayer[] {
  return stacks.map((stack, seat) => ({ seat, id: `p${seat}`, name: `P${seat}`, stack }));
}

function finish(hand: PokerHand, steps: HandAction[]): ReturnType<PokerHand["result"]> {
  let i = 0;
  return runHand(hand, () => {
    const action = steps[i++];
    if (!action) throw new Error("script ran out");
    return action;
  });
}

describe("hand ranks", () => {
  const high = evaluate5(cards("As Kd Qc Jh 9s"));
  const pair = evaluate5(cards("As Ad Kc Qh 9s"));
  const two = evaluate5(cards("As Ad Kc Kh 9s"));
  const trips = evaluate5(cards("As Ad Ac Kh 9s"));
  const straight = evaluate5(cards("9s 8d 7c 6h 5s"));
  const flush = evaluate5(cards("As Ks Qs Js 9s"));
  const house = evaluate5(cards("As Ad Ac Kh Kd"));
  const quads = evaluate5(cards("As Ad Ac Ah Kd"));
  const sf = evaluate5(cards("9s 8s 7s 6s 5s"));
  const royal = evaluate5(cards("As Ks Qs Js Ts"));

  it("orders all 10 ranks", () => {
    const ordered = [high, pair, two, trips, straight, flush, house, quads, sf, royal];
    for (let i = 1; i < ordered.length; i++) {
      expect(ordered[i]!.score).toBeGreaterThan(ordered[i - 1]!.score);
    }
    expect(handTitle(high)).toBe("High Card");
    expect(handTitle(pair)).toBe("Pair");
    expect(handTitle(two)).toBe("Two Pair");
    expect(handTitle(trips)).toBe("Three of a Kind");
    expect(handTitle(straight)).toBe("Straight");
    expect(handTitle(flush)).toBe("Flush");
    expect(handTitle(house)).toBe("Full House");
    expect(handTitle(quads)).toBe("Four of a Kind");
    expect(handTitle(sf)).toBe("Straight Flush");
    expect(handTitle(royal)).toBe("Royal Flush");
    expect(royal.category).toBe("straight-flush");
  });

  it("compares kickers and exact ties", () => {
    const aceKicker = evaluate5(cards("As Ad Kc 9h 8s"));
    const queenKicker = evaluate5(cards("Ac Ah Qd 9c 8d"));
    expect(aceKicker.score).toBeGreaterThan(queenKicker.score);
    const tieA = evaluate5(cards("As Kd Qc Jh 9s"));
    const tieB = evaluate5(cards("Ad Kh Qd Jc 9d"));
    expect(tieA.score).toBe(tieB.score);
  });

  it("ranks the wheel under a six-high straight and above a pair", () => {
    const wheel = evaluate5(cards("As 2d 3c 4h 5s"));
    const six = evaluate5(cards("6s 5d 4c 3h 2c"));
    const pair = evaluate5(cards("As Ad Kc Qh 9s"));
    expect(wheel.straightHigh).toBe(5);
    expect(six.score).toBeGreaterThan(wheel.score);
    expect(wheel.score).toBeGreaterThan(pair.score);
    expect(handTitle(wheel)).toBe("Straight");
  });

  it("uses kickers on a shared board in holdem", () => {
    const board = cards("As 9d 8c 7h 2s");
    const king = bestHand("NLH", cards("Ad Kd"), board);
    const queen = bestHand("NLH", cards("Ac Qd"), board);
    expect(king.category).toBe("pair");
    expect(king.score).toBeGreaterThan(queen.score);
  });
});

describe("omaha and short deck", () => {
  it("uses exactly two hole cards and three board cards", () => {
    const board = cards("Ks Qs Js 9d 8c");
    const royal = bestOmaha(cards("As Ts 2d 3c"), board);
    const flush = bestOmaha(cards("9s 8s 7s 6s"), board);
    expect(handTitle(royal)).toBe("Royal Flush");
    expect(handTitle(flush)).toBe("Flush");
    expect(royal.score).toBeGreaterThan(flush.score);
    const withJunk = bestHand("PLO5", cards("As Ts 2d 3c 4h"), board);
    expect(handTitle(withJunk)).toBe("Royal Flush");
  });

  it("does not award a flush made with four hole cards", () => {
    const value = bestOmaha(cards("Ah Kh Qh Jh"), cards("2h 9c 8d 7s 3c"));
    expect(value.category).not.toBe("flush");
    expect(value.category).not.toBe("straight-flush");
  });

  it("lets a flush beat a full house only in short deck", () => {
    const flush = cards("Ah Kh Qh Jh 9h");
    const house = cards("As Ad Ac Ks Kd");
    expect(evaluate5(house, false).score).toBeGreaterThan(evaluate5(flush, false).score);
    expect(evaluate5(flush, true).score).toBeGreaterThan(evaluate5(house, true).score);
  });

  it("plays A-6-7-8-9 as the short-deck wheel", () => {
    const wheel = evaluate5(cards("As 6d 7c 8h 9s"), true);
    const ten = evaluate5(cards("Ts 9d 8c 7h 6c"), true);
    expect(wheel.straightHigh).toBe(9);
    expect(ten.score).toBeGreaterThan(wheel.score);
    expect(handTitle(wheel)).toBe("Straight");
  });
});

describe("button, blinds, and betting rules", () => {
  it("rotates a full ring and keeps the dealer as the small blind heads-up", () => {
    let button = 0;
    let last: number | null = null;
    const seen: string[] = [];
    for (let hand = 0; hand < 6; hand++) {
      const assigned = advanceBlinds(6, button, [0, 1, 2, 3, 4, 5], last);
      seen.push(`${assigned.button}:${assigned.sb}:${assigned.bb}`);
      button = assigned.button;
      last = assigned.bb;
    }
    expect(seen[0]).toBe("0:1:2");
    expect(seen[1]).toBe("1:2:3");
    expect(seen[2]).toBe("2:3:4");
    expect(seen[5]).toBe("5:0:1");

    const hu = advanceBlinds(2, 0, [0, 1], null);
    expect(hu).toEqual({ button: 0, sb: 0, bb: 1 });
    const huNext = advanceBlinds(2, hu.button, [0, 1], hu.bb);
    expect(huNext).toEqual({ button: 1, sb: 1, bb: 0 });
  });

  it("uses a dead button and does not make the same player post the big blind twice", () => {
    const afterSbBust = advanceBlinds(6, 0, [0, 2, 3, 4, 5], 2);
    expect(afterSbBust.button).toBe(1);
    expect(afterSbBust.sb).not.toBe(afterSbBust.bb);
    expect(afterSbBust.bb).not.toBe(2);

    const toHeadsUp = advanceBlinds(3, 0, [0, 2], 2);
    expect(toHeadsUp.button).toBe(2);
    expect(toHeadsUp.sb).toBe(2);
    expect(toHeadsUp.bb).toBe(0);
  });

  it("deals heads-up action in the correct order", () => {
    const hand = new PokerHand(players([2000, 2000]), {
      variant: "NLH",
      smallBlind: 50,
      bigBlind: 100,
      ante: 0,
      buttonSeat: 0,
      sbSeat: 0,
      bbSeat: 1,
      maxSeats: 2,
      rakeBps: 0,
      rakeCap: 0,
      noFlopNoDrop: true,
      rng: lcg(1),
    });
    expect(hand.toAct()).toBe(0);
    expect(hand.seats()[0]!.streetBet).toBe(50);
    expect(hand.seats()[1]!.streetBet).toBe(100);
    hand.act(0, { type: "call" });
    hand.act(1, { type: "check" });
    hand.advance();
    expect(hand.streetName()).toBe("FLOP");
    expect(hand.toAct()).toBe(1);
    hand.act(1, { type: "check" });
    expect(hand.toAct()).toBe(0);
  });

  it("does not reopen a short all-in for a player who already raised", () => {
    const hand = new PokerHand(players([5000, 500, 5000, 5000]), {
      variant: "NLH",
      smallBlind: 100,
      bigBlind: 200,
      ante: 0,
      buttonSeat: 0,
      sbSeat: 1,
      bbSeat: 2,
      maxSeats: 4,
      rakeBps: 0,
      rakeCap: 0,
      noFlopNoDrop: true,
      rng: lcg(2),
    });
    expect(hand.toAct()).toBe(3);
    hand.act(3, { type: "call" });
    hand.act(0, { type: "raise", to: 400 });
    expect(hand.toAct()).toBe(1);
    hand.act(1, { type: "allin" });
    expect(hand.currentWager()).toBe(500);
    const bb = hand.legal(2);
    expect(bb.raise).toBe(true);
    expect(bb.minTo).toBe(700);
    hand.act(2, { type: "call" });
    const utg = hand.legal(3);
    expect(utg.raise).toBe(true);
    hand.act(3, { type: "call" });
    const button = hand.legal(0);
    expect(button.raise).toBe(false);
    expect(button.call).toBe(true);
    expect(() => hand.act(0, { type: "raise", to: 800 })).toThrow(/not reopened|cannot raise/);
  });

  it("returns an uncalled bet before the pot is awarded", () => {
    const hand = new PokerHand(players([1000, 1000, 1000]), {
      variant: "NLH",
      smallBlind: 50,
      bigBlind: 100,
      ante: 0,
      buttonSeat: 0,
      sbSeat: 1,
      bbSeat: 2,
      maxSeats: 3,
      rakeBps: 500,
      rakeCap: 100,
      noFlopNoDrop: true,
      rng: lcg(3),
    });
    const result = finish(hand, [
      { type: "raise", to: 300 },
      { type: "fold" },
      { type: "fold" },
    ]);
    expect(result!.rake).toBe(0);
    expect(result!.foldedWin).toBe(true);
    const stacks = Object.fromEntries(result!.stacks.map((row) => [row.seat, row.stack]));
    expect(stacks).toEqual({ 0: 1150, 1: 950, 2: 900 });
    expect(stacks[0]! + stacks[1]! + stacks[2]! + result!.rake).toBe(3000);
  });

  it("caps a pot-limit raise at the spec formula", () => {
    const hand = new PokerHand(players([10000, 10000]), {
      variant: "PLO4",
      smallBlind: 50,
      bigBlind: 100,
      ante: 0,
      buttonSeat: 0,
      sbSeat: 0,
      bbSeat: 1,
      maxSeats: 2,
      rakeBps: 0,
      rakeCap: 0,
      noFlopNoDrop: true,
      rng: lcg(4),
    });
    // Nothing-committed case is checked after the flop. Preflop the blind is already in,
    // so the cap is the written formula plus that blind: 300 here.
    expect(hand.legal(0).maxTo).toBe(300);
    hand.act(0, { type: "call" });
    hand.act(1, { type: "check" });
    hand.advance();
    const opener = hand.legal(1);
    expect(opener.bet).toBe(true);
    expect(opener.minTo).toBe(100);
    expect(opener.maxTo).toBe(200);
    hand.act(1, { type: "bet", to: 100 });
    const caller = hand.legal(0);
    expect(caller.maxTo).toBe(500);
    expect(() => hand.act(0, { type: "raise", to: 501 })).toThrow(/illegal raise/);
  });

  it("builds multiple side pots and keeps the short stack out of the side pot", () => {
    const deck = cards("As 4c 2c Ah 5c 3c Kc Kd 9s 8s 7s");
    const hand = new PokerHand(players([1000, 200, 500]), {
      variant: "NLH",
      smallBlind: 10,
      bigBlind: 20,
      ante: 0,
      buttonSeat: 0,
      sbSeat: 1,
      bbSeat: 2,
      maxSeats: 3,
      rakeBps: 0,
      rakeCap: 0,
      noFlopNoDrop: true,
      deck,
    });
    const result = finish(hand, [{ type: "allin" }, { type: "allin" }, { type: "allin" }]);
    const stacks = Object.fromEntries(result!.stacks.map((row) => [row.seat, row.stack]));
    expect(stacks[1]).toBe(600);
    expect(stacks[0]! + stacks[1]! + stacks[2]!).toBe(1700);
    expect(result!.pots.some((pot) => pot.eligible.includes(1) && pot.eligible.length === 3)).toBe(true);
    expect(result!.pots.some((pot) => !pot.eligible.includes(1) && pot.eligible.length === 2)).toBe(true);
  });

  it("gives the odd chip to the winner nearest the left of the button", () => {
    const deck = cards("2c 3c 4c 5c 6c 7c As Ks Qs Js Ts");
    const hand = new PokerHand(players([100, 100, 100]), {
      variant: "NLH",
      smallBlind: 1,
      bigBlind: 2,
      ante: 1,
      buttonSeat: 0,
      sbSeat: 1,
      bbSeat: 2,
      maxSeats: 3,
      rakeBps: 0,
      rakeCap: 0,
      noFlopNoDrop: true,
      deck,
    });
    const checks: HandAction[] = Array.from({ length: 6 }, () => ({ type: "check" }));
    const result = finish(hand, [{ type: "fold" }, { type: "call" }, { type: "check" }, ...checks]);
    const stacks = Object.fromEntries(result!.stacks.map((row) => [row.seat, row.stack]));
    expect(stacks).toEqual({ 0: 99, 1: 101, 2: 100 });
    expect(result!.shown.map((row) => row.seat).sort()).toEqual([1, 2]);
  });

  it("takes an integer rake after the flop and never from an uncalled bet", () => {
    const hand = new PokerHand(players([5000, 5000]), {
      variant: "NLH",
      smallBlind: 100,
      bigBlind: 200,
      ante: 0,
      buttonSeat: 0,
      sbSeat: 0,
      bbSeat: 1,
      maxSeats: 2,
      rakeBps: 500,
      rakeCap: 500,
      noFlopNoDrop: true,
      rng: lcg(5),
    });
    const result = finish(hand, [
      { type: "call" },
      { type: "check" },
      { type: "bet", to: 200 },
      { type: "fold" },
    ]);
    expect(result!.sawFlop).toBe(true);
    expect(result!.rake).toBe(20);
    const sum = result!.stacks.reduce((total, row) => total + row.stack, 0);
    expect(sum + result!.rake).toBe(10000);
    expect(result!.stacks.find((row) => row.seat === 1)!.stack).toBe(5180);
  });

  it("posts antes before the blinds", () => {
    const hand = new PokerHand(players([1000, 1000]), {
      variant: "NLH",
      smallBlind: 50,
      bigBlind: 100,
      ante: 10,
      buttonSeat: 0,
      sbSeat: 0,
      bbSeat: 1,
      maxSeats: 2,
      rakeBps: 0,
      rakeCap: 0,
      noFlopNoDrop: true,
      rng: lcg(6),
    });
    expect(hand.displayPot()).toBe(170);
    expect(hand.seats().reduce((sum, seat) => sum + seat.stack + seat.streetBet, 0) + 20).toBe(2000);
  });

  it("allows only all-in or fold in all-in-or-fold", () => {
    const hand = new PokerHand(players([1000, 1000]), {
      variant: "NLH",
      smallBlind: 50,
      bigBlind: 100,
      ante: 0,
      buttonSeat: 0,
      sbSeat: 0,
      bbSeat: 1,
      maxSeats: 2,
      rakeBps: 0,
      rakeCap: 0,
      noFlopNoDrop: true,
      bettingMode: "aof",
      rng: lcg(7),
    });
    const legal = hand.legal(0);
    expect(legal.fold).toBe(true);
    expect(legal.allIn).toBe(true);
    expect(legal.call).toBe(false);
    expect(legal.check).toBe(false);
    expect(legal.raise).toBe(false);
    expect(() => hand.act(0, { type: "call" })).toThrow();
  });
});
