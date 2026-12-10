# Self-hosted macOS runner for e2e

GitHub's hosted `macos-latest` runners are often unavailable on the free plan:
a required macOS job sits unacquired for about 15 minutes and is cancelled
with "The job was not acquired by Runner of type hosted even after multiple
attempts". The macOS jobs in `.github/workflows/e2e.yml` (and so the release
gate and the nightly, which call it) can run on a self-hosted Apple Silicon
runner instead. This page covers setting one up on the maintainer's Mac,
keeping fork PRs off it, and falling back to hosted runners.

Nothing changes until you set the `MAC_RUNNER` repository variable. With it
unset, every macOS job runs on `macos-latest` exactly as before.

## How it works

The `Pick macOS runner` job (`mac-runner` in `e2e.yml`) decides where these
jobs run:

- Python (unittest)
- Build backend bundle (macOS)
- T2 (real backend + mock adapter)
- T2 pipeline (transcribe + summarize)

It picks `[self-hosted, macOS, ARM64]` only when all of these hold, and
`macos-latest` otherwise:

1. `MAC_RUNNER` is exactly `self-hosted`.
2. The event is `push`, `schedule` or `workflow_dispatch` (all need write
   access), or a `pull_request` whose head branch lives in this repository.
   Fork PRs, and any event not on that list, stay on `macos-latest`.
3. If the optional `MAC_RUNNER_STATUS_TOKEN` secret is set, a runner with
   those three labels is online. See [Falling back](#falling-back-to-hosted-runners).

Each job's log says which runner it got and why.

On the self-hosted runner each job also isolates itself from earlier jobs and
from your own apps (`.github/runner/isolate-job.sh`):

| On a hosted VM | On the self-hosted runner | Why |
| --- | --- | --- |
| `actions/setup-python` 3.11 | Preinstalled `python3.11` in a throwaway venv under `$RUNNER_TEMP` | setup-python needs sudo on macOS, and its interpreter would keep every job's pip installs and MLX wheel swaps |
| System `TMPDIR` | `$RUNNER_TEMP/tmp` | The runner empties it around every job, so temp user-data dirs and Electron profiles never pile up |
| Ollama on 11434; stray servers killed with `pkill -f ollama` | Ollama on 11534 (`SELF_HOSTED_OLLAMA_PORT`); only this user's `ollama` listening on 11534 is ever killed | Your own Ollama keeps 11434 and is never touched |
| PyInstaller work-dir cache `pyinstaller-macOS-<hash>` | `pyinstaller-macOS-selfhosted-<hash>` | Its cached analysis points at a different interpreter path |

The port move is the `STENOAI_OLLAMA_PORT` test seam (`app/ollama-port.js`,
`src/ollama_manager.py`). When it is set, the app probes and pulls through
that port and exports `OLLAMA_HOST=127.0.0.1:<port>`, which the Python
`ollama` package and the bundled `ollama serve` follow, and the mock Ollama
in `e2e/fixtures/` binds it. When it is unset, the app behaves exactly as it
always has.

The pipeline job still transcribes with whisper (`STENOAI_E2E_ENGINE=whisper`),
so its results stay comparable with hosted runs, even though this Mac has a
Metal GPU.

## Security model

The repository is public, and a fork PR must never run on this Mac. Four
layers keep it off:

1. **Approval for outside contributors.** No fork PR workflow runs at all
   until you approve it.
2. **Routing.** `mac-runner` sends fork PRs to `macos-latest`. This alone is
   not a boundary: a `pull_request` run uses the PR's own copy of the
   workflow, so a fork could edit `runs-on`.
3. **The runner refuses them itself.** A job-started hook
   (`.github/runner/job-started.sh`), installed outside the repo where the
   runner user cannot change it, runs before every job and fails it unless the
   repository is this one and the event is `push`, `schedule`,
   `workflow_dispatch`, or a `pull_request` from a branch of this repository.
   A fork can't change it, because it isn't read from the checkout.
4. **A dedicated, non-admin macOS user.** Even a job that got through runs
   without access to your account, your keychain, your files, your Ollama or
   your Steno data, and cannot use sudo.

Still, never approve a fork PR run whose diff touches `.github/`.

## Prerequisites

- An Apple Silicon Mac on macOS 14 or later.
- Xcode (full Xcode, Swift 6 or later). The backend build compiles two Swift
  sidecars. Open it once and accept the license
  (`sudo xcodebuild -license accept`).
- Python 3.11 from the [python.org installer](https://www.python.org/downloads/macos/),
  which puts `python3.11` in `/usr/local/bin`. It's the same build the hosted
  runners use. Homebrew's `python@3.11` also works if `/opt/homebrew/bin` is
  on the runner's PATH.
- Roughly 40 GB free disk for the workspace, caches and the whisper model.

The jobs fetch their own Node.js, npm packages and Python packages.

## 1. Create a dedicated runner user

Run the runner under its own standard (non-admin) account, never your own.
Besides the isolation, the e2e suite checks that the real
`~/Library/Application Support/stenoai` is left byte-for-byte untouched. On
an account where Steno is installed and running, that check fails because
the app itself writes there.

In System Settings, go to Users & Groups and add a **Standard** user, for
example `ghrunner`. Or from your admin account:

```bash
sudo sysadminctl -addUser ghrunner -fullName "GitHub Actions runner" -password -
```

Then log in to `ghrunner` once in the GUI (fast user switching is fine). This
creates its login keychain and home folder.

**The runner user must stay logged in.** The e2e jobs launch a real Electron
window, which needs a window server session, and Electron's safeStorage needs
an unlocked login keychain. So the runner runs as a LaunchAgent inside
`ghrunner`'s GUI session, not as a LaunchDaemon. Switch to `ghrunner`, then
switch back to your own account without logging it out. After a reboot, log
in to `ghrunner` again, or jobs queue until you do (or fall back, see below).

## 2. Register the runner

In the repository, go to Settings, then Actions, then Runners, then **New
self-hosted runner**, and pick macOS / ARM64. The page shows the download
commands, the checksum and a registration token that is valid for one hour.
Run them as `ghrunner`, from a Terminal in its session:

```bash
mkdir -p ~/actions-runner && cd ~/actions-runner
# download and verify the tarball with the exact commands the page shows, then:
tar xzf ./actions-runner-osx-arm64-*.tar.gz
```

```bash
./config.sh --url https://github.com/<owner>/<repo> --token <TOKEN> --name steno-mac --work _work --unattended
```

A macOS Apple Silicon runner gets the labels `self-hosted`, `macOS` and
`ARM64` by default, which is what the workflow targets. Don't add others.

Register **one** runner on this Mac. Every self-hosted job uses the same
isolated Ollama port, so two jobs running at once on the same machine would
collide. With one runner they queue and run one at a time.

## 3. Install the job-started guard

From your admin account, copy the hook out of the repo to a place
`ghrunner` can read but not write:

```bash
sudo mkdir -p /usr/local/libexec/steno-runner
sudo cp .github/runner/job-started.sh /usr/local/libexec/steno-runner/job-started.sh
sudo chown -R root:wheel /usr/local/libexec/steno-runner
sudo chmod 755 /usr/local/libexec/steno-runner /usr/local/libexec/steno-runner/job-started.sh
```

Then, as `ghrunner`, add these two lines to `~/actions-runner/.env`:

```
ACTIONS_RUNNER_HOOK_JOB_STARTED=/usr/local/libexec/steno-runner/job-started.sh
STENO_RUNNER_REPO=<owner>/<repo>
```

When `job-started.sh` changes in the repo, copy it again the same way. Never
point the hook at a file inside `~/actions-runner/_work`, because that folder
holds checked-out code.

`config.sh` also saved the shell's PATH to `~/actions-runner/.path`. Check
that it includes `/usr/local/bin` (python.org Python) and, if you use
Homebrew, `/opt/homebrew/bin`. If you installed something after configuring,
run `./env.sh` in the runner folder to refresh it.

## 4. Run it as a service

As `ghrunner`:

```bash
cd ~/actions-runner
```

```bash
./svc.sh install
```

```bash
./svc.sh start
```

```bash
./svc.sh status
```

`svc.sh` installs a LaunchAgent in `~/Library/LaunchAgents`, so the runner
starts whenever `ghrunner` is logged in and restarts if it crashes. The
runner should now show as Idle under Settings, Actions, Runners.

Optional: on a laptop, stop it from sleeping on power (System Settings,
Battery, Options) so queued jobs don't wait for you to wake it.

## 5. Require approval for outside contributors

Go to Settings, then Actions, then General. Under **Approval for running fork
pull request workflows from contributors**, choose the strictest option,
which requires approval for all external contributors. Or from your account
with the GitHub CLI:

```bash
gh api -X PUT repos/<owner>/<repo>/actions/permissions/fork-pr-contributor-approval -f approval_policy=all_external_contributors
```

## 6. Switch it on

Go to Settings, then Secrets and variables, then Actions, then Variables, and
add a repository variable `MAC_RUNNER` with the value `self-hosted`. Or:

```bash
gh variable set MAC_RUNNER --body self-hosted
```

Then check it with a manual run (Actions, e2e, Run workflow, on any branch):

- **Pick macOS runner** logs `macOS jobs -> self-hosted (macOS, ARM64)`.
- In each macOS job, the **Set up job** step lists the runner name, and the
  job-started hook logs `Self-hosted runner guard: workflow_dispatch on
  <owner>/<repo> allowed`.
- Your own Ollama is still running on 11434 afterwards (`lsof -nP -iTCP:11434 -sTCP:LISTEN`).

The first run may raise macOS permission prompts (microphone, screen
recording, keychain) in the `ghrunner` session. Switch to it, approve them
once, and re-run.

## Falling back to hosted runners

Self-hosted jobs don't time out while waiting for a runner. If the Mac is
asleep, off, or `ghrunner` is logged out, they sit queued for up to 24 hours.
There are two ways to handle that.

**Automatic (recommended).** Create a fine-grained personal access token
limited to this repository, with the single permission **Administration:
Read-only**. That permission is what the runner list needs. Then save it as
an Actions secret:

```bash
gh secret set MAC_RUNNER_STATUS_TOKEN
```

`Pick macOS runner` then checks for an online `self-hosted, macOS, ARM64`
runner first and uses `macos-latest` when there is none, or when the check
fails. The release gate and the nightly pass this secret through, and
nothing else in the suite reads it. It only catches a runner that is already
offline: a Mac that goes to sleep in the middle of a job still strands that
job. Set an expiry on the token and renew it, because once it expires the
check fails and every run falls back to hosted.

**Manual.** Turn self-hosted off:

```bash
gh variable delete MAC_RUNNER
```

Then cancel the stuck run and use **Re-run all jobs**, not "Re-run failed
jobs". A partial re-run reuses the earlier `Pick macOS runner` result and
would target the self-hosted runner again. To go back, set the variable again.

To remove the runner entirely, as `ghrunner` (the removal token is shown
under Settings, Actions, Runners, then the runner, then Remove):

```bash
cd ~/actions-runner
```

```bash
./svc.sh stop
```

```bash
./svc.sh uninstall
```

```bash
./config.sh remove --token <REMOVAL_TOKEN>
```

## Maintenance

- **Disk.** `~/actions-runner/_work` holds the checkout and build output.
  Caches live in `ghrunner`'s home: pip and npm under `~/Library/Caches`, and
  the whisper model (about 1.6 GB) under
  `~/Library/Application Support/pywhispercpp`. Deleting any of them is safe:
  they are fetched or rebuilt on the next run.
- **Updates.** The runner updates itself. The backend bundle is rebuilt on
  every run, so a macOS, Xcode or Python update takes effect on the next run.
- **Leftover processes.** At the end of each job the runner kills the
  processes that job started, including Electron and a bundled
  `ollama serve`.
