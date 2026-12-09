'use strict';

/**
 * Keeps the computer from idle-sleeping while a meeting records. A laptop left
 * on the table in a room meeting would otherwise go to sleep and cut the
 * recording off. Only system sleep is held off ('prevent-app-suspension'): the
 * screen still dims and turns off, and closing the lid still sleeps the
 * computer, as people expect. Idea from Yogurt (FrigadeHQ/yogurt,
 * app/src/main/keepAwake.ts, MIT).
 *
 * @param {{ start(type: string): number, stop(id: number): void, isStarted(id: number): boolean }} blocker
 *   Electron's powerSaveBlocker, or a stand-in in tests.
 */
function createKeepAwake(blocker) {
  let id = null;
  return {
    /** Called on every recording state change; idempotent. */
    set(recording) {
      if (recording && id === null) {
        try {
          id = blocker.start('prevent-app-suspension');
        } catch (e) {
          console.warn('Keep-awake unavailable:', e && e.message);
        }
      } else if (!recording && id !== null) {
        try {
          if (blocker.isStarted(id)) blocker.stop(id);
        } catch (_) { /* already gone */ }
        id = null;
      }
    },
    active() {
      return id !== null;
    },
  };
}

module.exports = { createKeepAwake };
