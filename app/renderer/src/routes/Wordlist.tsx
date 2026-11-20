import * as React from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { t } from '@/i18n';
import { MeetingsShell } from '@/components/MeetingsShell';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useSaveWordlist, useWordlist } from '@/hooks/useWordlist';
import type { WordlistEntry } from '@/lib/ipc';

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
            {wordlist.isSuccess && rows.length === 0 && (
              <div className="pb-4 text-[13px]" style={{ color: 'var(--fg-2)' }} data-testid="wordlist-empty">
                {t('wordlist.empty')}
              </div>
            )}

            <div className="flex flex-col gap-2">
              {rows.map((row, index) => (
                <div key={row.id} className="flex items-center gap-2" data-testid={`wordlist-row-${index}`}>
                  <Input
                    className="w-[200px] shrink-0"
                    value={row.word}
                    placeholder={t('wordlist.word_placeholder')}
                    aria-label={t('wordlist.word_label')}
                    maxLength={80}
                    onChange={(event) => update(row.id, { word: event.target.value })}
                  />
                  <Input
                    className="min-w-0 flex-1"
                    value={row.note}
                    placeholder={t('wordlist.note_placeholder')}
                    aria-label={t('wordlist.note_label')}
                    maxLength={200}
                    onChange={(event) => update(row.id, { note: event.target.value })}
                  />
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={t('wordlist.remove_label', { word: row.word || '…' })}
                    onClick={() => edit(rows.filter((r) => r.id !== row.id))}
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              ))}
            </div>

            <div className="mt-4 flex items-center gap-3">
              <Button
                variant="outline"
                size="sm"
                onClick={() => edit([...rows, { id: nextRowId++, word: '', note: '' }])}
                data-testid="wordlist-add"
              >
                <Plus className="mr-1 size-3.5" />
                {t('wordlist.add')}
              </Button>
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
          </div>
        )}
      </div>
    </MeetingsShell>
  );
}
