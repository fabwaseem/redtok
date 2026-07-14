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
          x1="18"
          y1="10"
          x2="110"
          y2="118"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="#FF6A2B" />
          <stop offset="0.55" stopColor="#FF4500" />
          <stop offset="1" stopColor="#D63A00" />
        </linearGradient>
        <linearGradient
          id="rt-shine-ui"
          x1="64"
          y1="20"
          x2="64"
          y2="108"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="#FFFFFF" stopOpacity="0.35" />
          <stop offset="1" stopOpacity="0" />
        </linearGradient>
      </defs>
      <rect width="128" height="128" rx="30" fill="url(#rt-bg-ui)" />
      <rect x="64" y="16" width="54" height="96" rx="28" fill="url(#rt-shine-ui)" />
      <rect x="38" y="22" width="52" height="84" rx="16" fill="#FFFFFF" />
      <rect x="47" y="32" width="34" height="44" rx="9" fill="#FFE4D6" />
      <circle cx="64" cy="52" r="12" fill="url(#rt-bg-ui)" />
      <path d="M59.2 46.8v10.4l9-5.2-9-5.2z" fill="#FFFFFF" />
      <rect x="51" y="84" width="26" height="3.5" rx="1.75" fill="#D7D7DE" />
      <rect x="55" y="92" width="18" height="3" rx="1.5" fill="#E8E8EE" />
    </svg>
  );
}
