interface SafelightIconProps {
  size?: number;
  className?: string;
  /** Adds the beam under the shade. */
  lit?: boolean;
}

/** The pendant lamp that hangs over a darkroom sink. */
export function SafelightIcon({ size = 20, className, lit = false }: SafelightIconProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={size > 30 ? 1 : 1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M12 2v3.5" />
      <path d="M4 14a8 8.5 0 0 1 16 0Z" fill="currentColor" fillOpacity={0.2} stroke="none" />
      <path d="M4 14a8 8.5 0 0 1 16 0Z" />
      <path d="M9.25 14a2.75 2.75 0 0 0 5.5 0" />
      <g className="transition-opacity duration-300" opacity={lit ? 1 : 0}>
        <path d="M12 20v2" />
        <path d="m6.5 18.5-1.25 1.75" />
        <path d="m17.5 18.5 1.25 1.75" />
      </g>
    </svg>
  );
}
