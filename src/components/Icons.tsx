// Monochrome line-art icon set (currentColor). Size via className, e.g. w-4 h-4.
type P = { className?: string };

const out = "none";
const base = (className: string) => ({
  className,
  viewBox: "0 0 24 24",
  fill: out,
  stroke: "currentColor",
  strokeWidth: 1.8,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
});

export const IconSparkle = ({ className = "w-4 h-4" }: P) => (
  <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
    <path d="M12 2l1.9 6.4L20 10.3l-6.1 1.9L12 18.6l-1.9-6.4L4 10.3l6.1-1.9z" />
  </svg>
);

export const IconHeadphones = ({ className = "w-4 h-4" }: P) => (
  <svg {...base(className)} aria-hidden>
    <path d="M4 14v-1a8 8 0 0 1 16 0v1" />
    <rect x="2.5" y="13.5" width="4" height="7" rx="1.6" />
    <rect x="17.5" y="13.5" width="4" height="7" rx="1.6" />
  </svg>
);

export const IconSearch = ({ className = "w-4 h-4" }: P) => (
  <svg {...base(className)} aria-hidden>
    <circle cx="11" cy="11" r="7" />
    <path d="M21 21l-4.3-4.3" />
  </svg>
);

export const IconLayers = ({ className = "w-4 h-4" }: P) => (
  <svg {...base(className)} aria-hidden>
    <path d="M12 3l9 5-9 5-9-5 9-5z" />
    <path d="M3 13l9 5 9-5" />
  </svg>
);

export const IconChart = ({ className = "w-4 h-4" }: P) => (
  <svg {...base(className)} aria-hidden>
    <path d="M4 20V10" />
    <path d="M10 20V4" />
    <path d="M16 20v-7" />
    <path d="M3 20h18" />
  </svg>
);

export const IconFile = ({ className = "w-4 h-4" }: P) => (
  <svg {...base(className)} aria-hidden>
    <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
    <path d="M14 3v5h5" />
  </svg>
);

export const IconText = ({ className = "w-4 h-4" }: P) => (
  <svg {...base(className)} aria-hidden>
    <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
    <path d="M14 3v5h5" />
    <path d="M8.5 12.5h7M8.5 16h5" />
  </svg>
);

export const IconLink = ({ className = "w-4 h-4" }: P) => (
  <svg {...base(className)} aria-hidden>
    <path d="M10 13a5 5 0 0 0 7.1 0l2-2a5 5 0 0 0-7.1-7.1l-1.2 1.2" />
    <path d="M14 11a5 5 0 0 0-7.1 0l-2 2A5 5 0 0 0 12 20.1l1.2-1.2" />
  </svg>
);

export const IconKey = ({ className = "w-4 h-4" }: P) => (
  <svg {...base(className)} aria-hidden>
    <circle cx="8" cy="15" r="4" />
    <path d="M10.8 12.2 20 3" />
    <path d="M16.5 6.5l2.5 2.5" />
  </svg>
);

export const IconDownload = ({ className = "w-4 h-4" }: P) => (
  <svg {...base(className)} aria-hidden>
    <path d="M12 3v12" />
    <path d="M7 11l5 5 5-5" />
    <path d="M5 20h14" />
  </svg>
);

export const IconPlay = ({ className = "w-4 h-4" }: P) => (
  <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
    <path d="M7 4.5v15l12-7.5z" />
  </svg>
);

export const IconPause = ({ className = "w-4 h-4" }: P) => (
  <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
    <rect x="6" y="4.5" width="4" height="15" rx="1" />
    <rect x="14" y="4.5" width="4" height="15" rx="1" />
  </svg>
);

export const IconStop = ({ className = "w-4 h-4" }: P) => (
  <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
    <rect x="5.5" y="5.5" width="13" height="13" rx="2" />
  </svg>
);

export const IconBook = ({ className = "w-4 h-4" }: P) => (
  <svg {...base(className)} aria-hidden>
    <path d="M5 4.5A1.5 1.5 0 0 1 6.5 3H19v15.5H6.5A1.5 1.5 0 0 0 5 20z" />
    <path d="M5 18.5V21" />
  </svg>
);

export const IconHelp = ({ className = "w-4 h-4" }: P) => (
  <svg {...base(className)} aria-hidden>
    <circle cx="12" cy="12" r="9" />
    <path d="M9.6 9.2a2.5 2.5 0 0 1 4.7 1c0 1.6-2.3 2-2.3 3.4" />
    <path d="M12 17.2h.01" />
  </svg>
);

export const IconClock = ({ className = "w-4 h-4" }: P) => (
  <svg {...base(className)} aria-hidden>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7v5.2l3.2 1.9" />
  </svg>
);

export const IconClipboard = ({ className = "w-4 h-4" }: P) => (
  <svg {...base(className)} aria-hidden>
    <rect x="5" y="4" width="14" height="17" rx="2" />
    <path d="M9 4V3h6v1" />
    <path d="M8.5 10h7M8.5 14h4.5" />
  </svg>
);
