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
    id: 'call-names',
    title: 'Speakers named from your call app',
    description:
      'On a Mac, Steno can read who Zoom, Teams, Meet or Webex shows talking, so the other side gets their names in the transcript. Read-only, and it stays on this Mac.',
    action: 'Open AI settings',
    route: '/settings?tab=ai',
  },
  {
    id: 'backup',
    title: 'Back up and restore your notes',
    description:
      'Save notes, transcripts, folders, chats, your word list and templates to one file, and bring them back on any computer.',
    action: 'Open Advanced',
    route: '/settings?tab=advanced',
  },
  {
    id: 'ai-apps',
    title: 'Your notes in Claude and other AI apps',
    description:
      'Let Claude Desktop, Claude Code or another MCP app search and read your notes on this computer. Changes stay off unless you allow them.',
    action: 'Open Integrations',
    route: '/settings?tab=integrations',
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
