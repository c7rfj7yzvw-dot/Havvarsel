type Props = {
  deg: number | null | undefined;
  size?: number;
  title?: string;
};

export function DirArrow({ deg, size = 16, title }: Props) {
  const rotation = deg == null ? 0 : deg;
  return (
    <svg
      className="dir-arrow-svg"
      width={size}
      height={size}
      viewBox="0 0 16 16"
      aria-hidden={title ? undefined : true}
      aria-label={title}
      style={{ transform: `rotate(${rotation}deg)` }}
    >
      <path d="M8 1.4v9.2" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
      <path d="M8 1.2 12.1 7.1H3.9Z" fill="currentColor" />
    </svg>
  );
}
