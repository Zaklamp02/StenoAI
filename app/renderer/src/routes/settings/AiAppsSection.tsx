import * as React from 'react';
import { Check, Copy } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { t } from '@/i18n';
import { ipc, type McpSettings } from '@/lib/ipc';
import { COMPACT_BTN, SectionHeading, SettingRow } from './primitives';

/**
 * Settings -> Integrations -> AI apps: let AI apps on this computer (Claude,
 * Cursor, ...) read notes over MCP, and separately let them rename and file
 * notes. Off by default. The AI app starts Steno's backend itself, so this
 * section also gives the config snippet that points it here.
 */
export function AiAppsSection() {
  const [settings, setSettings] = React.useState<McpSettings | null>(null);
  const [snippet, setSnippet] = React.useState<string>('');
  const [copied, setCopied] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    let cancelled = false;
    void Promise.resolve()
      .then(() => Promise.all([ipc().mcp.getSettings(), ipc().mcp.clientConfig()]))
      .then(([s, c]) => {
        if (cancelled) return;
        if (s.success) setSettings({ enabled: s.enabled, allow_changes: s.allow_changes });
        if (c.success) setSnippet(c.json);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const save = (patch: { enabled?: boolean; allowChanges?: boolean }) => {
    setError(null);
    void ipc()
      .mcp.setSettings(patch)
      .then((res) => {
        if (res.success) setSettings({ enabled: res.enabled, allow_changes: res.allow_changes });
        else setError(res.error || t('aiApps.save_failed'));
      })
      .catch(() => setError(t('aiApps.save_failed')));
  };

  const copy = () => {
    void navigator.clipboard.writeText(snippet).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    });
  };

  const enabled = settings?.enabled ?? false;
  return (
    <>
      <SectionHeading>{t('aiApps.heading')}</SectionHeading>
      <SettingRow label={t('aiApps.read_label')} description={error ?? t('aiApps.read_description')}>
        <Switch
          checked={enabled}
          onCheckedChange={(v) => save({ enabled: v })}
          disabled={settings === null}
          aria-label={t('aiApps.read_label')}
          data-testid="mcp-enabled"
        />
      </SettingRow>
      <SettingRow label={t('aiApps.changes_label')} description={t('aiApps.changes_description')} muted={!enabled}>
        <Switch
          checked={settings?.allow_changes ?? false}
          onCheckedChange={(v) => save({ allowChanges: v })}
          disabled={!enabled}
          aria-label={t('aiApps.changes_label')}
          data-testid="mcp-allow-changes"
        />
      </SettingRow>
      {enabled && snippet && (
        <SettingRow label={t('aiApps.connect_label')} description={t('aiApps.connect_description')} align="start" noBorder>
          <Button variant="outline" size="sm" className={COMPACT_BTN} onClick={copy} data-testid="mcp-copy-config">
            {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
            {copied ? t('aiApps.copied') : t('aiApps.copy_config')}
          </Button>
        </SettingRow>
      )}
    </>
  );
}
