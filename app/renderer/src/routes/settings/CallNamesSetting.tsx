import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { t } from '@/i18n';
import { ipc, type CallNamesSettings } from '@/lib/ipc';
import { unwrap } from '@/lib/result';
import { COMPACT_BTN, SettingRow } from './primitives';

const callNamesKey = ['settings', 'call-names'] as const;

/**
 * "Names from the call app" (macOS): while recording, read who Zoom, Teams,
 * Meet or Webex shows talking, so the other side's speakers get their names.
 * Hidden where the helper is not bundled (Windows, Linux).
 */
export function CallNamesSetting() {
  const qc = useQueryClient();
  const settings = useQuery({
    queryKey: callNamesKey,
    queryFn: async () => unwrap(await ipc().callNames.get()),
  });
  const save = useMutation({
    mutationFn: async (enabled: boolean) => unwrap(await ipc().callNames.set(enabled)),
    onSuccess: (data: CallNamesSettings) => qc.setQueryData(callNamesKey, data),
  });
  const data = settings.data;
  if (!data?.available) return null;
  const needsPermission = data.enabled && !data.trusted;

  return (
    <div data-settings-call-names>
      <SettingRow
        label={t('settings.ai.callNames.label')}
        description={t('settings.ai.callNames.description')}
        descriptionId="call-names-description"
      >
        <Switch
          aria-label={t('settings.ai.callNames.label')}
          aria-describedby="call-names-description"
          checked={data.enabled}
          onCheckedChange={(on) => save.mutate(on)}
          disabled={save.isPending}
          data-testid="call-names-enabled"
        />
      </SettingRow>
      {needsPermission && (
        <div
          role="status"
          className="-mt-2 flex items-center gap-2 pb-3 text-[12px]"
          style={{ color: 'var(--fg-2)' }}
          data-testid="call-names-permission"
        >
          <span>{t('settings.ai.callNames.permission')}</span>
          <Button
            variant="outline"
            size="sm"
            className={COMPACT_BTN}
            onClick={() => void ipc().callNames.openAccessibility()}
          >
            {t('settings.ai.callNames.openSettings')}
          </Button>
          <Button variant="ghost" size="sm" className={COMPACT_BTN} onClick={() => void settings.refetch()}>
            {t('settings.ai.callNames.check')}
          </Button>
        </div>
      )}
      {save.isError && (
        <div role="alert" className="-mt-2 pb-3 text-[12px]" style={{ color: 'var(--fg-2)' }}>
          {t('settings.ai.callNames.saveError')}
        </div>
      )}
    </div>
  );
}
