import React from 'react';
import { isNorthDirection } from '../utils/north-direction';

export function NorthIndicator({ bearing, className = '', arrowRef }) {
  if (!isNorthDirection(bearing)) return null;
  return <svg className={`north-indicator ${className}`} viewBox="0 0 100 100" role="img" aria-label="記録した北の方向">
    <circle cx="50" cy="50" r="46" fill="#ffffffed" stroke="#a9bdb1" />
    <path d="M50 8v6M92 50h-6M50 92v-6M8 50h6" stroke="#91a99b" />
    <g ref={arrowRef} transform={`rotate(${bearing} 50 50)`}>
      <path d="M50 25 38 68 50 59 62 68Z" fill="#36785e" />
      <path d="M50 25V59L62 68Z" fill="#b9d1c1" />
      <text x="50" y="22" textAnchor="middle" fontSize="14" fontWeight="700" fill="#285d48">N</text>
    </g>
    <circle cx="50" cy="50" r="3" fill="#285d48" />
  </svg>;
}
