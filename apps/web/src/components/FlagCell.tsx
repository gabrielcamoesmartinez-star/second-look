import type { FlagRow } from '@second-look/shared';
import { useState, type FormEvent } from 'react';
import { flagCheck } from '../lib/api.ts';

/** "Flag" on one checklist row: says this answer looks wrong, with an optional note. Flags feed the eval set. */
export function FlagCell({ checkResultId, checkName, flag, onChange }: { checkResultId: string; checkName: string; flag: FlagRow | undefined; onChange: (f: FlagRow | null) => void }) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState(flag?.note ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const trimmed = note.trim();
    const res = await flagCheck(checkResultId, trimmed || null);
    setBusy(false);
    if (!res.ok) return setError(res.message);
    onChange({ check_result_id: checkResultId, note: trimmed || null });
    setOpen(false);
  }
  async function remove() {
    setBusy(true);
    setError(null);
    const res = await flagCheck(checkResultId, null, true);
    setBusy(false);
    if (!res.ok) return setError(res.message);
    onChange(null);
    setNote('');
    setOpen(false);
  }

  if (open) {
    const id = `flag-note-${checkResultId}`;
    return (
      <form onSubmit={(e) => void save(e)} className="min-w-[220px] space-y-2">
        <label htmlFor={id} className="block text-xs text-muted">What looks wrong about “{checkName}”? (optional)</label>
        <textarea id={id} value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} rows={2} className="w-full rounded-lg border border-white/15 bg-black p-2 text-sm" />
        <div className="flex flex-wrap gap-2">
          <button type="submit" disabled={busy} aria-busy={busy} className="rounded-lg border border-white/15 px-2.5 py-1 text-xs disabled:opacity-50">{busy ? 'Saving…' : 'Save flag'}</button>
          {flag && <button type="button" disabled={busy} onClick={() => void remove()} className="rounded-lg border border-white/15 px-2.5 py-1 text-xs disabled:opacity-50">Remove flag</button>}
          <button type="button" disabled={busy} onClick={() => setOpen(false)} className="px-2 py-1 text-xs text-muted">Cancel</button>
        </div>
        {error && <p role="alert" className="text-xs text-fail">{error}</p>}
      </form>
    );
  }
  return (
    <div>
      <button type="button" onClick={() => setOpen(true)} aria-label={`${flag ? 'Edit flag on' : 'Flag'} ${checkName}`} className={`h-[30px] rounded-lg border px-3 text-[12.5px] font-medium ${flag ? 'border-warn/60 text-warn' : 'border-white/15 text-[#c8c8c8] hover:border-white/30'}`}>
        {flag ? 'Flagged' : 'Flag'}
      </button>
      {flag?.note && <p className="mt-1 max-w-[220px] text-xs text-dim">{flag.note}</p>}
    </div>
  );
}
