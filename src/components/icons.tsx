import type { FC, ReactNode } from 'react';

/*
 * DarkTimer's own icon set. One 24-unit grid, one line weight, round ends, and
 * a soft fill where an object has a body. Things from the darkroom are drawn as
 * themselves: the dial, a loupe, a film cassette, a bottle, a developing tank.
 */
export interface IconProps {
  size?: number;
  className?: string;
}

export type Icon = FC<IconProps>;

const tone = { fill: 'currentColor', fillOpacity: 0.2, stroke: 'none' } as const;

function icon(name: string, art: ReactNode): Icon {
  const Drawn: Icon = ({ size = 20, className }) => (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      // Small sizes need a heavier line to look the same weight.
      strokeWidth={size < 17 ? 2.1 : size > 60 ? 1 : size > 30 ? 1.4 : 1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
      focusable="false"
    >
      {art}
    </svg>
  );
  Drawn.displayName = name;
  return Drawn;
}

export const DialIcon = icon('Dial', (
  <>
    <circle cx="12" cy="12" r="8.75" {...tone} />
    <path d="M12 3.25a8.75 8.75 0 1 1-7.58 4.38" />
    <path d="M12 12l4-4.2" />
    <path d="M12 6.3v.01" />
    <circle cx="12" cy="12" r="1.3" fill="currentColor" stroke="none" />
  </>
));

export const SearchIcon = icon('Search', (
  <>
    <circle cx="10.5" cy="10.5" r="6.75" {...tone} />
    <circle cx="10.5" cy="10.5" r="6.75" />
    <path d="m15.5 15.5 5 5" />
  </>
));

export const FilmIcon = icon('Film', (
  <>
    <path d="M4 6.5h9.5v13H4Z" {...tone} />
    <path d="M4 6.5h9.5v13H4Z" />
    <path d="M3 6.5h11.5" />
    <path d="M3 19.5h11.5" />
    <path d="M7 6.5V4h3.5v2.5" />
    <path d="M13.5 9.5H21v7h-7.5" />
    <circle cx="16.4" cy="11.6" r="0.8" fill="currentColor" stroke="none" />
    <circle cx="19" cy="11.6" r="0.8" fill="currentColor" stroke="none" />
    <circle cx="16.4" cy="14.4" r="0.8" fill="currentColor" stroke="none" />
    <circle cx="19" cy="14.4" r="0.8" fill="currentColor" stroke="none" />
  </>
));

export const BottleIcon = icon('Bottle', (
  <>
    <path d="M6 13.5h12V19a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2Z" {...tone} />
    <path d="M9.5 3.5h5v4.2c0 1 3.5 2.2 3.5 5.3v6a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2v-6c0-3.1 3.5-4.3 3.5-5.3Z" />
    <path d="M8.8 3.5h6.4" />
    <path d="M6 13.5h12" />
  </>
));

export const TankIcon = icon('Tank', (
  <>
    <path d="M5.5 9h13v9.5a2.5 2.5 0 0 1-2.5 2.5H8a2.5 2.5 0 0 1-2.5-2.5Z" {...tone} />
    <path d="M5.5 9h13v9.5a2.5 2.5 0 0 1-2.5 2.5H8a2.5 2.5 0 0 1-2.5-2.5Z" />
    <path d="M4.5 9h15" />
    <path d="M7 9V7.2A1.7 1.7 0 0 1 8.7 5.5h6.6A1.7 1.7 0 0 1 17 7.2V9" />
    <path d="M10 5.5V3h4v2.5" />
  </>
));

export const ThermometerIcon = icon('Thermometer', (
  <>
    <path d="M9.5 13.9V5.5a2.5 2.5 0 0 1 5 0v8.4a4.25 4.25 0 1 1-5 0Z" />
    <path d="M12 9.5v5" />
    <circle cx="12" cy="17.25" r="1.9" fill="currentColor" stroke="none" />
  </>
));

export const GearIcon = icon('Gear', (
  <>
    <path d="M10.34 5.1L10.62 2.8L13.38 2.8L13.66 5.1L15.71 5.95L17.53 4.52L19.48 6.47L18.05 8.29L18.9 10.34L21.2 10.62L21.2 13.38L18.9 13.66L18.05 15.71L19.48 17.53L17.53 19.48L15.71 18.05L13.66 18.9L13.38 21.2L10.62 21.2L10.34 18.9L8.29 18.05L6.47 19.48L4.52 17.53L5.95 15.71L5.1 13.66L2.8 13.38L2.8 10.62L5.1 10.34L5.95 8.29L4.52 6.47L6.47 4.52L8.29 5.95ZM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z" {...tone} />
    <path d="M10.34 5.1L10.62 2.8L13.38 2.8L13.66 5.1L15.71 5.95L17.53 4.52L19.48 6.47L18.05 8.29L18.9 10.34L21.2 10.62L21.2 13.38L18.9 13.66L18.05 15.71L19.48 17.53L17.53 19.48L15.71 18.05L13.66 18.9L13.38 21.2L10.62 21.2L10.34 18.9L8.29 18.05L6.47 19.48L4.52 17.53L5.95 15.71L5.1 13.66L2.8 13.38L2.8 10.62L5.1 10.34L5.95 8.29L4.52 6.47L6.47 4.52L8.29 5.95Z" />
    <circle cx="12" cy="12" r="2.75" />
  </>
));

export const BellIcon = icon('Bell', (
  <>
    <path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 1.5h-15Z" {...tone} />
    <path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 1.5h-15Z" />
    <path d="M12 5V3.25" />
    <path d="M10 20.75h4" />
  </>
));

export const BellOffIcon = icon('BellOff', (
  <>
    <path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 1.5h-15Z" {...tone} />
    <path d="M8.3 6.3A6 6 0 0 1 18 11v4" />
    <path d="M6 9.8v6.7L4.5 18H17.5" />
    <path d="M12 5V3.25" />
    <path d="M10 20.75h4" />
    <path d="m3.5 3.5 17 17" />
  </>
));

export const ResetIcon = icon('Reset', (
  <>
    <path d="M4.75 9.5A8 8 0 1 1 4 12.5" />
    <path d="M4.25 4.75v5h5" />
  </>
));

export const PlayIcon = icon('Play', (
  <>
    <path d="M7.5 5.2v13.6a.9.9 0 0 0 1.37.77l11-6.8a.9.9 0 0 0 0-1.54l-11-6.8a.9.9 0 0 0-1.37.77Z" fill="currentColor" />
  </>
));

export const PauseIcon = icon('Pause', (
  <>
    <rect x="6" y="5" width="4" height="14" rx="1" fill="currentColor" />
    <rect x="14" y="5" width="4" height="14" rx="1" fill="currentColor" />
  </>
));

export const SkipIcon = icon('Skip', (
  <>
    <path d="M5 6.2v11.6a.8.8 0 0 0 1.24.67l8.6-5.8a.8.8 0 0 0 0-1.34l-8.6-5.8A.8.8 0 0 0 5 6.2Z" fill="currentColor" />
    <path d="M19 5.5v13" />
  </>
));

export const ExpandIcon = icon('Expand', (
  <>
    <path d="M4 9V5.5A1.5 1.5 0 0 1 5.5 4H9" />
    <path d="M15 4h3.5A1.5 1.5 0 0 1 20 5.5V9" />
    <path d="M20 15v3.5a1.5 1.5 0 0 1-1.5 1.5H15" />
    <path d="M9 20H5.5A1.5 1.5 0 0 1 4 18.5V15" />
  </>
));

export const CollapseIcon = icon('Collapse', (
  <>
    <path d="M9 4v3.5A1.5 1.5 0 0 1 7.5 9H4" />
    <path d="M20 9h-3.5A1.5 1.5 0 0 1 15 7.5V4" />
    <path d="M15 20v-3.5a1.5 1.5 0 0 1 1.5-1.5H20" />
    <path d="M4 15h3.5A1.5 1.5 0 0 1 9 16.5V20" />
  </>
));

export const CloseIcon = icon('Close', (
  <>
    <path d="m6 6 12 12" />
    <path d="M18 6 6 18" />
  </>
));

export const PlusIcon = icon('Plus', (
  <>
    <path d="M12 5v14" />
    <path d="M5 12h14" />
  </>
));

export const MinusIcon = icon('Minus', (
  <>
    <path d="M5 12h14" />
  </>
));

export const CheckIcon = icon('Check', (
  <>
    <path d="m5 12.75 4.5 4.5L19 7.25" />
  </>
));

export const ChevronDownIcon = icon('ChevronDown', (
  <>
    <path d="m6.5 9.5 5.5 5.5 5.5-5.5" />
  </>
));

export const ChevronLeftIcon = icon('ChevronLeft', (
  <>
    <path d="M14.5 6.5 9 12l5.5 5.5" />
  </>
));

export const ChevronRightIcon = icon('ChevronRight', (
  <>
    <path d="m9.5 6.5 5.5 5.5-5.5 5.5" />
  </>
));

export const ArrowLeftIcon = icon('ArrowLeft', (
  <>
    <path d="M20 12H4.5" />
    <path d="m10.5 6-6 6 6 6" />
  </>
));

export const SwapIcon = icon('Swap', (
  <>
    <path d="M4 8.5h15.5" />
    <path d="m16 5 3.5 3.5L16 12" />
    <path d="M20 15.5H4.5" />
    <path d="M8 12l-3.5 3.5L8 19" />
  </>
));

export const PencilIcon = icon('Pencil', (
  <>
    <path d="m4 20 .9-4.2L15.6 5.1a2 2 0 0 1 2.8 0l.5.5a2 2 0 0 1 0 2.8L8.2 19.1Z" {...tone} />
    <path d="m4 20 .9-4.2L15.6 5.1a2 2 0 0 1 2.8 0l.5.5a2 2 0 0 1 0 2.8L8.2 19.1Z" />
    <path d="m13.25 7.45 3.3 3.3" />
  </>
));

export const TrashIcon = icon('Trash', (
  <>
    <path d="M6 7.5 7 19a2 2 0 0 0 2 1.8h6a2 2 0 0 0 2-1.8l1-11.5Z" {...tone} />
    <path d="M6 7.5 7 19a2 2 0 0 0 2 1.8h6a2 2 0 0 0 2-1.8l1-11.5Z" />
    <path d="M4 7.5h16" />
    <path d="M9 7.5V5a1.5 1.5 0 0 1 1.5-1.5h3A1.5 1.5 0 0 1 15 5v2.5" />
    <path d="M10.25 11.5v5" />
    <path d="M13.75 11.5v5" />
  </>
));

export const ShareIcon = icon('Share', (
  <>
    <circle cx="6.25" cy="12" r="2.75" {...tone} />
    <circle cx="6.25" cy="12" r="2.75" />
    <circle cx="17.5" cy="5.75" r="2.5" />
    <circle cx="17.5" cy="18.25" r="2.5" />
    <path d="m8.75 10.65 6.5-3.6" />
    <path d="m8.75 13.35 6.5 3.6" />
  </>
));

export const ExternalLinkIcon = icon('ExternalLink', (
  <>
    <path d="M10.5 5H6.5A2.5 2.5 0 0 0 4 7.5v10A2.5 2.5 0 0 0 6.5 20h10a2.5 2.5 0 0 0 2.5-2.5v-4" />
    <path d="M14.5 4H20v5.5" />
    <path d="M20 4l-8.5 8.5" />
  </>
));

export const AlertIcon = icon('Alert', (
  <>
    <circle cx="12" cy="12" r="8.75" {...tone} />
    <circle cx="12" cy="12" r="8.75" />
    <path d="M12 7.5v5" />
    <circle cx="12" cy="16" r="1.2" fill="currentColor" stroke="none" />
  </>
));

export const WarningIcon = icon('Warning', (
  <>
    <path d="M10.7 4.6 3.3 17.4A1.5 1.5 0 0 0 4.6 19.7h14.8a1.5 1.5 0 0 0 1.3-2.3L13.3 4.6a1.5 1.5 0 0 0-2.6 0Z" {...tone} />
    <path d="M10.7 4.6 3.3 17.4A1.5 1.5 0 0 0 4.6 19.7h14.8a1.5 1.5 0 0 0 1.3-2.3L13.3 4.6a1.5 1.5 0 0 0-2.6 0Z" />
    <path d="M12 9.25v4.25" />
    <circle cx="12" cy="16.5" r="1.1" fill="currentColor" stroke="none" />
  </>
));

export const DoneIcon = icon('Done', (
  <>
    <circle cx="12" cy="12" r="8.75" {...tone} />
    <circle cx="12" cy="12" r="8.75" />
    <path d="m8.25 12.25 2.6 2.6 5-5.2" />
  </>
));

export const StoppedIcon = icon('Stopped', (
  <>
    <circle cx="12" cy="12" r="8.75" {...tone} />
    <circle cx="12" cy="12" r="8.75" />
    <path d="m9.25 9.25 5.5 5.5" />
    <path d="m14.75 9.25-5.5 5.5" />
  </>
));

export const ClockIcon = icon('Clock', (
  <>
    <circle cx="12" cy="12" r="8.75" {...tone} />
    <circle cx="12" cy="12" r="8.75" />
    <path d="M12 7v5l3.25 2" />
  </>
));

export const QuestionIcon = icon('Question', (
  <>
    <circle cx="12" cy="12" r="8.75" />
    <path d="M9.5 9.7a2.55 2.55 0 1 1 3.7 2.25c-.8.42-1.2.9-1.2 1.65" />
    <circle cx="12" cy="16.6" r="1.1" fill="currentColor" stroke="none" />
  </>
));

export const SparkIcon = icon('Spark', (
  <>
    <path d="M11 5c.7 4.6 2.4 6.3 7 7-4.6.7-6.3 2.4-7 7-.7-4.6-2.4-6.3-7-7 4.6-.7 6.3-2.4 7-7Z" {...tone} />
    <path d="M11 5c.7 4.6 2.4 6.3 7 7-4.6.7-6.3 2.4-7 7-.7-4.6-2.4-6.3-7-7 4.6-.7 6.3-2.4 7-7Z" />
    <path d="M18.5 3v4" />
    <path d="M20.5 5h-4" />
  </>
));

export const ArchiveIcon = icon('Archive', (
  <>
    <path d="M5 9h14v9.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 18.5Z" {...tone} />
    <path d="M4.5 4.5h15A1 1 0 0 1 20.5 5.5V8a1 1 0 0 1-1 1h-15a1 1 0 0 1-1-1V5.5a1 1 0 0 1 1-1Z" />
    <path d="M5 9v9.5A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5V9" />
    <path d="M10 13h4" />
  </>
));

export const EyeIcon = icon('Eye', (
  <>
    <path d="M2.5 12S6 5.75 12 5.75 21.5 12 21.5 12 18 18.25 12 18.25 2.5 12 2.5 12Z" {...tone} />
    <path d="M2.5 12S6 5.75 12 5.75 21.5 12 21.5 12 18 18.25 12 18.25 2.5 12 2.5 12Z" />
    <circle cx="12" cy="12" r="2.75" />
  </>
));

export const EyeOffIcon = icon('EyeOff', (
  <>
    <path d="M9.8 6.05A9 9 0 0 1 12 5.75c6 0 9.5 6.25 9.5 6.25a17 17 0 0 1-2.5 3.2" />
    <path d="M15.8 17.4a8.5 8.5 0 0 1-3.8.85C6 18.25 2.5 12 2.5 12a16.5 16.5 0 0 1 4.1-4.6" />
    <path d="M10 10a2.85 2.85 0 0 0 4 4" />
    <path d="m3.5 3.5 17 17" />
  </>
));

export const SaveIcon = icon('Save', (
  <>
    <path d="M4.5 14v4A2.5 2.5 0 0 0 7 20.5h10a2.5 2.5 0 0 0 2.5-2.5v-4Z" {...tone} />
    <path d="M4.5 14v4A2.5 2.5 0 0 0 7 20.5h10a2.5 2.5 0 0 0 2.5-2.5v-4" />
    <path d="M12 3.5v11" />
    <path d="m7.75 10.25 4.25 4.25 4.25-4.25" />
  </>
));

export const ShieldIcon = icon('Shield', (
  <>
    <path d="M12 3 5 5.6v5.6c0 4.6 3 8 7 9.8 4-1.8 7-5.2 7-9.8V5.6Z" {...tone} />
    <path d="M12 3 5 5.6v5.6c0 4.6 3 8 7 9.8 4-1.8 7-5.2 7-9.8V5.6Z" />
    <path d="m9 11.9 2.2 2.2 3.9-4.1" />
  </>
));

export const VolumeIcon = icon('Volume', (
  <>
    <path d="M4 9.5h3.5L12.5 5v14l-5-4.5H4Z" {...tone} />
    <path d="M4 9.5h3.5L12.5 5v14l-5-4.5H4Z" />
    <path d="M16 9.25a4 4 0 0 1 0 5.5" />
    <path d="M18.75 6.5a8 8 0 0 1 0 11" />
  </>
));

export const OfflineIcon = icon('Offline', (
  <>
    <path d="M3 9.8a13 13 0 0 1 4.300-2.90" />
    <path d="M11.50 5.900A13 13 0 0 1 21 9.80" />
    <path d="M6.50 13.500a8 8 0 0 1 3.900-2.10" />
    <path d="M15.30 12.100a8 8 0 0 1 2.20 1.40" />
    <circle cx="12" cy="18" r="1.50" fill="currentColor" stroke="none" />
    <path d="m4 3.50 16 17" />
  </>
));

export const HomeIcon = icon('Home', (
  <>
    <path d="M5.5 10v8.5A1.5 1.5 0 0 0 7 20h10a1.5 1.5 0 0 0 1.5-1.5V10L12 4Z" {...tone} />
    <path d="M3.5 11.5 12 4l8.5 7.5" />
    <path d="M5.5 10v8.5A1.5 1.5 0 0 0 7 20h10a1.5 1.5 0 0 0 1.5-1.5V10" />
    <path d="M10 20v-5h4v5" />
  </>
));

export const MenuIcon = icon('Menu', (
  <>
    <path d="M4.5 7h15" />
    <path d="M4.5 12h15" />
    <path d="M4.5 17h15" />
  </>
));

export const EllipsisIcon = icon('Ellipsis', (
  <>
    <circle cx="5.5" cy="12" r="1.6" fill="currentColor" stroke="none" />
    <circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none" />
    <circle cx="18.5" cy="12" r="1.6" fill="currentColor" stroke="none" />
  </>
));

export const ShareUpIcon = icon('ShareUp', (
  <>
    <path d="M8 9.5H7A1.5 1.5 0 0 0 5.5 11v8A1.5 1.5 0 0 0 7 20.5h10a1.5 1.5 0 0 0 1.5-1.5v-8A1.5 1.5 0 0 0 17 9.5h-1" />
    <path d="M12 14.5v-11" />
    <path d="m8.5 7 3.5-3.5L15.5 7" />
  </>
));

export const ToggleIcon = icon('Toggle', (
  <>
    <rect x="2.75" y="6.75" width="18.5" height="10.5" rx="5.25" {...tone} />
    <rect x="2.75" y="6.75" width="18.5" height="10.5" rx="5.25" />
    <circle cx="16" cy="12" r="2.75" fill="currentColor" stroke="none" />
  </>
));

export const SpinnerIcon = icon('Spinner', (
  <>
    <circle cx="12" cy="12" r="8.25" strokeOpacity="0.25" />
    <path d="M12 3.75A8.25 8.25 0 0 1 20.25 12" />
  </>
));
