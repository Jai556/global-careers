import React from 'react';

interface BrandLogoMarkProps {
  size?: number;
  className?: string;
}

/**
 * Brand logo emblem rendered in the header navbar.
 */
export default function BrandLogoMark({ size = 32, className }: BrandLogoMarkProps) {
  return (
    /* eslint-disable-next-line @next/next/no-img-element */
    <img
      src="/brand-mark.png"
      alt="Global Careers Logo"
      width={size}
      height={size}
      className={className}
      style={{
        width: size,
        height: size,
        objectFit: 'contain',
        flexShrink: 0,
        display: 'block'
      }}
    />
  );
}
