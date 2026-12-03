"use client";

import React, { useState, useEffect, useRef } from 'react';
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
  const [imgFailed, setImgFailed] = useState(false);
  const imgRef = useRef<HTMLImageElement | null>(null);

  // Ignore legacy dead CDN URLs stored before migration
  const safeStored =
    storedLogoUrl && !storedLogoUrl.toLowerCase().includes('clear' + 'bit.com')
      ? storedLogoUrl
      : null;

  const resolvedUrl = buildCompanyLogoUrl(companyWebsite, applyUrl, size) || safeStored;

  useEffect(() => {
    setImgFailed(false);
  }, [resolvedUrl]);

  useEffect(() => {
    const img = imgRef.current;
    // Catch images that already failed loading (e.g. 401/404) before React hydration attached onError
    if (img && img.complete && img.naturalWidth === 0) {
      setImgFailed(true);
    }
  }, [resolvedUrl]);

  const shouldRenderImg = Boolean(resolvedUrl) && !imgFailed;
  const { initials, backgroundColor } = getCompanyMonogram(companyName);
  const borderRadius = Math.max(6, Math.round(size * 0.2));

  if (shouldRenderImg && resolvedUrl) {
    return (
      /* eslint-disable-next-line @next/next/no-img-element */
      <img
        ref={imgRef}
        src={resolvedUrl}
        alt={companyName}
        width={size}
        height={size}
        onError={() => setImgFailed(true)}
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
