#!/bin/bash
# Job-started hook for the self-hosted macOS runner: the runner-side guard that
# keeps fork PRs off the maintainer's Mac even when a fork edits the workflow.
#
# The mac-runner job in e2e.yml already routes fork PRs to macos-latest, but a
# pull_request run uses the PR's own copy of the workflow, so a fork could
# rewrite runs-on. This hook runs before any step of every job the runner
# picks up, from a copy outside the repo the runner user cannot write, and
# fails the job unless it is a trusted event on the expected repository.
#
# Install (docs/ci-self-hosted-runner.md): copy this file somewhere the runner
# user can read but not write, then in the runner directory's .env set
#   ACTIONS_RUNNER_HOOK_JOB_STARTED=/path/to/job-started.sh
#   STENO_RUNNER_REPO=<owner>/<repo>
# and restart the runner service. Never point the hook at a file inside the
# runner's _work directory: that is checked-out code.
set -euo pipefail

refuse() {
  echo "::error::Self-hosted runner refused this job: $1"
  exit 1
}

expected="${STENO_RUNNER_REPO:-}"
event="${GITHUB_EVENT_NAME:-}"
repo="${GITHUB_REPOSITORY:-}"
payload="${GITHUB_EVENT_PATH:-}"

[ -n "$expected" ] || refuse "STENO_RUNNER_REPO is not set in the runner's .env"
[ "$repo" = "$expected" ] || refuse "repository '$repo' is not '$expected'"
[ -n "$payload" ] && [ -r "$payload" ] || refuse "no event payload to check"

# Prints "<payload repository>\t<PR head repository or empty>".
read_payload() {
  /usr/bin/python3 -I -c '
import json, sys
event = json.load(open(sys.argv[1]))
repo = (event.get("repository") or {}).get("full_name") or ""
pr = event.get("pull_request") or {}
head = ((pr.get("head") or {}).get("repo") or {}).get("full_name") or ""
print(f"{repo}\t{head}")
' "$payload"
}
fields="$(read_payload)" || refuse "could not read the event payload"
payload_repo="${fields%%$'\t'*}"
head_repo="${fields#*$'\t'}"

[ "$payload_repo" = "$expected" ] || refuse "event payload is for '$payload_repo', not '$expected'"

case "$event" in
  push | schedule | workflow_dispatch)
    [ -z "$head_repo" ] || refuse "a $event event carrying a pull request"
    ;;
  pull_request)
    [ "$head_repo" = "$expected" ] || refuse "pull request from '${head_repo:-unknown}', not a branch of '$expected'"
    ;;
  *)
    refuse "event '$event' is not allowed on this runner"
    ;;
esac

echo "Self-hosted runner guard: $event on $repo allowed"
