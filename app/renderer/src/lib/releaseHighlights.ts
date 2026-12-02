import { version } from '../../../package.json';

// Release preparation updates this list alongside the public changelog.
// The renderer build binds the content to package.json's version.
export const RELEASE_VERSION = version;
type ReleaseHighlight = {
  id: string;
  title: string;
  description: string;
  action: string;
  route: string;
  visual?: 'agents' | 'chart';
};
export const RELEASE_HIGHLIGHTS: readonly ReleaseHighlight[] = [
  {
    id: 'offline-transcription',
    title: 'Reuse your Parakeet download',
    description:
      'Steno can use a complete Parakeet download offline. Open a failed note and choose Re-transcribe recording to try again with the saved audio.',
    action: 'Open AI settings',
    route: '/settings?tab=ai',
  },
  {
    id: 'calendar-reminders',
    title: 'See reminders for overlapping meetings',
    description:
      'Meetings from your connected calendars each show a reminder, even if they start at the same time.',
    action: 'Open Calendar',
    route: '/calendar',
  },
];

export const WHATS_NEW_COPY = {
  title: 'What’s new in Steno',
  subtitle: 'A quick look at this update.',
  settingsLabel: 'What’s new',
  settingsDescription: 'Explore the highlights of this version',
  view: 'View highlights',
  done: 'Done',
  fullNotes: 'Full release notes',
  linkError: 'Could not open the release notes. Try again.',
};

export const LAST_SEEN_RELEASE_KEY = 'steno-last-seen-release';
export const CHANGELOG_URL = 'https://github.com/Zaklamp02/StenoAI/releases';

/** Stable releases only. Downgrades and same-version restarts stay quiet. */
export function isUnseenRelease(current: string, seen: string | null): boolean {
  const parts = (value: string) =>
    /^\d+\.\d+\.\d+$/.test(value) ? value.split('.').map(Number) : null;
  const next = parts(current);
  if (!next) return false;
  const previous = seen ? parts(seen) : null;
  if (!previous) return true;
  for (let i = 0; i < next.length; i++) {
    if (next[i] !== previous[i]) return next[i] > previous[i];
  }
  return false;
}
