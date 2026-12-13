/** Stylized seat portrait. The letter stays in the accessible name, not on the felt. */
export function Portrait({ name, color }: { name: string; color: string }) {
  const seed = [...name].reduce((sum, char) => sum + char.charCodeAt(0), 0);
  const hair = seed % 6;
  const skin = ["#F3C7A6", "#E0A882", "#C68642", "#8D5524", "#F6D3B4", "#A56B45"][seed % 6]!;
  const hairColor = ["#1C1917", "#3F2A1D", "#F5D07A", "#7C2D12", "#111827", "#4A044E"][hair]!;
  return (
    <svg className="portrait" viewBox="0 0 64 64" aria-hidden>
      <defs>
        <radialGradient id={`bg-${seed}`} cx="38%" cy="32%" r="70%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.28" />
          <stop offset="42%" stopColor={color} />
          <stop offset="100%" stopColor="#07080a" />
        </radialGradient>
        <linearGradient id={`rim-${seed}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#f8fafc" />
          <stop offset="45%" stopColor="#64748b" />
          <stop offset="100%" stopColor="#0f172a" />
        </linearGradient>
      </defs>
      <circle cx="32" cy="32" r="30" fill={`url(#bg-${seed})`} />
      <circle cx="32" cy="32" r="29" fill="none" stroke={`url(#rim-${seed})`} strokeWidth="2.2" />
      <ellipse cx="22" cy="18" rx="10" ry="5" fill="#fff" opacity="0.22" />
      {hair === 2 ? <path d="M16 28c2-12 30-14 34-2l-2 6H18l-2-4Z" fill="#1f2937" /> : null}
      <ellipse cx="32" cy="36" rx="13" ry="14" fill={skin} />
      {hair === 0 && <path d="M18 30c1-16 27-18 28-2-4-6-24-6-28 2Z" fill={hairColor} />}
      {hair === 1 && <path d="M19 32c0-14 26-16 26 0-6-7-20-7-26 0Z" fill={hairColor} />}
      {hair === 3 && (
        <>
          <path d="M18 34c0-16 28-16 28 2-8-8-20-8-28-2Z" fill={hairColor} />
          <circle cx="46" cy="24" r="5" fill={hairColor} />
        </>
      )}
      {hair === 4 && (
        <>
          <path d="M20 30c1-12 24-14 26 0-7-6-19-6-26 0Z" fill={hairColor} />
          <path d="M22 44c2 6 18 6 20 0-4 3-16 3-20 0Z" fill={hairColor} />
        </>
      )}
      {hair === 5 && <path d="M16 34c2-16 30-18 32 2 2 16-2 18-6 16-2-8-18-8-20 0-4 2-8 0-6-18Z" fill={hairColor} />}
      <ellipse cx="27" cy="36" rx="1.6" ry="1.9" fill="#1c1917" />
      <ellipse cx="37" cy="36" rx="1.6" ry="1.9" fill="#1c1917" />
      <path d="M28 42c1.4 1.6 6.6 1.6 8 0" fill="none" stroke="#7c4a32" strokeWidth="1.1" strokeLinecap="round" />
      <path d="M20 22c8-6 16-6 24 0" fill="none" stroke="#fff" strokeOpacity="0.35" strokeWidth="1.4" />
    </svg>
  );
}
