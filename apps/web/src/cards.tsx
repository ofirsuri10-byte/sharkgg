import { rankChar, suitIndex } from "./format";

const SUIT_NAME = ["spades", "hearts", "diamonds", "clubs"];

export function suitColor(suit: number, four: boolean): string {
  if (!four) return suit === 0 || suit === 3 ? "#1A1A1A" : "#E11D2E";
  if (suit === 0) return "#1A1A1A";
  if (suit === 1) return "#E11D2E";
  if (suit === 2) return "#1D4ED8";
  return "#15803D";
}

function SuitPip({ suit, color }: { suit: number; color: string }) {
  if (suit === 1) {
    return <path d="M12 20s-7-4.2-7-9.2C5 7.6 7.4 6 9.6 6c1.4 0 2.4.8 2.4 2 0-1.2 1-2 2.4-2 2.2 0 4.6 1.6 4.6 4.8 0 5-7 9.2-7 9.2Z" fill={color} />;
  }
  if (suit === 2) return <path d="M12 3 21 12 12 21 3 12Z" fill={color} />;
  if (suit === 3) {
    return (
      <path
        d="M12 4c2.2 2 2.2 4.2 0 5.2C9.8 8.2 9.8 6 12 4Zm-5.2 6.2c2.2-1 4.2.2 5.2 2.2-1-2-3-3.2-5.2-2.2Zm10.4 0c-2.2-1-4.2.2-5.2 2.2 1-2 3-3.2 5.2-2.2ZM12 11.2c2.6 0 4.6 1.8 4.6 4.2 0 2-1.4 3.4-3.2 3.8.6 1.6 1.2 2.6 2.2 3.2H8.4c1-0.6 1.6-1.6 2.2-3.2-1.8-.4-3.2-1.8-3.2-3.8 0-2.4 2-4.2 4.6-4.2Z"
        fill={color}
      />
    );
  }
  return (
    <path
      d="M12 3c2.4 3.2 4.8 5.2 4.8 8.2 0 2.4-1.6 4-3.4 4.6.2 1.6.8 3 2.2 4.2H8.4c1.4-1.2 2-2.6 2.2-4.2-1.8-.6-3.4-2.2-3.4-4.6C7.2 8.2 9.6 6.2 12 3Z"
      fill={color}
    />
  );
}

export function PlayingCard({
  card,
  four,
  width = 48,
  faceDown = false,
  dim = false,
  win = false,
}: {
  card: number | null;
  four: boolean;
  width?: number;
  faceDown?: boolean;
  dim?: boolean;
  win?: boolean;
}) {
  const height = Math.round(width * 1.4);
  if (faceDown || card == null) {
    return (
      <svg width={width} height={height} viewBox="0 0 64 90" className="pcard back" aria-hidden>
        <rect x="1.5" y="1.5" width="61" height="87" rx="7" fill="#101412" stroke="#3A3F46" />
        <rect x="7" y="7" width="50" height="76" rx="5" fill="none" stroke="#00B86B" strokeWidth="1.4" />
        <text x="32" y="50" textAnchor="middle" fill="#00B86B" fontSize="16" fontWeight="700">
          GG
        </text>
      </svg>
    );
  }
  const suit = suitIndex(card);
  const color = suitColor(suit, four);
  const rank = rankChar(card) === "T" ? "10" : rankChar(card);
  const suitName = SUIT_NAME[suit] ?? "spades";
  return (
    <svg
      width={width}
      height={height}
      viewBox="0 0 64 90"
      className={`pcard${dim ? " dim" : ""}${win ? " win" : ""}`}
      role="img"
      aria-label={`${rank} of ${suitName}`}
    >
      <defs>
        <linearGradient id={`face-${card}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="55%" stopColor="#F7F4EE" />
          <stop offset="100%" stopColor="#E7E2D8" />
        </linearGradient>
      </defs>
      <rect x="2" y="3" width="60" height="85" rx="7" fill="rgba(0,0,0,.35)" />
      <rect x="1.2" y="1.2" width="61.6" height="86.6" rx="7" fill={`url(#face-${card})`} stroke={win ? "#E8B84A" : "#D9D3C7"} strokeWidth={win ? 2.4 : 1.1} />
      <rect x="3" y="2" width="58" height="22" rx="6" fill="#fff" opacity="0.45" />
      <text
        x="7"
        y={rank === "10" ? 18 : 19}
        fill={color}
        fontSize={rank === "10" ? 13 : 16}
        fontWeight="700"
        fontFamily="Roboto Condensed, Roboto, sans-serif"
        letterSpacing={rank === "10" ? "-0.08em" : "0"}
      >
        {rank}
      </text>
      <g transform="translate(6 22) scale(0.48)">
        <SuitPip suit={suit} color={color} />
      </g>
      <g transform="translate(20 34) scale(1.15)">
        <SuitPip suit={suit} color={color} />
      </g>
    </svg>
  );
}

export function Fan({
  cards,
  four,
  width,
  hot,
}: {
  cards: (number | null)[] | null;
  four: boolean;
  width: number;
  hot?: Set<number> | null;
}) {
  if (!cards || cards.length === 0) return null;
  const step = cards.length >= 5 ? Math.round(width * 0.42) : cards.length === 4 ? Math.round(width * 0.48) : Math.round(width * 0.62);
  const total = (cards.length - 1) * step + width;
  return (
    <div className="fan" style={{ width: total, height: Math.round(width * 1.4) }}>
      {cards.map((card, index) => {
        const mid = (cards.length - 1) / 2;
        const rot = (index - mid) * (cards.length >= 5 ? 7 : 11);
        const marked = hot != null && card != null;
        return (
          <span key={`${card ?? "b"}-${index}`} style={{ left: index * step, transform: `rotate(${rot}deg)`, zIndex: index + 1 }}>
            <PlayingCard card={card} four={four} width={width} faceDown={card == null} dim={marked && !hot.has(card)} win={marked && hot.has(card)} />
          </span>
        );
      })}
    </div>
  );
}

export function ChipStack({ tone = "multi" }: { tone?: "multi" | "gold" | "blue" }) {
  const colors = tone === "gold" ? ["#f5c451", "#e0a82a", "#f8e7b0"] : tone === "blue" ? ["#60a5fa", "#1d4ed8", "#dbeafe"] : ["#ef4444", "#1d4ed8", "#111827"];
  return (
    <svg className="chipstack" width="26" height="18" viewBox="0 0 26 18" aria-hidden>
      {colors.map((fill, index) => (
        <g key={fill} transform={`translate(0 ${10 - index * 4})`}>
          <ellipse cx="13" cy="6" rx="11" ry="4.2" fill="#0b0d10" />
          <ellipse cx="13" cy="4.6" rx="11" ry="4.2" fill={fill} />
          <ellipse cx="13" cy="4.6" rx="7" ry="2.3" fill="none" stroke="#fff" strokeWidth="0.8" strokeDasharray="1.4 1.1" />
          <ellipse cx="13" cy="3.2" rx="6" ry="1.3" fill="#fff" opacity="0.28" />
        </g>
      ))}
    </svg>
  );
}
