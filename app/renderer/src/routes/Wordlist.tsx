import * as React from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { t } from '@/i18n';
import { MeetingsShell } from '@/components/MeetingsShell';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { usePersonProfiles } from '@/hooks/useSpeakerSuggestions';
import { useSaveWordlist, useWordlist } from '@/hooks/useWordlist';
import type { WordlistEntry } from '@/lib/ipc';
import { cn } from '@/lib/utils';

/** Draft rows carry a stable id so editing or removing a row never remounts its neighbours. */
interface DraftRow extends WordlistEntry {
  id: number;
}

let nextRowId = 1;
const toRows = (entries: WordlistEntry[]): DraftRow[] =>
  entries.map((entry) => ({ ...entry, id: nextRowId++ }));
const fromRows = (rows: DraftRow[]): WordlistEntry[] =>
  rows.map(({ word, note }) => ({ word, note }));

/** Words speech recognition gets wrong, as a top-level page next to People.
 *  The backend reads the same list for the speech engine and the summary. */
export function Wordlist() {
  const wordlist = useWordlist();
  const save = useSaveWordlist();
  const profiles = usePersonProfiles();
  const people = React.useMemo(
    () =>
      [...new Set((profiles.data ?? []).map((profile) => profile.display_name.trim()).filter(Boolean))].sort(
        (a, b) => a.localeCompare(b),
      ),
    [profiles.data],
  );
  const [rows, setRows] = React.useState<DraftRow[]>([]);
  const [dirty, setDirty] = React.useState(false);
  const loaded = React.useRef(false);

  // Take the saved list once; later edits stay in the draft until saved.
  React.useEffect(() => {
    if (wordlist.data && !loaded.current) {
      loaded.current = true;
      setRows(toRows(wordlist.data));
    }
  }, [wordlist.data]);

  const edit = (next: DraftRow[]) => {
    setRows(next);
    setDirty(true);
    save.reset();
  };
  const update = (id: number, patch: Partial<WordlistEntry>) =>
    edit(rows.map((row) => (row.id === id ? { ...row, ...patch } : row)));

  const onSave = () => {
    save.mutate(fromRows(rows), {
      onSuccess: (entries) => {
        setRows(toRows(entries));
        setDirty(false);
      },
    });
  };

  return (
    <MeetingsShell activeSummaryFile={null}>
      <div className="mx-auto w-full max-w-[760px] py-10" style={{ color: 'var(--fg-1)' }}>
        <h1
          className="text-[32px] leading-tight tracking-tight"
          style={{ fontFamily: 'var(--font-serif)' }}
        >{t('sidebar.wordlist')}</h1>
        <p className="mt-4 mb-8 max-w-[580px] text-sm leading-relaxed" style={{ color: 'var(--fg-2)' }}>
          {t('wordlist.description')}
        </p>

        {wordlist.isError ? (
          <div className="py-6 text-[13px]" style={{ color: 'var(--fg-2)' }} data-testid="wordlist-error">
            {t('wordlist.load_error')}
          </div>
        ) : (
          <div data-testid="wordlist-page">
            {/* One list, one row per word: the word and its note belong together. */}
            <div className="overflow-hidden rounded-md border border-border">
              <div
                className="flex items-center gap-3 border-b border-border px-3 py-2 text-[11px] font-medium uppercase tracking-wide"
                style={{ color: 'var(--fg-3, var(--fg-2))' }}
              >
                <span className="w-[200px] shrink-0">{t('wordlist.word_label')}</span>
                <span className="flex-1">{t('wordlist.note_label')}</span>
                <span className="size-8 shrink-0" aria-hidden />
              </div>

              {wordlist.isSuccess && rows.length === 0 && (
                <div className="px-3 py-4 text-[13px]" style={{ color: 'var(--fg-2)' }} data-testid="wordlist-empty">
                  {t('wordlist.empty')}
                </div>
              )}

              {rows.map((row, index) => (
                <div
                  key={row.id}
                  className="group flex items-center gap-3 border-b border-border px-3 py-1 transition-colors hover:bg-muted/40 focus-within:bg-muted/40"
                  data-testid={`wordlist-row-${index}`}
                >
                  <Input
                    variant="inherit"
                    className="h-8 w-[200px] shrink-0 rounded-sm text-sm font-medium"
                    value={row.word}
                    placeholder={t('wordlist.word_placeholder')}
                    aria-label={t('wordlist.word_label')}
                    maxLength={80}
                    onChange={(event) => update(row.id, { word: event.target.value })}
                  />
                  <Input
                    variant="inherit"
                    className="h-8 min-w-0 flex-1 rounded-sm text-sm"
                    style={{ color: 'var(--fg-2)' }}
                    value={row.note}
                    placeholder={t('wordlist.note_placeholder')}
                    aria-label={t('wordlist.note_label')}
                    maxLength={200}
                    onChange={(event) => update(row.id, { note: event.target.value })}
                  />
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-8 shrink-0 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100"
                    aria-label={t('wordlist.remove_label', { word: row.word || '…' })}
                    onClick={() => edit(rows.filter((r) => r.id !== row.id))}
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              ))}

              <button
                type="button"
                className="flex w-full items-center gap-2 px-3 py-2 text-left text-[13px] transition-colors hover:bg-muted/40"
                style={{ color: 'var(--fg-2)' }}
                onClick={() => edit([...rows, { id: nextRowId++, word: '', note: '' }])}
                data-testid="wordlist-add"
              >
                <Plus className="size-3.5" />
                {t('wordlist.add')}
              </button>
            </div>

            <div className="mt-4 flex items-center gap-3">
              <Button
                size="sm"
                disabled={!dirty || save.isPending}
                onClick={onSave}
                data-testid="wordlist-save"
              >
                {t('wordlist.save')}
              </Button>
              <span className="text-[13px]" style={{ color: 'var(--fg-2)' }} role="status">
                {save.isError
                  ? t('wordlist.save_error')
                  : save.isSuccess && !dirty
                    ? t('wordlist.saved')
                    : ''}
              </span>
            </div>

            {people.length > 0 && (
              <section className="mt-10" data-testid="wordlist-people">
                <h2 className="text-sm font-medium">{t('wordlist.people_title')}</h2>
                <p className="mt-1 mb-3 max-w-[580px] text-[13px] leading-relaxed" style={{ color: 'var(--fg-2)' }}>
                  {t('wordlist.people_description')}
                </p>
                {/* Shaded and read-only: managed on the People page. */}
                <ul className="overflow-hidden rounded-md bg-muted/50">
                  {people.map((name, index) => (
                    <li
                      key={name}
                      className={cn(
                        'px-3 py-2 text-sm',
                        index > 0 && 'border-t border-border/60',
                      )}
                      style={{ color: 'var(--fg-2)' }}
                    >
                      {name}
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        )}
      </div>
    </MeetingsShell>
  );
}
