import { rankChar, suitIndex } from "./format";

const SUITS = ["♠", "♥", "♦", "♣"];

export function suitColor(suit: number, four: boolean): string {
  if (!four) return suit === 0 || suit === 3 ? "#1A1A1A" : "#E11D2E";
  if (suit === 0) return "#1A1A1A";
  if (suit === 1) return "#E11D2E";
  if (suit === 2) return "#1D4ED8";
  return "#15803D";
}

export function PlayingCard({
  card,
  four,
  width = 48,
  faceDown = false,
}: {
  card: number | null;
  four: boolean;
  width?: number;
  faceDown?: boolean;
}) {
  const height = Math.round(width * 1.38);
  if (faceDown || card == null) {
    return (
      <svg width={width} height={height} viewBox="0 0 60 84" className="pcard back" aria-hidden>
        <rect x="1" y="1" width="58" height="82" rx="6" fill="#0E1012" stroke="#3A3F46" />
        <rect x="6" y="6" width="48" height="72" rx="4" fill="none" stroke="#00B86B" strokeWidth="1.4" />
        <text x="30" y="48" textAnchor="middle" fill="#00B86B" fontSize="16" fontWeight="700">
          GG
        </text>
      </svg>
    );
  }
  const color = suitColor(suitIndex(card), four);
  const rank = rankChar(card);
  const suit = SUITS[suitIndex(card)] ?? "";
  return (
    <svg width={width} height={height} viewBox="0 0 60 84" className="pcard" role="img" aria-label={`${rank}${suit}`}>
      <rect x="1" y="1" width="58" height="82" rx="6" fill="#FFFFFF" stroke="#D5D5D5" />
      <text x="7" y="20" fill={color} fontSize="18" fontWeight="800" fontFamily="Outfit, sans-serif">
        {rank}
      </text>
      <text x="7" y="34" fill={color} fontSize="12">
        {suit}
      </text>
      <text x="38" y="74" fill={color} fontSize="34" fontWeight="700" textAnchor="middle">
        {suit}
      </text>
    </svg>
  );
}

export function Fan({
  cards,
  four,
  width,
}: {
  cards: (number | null)[] | null;
  four: boolean;
  width: number;
}) {
  if (!cards || cards.length === 0) return null;
  const step = cards.length >= 5 ? 10 : cards.length === 4 ? 12 : 14;
  const total = (cards.length - 1) * step + width;
  return (
    <div className="fan" style={{ width: total, height: Math.round(width * 1.38) }}>
      {cards.map((card, index) => {
        const mid = (cards.length - 1) / 2;
        const rot = (index - mid) * (cards.length >= 5 ? 6 : 9);
        return (
          <span key={`${card ?? "b"}-${index}`} style={{ left: index * step, transform: `rotate(${rot}deg)` }}>
            <PlayingCard card={card} four={four} width={width} faceDown={card == null} />
          </span>
        );
      })}
    </div>
  );
}
