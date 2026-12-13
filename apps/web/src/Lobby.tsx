import { useMemo, useState, type ReactNode } from "react";
import type { LobbyRow, LobbySnapshot } from "../../../packages/shared/protocol";
import { clock, formatChips, formatJackpot, stakesLine } from "./format";

const TABS = ["All", "NLH", "PLO", "AOF", "6+", "SNG", "MTT"] as const;
const STRIPE: Record<string, string> = { NLH: "#00A862", PLO: "#1E78E8", MTT: "#E07A16" };

export function Lobby({
  lobby,
  onOpen,
  onSignOut,
}: {
  lobby: LobbySnapshot;
  onOpen: (id: string) => void;
  onSignOut: () => void;
}) {
  const [tab, setTab] = useState<(typeof TABS)[number]>("All");
  const [running, setRunning] = useState(true);
  const [hideFull, setHideFull] = useState(false);
  const [noticeOpen, setNoticeOpen] = useState(true);
  const [jackpotOpen, setJackpotOpen] = useState(false);
  const [jackpotTab, setJackpotTab] = useState<"Winners" | "Rules" | "Payouts">("Rules");
  const [sheet, setSheet] = useState<string | null>(null);
  const [dockOpen, setDockOpen] = useState(true);
  const [toast, setToast] = useState<string | null>(null);

  const rows = useMemo(() => {
    return lobby.rows.filter((row) => {
      if (tab !== "All" && row.category !== tab) return false;
      if (running && !row.running && !row.registering) return false;
      if (hideFull && row.seated >= row.maxSeats) return false;
      return true;
    });
  }, [lobby.rows, tab, running, hideFull]);

  return (
    <div className="screen lobby">
      <header className="topbar">
        <button className="icon-btn" aria-label="Back" type="button">
          ‹
        </button>
        <h1>Club</h1>
        <button className="icon-btn bell" aria-label="Notifications" type="button" onClick={() => setSheet("Inbox")}>
          <Bell />
        </button>
      </header>
      <div className="scroll">
        <section className="identity">
          <div className="emblem-col">
            <div className="emblem">
              <span>SHARK</span>
              <span>GG</span>
            </div>
            <div className="hex">Level {lobby.level}</div>
          </div>
          <div className="identity-main">
            <div className="wordmark">
              <span>SHARK GG</span>
              <button
                type="button"
                className="share"
                aria-label="Share club"
                onClick={() => {
                  setToast("Club ID 365574");
                  window.setTimeout(() => setToast(null), 1600);
                }}
              >
                <Share />
              </button>
            </div>
            <div className="meta-line">
              <span className="id-pill">ID {lobby.clubId}</span>
              <span className="counts">
                {lobby.players} Players · {lobby.tableCount} Tables
              </span>
            </div>
          </div>
        </section>
        <div className="balances">
          <div className="balance">
            <Chip tone="blue" />
            <strong>{formatChips(lobby.balance)}</strong>
          </div>
          <div className="balance">
            <Chip tone="red" />
            <strong>{formatChips(lobby.bonus)}</strong>
          </div>
        </div>
        <div className="notice-block">
          <div className="notice-label">Notice</div>
          {noticeOpen && <div className="notice">{lobby.notice}</div>}
          <button type="button" className="caret" aria-label="Collapse notice" onClick={() => setNoticeOpen((v) => !v)}>
            {noticeOpen ? "▾" : "▴"}
          </button>
        </div>
        <button type="button" className="jackpot" onClick={() => setJackpotOpen(true)}>
          <span className="jp-badge">SHARK JACKPOT</span>
          <strong>{formatJackpot(lobby.jackpot)}</strong>
        </button>
        <div className="tabs" role="tablist">
          {TABS.map((item) => (
            <button key={item} type="button" role="tab" aria-selected={tab === item} className={tab === item ? "on" : ""} onClick={() => setTab(item)}>
              {item}
            </button>
          ))}
        </div>
        <div className="filters">
          <label>
            <input type="checkbox" checked={running} onChange={(event) => setRunning(event.target.checked)} />
            Running Tables
          </label>
          <label>
            <input type="checkbox" checked={hideFull} onChange={(event) => setHideFull(event.target.checked)} />
            Hide Full Tables
          </label>
          <button type="button" className="filter-btn" onClick={() => setSheet("Filter")}>
            Filter ▾
          </button>
        </div>
        <div className="table-list">
          {rows.map((row) =>
            row.registering || row.category === "MTT" || row.category === "SNG" ? (
              <MttRow key={row.id} row={row} onOpen={onOpen} />
            ) : (
              <CashRow key={row.id} row={row} onOpen={onOpen} />
            ),
          )}
          {rows.length === 0 && <div className="empty-list">No tables in this filter.</div>}
        </div>
      </div>
      {dockOpen && (
        <nav className="dock" aria-label="Club">
          <DockButton label="Inbox" alert onClick={() => setSheet("Inbox")}>
            <InboxIcon />
          </DockButton>
          <DockButton label="Members" onClick={() => setSheet("Members")}>
            <People />
          </DockButton>
          <DockButton label="Counter" onClick={() => setSheet("Counter")}>
            <Counter />
          </DockButton>
          <DockButton label="Data" onClick={() => setSheet("Data")}>
            <DataIcon />
          </DockButton>
          <DockButton label="Admin" onClick={() => setSheet("Admin")}>
            <Shield />
          </DockButton>
          <button type="button" className="dock-x" aria-label="Collapse dock" onClick={() => setDockOpen(false)}>
            ×
          </button>
        </nav>
      )}
      {!dockOpen && (
        <button type="button" className="dock-restore" onClick={() => setDockOpen(true)}>
          Menu
        </button>
      )}
      {jackpotOpen && (
        <div className="modal-back" onClick={() => setJackpotOpen(false)}>
          <div className="modal" onClick={(event) => event.stopPropagation()} role="dialog" aria-label="Jackpot info">
            <header>
              <h2>Shark Jackpot</h2>
              <button type="button" onClick={() => setJackpotOpen(false)} aria-label="Close">
                ×
              </button>
            </header>
            <div className="seg">
              {(["Winners", "Rules", "Payouts"] as const).map((item) => (
                <button key={item} type="button" className={jackpotTab === item ? "on" : ""} onClick={() => setJackpotTab(item)}>
                  {item}
                </button>
              ))}
            </div>
            {jackpotTab === "Winners" && <p>No jackpot has been paid yet. The counter is {formatJackpot(lobby.jackpot)} and it grows when a flopped pot pays rake.</p>}
            {jackpotTab === "Rules" && (
              <p>Play-money only. Rake from pots that see a flop is added to this counter. It does not pay a bad-beat hit on its own in this build.</p>
            )}
            {jackpotTab === "Payouts" && <p>The counter is the club’s running rake total. Chips already in play stay in the hand; nothing is taken from an uncalled bet.</p>}
          </div>
        </div>
      )}
      {sheet && (
        <div className="modal-back" onClick={() => setSheet(null)}>
          <div className="sheet" onClick={(event) => event.stopPropagation()}>
            <header>
              <h2>{sheet}</h2>
              <button type="button" onClick={() => setSheet(null)} aria-label="Close">
                ×
              </button>
            </header>
            {sheet === "Inbox" && <p>Your seat is open. Tables are filled and dealing.</p>}
            {sheet === "Members" && <p>{lobby.players} players are in seats across {lobby.tableCount} tables.</p>}
            {sheet === "Counter" && <p>Play-money balance {formatChips(lobby.balance)}. There is no cashier and no real-money transfer.</p>}
            {sheet === "Data" && <p>{lobby.handsDealt} hands dealt on this server since it started.</p>}
            {sheet === "Admin" && (
              <>
                <p>SharkGG is a play-money club. Chips have no cash value.</p>
                <button type="button" className="sheet-row" onClick={onSignOut}>
                  Sign out of this seat
                </button>
              </>
            )}
            {sheet === "Filter" && <p>Use the game tabs and the running / full checkboxes. Stakes are listed on each row.</p>}
          </div>
        </div>
      )}
      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}

function CashRow({ row, onOpen }: { row: LobbyRow; onOpen: (id: string) => void }) {
  const color = STRIPE[row.stripe] ?? "#00A862";
  return (
    <button type="button" className="trow" onClick={() => onOpen(row.id)}>
      <div className="stripe" style={{ background: color }}>
        <span>{row.label}</span>
      </div>
      <Ring value={row.seated} max={row.maxSeats} color={color} />
      <div className="tmid">
        <div className="tname">{row.name}</div>
        <div className="tstakes">{stakesLine(row.smallBlind, row.bigBlind, row.ante)}</div>
        <div className="tspeed">
          <Clock /> {row.speed}
        </div>
      </div>
      <div className="tright">
        <div className="buy-label">Buy-in</div>
        <div className="buy-amt">{formatChips(row.buyIn)}</div>
        <div className="badges">
          {row.vpip != null && <em>VPIP {row.vpip}%</em>}
          <em>
            <Clock />
          </em>
          {row.jackpot && <em className="jp">JP</em>}
        </div>
      </div>
    </button>
  );
}

function MttRow({ row, onOpen }: { row: LobbyRow; onOpen: (id: string) => void }) {
  return (
    <button type="button" className="trow mtt" onClick={() => onOpen(row.id)}>
      <div className="stripe" style={{ background: "#E07A16" }}>
        <span>{row.label}</span>
      </div>
      <div className="tmid">
        <div className="tname">{row.name}</div>
        <div className="mtt-line">
          <span className="reg">{row.registering ? "Registering" : "Running"}</span>
          <span className="cd">
            <Clock /> {clock(row.countdownSec)}
          </span>
        </div>
      </div>
      <div className="tright">
        <div className="buy-label">Buy-in</div>
        <div className="buy-amt">{formatChips(row.buyIn)}</div>
        <div className="prize">Prize {formatChips(row.prize)}</div>
      </div>
    </button>
  );
}

function Ring({ value, max, color }: { value: number; max: number; color: string }) {
  const radius = 16;
  const circ = 2 * Math.PI * radius;
  const dash = max === 0 ? 0 : (value / max) * circ;
  return (
    <svg className="ring" width="44" height="44" viewBox="0 0 44 44" aria-label={`${value} of ${max} seated`}>
      <circle cx="22" cy="22" r={radius} fill="#141619" stroke="#2A2E33" strokeWidth="3.5" />
      <circle
        cx="22"
        cy="22"
        r={radius}
        fill="none"
        stroke={color}
        strokeWidth="3.5"
        strokeLinecap="round"
        strokeDasharray={`${dash} ${circ}`}
        transform="rotate(-90 22 22)"
      />
      <text x="22" y="23.5" textAnchor="middle" fill="#fff" fontSize="11" fontWeight="700" fontFamily="Outfit, sans-serif">
        {value}/{max}
      </text>
    </svg>
  );
}

function DockButton({
  label,
  alert,
  onClick,
  children,
}: {
  label: string;
  alert?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button type="button" className="dock-btn" onClick={onClick}>
      <span className="dock-ico">
        {children}
        {alert && <i className="bang" />}
      </span>
      <span>{label}</span>
    </button>
  );
}

function Bell() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="1.8">
      <path d="M6 9a6 6 0 1 1 12 0c0 7 2 7 2 7H4s2 0 2-7Z" />
      <path d="M10 19a2 2 0 0 0 4 0" />
    </svg>
  );
}
function Share() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="1.8">
      <circle cx="6" cy="12" r="2" />
      <circle cx="16" cy="7" r="2" />
      <circle cx="16" cy="17" r="2" />
      <path d="M8 11.2 14 8.2M8 12.8l6 3" />
    </svg>
  );
}
function Clock() {
  return (
    <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <circle cx="12" cy="12" r="8" />
      <path d="M12 8v5l3 2" />
    </svg>
  );
}
function Chip({ tone }: { tone: "blue" | "red" }) {
  const color = tone === "blue" ? "#3B82F6" : "#DC2626";
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden>
      <circle cx="9" cy="9" r="8" fill={color} />
      <circle cx="9" cy="9" r="5" fill="none" stroke="#fff" strokeWidth="1.2" strokeDasharray="2 1.5" />
    </svg>
  );
}
function InboxIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="1.8">
      <path d="M3 12h5l2 3h4l2-3h5v7H3v-7Z" />
      <path d="M3 12 6 5h12l3 7" />
    </svg>
  );
}
function People() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="1.8">
      <circle cx="9" cy="9" r="3" />
      <circle cx="17" cy="10" r="2.2" />
      <path d="M3.5 18c.6-2.4 2.6-3.5 5.5-3.5s4.9 1.1 5.5 3.5" />
      <path d="M14 14.6c1.6-.3 3 .4 4 2" />
    </svg>
  );
}
function Counter() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="1.8">
      <rect x="4" y="5" width="16" height="14" rx="2" />
      <path d="M8 9h8M8 13h5" />
    </svg>
  );
}
function DataIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="1.8">
      <path d="M5 19V10M12 19V5M19 19v-7" />
    </svg>
  );
}
function Shield() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="1.8">
      <path d="M12 3 5 6v6c0 4.2 2.8 7.2 7 8.5 4.2-1.3 7-4.3 7-8.5V6l-7-3Z" />
    </svg>
  );
}
