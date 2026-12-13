import { useEffect, useMemo, useState, type ReactNode } from "react";
import type { ClubRole, LobbyRow, LobbySnapshot } from "../../../packages/shared/protocol";
import { clock, formatChips, formatJackpot } from "./format";

const TABS = [
  { id: "All", label: "All" },
  { id: "NLH", label: "NLH" },
  { id: "PLO", label: "PLO" },
  { id: "AOF", label: "AoF" },
  { id: "6+", label: "6+" },
  { id: "SNG", label: "SNG" },
  { id: "MTT", label: "MTT" },
] as const;

export function Lobby({
  lobby,
  onOpen,
  onCreate,
  onRole,
  onSend,
  onClaim,
  onRequest,
  onNotice,
  onJackpot,
  onSignOut,
}: {
  lobby: LobbySnapshot;
  onOpen: (id: string) => void;
  onCreate: (variant: "NLH" | "PLO4" | "PLO5") => void;
  onRole: (role: ClubRole) => void;
  onSend: (memberId: number, amount: number) => void;
  onClaim: (memberId: number, amount: number) => void;
  onRequest: (amount: number) => void;
  onNotice: (text: string) => void;
  onJackpot: (amount: number) => void;
  onSignOut: () => void;
}) {
  const [tab, setTab] = useState<(typeof TABS)[number]["id"]>("All");
  const [running, setRunning] = useState(false);
  const [hideFull, setHideFull] = useState(false);
  const [noticeOpen, setNoticeOpen] = useState(true);
  const [jackpotOpen, setJackpotOpen] = useState(false);
  const [jackpotTab, setJackpotTab] = useState<"Winners" | "Rules" | "Payouts">("Rules");
  const [sheet, setSheet] = useState<string | null>(null);
  const role = lobby.role ?? "owner";
  useEffect(() => {
    const asked = new URLSearchParams(window.location.search).get("sheet");
    if (asked === "counter") setSheet("Counter");
  }, []);
  const staff = role === "owner" || role === "manager";
  const trader = staff || role === "agent" || role === "super";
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

  const create = (variant: "NLH" | "PLO4" | "PLO5") => {
    onCreate(variant);
    setSheet(null);
    setToast("Cash table opened");
    window.setTimeout(() => setToast(null), 1400);
  };

  return (
    <div className="screen lobby" data-role={role}>
      <header className="topbar">
        <button className="icon-btn" aria-label="Club menu" type="button" onClick={() => setSheet("Club")}>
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
            <Crest />
          </div>
          <div className="identity-main">
            <div className="wordmark">
              <span>SharkGG</span>
              <button
                type="button"
                className="share"
                aria-label="Share club"
                onClick={() => {
                  setToast(`Club ID ${lobby.clubId}`);
                  window.setTimeout(() => setToast(null), 1600);
                }}
              >
                <Share />
              </button>
            </div>
            <div className="id-row">
              <span className="id-pill">ID</span>
              <span className="id-num">{lobby.clubId}</span>
            </div>
            <div className="counts">
              <b>{lobby.players}</b>
              <span>Players</span>
              <b>{lobby.tableCount}</b>
              <span>Tables</span>
            </div>
          </div>
        </section>
        <div className="balance-row">
          <div className="level-pill">
            <Gem />
            Level {lobby.level}
          </div>
          {role !== "player" && (
            <div className="balance credit">
              <Chip tone="blue" />
              <strong>{lobby.credit == null ? "Unlimited" : formatChips(lobby.credit)}</strong>
            </div>
          )}
          <div className={`balance chips ${role === "player" ? "only" : ""}`}>
            <Chip tone="red" />
            <strong>{formatChips(lobby.balance)}</strong>
          </div>
        </div>
        <div className="notice-block">
          <div className="notice-label">Notice</div>
          {noticeOpen && (
            <div className="notice" dir="auto">
              {lobby.notice}
            </div>
          )}
          <button type="button" className="caret" aria-label="Collapse notice" onClick={() => setNoticeOpen((v) => !v)}>
            {noticeOpen ? "▾" : "▴"}
          </button>
        </div>
        <button type="button" className="jackpot" onClick={() => setJackpotOpen(true)}>
          <BadBeat />
          <strong>{formatJackpot(lobby.jackpot)}</strong>
        </button>
        <div className="tabs" role="tablist">
          {TABS.map((item) => (
            <button key={item.id} type="button" role="tab" aria-selected={tab === item.id} className={tab === item.id ? "on" : ""} onClick={() => setTab(item.id)}>
              {item.label}
            </button>
          ))}
        </div>
        <div className="list-band">
          <div className="filters">
            <label className="check">
              <input type="checkbox" checked={running} onChange={(event) => setRunning(event.target.checked)} />
              <span className="sq" />
              Running Tables
            </label>
            <label className="check">
              <input type="checkbox" checked={hideFull} onChange={(event) => setHideFull(event.target.checked)} />
              <span className="sq" />
              Hide Full Tables
            </label>
            <button type="button" className="filter-btn" onClick={() => setSheet("Filter")}>
              <Funnel /> Filter <span>⌄</span>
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
      </div>
      {dockOpen && (
        <nav className="dock" aria-label="Club">
          <DockButton label="Inbox" alert onClick={() => setSheet("Inbox")}>
            <InboxIcon />
          </DockButton>
          {role !== "player" && (
            <DockButton label="Members" onClick={() => setSheet("Members")}>
              <People />
            </DockButton>
          )}
          <DockButton label="Counter" onClick={() => setSheet("Counter")}>
            <Dollar />
          </DockButton>
          <DockButton label="Data" onClick={() => setSheet("Data")}>
            <DataIcon />
          </DockButton>
          {staff && (
            <DockButton label="Admin" onClick={() => setSheet("Admin")}>
              <AdminIcon />
            </DockButton>
          )}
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
              <h2>Bad Beat</h2>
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
            {jackpotTab === "Winners" && <p>No bad beat has been paid yet. The counter is {formatJackpot(lobby.jackpot)}.</p>}
            {jackpotTab === "Rules" && <p>Play-money only. Rake from pots that see a flop is added to this counter.</p>}
            {jackpotTab === "Payouts" && <p>The counter is the club’s running rake total. Nothing is taken from an uncalled bet.</p>}
          </div>
        </div>
      )}
      {sheet && (
        <div className="modal-back" onClick={() => setSheet(null)}>
          <div className="sheet" onClick={(event) => event.stopPropagation()}>
            <header>
              <h2>{sheet === "Admin" ? "Admin" : sheet === "Filter" ? "Filter" : sheet}</h2>
              <button type="button" onClick={() => setSheet(null)} aria-label="Close">
                ×
              </button>
            </header>
            {sheet === "Club" && (
              <RoleSwitch
                role={role}
                onPick={(next) => {
                  onRole(next);
                  setToast(next === "owner" ? "Viewing as Owner" : next === "agent" ? "Viewing as Agent" : "Viewing as Player");
                  window.setTimeout(() => setToast(null), 1200);
                }}
              />
            )}
            {sheet === "Inbox" && <p>Your seat is open. Tables are filled and dealing.</p>}
            {sheet === "Members" && <MemberList members={lobby.members} />}
            {sheet === "Counter" && (
              <Counter
                lobby={lobby}
                role={role}
                trader={trader}
                onSend={onSend}
                onClaim={onClaim}
                onRequest={onRequest}
              />
            )}
            {sheet === "Data" && (
              <p>
                {role === "agent" || role === "super"
                  ? `Downline of ${lobby.members.length}. ${lobby.handsDealt} hands dealt.`
                  : role === "player"
                    ? `Career: ${lobby.handsDealt} hands dealt. Playable chips ${formatChips(lobby.balance)}.`
                    : `${lobby.handsDealt} hands dealt on this server since it started.`}
              </p>
            )}
            {sheet === "Filter" && <p>Game tabs and the checkboxes filter the list.</p>}
            {sheet === "Admin" && staff && (
              <>
                <RoleSwitch role={role} onPick={onRole} />
                <NoticeEditor notice={lobby.notice} onSave={onNotice} />
                <button type="button" className="sheet-row" onClick={() => onJackpot(10_000)}>
                  Add 100 to Bad Beat
                </button>
                <button type="button" className="sheet-row" onClick={() => create("NLH")}>
                  + Create NLH cash table
                </button>
                <button type="button" className="sheet-row" onClick={() => create("PLO4")}>
                  + Create PLO cash table
                </button>
                <button type="button" className="sheet-row" onClick={() => create("PLO5")}>
                  + Create PLO5 cash table
                </button>
                <button type="button" className="sheet-row" onClick={onSignOut}>
                  Sign out of this seat
                </button>
              </>
            )}
          </div>
        </div>
      )}
      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}

function RoleSwitch({ role, onPick }: { role: ClubRole; onPick: (role: ClubRole) => void }) {
  const options: { id: ClubRole; label: string }[] = [
    { id: "owner", label: "Owner (C)" },
    { id: "agent", label: "Agent (A)" },
    { id: "player", label: "Player" },
  ];
  return (
    <div className="role-switch" role="group" aria-label="Role">
      {options.map((option) => (
        <button key={option.id} type="button" className={role === option.id ? "on" : ""} onClick={() => onPick(option.id)}>
          {option.label}
        </button>
      ))}
    </div>
  );
}

function RoleBadge({ role }: { role: ClubRole }) {
  if (role === "player") return null;
  const label = role === "owner" ? "C" : role === "manager" ? "M" : role === "super" ? "SA" : "A";
  return <em className={`role-badge ${role}`}>{label}</em>;
}

function MemberList({ members }: { members: LobbySnapshot["members"] }) {
  return (
    <div className="member-list">
      {members.map((member) => (
        <div key={member.id} className="member-row">
          <span>
            {member.name}
            <RoleBadge role={member.role} />
          </span>
          <strong>{formatChips(member.chips)}</strong>
        </div>
      ))}
      {members.length === 0 && <p>No downline members.</p>}
    </div>
  );
}

function NoticeEditor({ notice, onSave }: { notice: string; onSave: (text: string) => void }) {
  const [text, setText] = useState(notice);
  return (
    <label className="notice-edit">
      Notice
      <textarea value={text} onChange={(event) => setText(event.target.value)} rows={3} />
      <button type="button" className="sheet-row" onClick={() => onSave(text)}>
        Save notice
      </button>
    </label>
  );
}

function parseAmount(text: string): number | null {
  const cleaned = text.replace(/,/g, "").trim();
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  const [whole, frac = ""] = cleaned.split(".");
  const cents = Number(whole) * 100 + Number(frac.padEnd(2, "0").slice(0, 2));
  return Number.isSafeInteger(cents) && cents > 0 ? cents : null;
}

function Counter({
  lobby,
  role,
  trader,
  onSend,
  onClaim,
  onRequest,
}: {
  lobby: LobbySnapshot;
  role: ClubRole;
  trader: boolean;
  onSend: (memberId: number, amount: number) => void;
  onClaim: (memberId: number, amount: number) => void;
  onRequest: (amount: number) => void;
}) {
  const [tab, setTab] = useState<"trade" | "record" | "request">(trader ? "trade" : "request");
  const [filter, setFilter] = useState("All");
  const [amount, setAmount] = useState("100");
  const [memberId, setMemberId] = useState<number | null>(lobby.members[0]?.id ?? null);
  const cents = parseAmount(amount);
  const staff = role === "owner" || role === "manager";
  const members = lobby.members.filter((member) => {
    if (filter === "All") return true;
    if (filter === "SA") return member.role === "super";
    if (filter === "Manager") return member.role === "manager";
    if (filter === "Agent") return member.role === "agent";
    return member.role === "player";
  });
  const act = (kind: "send" | "claim") => {
    if (memberId == null || cents == null) return;
    if (kind === "send") onSend(memberId, cents);
    else onClaim(memberId, cents);
  };
  return (
    <div className="counter">
      <div className="seg">
        {trader && (
          <button type="button" className={tab === "trade" ? "on" : ""} onClick={() => setTab("trade")}>
            Trade
          </button>
        )}
        <button type="button" className={tab === "record" ? "on" : ""} onClick={() => setTab("record")}>
          Trade Record
        </button>
        <button type="button" className={tab === "request" ? "on" : ""} onClick={() => setTab("request")}>
          Chip Request
        </button>
      </div>
      {tab === "trade" && trader && (
        <>
          {staff ? (
            <p className="counter-totals">
              Club Balance: Unlimited
              <br />
              Total Agent Credit {formatChips(lobby.agentCredit)}
              <br />
              Total Member Chips {formatChips(lobby.memberChips)}
            </p>
          ) : (
            <p className="counter-totals">Available Credit (C) {lobby.credit == null ? "Unlimited" : formatChips(lobby.credit)}</p>
          )}
          {staff && (
            <div className="role-filters">
              {["All", "Manager", "SA", "Agent", "Player"].map((item) => (
                <button key={item} type="button" className={filter === item ? "on" : ""} onClick={() => setFilter(item)}>
                  {item}
                </button>
              ))}
            </div>
          )}
          <div className="member-list">
            {members.map((member) => (
              <button key={member.id} type="button" className={`member-row ${memberId === member.id ? "on" : ""}`} onClick={() => setMemberId(member.id)}>
                <span>
                  {member.name}
                  <RoleBadge role={member.role} />
                </span>
                <strong>{formatChips(member.chips)}</strong>
              </button>
            ))}
          </div>
          <label className="amount-line">
            Amount
            <input value={amount} onChange={(event) => setAmount(event.target.value)} inputMode="decimal" />
          </label>
          <div className="trade-actions">
            <button type="button" className="claim" disabled={cents == null || memberId == null} onClick={() => act("claim")}>
              Claim Back
            </button>
            <button type="button" className="send" disabled={cents == null || memberId == null} onClick={() => act("send")}>
              Send Out
            </button>
          </div>
        </>
      )}
      {tab === "record" && (
        <div className="member-list">
          {lobby.trades.length === 0 && <p>No trades yet.</p>}
          {lobby.trades.map((trade) => (
            <div key={trade.id} className="member-row">
              <span>
                {trade.kind === "send" ? "Send Out" : trade.kind === "claim" ? "Claim Back" : "Request"} {trade.target}
              </span>
              <strong>{formatChips(trade.amount)}</strong>
            </div>
          ))}
        </div>
      )}
      {tab === "request" && (
        <>
          {role === "player" ? (
            <>
              <p>Request club chips from your agent. Red chips are the only chips that buy into a table.</p>
              <label className="amount-line">
                Amount
                <input value={amount} onChange={(event) => setAmount(event.target.value)} inputMode="decimal" />
              </label>
              <button type="button" className="sheet-row" disabled={cents == null} onClick={() => cents != null && onRequest(cents)}>
                Send chip request
              </button>
            </>
          ) : (
            <div className="member-list">
              {lobby.trades.filter((trade) => trade.kind === "request").length === 0 && <p>No open chip requests.</p>}
              {lobby.trades
                .filter((trade) => trade.kind === "request")
                .map((trade) => (
                  <div key={trade.id} className="member-row">
                    <span>
                      {trade.actor} requested
                    </span>
                    <strong>{formatChips(trade.amount)}</strong>
                  </div>
                ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}

function ribbonColor(row: LobbyRow): string {
  if (row.label === "PLO6" || row.variant === "PLO6") return "#0d88a8";
  if (row.label === "PLO5" || row.variant === "PLO5") return "#2f5fa8";
  if (row.stripe === "PLO" || row.variant === "PLO4") return "#1a65b8";
  if (row.stripe === "MTT" || row.category === "SNG") return "#e07a16";
  return "#38734d";
}

function blinds(row: LobbyRow): string {
  const money = (cents: number) => {
    const whole = Math.floor(cents / 100);
    const frac = cents % 100;
    if (frac === 0) return whole.toLocaleString("en-US");
    return `${whole.toLocaleString("en-US")}.${String(frac).padStart(2, "0")}`;
  };
  const base = `${money(row.smallBlind)}/${money(row.bigBlind)}`;
  return row.ante > 0 ? `${base}(${money(row.ante)})` : base;
}

function CashRow({ row, onOpen }: { row: LobbyRow; onOpen: (id: string) => void }) {
  const color = ribbonColor(row);
  return (
    <div className="tcard">
      {row.pinned && <Pin />}
      <button type="button" className="trow" onClick={() => onOpen(row.id)}>
      <div className="stripe" style={{ background: color }}>
        <span>{row.label}</span>
      </div>
      <Ring value={row.seated} max={row.maxSeats} />
      <div className="tmid">
        <div className="tname">{row.name}</div>
        <div className="tstakes">{blinds(row)}</div>
        <div className="tspeed">
          <Clock /> {row.speed}
        </div>
      </div>
      <div className="tright">
        <div className="buy-line">
          <span className="buy-label">Buy-in</span>
          <span className="buy-amt">{formatChips(row.buyIn)}</span>
        </div>
        <div className="badges">
          {row.vpip != null && <em className="badge vp">VPIP {row.vpip}%</em>}
          <em className="badge clock">
            <Clock />
          </em>
          {row.jackpot && <em className="badge beat">BAD BEAT</em>}
        </div>
      </div>
      </button>
    </div>
  );
}

function MttRow({ row, onOpen }: { row: LobbyRow; onOpen: (id: string) => void }) {
  return (
    <div className="tcard">
      {row.pinned && <Pin />}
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
        <div className="buy-line">
          <span className="buy-label">Buy-in</span>
          <span className="buy-amt">{formatChips(row.buyIn)}</span>
        </div>
        <div className="prize">Prize {formatChips(row.prize)}</div>
      </div>
      </button>
    </div>
  );
}

function Ring({ value, max }: { value: number; max: number }) {
  const radius = 20;
  const circ = 2 * Math.PI * radius;
  const dash = max === 0 ? 0 : (value / max) * circ;
  return (
    <svg className="ring" width="54" height="54" viewBox="0 0 54 54" aria-label={`${value} of ${max} seated`}>
      <circle cx="27" cy="27" r={radius} fill="#141518" stroke="#2a2e33" strokeWidth="3.5" />
      <circle
        cx="27"
        cy="27"
        r={radius}
        fill="none"
        stroke="#18c683"
        strokeWidth="3.5"
        strokeLinecap="round"
        strokeDasharray={`${dash} ${circ}`}
        transform="rotate(-90 27 27)"
      />
      <text x="27" y="31" textAnchor="middle" fill="#fff" fontSize="12" fontWeight="700" fontFamily="Outfit, sans-serif">
        {value}/{max}
      </text>
    </svg>
  );
}

function Pin() {
  return (
    <svg className="pin" viewBox="0 0 24 24" aria-hidden>
      <path d="M12 2.2c2.4 0 4 1.7 4 3.8 0 1.3-.6 2.2-1.2 3.1L16 14H8l1.2-4.9C8.6 8.2 8 7.3 8 6c0-2.1 1.6-3.8 4-3.8Z" fill="#e11d2e" />
      <path d="M11 14h2v7l-1 1-1-1v-7Z" fill="#b91c1c" />
      <circle cx="12" cy="6" r="1.3" fill="#fecaca" />
    </svg>
  );
}

function Crest() {
  return (
    <svg className="crest" viewBox="0 0 80 80" aria-hidden>
      <defs>
        <radialGradient id="chip-face" cx="40%" cy="35%" r="70%">
          <stop offset="0%" stopColor="#2a3140" />
          <stop offset="55%" stopColor="#10141c" />
          <stop offset="100%" stopColor="#05070b" />
        </radialGradient>
        <linearGradient id="chip-gold" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#fff4cc" />
          <stop offset="45%" stopColor="#e0b15a" />
          <stop offset="100%" stopColor="#7a5418" />
        </linearGradient>
      </defs>
      <rect x="3" y="3" width="74" height="74" rx="18" fill="url(#chip-face)" stroke="url(#chip-gold)" strokeWidth="2.4" />
      <circle cx="40" cy="40" r="26" fill="none" stroke="#e0b15a" strokeWidth="3" strokeDasharray="6 5" />
      <circle cx="40" cy="40" r="20" fill="#0b0e14" stroke="#f5c451" strokeWidth="1.2" />
      <path d="M22 46c6-2 8-10 14-12 2 4 2 8 0 12 6-1 12 2 16 6-8 2-18 2-30-6Z" fill="#7fd3ff" />
      <path d="M34 32c2-6 6-8 8-8-1 4 0 7 2 9-4 0-8-1-10-1Z" fill="#dbeafe" />
      <text x="40" y="62" textAnchor="middle" fill="#f5c451" fontSize="8" fontWeight="700" fontFamily="Outfit, sans-serif" letterSpacing="1">
        SHARK
      </text>
    </svg>
  );
}

function Gem() {
  return (
    <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden>
      <path d="M6 1 10.2 4 6 11 1.8 4 6 1Z" fill="#9fd4ff" stroke="#d7ecff" strokeWidth="0.6" />
      <path d="M6 1 6 11M1.8 4h8.4" stroke="#eaf6ff" strokeWidth="0.5" />
    </svg>
  );
}

function BadBeat() {
  return (
    <svg className="badbeat" viewBox="0 0 148 40" aria-label="Bad Beat">
      <defs>
        <linearGradient id="flame" x1="0" y1="1" x2="0" y2="0">
          <stop offset="0%" stopColor="#7c2d12" />
          <stop offset="45%" stopColor="#f59e0b" />
          <stop offset="100%" stopColor="#fde68a" />
        </linearGradient>
      </defs>
      <path d="M18 34c0-8 4-10 4-16 3 3 3 6 2 8 3-8 8-12 8-20 6 6 10 14 8 24 6-4 8-10 8-10 2 6 0 14-6 18-10 6-24 4-24-4Z" fill="url(#flame)" />
      <text x="78" y="18" textAnchor="middle" fill="#fde68a" fontSize="11" fontWeight="700" fontFamily="Outfit, sans-serif">
        BAD
      </text>
      <text x="78" y="32" textAnchor="middle" fill="#fbbf24" fontSize="13" fontWeight="700" fontFamily="Outfit, sans-serif">
        BEAT
      </text>
    </svg>
  );
}

function DockButton({ label, alert, onClick, children }: { label: string; alert?: boolean; onClick: () => void; children: ReactNode }) {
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
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="1.8">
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
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <circle cx="12" cy="12" r="8" />
      <path d="M12 8v5l3 2" />
    </svg>
  );
}
function Funnel() {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="1.8">
      <path d="M4 5h16l-6 7v6l-4 2v-8L4 5Z" />
    </svg>
  );
}
function Chip({ tone }: { tone: "blue" | "red" }) {
  const color = tone === "blue" ? "#3B82F6" : "#ef4444";
  const edge = tone === "blue" ? "#1d4ed8" : "#7f1d1d";
  return (
    <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden>
      <circle cx="11" cy="11" r="9" fill={edge} />
      <circle cx="11" cy="11" r="7.4" fill={color} />
      <circle cx="11" cy="11" r="4.6" fill="none" stroke="#fff" strokeWidth="1.1" strokeDasharray="1.5 1.2" />
      {tone === "blue" ? (
        <text x="11" y="14.2" textAnchor="middle" fill="#fff" fontSize="8" fontWeight="700" fontFamily="Outfit, sans-serif">
          C
        </text>
      ) : (
        <circle cx="11" cy="11" r="1.6" fill="#fff" />
      )}
    </svg>
  );
}
function InboxIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="1.7">
      <path d="M3 12h5l2 3h4l2-3h5v7H3v-7Z" />
      <path d="M3 12 6 5h12l3 7" />
    </svg>
  );
}
function People() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="1.7">
      <circle cx="9" cy="9" r="3" />
      <circle cx="17" cy="10" r="2.2" />
      <path d="M3.5 18c.6-2.4 2.6-3.5 5.5-3.5s4.9 1.1 5.5 3.5" />
      <path d="M14 14.6c1.6-.3 3 .4 4 2" />
    </svg>
  );
}
function Dollar() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="1.7">
      <circle cx="12" cy="12" r="8" />
      <path d="M12 7v10M15 9.5c-.6-1-1.6-1.5-3-1.5s-2.6.7-2.6 2 1.2 1.8 3 2.2 2.8.8 2.8 2.1-1.2 2.2-3 2.2-2.6-.6-3.2-1.6" />
    </svg>
  );
}
function DataIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="1.7">
      <path d="M5 19V10M10 19V6M15 19v-6" />
      <circle cx="18" cy="9" r="3" />
      <path d="M20.2 11.2 22 13" />
    </svg>
  );
}
function AdminIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="1.7">
      <circle cx="10" cy="9" r="3" />
      <path d="M4.5 19c.7-2.6 2.8-3.8 5.5-3.8 1.2 0 2.3.2 3.2.7" />
      <circle cx="17.5" cy="15.5" r="2.2" />
      <path d="M17.5 12.4v1.1M17.5 17.5v1.1M14.6 14.2l.9.6M19.5 16.2l.9.6M14.6 16.8l.9-.6M19.5 14.8l.9-.6" />
    </svg>
  );
}
