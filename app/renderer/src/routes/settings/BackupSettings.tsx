import * as React from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { t } from '@/i18n';
import { ipc, type BackupEstimate, type BackupRestoreResult } from '@/lib/ipc';
import { COMPACT_BTN, SettingRow } from './primitives';

function formatBytes(bytes: number): string {
  const mb = bytes / 1_000_000;
  if (mb >= 1000) return `${(mb / 1000).toLocaleString(undefined, { maximumFractionDigits: 1 })} GB`;
  if (mb >= 1) return `${Math.round(mb)} MB`;
  return `${Math.max(1, Math.round(bytes / 1000))} KB`;
}

export function restoreSummary(r: BackupRestoreResult): string {
  if (r.notes_added === 0 && r.files_added === 0 && r.folders_added + r.chats_added + r.words_added + r.templates_added === 0) {
    return t('backup.restored_nothing');
  }
  const added =
    r.notes_added === 1 ? t('backup.restored_one') : t('backup.restored_other', { count: r.notes_added });
  return r.files_skipped > 0 ? `${added} ${t('backup.restored_skipped', { count: r.files_skipped })}` : added;
}

/**
 * Settings -> Advanced: back up everything to one zip, and restore from one.
 * Restoring only adds what is missing (src/backup.py).
 */
export function BackupSettings() {
  const qc = useQueryClient();
  const [estimate, setEstimate] = React.useState<BackupEstimate | null>(null);
  const [withRecordings, setWithRecordings] = React.useState(true);
  const [busy, setBusy] = React.useState<'export' | 'restore' | null>(null);
  const [exportStatus, setExportStatus] = React.useState<string | null>(null);
  const [restoreStatus, setRestoreStatus] = React.useState<string | null>(null);

  React.useEffect(() => {
    let cancelled = false;
    void Promise.resolve()
      .then(() => ipc().backup.estimate())
      .then((res) => {
        if (!cancelled && res.success) setEstimate(res);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const backUp = () => {
    setBusy('export');
    setExportStatus(null);
    void ipc()
      .backup.exportTo(withRecordings)
      .then((res) => {
        if (res.success) setExportStatus(t('backup.saved_to', { path: res.path }));
        else if (res.error_code !== 'canceled') setExportStatus(res.error || t('backup.failed'));
      })
      .catch(() => setExportStatus(t('backup.failed')))
      .finally(() => setBusy(null));
  };

  const restore = () => {
    setBusy('restore');
    setRestoreStatus(null);
    void ipc()
      .backup.restore()
      .then((res) => {
        if (res.success) {
          setRestoreStatus(restoreSummary(res));
          void qc.invalidateQueries();
        } else if (res.error_code !== 'canceled') {
          setRestoreStatus(res.error || t('backup.restore_failed'));
        }
      })
      .catch(() => setRestoreStatus(t('backup.restore_failed')))
      .finally(() => setBusy(null));
  };

  const contents = estimate
    ? estimate.notes === 1
      ? t('backup.contents_one', { size: formatBytes(estimate.notes_bytes) })
      : t('backup.contents_other', { count: estimate.notes, size: formatBytes(estimate.notes_bytes) })
    : t('backup.contents_loading');

  return (
    <>
      <SettingRow label={t('backup.label')} description={exportStatus ?? contents}>
        <Button
          variant="outline"
          size="sm"
          className={COMPACT_BTN}
          onClick={backUp}
          disabled={busy !== null}
          data-testid="backup-export"
        >
          {busy === 'export' ? t('backup.backing_up') : t('backup.back_up')}
        </Button>
      </SettingRow>
      {(estimate?.recordings_bytes ?? 0) > 0 && (
        <SettingRow
          label={t('backup.include_recordings')}
          description={t('backup.include_recordings_description', {
            size: formatBytes(estimate?.recordings_bytes ?? 0),
          })}
        >
          <Switch
            checked={withRecordings}
            onCheckedChange={setWithRecordings}
            disabled={busy !== null}
            aria-label={t('backup.include_recordings')}
          />
        </SettingRow>
      )}
      <SettingRow label={t('backup.restore_label')} description={restoreStatus ?? t('backup.restore_description')}>
        <Button
          variant="outline"
          size="sm"
          className={COMPACT_BTN}
          onClick={restore}
          disabled={busy !== null}
          data-testid="backup-restore"
        >
          {busy === 'restore' ? t('backup.restoring') : t('backup.restore')}
        </Button>
      </SettingRow>
    </>
  );
}
