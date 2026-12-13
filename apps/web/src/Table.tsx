import { useEffect, useMemo, useState } from "react";
import type { ClientTable, LegalView } from "../../../packages/shared/protocol";
import { Fan, PlayingCard } from "./cards";
import { equityText, formatChips, stakesLine } from "./format";

const P6 = [
  { x: 50, y: 86 },
  { x: 16, y: 70 },
  { x: 14, y: 40 },
  { x: 50, y: 15 },
  { x: 86, y: 40 },
  { x: 84, y: 70 },
];
const P9 = [
  { x: 50, y: 88 },
  { x: 20, y: 76 },
  { x: 11, y: 56 },
  { x: 18, y: 34 },
  { x: 36, y: 16 },
  { x: 64, y: 16 },
  { x: 82, y: 34 },
  { x: 89, y: 56 },
  { x: 80, y: 76 },
];

export function TableView({
  table,
  balance,
  four,
  felt,
  onFelt,
  onFour,
  onAction,
  onPreaction,
  onSit,
  onStand,
  onSitOut,
  onTopUp,
  onRebuy,
  onLeave,
}: {
  table: ClientTable;
  balance: number;
  four: boolean;
  felt: "green" | "blue";
  onFelt: (felt: "green" | "blue") => void;
  onFour: (four: boolean) => void;
  onAction: (type: string, to?: number) => void;
  onPreaction: (mode: "checkfold" | "check" | "callany" | null) => void;
  onSit: (seat: number, buyIn: number) => void;
  onStand: () => void;
  onSitOut: (out: boolean) => void;
  onTopUp: (amount: number) => void;
  onRebuy: (amount: number) => void;
  onLeave: () => void;
}) {
  const [menu, setMenu] = useState(false);
  const [buySeat, setBuySeat] = useState<number | null>(null);
  const [pre, setPre] = useState<"checkfold" | "check" | "callany" | null>(null);
  const legal = table.legal;
  const [raiseTo, setRaiseTo] = useState(legal?.minTo ?? 0);
  useEffect(() => {
    if (legal) setRaiseTo(legal.minTo || legal.allInTo || 0);
  }, [legal?.minTo, legal?.maxTo, table.handNumber, table.yourTurn]);

  const positions = table.maxSeats > 6 ? P9 : P6;
  const hero = table.heroSeat;
  const winners = new Set(table.winners.map((winner) => winner.seat));
  const number = table.name.match(/(\d+)\s*$/)?.[1] ?? "45";
  const theme = felt === "blue" ? "blue" : "green";

  return (
    <div className="screen table-screen" data-state={table.street} data-felt={theme}>
      <div className="felt-wrap">
        <div className="rail">
          <div className={`felt ${theme}`}>
            <div className="watermark">
              <div>{table.name}</div>
              <div>Blinds : {stakesLine(table.smallBlind, table.bigBlind, table.ante)}</div>
              <div>Run it Multi Time</div>
              <div>All-in Insurance</div>
            </div>
            <div className="board">
              <div className="pot-pill">
                <small>Total Pot</small>
                <strong>{formatChips(table.pot)}</strong>
              </div>
              <div className="card-row">
                {table.board.map((card, index) => (
                  <PlayingCard key={`${card}-${index}`} card={card} four={four} width={46} />
                ))}
              </div>
              <div className="under-board">
                <span className="chipstack" aria-hidden>
                  <i /><i /><i />
                </span>
                <span className="street-pot">{formatChips(table.pot)}</span>
              </div>
            </div>
          </div>
        </div>
        {table.seats.map((seat) => {
          const slot = hero == null ? seat.seat : (seat.seat - hero + table.maxSeats) % table.maxSeats;
          const pos = positions[slot] ?? positions[0]!;
          const betPos = { x: pos.x + (50 - pos.x) * 0.38, y: pos.y + (46 - pos.y) * 0.38 };
          const dealerPos = Math.abs(pos.x - 50) < 12
            ? { x: pos.x + 18, y: pos.y - 2 }
            : { x: pos.x + (50 - pos.x) * 0.3, y: pos.y + (46 - pos.y) * 0.2 };
          const dealer = table.buttonSeat === seat.seat;
          const inHand = table.street !== "WAITING" && !!seat.name && !seat.folded;
          const backs = inHand && !seat.holeCards
            ? Array.from({ length: table.variant === "PLO5" ? 5 : table.variant === "PLO4" ? 4 : 2 }, () => null)
            : null;
          const shown = seat.holeCards && seat.holeCards.length > 0 ? seat.holeCards : backs;
          const cardWidth = seat.isHero ? (shown && shown.length > 2 ? 22 : 26) : shown && shown.length > 2 ? 14 : 16;
          return (
            <div key={seat.seat}>
              {seat.bet > 0 && (
                <div className="bet-pill" style={{ left: `${betPos.x}%`, top: `${betPos.y}%` }}>
                  <span className="mini-chip" />
                  {formatChips(seat.bet)}
                </div>
              )}
              {dealer && <div className="dealer" style={{ left: `${dealerPos.x}%`, top: `${dealerPos.y}%` }}>D</div>}
              <div className={`seat ${winners.has(seat.seat) ? "winner" : ""}`} style={{ left: `${pos.x}%`, top: `${pos.y}%` }}>
                {seat.name ? (
                  <>
                    <div className="hole-anchor">
                      {seat.equity != null && <div className="equity">{equityText(seat.equity)}</div>}
                      <Fan cards={shown} four={four} width={cardWidth} />
                    </div>
                    <button type="button" className={`avatar ${seat.isTurn ? "turn" : ""}`} style={{ background: seat.color }} aria-label={seat.name}>
                      {seat.isTurn && <TimerRing ends={table.turnEndsAt} budget={table.turnBudgetMs} now={table.serverNow} />}
                      <span>{seat.name.slice(0, 1)}</span>
                      {seat.vpip != null && <em className="vpip">{seat.vpip}</em>}
                      <i className={`flag f-${seat.flag || "us"}`} />
                    </button>
                    <div className="nameplate">
                      <div className="who">{seat.name}</div>
                      <div className="stack">{formatChips(seat.stack)}</div>
                    </div>
                  </>
                ) : (
                  <button type="button" className="empty-seat" onClick={() => setBuySeat(seat.seat)}>
                    <span className="chevs">▾▾</span>
                    <span>Take Seat</span>
                  </button>
                )}
              </div>
            </div>
          );
        })}
        <div className="float-top">
          <div className="left-controls">
            <button type="button" className="float-btn" aria-label="Menu" onClick={() => setMenu(true)}>
              ☰
            </button>
            <div className="status-pill">{table.heroSeat == null ? `${number} / Observing` : stakesLine(table.smallBlind, table.bigBlind, table.ante)}</div>
            <button type="button" className="float-btn" aria-label="Add table" onClick={onLeave}>
              +
            </button>
          </div>
          <div className="right-controls">
            <button type="button" className="float-btn" aria-label="Hand history" onClick={() => setMenu(true)}>
              <Clip />
            </button>
            <button type="button" className="float-btn" aria-label="Deck settings" onClick={() => onFour(!four)}>
              <DeckIcon />
            </button>
          </div>
        </div>
        {table.message && <div className="hand-banner">{table.message}</div>}
        {winners.size > 0 && (
          <div className="hand-banner win">
            {table.winners.map((winner) => `${table.seats[winner.seat]?.name ?? "Player"} ${winner.name} ${formatChips(winner.amount)}`).join(" · ")}
          </div>
        )}
      </div>
      <ActionDock
        table={table}
        legal={legal}
        raiseTo={raiseTo}
        setRaiseTo={setRaiseTo}
        pre={pre}
        setPre={(mode) => {
          setPre(mode);
          onPreaction(mode);
        }}
        onAction={onAction}
      />
      {buySeat != null && (
        <BuySheet
          title="Buy-in"
          min={table.minBuy}
          max={Math.min(table.maxBuy, balance)}
          onClose={() => setBuySeat(null)}
          onConfirm={(amount) => {
            onSit(buySeat, amount);
            setBuySeat(null);
          }}
        />
      )}
      {table.busted && (
        <BuySheet
          title="Rebuy"
          min={table.minBuy}
          max={Math.min(table.maxBuy, balance)}
          onClose={onStand}
          onConfirm={(amount) => onRebuy(amount)}
        />
      )}
      {menu && (
        <div className="modal-back" onClick={() => setMenu(false)}>
          <div className="sheet" onClick={(event) => event.stopPropagation()}>
            <header>
              <h2>Table</h2>
              <button type="button" aria-label="Close" onClick={() => setMenu(false)}>
                ×
              </button>
            </header>
            <button type="button" className="sheet-row" onClick={() => onSitOut(!table.sittingOut)}>
              {table.sittingOut ? "Sit back in" : "Sit out"}
            </button>
            <button type="button" className="sheet-row" onClick={() => onTopUp(table.bigBlind * 100)}>
              Top up {formatChips(table.bigBlind * 100)}
            </button>
            <button type="button" className="sheet-row" onClick={() => onFelt(theme === "green" ? "blue" : "green")}>
              Felt: {theme === "green" ? "Green" : "Blue"}
            </button>
            <button type="button" className="sheet-row" onClick={() => onFour(!four)}>
              Deck: {four ? "4-color" : "2-color"}
            </button>
            <button type="button" className="sheet-row" onClick={onStand}>
              Stand up
            </button>
            <button type="button" className="sheet-row" onClick={onLeave}>
              Back to club
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function ActionDock({
  table,
  legal,
  raiseTo,
  setRaiseTo,
  pre,
  setPre,
  onAction,
}: {
  table: ClientTable;
  legal: LegalView | null;
  raiseTo: number;
  setRaiseTo: (value: number) => void;
  pre: "checkfold" | "check" | "callany" | null;
  setPre: (mode: "checkfold" | "check" | "callany" | null) => void;
  onAction: (type: string, to?: number) => void;
}) {
  const sizing = useMemo(() => quickBets(table, legal), [table.pot, legal?.minTo, legal?.maxTo, legal?.callAmount]);
  if (!table.yourTurn || !legal) {
    return (
      <footer className="action-dock" data-dock="wait">
        <div className="preactions">
          {(["checkfold", "check", "callany"] as const).map((mode) => (
            <label key={mode}>
              <input
                type="checkbox"
                checked={pre === mode}
                onChange={() => setPre(pre === mode ? null : mode)}
              />
              {mode === "checkfold" ? "Check/Fold" : mode === "check" ? "Check" : "Call Any"}
            </label>
          ))}
        </div>
      </footer>
    );
  }
  const callLabel = legal.check ? "Check" : legal.callAllIn ? "All-In" : `Call ${formatChips(legal.callAmount)}`;
  const raiseLabel = legal.bet ? "Bet" : "Raise";
  return (
    <footer className="action-dock" data-dock="act">
      <div className="act-row">
        <button type="button" className="fold" onClick={() => onAction("fold")}>
          Fold
        </button>
        <button type="button" className="call" onClick={() => onAction(legal.check ? "check" : legal.call ? "call" : "allin")}>
          {callLabel}
        </button>
        <button
          type="button"
          className="raise"
          disabled={!legal.bet && !legal.raise && !legal.allIn}
          onClick={() => onAction(legal.allIn && raiseTo >= legal.allInTo ? "allin" : legal.bet ? "bet" : "raise", raiseTo)}
        >
          {raiseLabel}
        </button>
      </div>
      <div className="quick">
        {sizing.map((item) => (
          <button key={item.label} type="button" onClick={() => (item.label === "ALL-IN" ? onAction("allin") : setRaiseTo(item.to))}>
            {item.label}
          </button>
        ))}
      </div>
      <div className="slider-row">
        <button type="button" className="step" aria-label="Decrease bet" onClick={() => setRaiseTo(Math.max(legal.minTo, raiseTo - stepOf(legal)))}>
          −
        </button>
        <input
          className="bet-slider"
          type="range"
          min={legal.minTo}
          max={Math.max(legal.minTo, legal.maxTo)}
          step={1}
          value={Math.min(Math.max(raiseTo, legal.minTo), Math.max(legal.minTo, legal.maxTo))}
          onChange={(event) => setRaiseTo(Number(event.target.value))}
          aria-label="Bet size"
        />
        <button type="button" className="step" aria-label="Increase bet" onClick={() => setRaiseTo(Math.min(legal.maxTo, raiseTo + stepOf(legal)))}>
          +
        </button>
        <strong className="readout">{formatChips(raiseTo)}</strong>
      </div>
    </footer>
  );
}

function quickBets(table: ClientTable, legal: LegalView | null): { label: string; to: number }[] {
  if (!legal || legal.maxTo < legal.minTo) {
    const fallback = legal?.allInTo ?? 0;
    return ["1/3", "1/2", "2/3", "POT", "ALL-IN"].map((label) => ({ label, to: fallback }));
  }
  const heroBet = table.seats.find((seat) => seat.isHero)?.bet ?? 0;
  const matched = heroBet + legal.callAmount;
  const pot = Math.max(0, table.pot);
  const sized = (fraction: number) => {
    const raw = legal.check
      ? Math.floor((pot * fraction) / 100)
      : matched + Math.floor(((pot + legal.callAmount) * fraction) / 100);
    return Math.min(legal.maxTo, Math.max(legal.minTo, raw));
  };
  return [
    { label: "1/3", to: sized(33) },
    { label: "1/2", to: sized(50) },
    { label: "2/3", to: sized(66) },
    { label: "POT", to: sized(100) },
    { label: "ALL-IN", to: legal.allInTo },
  ];
}

function stepOf(legal: LegalView): number {
  const span = Math.max(1, legal.maxTo - legal.minTo);
  return Math.max(1, Math.floor(span / 20));
}

function BuySheet({
  title,
  min,
  max,
  onClose,
  onConfirm,
}: {
  title: string;
  min: number;
  max: number;
  onClose: () => void;
  onConfirm: (amount: number) => void;
}) {
  const [amount, setAmount] = useState(Math.max(min, Math.min(max, min * 2 || min)));
  return (
    <div className="modal-back">
      <div className="sheet" role="dialog" aria-label={title}>
        <header>
          <h2>{title}</h2>
          <button type="button" aria-label="Close" onClick={onClose}>
            ×
          </button>
        </header>
        <p className="buy-readout">{formatChips(amount)}</p>
        <input type="range" min={min} max={Math.max(min, max)} value={Math.min(amount, Math.max(min, max))} onChange={(event) => setAmount(Number(event.target.value))} />
        <button type="button" className="confirm" disabled={max < min} onClick={() => onConfirm(amount)}>
          {max < min ? "Not enough chips" : "Sit down"}
        </button>
      </div>
    </div>
  );
}

function TimerRing({ ends, budget, now }: { ends: number | null; budget: number; now: number }) {
  const [tick, setTick] = useState(now);
  useEffect(() => {
    const id = window.setInterval(() => setTick(Date.now()), 200);
    return () => window.clearInterval(id);
  }, []);
  const ratio = budget <= 0 || ends == null ? 1 : Math.max(0, Math.min(1, (ends - tick) / budget));
  const r = 26;
  const c = 2 * Math.PI * r;
  return (
    <svg className="timer" width="64" height="64" viewBox="0 0 64 64" aria-hidden>
      <circle cx="32" cy="32" r={r} fill="none" stroke="rgba(255,255,255,.18)" strokeWidth="3" />
      <circle
        cx="32"
        cy="32"
        r={r}
        fill="none"
        stroke="#F5C451"
        strokeWidth="3"
        strokeLinecap="round"
        strokeDasharray={`${c * ratio} ${c}`}
        transform="rotate(-90 32 32)"
      />
    </svg>
  );
}

function Clip() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="1.8">
      <rect x="7" y="3" width="10" height="18" rx="2" />
      <path d="M9 7h6M9 11h6M9 15h4" />
    </svg>
  );
}
function DeckIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="1.8">
      <rect x="6" y="3" width="12" height="16" rx="2" />
      <path d="M9 7h6" />
    </svg>
  );
}
