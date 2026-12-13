export type Variant = "NLH" | "PLO4" | "PLO5" | "PLO6" | "SD6";
export type BettingMode = "normal" | "aof";
export type StreetName = "WAITING" | "PREFLOP" | "FLOP" | "TURN" | "RIVER";
export type PreAction = "checkfold" | "check" | "callany" | null;

export interface LegalView {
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

export interface ClientSeat {
  seat: number;
  playerId: number | null;
  name: string | null;
  stack: number;
  bet: number;
  folded: boolean;
  allIn: boolean;
  sittingOut: boolean;
  holeCards: number[] | null;
  equity: number | null;
  vpip: number | null;
  flag: string;
  color: string;
  isTurn: boolean;
  connected: boolean;
  isHero: boolean;
  isBot: boolean;
  lastAction: string | null;
}

export interface ShownHand {
  seat: number;
  hole: number[];
  name: string;
}

export interface WinnerView {
  seat: number;
  amount: number;
  name: string;
}

export interface ClientTable {
  tableId: string;
  name: string;
  variant: Variant;
  bettingMode: BettingMode;
  category: string;
  smallBlind: number;
  bigBlind: number;
  ante: number;
  maxSeats: number;
  buttonSeat: number;
  sbSeat: number;
  bbSeat: number;
  street: StreetName;
  board: number[];
  pot: number;
  seats: ClientSeat[];
  heroSeat: number | null;
  legal: LegalView | null;
  reveal: boolean;
  runout: boolean;
  winners: WinnerView[];
  shown: ShownHand[];
  yourTurn: boolean;
  turnEndsAt: number | null;
  turnBudgetMs: number;
  timeBankMs: number;
  serverNow: number;
  busted: boolean;
  sittingOut: boolean;
  between: boolean;
  handNumber: number;
  observing: number;
  message: string | null;
  turnSeq: number;
  minBuy: number;
  maxBuy: number;
  tournament: boolean;
}

export interface LobbyRow {
  id: string;
  name: string;
  variant: Variant | "MTT" | "SNG";
  stripe: "NLH" | "PLO" | "MTT";
  label: string;
  smallBlind: number;
  bigBlind: number;
  ante: number;
  seated: number;
  maxSeats: number;
  buyIn: number;
  vpip: number | null;
  jackpot: boolean;
  speed: string;
  pinned: boolean;
  running: boolean;
  registering: boolean;
  countdownSec: number;
  prize: number;
  category: string;
}

export type ClubRole = "owner" | "manager" | "super" | "agent" | "player";

export interface MemberView {
  id: number;
  name: string;
  role: ClubRole;
  chips: number;
  credit: number | null;
}

export interface TradeView {
  id: number;
  actor: string;
  target: string;
  kind: "send" | "claim" | "request";
  amount: number;
  status: "done" | "open";
}

export interface LobbySnapshot {
  clubId: string;
  level: number;
  players: number;
  tableCount: number;
  jackpot: number;
  balance: number;
  bonus: number;
  role: ClubRole;
  credit: number | null;
  displayName: string;
  notice: string;
  rows: LobbyRow[];
  handsDealt: number;
  members: MemberView[];
  trades: TradeView[];
  agentCredit: number;
  memberChips: number;
}

export interface PlayerSnapshot {
  id: number;
  name: string;
  balance: number;
  bonus: number;
  sessionKey: string;
}

export interface HandHistoryItem {
  id: number;
  tableId: string;
  playedAt: string;
  board: number[];
  pot: number;
  rake: number;
  winners: string;
}
