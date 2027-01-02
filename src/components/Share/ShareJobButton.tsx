'use client';

import { useRef, useState } from 'react';
import { Copy, Download, Share2, X } from 'lucide-react';
import { useCurrency } from '@/context/CurrencyContext';
import { SITE_URL } from '@/lib/siteUrl';
import styles from './ShareJobButton.module.css';

export default function ShareJobButton({ jobId, jobTitle, companyName, className }: {
  jobId: string;
  jobTitle: string;
  companyName: string;
  className?: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const { currency } = useCurrency();
  const [picture, setPicture] = useState<{ file: File; url: string; currency: string } | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  const link = `${SITE_URL}/jobs/${encodeURIComponent(jobId)}`;
  const text = `${jobTitle} at ${companyName}`;

  const load = async () => {
    setFailed(false);
    setMessage(null);
    if (picture?.currency === currency) return;
    setPicture(null);
    try {
      const response = await fetch(`/api/jobs/${encodeURIComponent(jobId)}/picture?currency=${currency}`);
      if (!response.ok) throw new Error('unavailable');
      const blob = await response.blob();
      const name = text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'job';
      setPicture({ file: new File([blob], `${name}.png`, { type: 'image/png' }), url: URL.createObjectURL(blob), currency });
    } catch {
      setFailed(true);
    }
  };

  const canSharePicture = Boolean(picture && typeof navigator !== 'undefined' && navigator.canShare?.({ files: [picture.file] }));

  const share = async () => {
    try {
      await navigator.share({ files: [picture!.file], text: `${text}\n${link}` });
    } catch (error) {
      if ((error as Error).name !== 'AbortError') setMessage('Sharing did not work here. Download the picture instead.');
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setMessage('Link copied.');
    } catch {
      setMessage(link);
    }
  };

  return (
    <>
      <button
        type="button"
        className={className}
        onClick={() => {
          dialog.current?.showModal();
          void load();
        }}
      >
        <Share2 size={16} aria-hidden="true" /> Share
      </button>
      <dialog
        ref={dialog}
        className={styles.dialog}
        aria-label="Share this job"
        onClick={event => event.target === dialog.current && dialog.current.close()}
      >
        <div className={styles.body}>
          <div className={styles.head}>
            <h2>Share this job</h2>
            <button type="button" aria-label="Close" className={styles.close} onClick={() => dialog.current?.close()}><X size={20} /></button>
          </div>
          <div className={styles.preview}>
            {picture ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={picture.url} alt={`Picture of ${text}`} width={1080} height={1920} />
            ) : failed ? (
              <p role="alert">Could not make the picture. <button type="button" className="text-btn" onClick={() => void load()}>Try again</button></p>
            ) : (
              <p role="status">Making your picture…</p>
            )}
          </div>
          <div className={styles.actions}>
            {canSharePicture && <button type="button" className="solid-btn" onClick={share}><Share2 size={17} aria-hidden="true" /> Share picture</button>}
            {picture && (
              <a className={canSharePicture ? styles.second : 'solid-btn'} href={picture.url} download={picture.file.name}>
                <Download size={17} aria-hidden="true" /> Download
              </a>
            )}
            <button type="button" className={styles.second} onClick={copy}><Copy size={17} aria-hidden="true" /> Copy link</button>
          </div>
          {message && <p role="status" className={styles.message}>{message}</p>}
        </div>
      </dialog>
    </>
  );
}
