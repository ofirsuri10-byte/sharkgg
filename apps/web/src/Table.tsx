import { useEffect, useMemo, useState } from "react";
import type { ClientTable, LegalView } from "../../../packages/shared/protocol";
import { Portrait } from "./avatars";
import { ChipStack, Fan, PlayingCard } from "./cards";
import { equityText, formatChips, stakesLine } from "./format";
import { bestFive, strengthLabel } from "./strength";

const P6 = [
  { x: 50, y: 90 },
  { x: 18, y: 74 },
  { x: 13, y: 24 },
  { x: 50, y: 10 },
  { x: 87, y: 24 },
  { x: 82, y: 74 },
];
const P9 = [
  { x: 50, y: 91 },
  { x: 18, y: 78 },
  { x: 10, y: 58 },
  { x: 14, y: 28 },
  { x: 36, y: 11 },
  { x: 64, y: 11 },
  { x: 86, y: 28 },
  { x: 90, y: 58 },
  { x: 82, y: 78 },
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
  const [sound, setSound] = useState(true);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [burst, setBurst] = useState<string | null>(null);
  const legal = table.legal;
  const [raiseTo, setRaiseTo] = useState(legal?.minTo ?? 0);
  useEffect(() => {
    if (legal) setRaiseTo(legal.minTo || legal.allInTo || 0);
  }, [legal?.minTo, legal?.maxTo, table.handNumber, table.yourTurn]);

  const positions = table.maxSeats > 6 ? P9 : P6;
  const hero = table.heroSeat;
  const winners = new Set(table.winners.map((winner) => winner.seat));
  const hot = useMemo(() => {
    if (table.winners.length === 0) return null;
    const cards = new Set<number>();
    for (const winner of table.winners) {
      const hole = table.seats[winner.seat]?.holeCards;
      if (!hole) continue;
      for (const card of bestFive(table.variant, hole, table.board)) cards.add(card);
    }
    return cards.size > 0 ? cards : null;
  }, [table.winners, table.seats, table.board, table.variant]);
  const number = table.name.match(/(\d+)\s*$/)?.[1] ?? "45";
  const theme = felt === "blue" ? "blue" : "green";

  return (
    <div className="screen table-screen" data-state={table.street} data-felt={theme}>
      <div className="felt-wrap">
        <div className="rail">
          <div className={`felt ${theme}`}>
            <div className="watermark">
              <div className="wm-brand">SharkGG</div>
              <div className="wm-pill">{table.variant}</div>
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
                  <PlayingCard
                    key={`${card}-${index}`}
                    card={card}
                    four={four}
                    width={36}
                    dim={hot != null && !hot.has(card)}
                    win={hot != null && hot.has(card)}
                  />
                ))}
              </div>
              <div className="under-board">
                <ChipStack />
                <span className="street-pot">{formatChips(table.pot)}</span>
              </div>
            </div>
          </div>
        </div>
        {table.seats.map((seat) => {
          const slot = hero == null ? seat.seat : (seat.seat - hero + table.maxSeats) % table.maxSeats;
          const pos = positions[slot] ?? positions[0]!;
          const inward = pos.x < 46 ? 0.62 : 0.2;
          const betPos = { x: pos.x + (50 - pos.x) * inward, y: pos.y + (46 - pos.y) * (pos.x < 46 ? 0.3 : 0.18) };
          const dealerPos = Math.abs(pos.x - 50) < 12
            ? { x: pos.x + 18, y: pos.y - 2 }
            : { x: pos.x + (50 - pos.x) * 0.3, y: pos.y + (46 - pos.y) * 0.2 };
          const dealer = table.buttonSeat === seat.seat;
          const inHand = table.street !== "WAITING" && !!seat.name && !seat.folded;
          const backs = inHand && !seat.holeCards
            ? Array.from({ length: table.variant === "PLO6" ? 6 : table.variant === "PLO5" ? 5 : table.variant === "PLO4" ? 4 : 2 }, () => null)
            : null;
          const shown = seat.holeCards && seat.holeCards.length > 0 ? seat.holeCards : backs;
          const cardWidth = seat.isHero ? (shown && shown.length > 2 ? 28 : 46) : shown && shown.length > 2 ? 13 : 16;
          const won = table.winners.find((winner) => winner.seat === seat.seat);
          const label = seat.isHero && seat.holeCards && !seat.folded ? strengthLabel(table.variant, seat.holeCards, table.board) : null;
          return (
            <div key={seat.seat}>
              {seat.bet > 0 && (
                <div className="bet-pill" style={{ left: `${betPos.x}%`, top: `${betPos.y}%` }}>
                  <ChipStack tone="gold" />
                  {formatChips(seat.bet)}
                </div>
              )}
              {dealer && <div className="dealer" style={{ left: `${dealerPos.x}%`, top: `${dealerPos.y}%` }}>D</div>}
              <div className={`seat ${seat.isHero ? "hero" : ""} ${winners.has(seat.seat) ? "winner" : ""}`} style={{ left: `${pos.x}%`, top: `${pos.y}%` }}>
                {seat.name ? (
                  <>
                    <div className="hole-anchor">
                      {seat.equity != null && <div className="equity">{equityText(seat.equity)}</div>}
                      <Fan cards={shown} four={four} width={cardWidth} hot={hot} />
                      {label && <div className="strength">{label}</div>}
                    </div>
                    {burst && seat.isHero && <div className="burst">{burst}</div>}
                    <div className={`avatar-wrap ${seat.isTurn ? "turn" : ""}`}>
                      {seat.isTurn && <TimerRing ends={table.turnEndsAt} budget={table.turnBudgetMs} now={table.serverNow} />}
                      <button type="button" className="avatar" aria-label={seat.name}>
                        <Portrait name={seat.name} color={seat.color} />
                      </button>
                      {seat.vpip != null && <em className="vpip">{seat.vpip}</em>}
                      <i className={`flag f-${seat.flag || "us"}`} />
                    </div>
                    <div className="nameplate">
                      {won && <div className="win-line">+{formatChips(won.amount)}</div>}
                      {seat.lastAction && <div className={`act-tag ${seat.lastAction.toLowerCase()}`}>{seat.lastAction}</div>}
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
        {table.message && winners.size === 0 && <div className="hand-banner">{table.message}</div>}
        {winners.size > 0 && (
          <div className="hand-banner win">
            {table.winners.map((winner) => `${table.seats[winner.seat]?.name ?? "Player"} ${winner.name} ${formatChips(winner.amount)}`).join(" · ")}
          </div>
        )}
        <div className="corner-tools">
          <button type="button" className="float-btn" aria-label="Reactions" onClick={() => setEmojiOpen((open) => !open)}>
            ☺
          </button>
          {emojiOpen && (
            <div className="emoji-pop">
              {["👍", "😂", "🔥", "🦈", "👏", "😤"].map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => {
                    setBurst(emoji);
                    setEmojiOpen(false);
                    window.setTimeout(() => setBurst(null), 1600);
                  }}
                >
                  {emoji}
                </button>
              ))}
            </div>
          )}
          <button type="button" className="float-btn" aria-label="Table info" onClick={() => setMenu(true)}>
            i
          </button>
          <button type="button" className={`float-btn ${sound ? "" : "off"}`} aria-label="Sound" aria-pressed={sound} onClick={() => setSound((on) => !on)}>
            {sound ? "♪" : "♪̸"}
          </button>
        </div>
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
  const sizing = useMemo(() => clubPresets(table, legal), [table.pot, legal?.minTo, legal?.maxTo, legal?.callAmount, legal?.check]);
  const [armed, setArmed] = useState<string | null>(null);
  const [slider, setSlider] = useState(false);
  if (!table.yourTurn || !legal) {
    return (
      <footer className="action-dock" data-dock="wait">
        <div className="preactions">
          {(["checkfold", "check", "callany"] as const).map((mode) => (
            <label key={mode} className={pre === mode ? "on" : ""}>
              <input
                type="checkbox"
                checked={pre === mode}
                onChange={() => setPre(pre === mode ? null : mode)}
              />
              <span className="box" />
              <span>{mode === "checkfold" ? "Check/Fold" : mode === "check" ? "Check" : "Call Any"}</span>
            </label>
          ))}
        </div>
      </footer>
    );
  }
  const callLabel = legal.check ? "Check" : legal.callAllIn ? "All-In" : "Call";
  const submitRaise = () => onAction(legal.allIn && raiseTo >= legal.allInTo ? "allin" : legal.bet ? "bet" : "raise", raiseTo);
  return (
    <footer className="action-dock" data-dock="act">
      <div className="act-grid">
        <div className="act-main">
          <div className="act-tools">
            <button type="button" aria-label="Keypad" onClick={() => setSlider(true)}>▦</button>
            <button type="button" aria-label="Open bet slider" onClick={() => setSlider((open) => !open)}>⌃</button>
          </div>
          <button type="button" className="action-btn" onClick={() => onAction("fold")}>Fold</button>
          <button type="button" className="action-btn" onClick={() => onAction(legal.check ? "check" : legal.call ? "call" : "allin")}>
            <span>{callLabel}</span>
            {!legal.check && <span className="amt">{formatChips(legal.callAmount)}</span>}
          </button>
        </div>
        <div className="presets">
          {sizing.map((item) => (
            <button
              key={item.label}
              type="button"
              className={`preset ${armed === item.label ? "on" : ""}`}
              onClick={() => {
                setRaiseTo(item.to);
                if (armed === item.label) submitRaise();
                else setArmed(item.label);
              }}
            >
              <small>{item.label} · Raise to</small>
              <span className="amt">{formatChips(item.to)}</span>
            </button>
          ))}
        </div>
        {slider && (
          <div className="slider-row">
            <input
              className="bet-slider"
              type="range"
              min={legal.minTo}
              max={Math.max(legal.minTo, legal.maxTo)}
              value={Math.min(Math.max(raiseTo, legal.minTo), Math.max(legal.minTo, legal.maxTo))}
              onChange={(event) => setRaiseTo(Number(event.target.value))}
              aria-label="Bet size"
            />
            <strong className="readout">{formatChips(raiseTo)}</strong>
            <button type="button" className="action-btn" onClick={submitRaise}>OK</button>
          </div>
        )}
      </div>
    </footer>
  );
}

function clubPresets(table: ClientTable, legal: LegalView | null): { label: string; to: number }[] {
  const sized = quickBets(table, legal);
  const by: Record<string, number> = {};
  for (const item of sized) by[item.label] = item.to;
  return [
    { label: "Pot", to: by.POT ?? legal?.minTo ?? 0 },
    { label: "75%", to: by["2/3"] ?? legal?.minTo ?? 0 },
    { label: "50%", to: by["1/2"] ?? legal?.minTo ?? 0 },
    { label: "33%", to: by["1/3"] ?? legal?.minTo ?? 0 },
  ];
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
