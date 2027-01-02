"use client";

import Link from 'next/link';
import type { JobSearchParams } from '@/lib/jobSearch';
import styles from './Filters.module.css';

export default function ResultsPagination({ path, params, page, totalPages, hasMore }: {
  path: string;
  params: JobSearchParams;
  page: number;
  totalPages?: number;
  hasMore: boolean;
}) {
  if (page === 1 && !hasMore) return null;

  function pageLink(nextPage: number) {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
      if (typeof value === 'string' && key !== 'page' && key !== 'selected') query.set(key, value);
    }
    if (nextPage > 1) query.set('page', String(nextPage));
    return query.size ? path + '?' + query.toString() : path;
  }

  return (
    <nav className={styles.pagination} aria-label="Results pages">
      {page > 1 && <Link href={pageLink(page - 1)} prefetch={false}>Previous</Link>}
      <span aria-current="page">Page {page}{totalPages ? ` of ${totalPages}` : ''}</span>
      {hasMore && <Link href={pageLink(page + 1)} prefetch={false}>Next</Link>}
    </nav>
  );
}
