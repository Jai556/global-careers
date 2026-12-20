"use client";

import React, { useState } from 'react';
import { buildCompanyLogoUrl, getCompanyMonogram } from '../../lib/companyLogo';
import styles from './CompanyLogo.module.css';

interface CompanyLogoProps {
  companyName: string;
  companyWebsite?: string | null;
  applyUrl?: string | null;
  storedLogoUrl?: string | null;
  size?: number;
  className?: string;
}

export default function CompanyLogo({
  companyName,
  companyWebsite,
  applyUrl,
  storedLogoUrl,
  size = 40,
  className = ''
}: CompanyLogoProps) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);

  // Ignore legacy dead CDN URLs stored before migration
  const safeStored =
    storedLogoUrl && !storedLogoUrl.toLowerCase().includes('clear' + 'bit.com')
      ? storedLogoUrl
      : null;

  const resolvedUrl = buildCompanyLogoUrl(companyWebsite, applyUrl, size) || safeStored;

  const { initials, backgroundColor } = getCompanyMonogram(companyName);
  const borderRadius = Math.max(6, Math.round(size * 0.2));

  if (resolvedUrl && resolvedUrl !== failedUrl) {
    return (
      /* eslint-disable-next-line @next/next/no-img-element */
      <img
        key={resolvedUrl}
        ref={img => {
          // An image can fail before hydration attaches the error handler.
          if (img?.complete && img.naturalWidth === 0) setFailedUrl(resolvedUrl);
        }}
        src={resolvedUrl}
        alt={companyName}
        width={size}
        height={size}
        onError={() => setFailedUrl(resolvedUrl)}
        className={`${styles.logoImg} ${className}`}
        style={{ width: size, height: size, borderRadius }}
      />
    );
  }

  return (
    <div
      aria-label={companyName}
      className={`${styles.monogramTile} ${className}`}
      style={{
        width: size,
        height: size,
        borderRadius,
        backgroundColor,
        fontSize: Math.max(11, Math.round(size * 0.38))
      }}
    >
      {initials}
    </div>
  );
}
