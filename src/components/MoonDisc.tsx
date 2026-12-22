type Props = {
  phase: number;
  illumination: number;
};

export function MoonDisc({ phase, illumination }: Props) {
  const waxing = phase < 0.5;
  const shadowX = waxing ? 32 - illumination * 44 : 32 + illumination * 44;

  return (
    <svg className="moon-disc" viewBox="0 0 64 64" width="64" height="64" role="img" aria-label={`Måne ${Math.round(illumination * 100)} prosent belyst`}>
      <defs>
        <radialGradient id="moonLit" cx="38%" cy="32%" r="70%">
          <stop offset="0%" stopColor="#f4efe2" />
          <stop offset="100%" stopColor="#c9c0aa" />
        </radialGradient>
        <clipPath id="moonClip">
          <circle cx="32" cy="32" r="22" />
        </clipPath>
      </defs>
      <circle cx="32" cy="32" r="22" fill="#1a2430" stroke="rgba(232,241,246,0.18)" />
      <g clipPath="url(#moonClip)">
        <circle cx="32" cy="32" r="22" fill="url(#moonLit)" />
        {illumination < 0.985 && <circle cx={shadowX} cy="32" r="22" fill="#1a2430" />}
      </g>
    </svg>
  );
}
