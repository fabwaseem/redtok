interface Props {
  size?: number;
  className?: string;
}

export function BrandIcon({ size = 32, className }: Props) {
  return (
    <svg
      className={className}
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 128 128"
      width={size}
      height={size}
      fill="none"
      aria-hidden
    >
      <defs>
        <linearGradient
          id="rt-bg-ui"
          x1="20"
          y1="12"
          x2="108"
          y2="116"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="#FF4500" />
          <stop offset="1" stopColor="#FF8717" />
        </linearGradient>
        <linearGradient
          id="rt-shine-ui"
          x1="64"
          y1="24"
          x2="64"
          y2="104"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="#FFFFFF" stopOpacity="0.28" />
          <stop offset="1" stopOpacity="0" />
        </linearGradient>
      </defs>
      <rect width="128" height="128" rx="28" fill="url(#rt-bg-ui)" />
      <rect x="64" y="18" width="52" height="92" rx="26" fill="url(#rt-shine-ui)" />
      <rect x="40" y="24" width="48" height="80" rx="14" fill="#FFFFFF" />
      <rect x="48" y="34" width="32" height="42" rx="8" fill="#FFE8DE" />
      <rect
        x="48"
        y="34"
        width="32"
        height="42"
        rx="8"
        fill="url(#rt-bg-ui)"
        fillOpacity="0.28"
      />
      <circle cx="64" cy="55" r="11" fill="url(#rt-bg-ui)" />
      <path d="M59.5 49.5v11l9.5-5.5-9.5-5.5z" fill="#FFFFFF" />
      <rect x="52" y="84" width="24" height="3.5" rx="1.75" fill="#CBD5E1" />
      <rect x="56" y="91" width="16" height="3" rx="1.5" fill="#E2E8F0" />
      <path
        d="M64 104v8M60.5 108.5 64 112l3.5-3.5"
        stroke="#FFFFFF"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity="0.85"
      />
    </svg>
  );
}
