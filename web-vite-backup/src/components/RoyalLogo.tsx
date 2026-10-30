import React from 'react';

interface RoyalLogoProps {
  size?: number;
  className?: string;
  showSubtitle?: boolean;
}

export const RoyalLogo: React.FC<RoyalLogoProps> = ({
  size = 100,
  className = '',
}) => {
  return (
    <div
      className={`relative flex items-center justify-center ${className}`}
      style={{ width: size, height: size }}
    >
      <svg
        width={size}
        height={size}
        viewBox="0 0 120 120"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="drop-shadow-lg transition-transform hover:scale-105 duration-300"
      >
        <defs>
          {/* Royal Dark Gradient */}
          <linearGradient id="shieldGrad" x1="10" y1="10" x2="110" y2="110" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#1E293B" />
            <stop offset="50%" stopColor="#0F172A" />
            <stop offset="100%" stopColor="#020617" />
          </linearGradient>

          {/* Champagne 24K Gold Gradient */}
          <linearGradient id="goldGrad" x1="20" y1="20" x2="100" y2="100" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FDE68A" />
            <stop offset="40%" stopColor="#D97706" />
            <stop offset="70%" stopColor="#F59E0B" />
            <stop offset="100%" stopColor="#B45309" />
          </linearGradient>

          {/* Polished Rim Gold */}
          <linearGradient id="rimGrad" x1="0" y1="0" x2="120" y2="120" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FCD34D" />
            <stop offset="50%" stopColor="#92400E" />
            <stop offset="100%" stopColor="#F59E0B" />
          </linearGradient>

          {/* Inner Glow */}
          <radialGradient id="royalGlow" cx="60" cy="60" r="50" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#007AFF" stopOpacity="0.25" />
            <stop offset="100%" stopColor="#007AFF" stopOpacity="0" />
          </radialGradient>
        </defs>

        {/* Outer Rounded Shield / Squircle */}
        <rect
          x="6"
          y="6"
          width="108"
          height="108"
          rx="32"
          fill="url(#shieldGrad)"
          stroke="url(#rimGrad)"
          strokeWidth="2.5"
        />

        {/* Inner Radial Glow */}
        <rect x="8" y="8" width="104" height="104" rx="30" fill="url(#royalGlow)" />

        {/* Hairline Inner Gold Border */}
        <rect
          x="12"
          y="12"
          width="96"
          height="96"
          rx="26"
          fill="none"
          stroke="url(#goldGrad)"
          strokeWidth="1"
          strokeOpacity="0.4"
        />

        {/* --- IMPERIAL ROYAL CROWN --- */}
        {/* Crown Base Band */}
        <path
          d="M40 46H80L77 50H43L40 46Z"
          fill="url(#goldGrad)"
        />

        {/* Crown 5 Peaks with Jewels */}
        <path
          d="M40 45L42 32L51 40L60 26L69 40L78 32L80 45Z"
          fill="url(#goldGrad)"
        />

        {/* Crown Pearls/Jewels atop peaks */}
        <circle cx="42" cy="30" r="2" fill="#FDE68A" />
        <circle cx="51" cy="38" r="1.8" fill="#FDE68A" />
        <circle cx="60" cy="24" r="2.8" fill="#FFFBEB" stroke="#D97706" strokeWidth="0.8" />
        <circle cx="69" cy="38" r="1.8" fill="#FDE68A" />
        <circle cx="78" cy="30" r="2" fill="#FDE68A" />

        {/* --- SYMMETRICAL OLYMPIC BARBELL --- */}
        {/* Central Barbell Shaft */}
        <rect x="24" y="66" width="72" height="4" rx="2" fill="url(#goldGrad)" />
        {/* Shaft Knurling Grip lines */}
        <line x1="50" y1="65" x2="50" y2="71" stroke="#78350F" strokeWidth="0.8" />
        <line x1="55" y1="65" x2="55" y2="71" stroke="#78350F" strokeWidth="0.8" />
        <line x1="65" y1="65" x2="65" y2="71" stroke="#78350F" strokeWidth="0.8" />
        <line x1="70" y1="65" x2="70" y2="71" stroke="#78350F" strokeWidth="0.8" />

        {/* Left Olympic Plates */}
        <rect x="29" y="56" width="3.5" height="24" rx="1.5" fill="url(#goldGrad)" />
        <rect x="24" y="59" width="3.5" height="18" rx="1.5" fill="url(#goldGrad)" />
        <rect x="20" y="62" width="2.5" height="12" rx="1" fill="url(#goldGrad)" />

        {/* Right Olympic Plates */}
        <rect x="87.5" y="56" width="3.5" height="24" rx="1.5" fill="url(#goldGrad)" />
        <rect x="92.5" y="59" width="3.5" height="18" rx="1.5" fill="url(#goldGrad)" />
        <rect x="97.5" y="62" width="2.5" height="12" rx="1" fill="url(#goldGrad)" />

        {/* --- CENTER MONOGRAM "RG" --- */}
        <text
          x="60"
          y="61"
          textAnchor="middle"
          fill="url(#goldGrad)"
          fontFamily="system-ui, -apple-system, sans-serif"
          fontWeight="900"
          fontSize="13"
          letterSpacing="2"
        >
          RG
        </text>

        {/* --- LAUREL WREATH (Bottom curve) --- */}
        <path
          d="M34 78C37 84 45 90 60 90C75 90 83 84 86 78"
          fill="none"
          stroke="url(#goldGrad)"
          strokeWidth="1.8"
          strokeLinecap="round"
        />

        {/* Laurel Leaves (Left) */}
        <ellipse cx="37" cy="80" rx="2.5" ry="1.2" transform="rotate(-30 37 80)" fill="url(#goldGrad)" />
        <ellipse cx="44" cy="85" rx="2.5" ry="1.2" transform="rotate(-15 44 85)" fill="url(#goldGrad)" />
        <ellipse cx="52" cy="88" rx="2.5" ry="1.2" transform="rotate(0 52 88)" fill="url(#goldGrad)" />

        {/* Laurel Leaves (Right) */}
        <ellipse cx="83" cy="80" rx="2.5" ry="1.2" transform="rotate(30 83 80)" fill="url(#goldGrad)" />
        <ellipse cx="76" cy="85" rx="2.5" ry="1.2" transform="rotate(15 76 85)" fill="url(#goldGrad)" />
        <ellipse cx="68" cy="88" rx="2.5" ry="1.2" transform="rotate(0 68 88)" fill="url(#goldGrad)" />

        {/* Center Star */}
        <polygon
          points="60,94 61.5,97 65,97.5 62.5,99.5 63,103 60,101 57,103 57.5,99.5 55,97.5 58.5,97"
          fill="url(#goldGrad)"
        />
      </svg>
    </div>
  );
};
