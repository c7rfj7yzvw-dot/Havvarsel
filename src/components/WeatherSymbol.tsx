type Props = {
  symbol: string | null | undefined;
  size?: number;
};

function kindOf(symbol: string | null | undefined): string {
  return (symbol ?? "").replace(/_(day|night|polartwilight)$/i, "").toLowerCase();
}

export function WeatherSymbol({ symbol, size = 28 }: Props) {
  const kind = kindOf(symbol);
  const night = (symbol ?? "").includes("night");
  const stroke = "currentColor";

  return (
    <svg className="wx-symbol" width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" fill="none">
      {kind.includes("thunder") ? (
        <>
          <path d="M9 18h14a5 5 0 0 0 .4-10 7 7 0 0 0-13.3-1.6A4.6 4.6 0 0 0 9 18Z" stroke={stroke} strokeWidth="1.4" />
          <path d="M15 18.5 12.5 24h4L14 29" stroke={stroke} strokeWidth="1.4" strokeLinejoin="round" />
        </>
      ) : kind.includes("snow") ? (
        <>
          <path d="M9 17h14a5 5 0 0 0 .4-10 7 7 0 0 0-13.3-1.6A4.6 4.6 0 0 0 9 17Z" stroke={stroke} strokeWidth="1.4" />
          <path d="M12 21v5M10 23.5h4M20 21v5M18 23.5h4" stroke={stroke} strokeWidth="1.3" />
        </>
      ) : kind.includes("sleet") ? (
        <>
          <path d="M9 17h14a5 5 0 0 0 .4-10 7 7 0 0 0-13.3-1.6A4.6 4.6 0 0 0 9 17Z" stroke={stroke} strokeWidth="1.4" />
          <path d="M12 21.5 11 26M17 21.5 16 26M22 21v4" stroke={stroke} strokeWidth="1.3" />
        </>
      ) : kind.includes("rain") || kind.includes("shower") ? (
        <>
          <path d="M9 17h14a5 5 0 0 0 .4-10 7 7 0 0 0-13.3-1.6A4.6 4.6 0 0 0 9 17Z" stroke={stroke} strokeWidth="1.4" />
          <path d="M12 21.5 11 26M17 21.5 16 26M22 21.5 21 26" stroke={stroke} strokeWidth="1.3" />
        </>
      ) : kind === "fog" ? (
        <path d="M7 13h18M5 17h22M8 21h16" stroke={stroke} strokeWidth="1.4" strokeLinecap="round" />
      ) : kind === "cloudy" ? (
        <path d="M8 22h14a5 5 0 0 0 .4-10 7 7 0 0 0-13.3-1.6A4.6 4.6 0 0 0 8 22Z" stroke={stroke} strokeWidth="1.4" />
      ) : kind === "partlycloudy" ? (
        <>
          {night ? (
            <path d="M20 8.5a5 5 0 1 0 3.8 8.4A6.2 6.2 0 0 1 20 8.5Z" stroke={stroke} strokeWidth="1.4" />
          ) : (
            <circle cx="21.5" cy="11" r="3.4" stroke={stroke} strokeWidth="1.4" />
          )}
          <path d="M8 22h14a5 5 0 0 0 .4-10 7 7 0 0 0-13.3-1.6A4.6 4.6 0 0 0 8 22Z" stroke={stroke} strokeWidth="1.4" />
        </>
      ) : kind === "fair" || kind === "clearsky" || kind === "" ? (
        night ? (
          <path d="M18.2 7.5a7 7 0 1 0 5.4 11.8A8.6 8.6 0 0 1 18.2 7.5Z" stroke={stroke} strokeWidth="1.4" />
        ) : (
          <>
            <circle cx="16" cy="16" r="4.4" stroke={stroke} strokeWidth="1.4" />
            <path
              d="M16 6v2.4M16 23.6V26M6 16h2.4M23.6 16H26M8.8 8.8l1.7 1.7M21.5 21.5l1.7 1.7M23.2 8.8l-1.7 1.7M10.5 21.5l-1.7 1.7"
              stroke={stroke}
              strokeWidth="1.3"
              strokeLinecap="round"
            />
          </>
        )
      ) : (
        <path d="M8 22h14a5 5 0 0 0 .4-10 7 7 0 0 0-13.3-1.6A4.6 4.6 0 0 0 8 22Z" stroke={stroke} strokeWidth="1.4" />
      )}
    </svg>
  );
}
