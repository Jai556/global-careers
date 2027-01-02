const MAX_REASONS = 3;

/** Turns a stored sync message into short, plain reasons for the Job sync table. */
export function syncReason(message?: string | null): string {
  const reasons = (message || '')
    .split(' | ')
    .map(part => part.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .map(part => {
      if (/exceeding execution window/i.test(part)) return 'Ran out of time and was stopped before finishing';
      const missing = part.match(/^\w+: (.+?)(?: \([^)]*\))? responded 404\b/);
      if (missing) return `${missing[1]}: job board not found (404)`;
      const unsaved = part.match(/^DB Error on job (\S+): (?:Invalid `[^`]*` invocation: )?(.*)$/);
      if (unsaved) return `Could not save job ${unsaved[1]}: ${unsaved[2]}`.slice(0, 200);
      return part.slice(0, 200);
    });
  const extra = reasons.length - MAX_REASONS;
  return reasons.slice(0, MAX_REASONS).join('. ') + (extra > 0 ? `. And ${extra} more` : '');
}
