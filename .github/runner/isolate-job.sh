#!/usr/bin/env bash
# Isolate one e2e.yml job on the self-hosted macOS runner from everything else
# on the machine: earlier jobs, and the maintainer's own apps (their Ollama on
# 11434 in particular). Called by the macOS jobs only when the mac-runner job
# picked self-hosted; a hosted VM is fresh and needs none of this. See
# docs/ci-self-hosted-runner.md.
#
#   TMPDIR               -> $RUNNER_TEMP/tmp, which the runner empties around
#                           every job, so temp user-data dirs, Electron profiles
#                           and test exports never pile up across runs.
#   STENOAI_OLLAMA_PORT  -> SELF_HOSTED_OLLAMA_PORT (workflow env). The app, the
#   OLLAMA_HOST             mock Ollama and any bundled `ollama serve` use that
#                           port (app/ollama-port.js), so no job binds, probes
#                           or kills anything on 11434.
#   --python             -> a throwaway venv on the preinstalled python3.11,
#                           first on PATH, so pip installs and MLX wheel swaps
#                           stay inside this job.
set -euo pipefail

: "${RUNNER_TEMP:?not running under GitHub Actions}"
: "${GITHUB_ENV:?}" "${GITHUB_PATH:?}"
port="${SELF_HOSTED_OLLAMA_PORT:?set SELF_HOSTED_OLLAMA_PORT in the workflow env}"

tmp="$RUNNER_TEMP/tmp"
mkdir -p "$tmp"
{
  echo "TMPDIR=$tmp"
  echo "STENOAI_OLLAMA_PORT=$port"
  echo "OLLAMA_HOST=127.0.0.1:$port"
} >> "$GITHUB_ENV"
echo "TMPDIR=$tmp, Ollama port $port"

if [ "${1:-}" = "--python" ]; then
  if ! py="$(command -v python3.11)"; then
    echo "::error::python3.11 is not on the runner's PATH. Install Python 3.11 (python.org installer) and re-run ./env.sh in the runner directory; see docs/ci-self-hosted-runner.md."
    exit 1
  fi
  venv="$RUNNER_TEMP/venv"
  "$py" -m venv "$venv"
  echo "$venv/bin" >> "$GITHUB_PATH"
  echo "VIRTUAL_ENV=$venv" >> "$GITHUB_ENV"
  echo "venv: $venv ($("$venv/bin/python" --version))"
fi
