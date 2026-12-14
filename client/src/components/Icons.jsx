const base = {
  width: 18,
  height: 18,
  viewBox: '0 0 20 20',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.6,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
  focusable: 'false',
};

export function RefreshIcon({ className }) {
  return (
    <svg {...base} className={className}>
      <path d="M16.2 9.2a6.2 6.2 0 1 1-1.9-4.2" />
      <path d="M16.6 3.6v4.1h-4.1" />
    </svg>
  );
}

export function CloseIcon() {
  return (
    <svg {...base}>
      <path d="M5 5l10 10M15 5L5 15" />
    </svg>
  );
}

export function CheckIcon({ className }) {
  return (
    <svg {...base} className={className}>
      <path d="M4 10.5l4 4 8-9" />
    </svg>
  );
}

export function SparkIcon() {
  return (
    <svg {...base} width={16} height={16}>
      <path d="M10 3.2l1.4 3.6L15 8.2l-3.6 1.4L10 13.2 8.6 9.6 5 8.2l3.6-1.4L10 3.2z" />
      <path d="M15.4 13.4l.6 1.4 1.4.6-1.4.6-.6 1.4-.6-1.4-1.4-.6 1.4-.6.6-1.4z" />
    </svg>
  );
}

export function InboxIcon() {
  return (
    <svg {...base}>
      <path d="M3.4 11.2h3.3l.9 1.7h4.8l.9-1.7h3.3" />
      <path d="M5.2 4.6h9.6l2.1 6.6v3.4a1.4 1.4 0 0 1-1.4 1.4H4.5a1.4 1.4 0 0 1-1.4-1.4v-3.4l2.1-6.6z" />
    </svg>
  );
}

export function ArrowIcon() {
  return (
    <svg {...base} width={16} height={16}>
      <path d="M4.5 10h11M11.5 5.5L16 10l-4.5 4.5" />
    </svg>
  );
}

export function TaskIcon({ kind = 'request' }) {
  if (kind === 'cleaning') {
    return (
      <svg {...base} width={16} height={16}>
        <path d="M12.4 3.6l4 4-6.8 6.8-4-4 6.8-6.8z" />
        <path d="M5.6 10.4l-2.2 6.2 6.2-2.2" />
      </svg>
    );
  }
  return (
    <svg {...base} width={16} height={16}>
      <path d="M10 3.4l1.5 3.8 3.8 1.5-3.8 1.5L10 14l-1.5-3.8L4.7 8.7l3.8-1.5L10 3.4z" />
    </svg>
  );
}

export function BedIcon() {
  return (
    <svg {...base} width={16} height={16}>
      <path d="M3 15V6.5M3 11h14V15M17 11V9a2 2 0 0 0-2-2H9v4" />
      <circle cx="6.2" cy="8.6" r="1.4" />
    </svg>
  );
}

export function AlertIcon() {
  return (
    <svg {...base} width={16} height={16}>
      <circle cx="10" cy="10" r="7" />
      <path d="M10 6.4v4.2M10 13.4v.2" />
    </svg>
  );
}
