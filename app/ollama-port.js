'use strict';

// Port of the local Ollama server the app probes, starts and pulls through.
//
// 11434 is Ollama's own default and what every user gets. STENOAI_OLLAMA_PORT
// is a test seam, inert unless set: the self-hosted CI runner shares a Mac
// with the maintainer's own Ollama on 11434, so its e2e jobs move the app, the
// mock Ollama and any bundled `ollama serve` to another port instead of
// killing whatever owns 11434 (docs/ci-self-hosted-runner.md).
//
// The override reaches the backend and the bundled server through Ollama's
// own OLLAMA_HOST, which the `ollama` Python package reads when it is imported
// and `ollama serve` binds. It is applied only when STENOAI_OLLAMA_PORT is
// set, so a user's own OLLAMA_HOST is never touched.

const DEFAULT_OLLAMA_PORT = 11434;

/**
 * Parse a STENOAI_OLLAMA_PORT value. Anything that is not a plain integer in
 * the unprivileged range falls back to the default rather than half-applying.
 * @param {string|undefined} raw
 * @returns {number|null} the override port, or null when there is none
 */
function parseOllamaPortOverride(raw) {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!/^\d{4,5}$/.test(trimmed)) return null;
  const port = Number(trimmed);
  if (port < 1024 || port > 65535) return null;
  return port;
}

/**
 * Resolve the port from `env` and, when overridden, point OLLAMA_HOST at it
 * so every process spawned with this env uses the same server.
 * @param {NodeJS.ProcessEnv} env mutated in place when an override is set
 * @returns {number}
 */
function applyOllamaPort(env) {
  const override = parseOllamaPortOverride(env.STENOAI_OLLAMA_PORT);
  if (override === null) return DEFAULT_OLLAMA_PORT;
  env.OLLAMA_HOST = `127.0.0.1:${override}`;
  return override;
}

module.exports = { DEFAULT_OLLAMA_PORT, parseOllamaPortOverride, applyOllamaPort };
