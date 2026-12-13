import { randomInt } from "node:crypto";
import { bestHand, cardRank, cardSuit, type HandAction, type PokerHand } from "@sharkgg/engine";

const CATEGORY_SCORE: Record<string, number> = {
  high: 18,
  pair: 38,
  "two-pair": 56,
  trips: 70,
  straight: 80,
  flush: 84,
  "full-house": 90,
  quads: 96,
  "straight-flush": 99,
};

/** Server-only. Bots see their own cards here and never send them to other clients. */
export function chooseBotAction(hand: PokerHand, seat: number): HandAction {
  const legal = hand.legal(seat);
  if (!legal.fold && !legal.check && !legal.call && !legal.allIn && !legal.bet && !legal.raise) {
    return { type: "fold" };
  }
  if (hand.mode() === "aof" || (legal.allIn && !legal.check && !legal.call && !legal.bet && !legal.raise)) {
    return shoveOrFold(hand, seat, legal.fold);
  }
  const strength = score(hand, seat);
  const roll = randomInt(0, 100);
  if ((legal.bet || legal.raise) && strength + roll > 115 && legal.maxTo >= legal.minTo && legal.maxTo > hand.currentWager()) {
    const pot = Math.max(hand.displayPot(), 1);
    const fraction = strength > 80 ? 100 : strength > 60 ? 66 : 50;
    const raiseBy = Math.max(legal.minTo - hand.currentWager(), Math.floor((pot * fraction) / 100));
    let to = hand.currentWager() + raiseBy;
    if (to < legal.minTo) to = legal.minTo;
    if (to > legal.maxTo) to = legal.maxTo;
    if (to > hand.currentWager()) return { type: legal.bet ? "bet" : "raise", to };
  }
  if (legal.allIn && strength > 88 && roll > 70) return { type: "allin" };
  if (legal.check && (strength < 62 || roll > 80)) return { type: "check" };
  if (legal.call) {
    const price = legal.callAmount;
    const pot = hand.displayPot();
    const cheap = price * 5 <= pot + price;
    if (strength > 42 || cheap || roll > 78) return { type: "call" };
  }
  if (legal.check) return { type: "check" };
  if (legal.fold && strength < 70) return { type: "fold" };
  if (legal.call) return { type: "call" };
  if (legal.allIn) return { type: "allin" };
  return { type: "fold" };
}

function shoveOrFold(hand: PokerHand, seat: number, canFold: boolean): HandAction {
  const strength = score(hand, seat);
  if (!canFold) return { type: "allin" };
  return strength + randomInt(0, 20) > 58 ? { type: "allin" } : { type: "fold" };
}

function score(hand: PokerHand, seat: number): number {
  const hole = hand.hole(seat);
  const board = hand.boardCards();
  if (board.length >= 3 && hole.length >= 2) {
    try {
      const value = bestHand(hand.variant, hole, board);
      return CATEGORY_SCORE[value.category] ?? 20;
    } catch {
      return 20;
    }
  }
  const ranks = hole.map(cardRank).sort((a, b) => b - a);
  let value = (ranks[0] ?? 2) * 3;
  const unique = new Set(ranks);
  if (unique.size < ranks.length) value += 28;
  if (hole.length >= 2 && cardSuit(hole[0]!) === cardSuit(hole[1]!)) value += 8;
  if (hole.length >= 4 && unique.size <= hole.length - 2) value += 10;
  return Math.max(0, Math.min(99, value));
}
