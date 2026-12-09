<div align="center">
  <img src="website/public/dragonfly-logo-512.png" alt="StenographAI Logo" width="120" height="120">

  # StenographAI

  *Your private stenographer*
</div>

<p align="center">
  <a href="https://github.com/Zaklamp02/StenoAI/releases"><img src="https://img.shields.io/github/v/release/Zaklamp02/StenoAI?include_prereleases&style=for-the-badge" alt="Release"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-blue?style=for-the-badge" alt="License"></a>
  <img src="https://img.shields.io/badge/macOS-Apple%20Silicon-000000?style=for-the-badge&logo=apple&logoColor=white" alt="macOS, Apple Silicon">
</p>

<p align="center">StenographAI is a privacy-first AI notepad for confidential conversations. Record, transcribe, summarize and query your meetings with local AI models; optional cloud providers receive only the audio or text you choose to send them. Usage analytics is off by default.</p>

> **Try the test release:** download `StenoAI-test-2026-11-06b-arm64.dmg` from [Releases](https://github.com/Zaklamp02/StenoAI/releases/tag/test-2026-11-06b) and follow [the install steps](custom/COLLEAGUE_QUICKSTART.md#download-the-app). Apple Silicon, macOS 14.4 or later.

<div align="center">
  <picture>
    <source srcset="website/public/demo.gif" type="image/gif">
    <img src="website/public/readme.png" alt="StenographAI" width="800">
  </picture>
</div>

## About this project

StenographAI is an independent project maintained at [Zaklamp02/StenoAI](https://github.com/Zaklamp02/StenoAI). It started from the v0.8.0 release of [StenoAI](https://github.com/stenolabs/stenoai) by Steno Labs and has since been developed separately; it is not intended to merge back. What has changed since that starting point is listed in [custom/README.md](custom/README.md).

**Credit.** The original application, and most of the code here, is the work of the StenoAI authors and contributors. It is used under their [MIT license](LICENSE), which this project keeps. StenographAI is not affiliated with or endorsed by Steno Labs, so please report problems with this app on [this repository's issues](https://github.com/Zaklamp02/StenoAI/issues) rather than to them.

## 📢 What's New

Recent changes from this project and its StenoAI v0.8.0 starting point. See [custom/README.md](custom/README.md) for a fuller list.

- **2026-12-09** 🗣️ Names from the call app — On a Mac, Steno can read who Zoom, Teams, Meet or Webex shows talking, so the other side's speakers get their names in the transcript.
- **2026-12-09** 💾 Backup and restore — Save your notes, transcripts, folders, chats, word list and templates to one file, and bring them back on any computer.
- **2026-12-09** 🤖 Notes in your AI apps — Claude Desktop, Claude Code and other MCP apps can search and read your notes locally, with changes off unless you allow them.
- **2026-12-09** 🎧 Cleaner calls on speakers — Echo cancellation removes the other side's voice from your microphone before transcription, so it no longer shows up as your words.

## Features

- **Privacy-first**: local AI processes your recordings, transcripts, and summaries on your device. External AI providers are optional.
- **Live speaker labels** — Real-time on-screen text as you speak via Parakeet TDT v3 on Apple Silicon (MLX). Granola-style chat-bubble view with `[You]` vs `[Others]` attribution live during the recording.
- **Individual speakers** — Once the recording stops, StenographAI separates the voices sharing each channel, so the saved transcript reads `Speaker 2` / `Speaker 3` rather than one merged `[Others]`. Name a speaker once and StenographAI can suggest them in later meetings — that part is off by default, and the voice profiles never leave your computer.
- **Auto start/stop meetings** — StenographAI notices when a meeting starts and offers to take notes, then offers to summarise when it ends. Granola-style frictionless capture.
- **System audio capture** — Record both sides of virtual meetings. Native Core Audio Tap on macOS 14.4+, Windows loopback capture, and PipeWire capture on Linux, with selectable microphone input.
- **Recording that coexists** — A compact transcription pill docks beside the app instead of taking over; Stop lands you on the note instantly and you can resume recording into an existing note (it appends and re-generates on demand).
- **Global record shortcut** — Start or stop recording from anywhere with `⌘⇧R` (`Ctrl+Shift+R` on Windows). Toggle it off in Settings if it clashes with another app. On macOS, power users can additionally bind any key of their own via the `stenoai://record/start` / `record/stop` deep links (Shortcuts app).
- **In-app note-taking** — Jot notes while you record, or keep a dedicated **My notes** tab that stays editable alongside the AI summary; your notes are folded straight into the summary.
- **Ask your meetings** — Ask general questions anytime, including while recording. Attach This meeting, All notes, a folder, or Shared notes as optional context, or choose No meeting context. Conversations stay with the note when recording stops.
- **Charts in chat** — Ask for a bar or line chart based on numbers in your notes, and open its data table to inspect the values.
- **Agent setup** — The Agents sidebar offers Steno skill install prompts for Claude Code and Codex, with a [setup guide](docs/features/agents.mdx).
- **Meeting packages (macOS)** — Import and export `.stenomeeting` packages containing notes and transcripts. Include audio only when you choose; supported recordings are compressed for export while originals stay unchanged.
- **Multi-language (25 live, 99 total)** — Parakeet covers 25 European languages with live transcription; Whisper handles 99 languages including Chinese, Japanese, Arabic, and Hindi post-stop.
- **Markdown ownership** — Summaries and transcripts save as clean Markdown you can edit, search, or sync to whatever knowledge base you live in.
- **Report templates** — Define custom report styles and generate them per meeting; a note can hold multiple reports (the structured summary plus template-driven ones), switchable in the detail view.
- **Transcript export** — Copy the full transcript or save it as Markdown (with metadata, notes, and speaker labels) to drop into any external tool.
- **Bring your own cloud model** — Optional OpenAI, Anthropic, AWS Bedrock (Claude — including application inference profile ARNs for governed AWS environments), or custom API endpoint for users who prefer a hosted LLM.
- **Optional cloud transcription** — Choose an OpenAI-compatible transcription endpoint in Settings → AI. Enabling it requires confirmation because recording audio is sent to that provider.
- **Organisation AI** — On managed deployments, sign in to your org's StenographAI adapter and AI routes through it automatically — no local API key, no per-user setup.

## Coming from Granola?

If you already use Claude Code / Cowork with a connected Granola MCP, the
[`granola-to-steno`](skills/granola-to-steno/README.md) skill syncs your Granola
meeting notes (titles, dates, participants, summaries, and transcripts) into
StenographAI's file-based store. It is idempotent and re-runnable, so you can backfill
your history once and keep it in sync on a schedule. This is an agent skill you
drop into your skills folder and invoke conversationally ("sync Granola to
StenographAI"), not an in-app feature. See
[`skills/granola-to-steno/README.md`](skills/granola-to-steno/README.md) for
setup and limitations.

## Use your notes from an agent (`/steno`)

The [`steno`](skills/steno/README.md) skill makes an AI agent aware of your local
StenographAI notes. Run `/steno` (or just mention your meetings) and it pulls in the
relevant notes and acts on them — answer a question across meetings, recap your
week, extract action items, or use the meetings as source material to draft a
spec, PRD, or follow-up. It can also **guide you through setting up a cloud model**
(`/steno setup`) — OpenAI, Anthropic, AWS Bedrock, or a custom endpoint.

It's read-only over your notes (never modifies them), needs only Python 3.8+ (no
dependencies), and is a drop-in agent skill — copy `skills/steno/` into your
skills folder. See [`skills/steno/README.md`](skills/steno/README.md).

## macOS Shortcuts (Optional)

<details>
<summary>Expand setup and calendar automation guide</summary>

StenographAI supports Apple Shortcuts via deep links using the `stenoai://` URL scheme.

- Start recording: `stenoai://record/start?name=Daily%20Standup`
- Stop recording: `stenoai://record/stop`

### How to set it up

1. Open the **Shortcuts** app on macOS.
2. Create a new shortcut (for example: "Start StenographAI Recording").
3. Add the **Open URLs** action.
4. Use one of the URLs above.
5. (Optional) Add a keyboard shortcut from the shortcut settings.

### Calendar event naming (optional)

If you want calendar-based names, resolve the event title in your Shortcut workflow and pass it as the `name` query value in the start URL.

Example:

`stenoai://record/start?name=Weekly%20Product%20Sync`

### Calendar event start automation (via Rules bridge)

macOS Shortcuts **cannot natively trigger** exactly at Calendar event start.  
To run this automatically on event timing, a third-party automation app is required.

This addon uses:

- **Apple Shortcuts**: builds the `stenoai://record/start?...` action.
- **Rules – Calendar Automation**: watches Calendar events and triggers the shortcut.

#### Architecture overview

1. Rules App monitors upcoming Calendar events.
2. Rules checks the event note/body for a marker keyword (for example `stenoai`).
3. If matched, Rules runs a Shortcut.
4. The Shortcut gets the next event title and opens:
   - `stenoai://record/start?name={calendar_event_title}`
5. StenographAI receives the URL and starts recording with that name.

#### Step-by-step setup

1. Install **Rules – Calendar Automation** on macOS.
2. Create a Shortcut in Apple Shortcuts (example name: `StenographAI Start From Calendar Event`).
3. In that Shortcut, add actions in this order:
   - `Find Calendar Events` (limit to `1`, sorted by start date ascending, upcoming only)
   - Extract the event title from the found event
   - `URL Encode` the title
   - `Open URLs` with:
     - `stenoai://record/start?name=<encoded title>`
4. Open Rules and create a calendar-trigger rule:
   - Source: your target calendar(s)
   - Trigger window: event start (or preferred offset)
   - Condition: event note contains `stenoai`
   - Action: run Shortcut `StenographAI Start From Calendar`
5. In your Calendar event notes, add the word `stenoai` for meetings that should auto-start recording.
6. Test with a near-future event:
   - create event with `stenoai` in notes,
   - wait for trigger,
   - confirm StenographAI starts and uses the event title as session name.

#### Notes

- Without Rules (or another automation bridge), this cannot be fully event-driven from Calendar start time.
- Keep using regular manual shortcuts (`Open URLs`) for non-automated scenarios.

Have questions or suggestions? [Open an issue](https://github.com/Zaklamp02/StenoAI/issues).
</details>

## Models & Performance

**Transcription Models:**
- `Parakeet TDT v3` (572 MB): Highest quality, supports live transcription, 25 European languages (English, Spanish, French, German, Italian, Portuguese, Dutch, Russian, Polish, Czech, and 15 others). Apple Silicon only via MLX. **(default on fresh installs)**
- `Whisper Large V3 Turbo` (1.6 GB): Best-accuracy Whisper engine for the languages Parakeet can't speak (Chinese, Japanese, Korean, Arabic, Hindi, and 94 others). Post-stop only.

**Summarization Models** (Ollama):
- `gemma4:e2b-it-qat` (4.3GB): Lightest Gemma 4, quantization-aware, with a real 128K context **(default)**
- `gemma4:e4b-it-qat` (6.1GB): Quantization-aware E4B — higher quality than E2B at a modest footprint
- `qwen3.5:9b` (6.6GB): Excellent at structured output and action items
- `gemma4:12b-it-qat` (7.2GB): Gemma 4 (quantization-aware) with a 256K context — best for long meetings
- `gpt-oss:20b` (14GB): OpenAI open-weight model with reasoning capabilities

## Future Roadmap

### Enhanced Features
- Windows and Linux: GA hardening (alpha already ships; see the [open issues](https://github.com/Zaklamp02/StenoAI/issues?q=is%3Aissue+is%3Aopen+label%3Awindows%2Clinux))
- The full backlog lives in [GitHub Issues](https://github.com/Zaklamp02/StenoAI/issues), labelled by area

## Installation

StenographAI is built for **Apple Silicon Macs on macOS 14.4 or later**. Download the newest DMG from [Releases](https://github.com/Zaklamp02/StenoAI/releases) (test releases are marked as pre-releases); [the colleague quickstart](custom/COLLEAGUE_QUICKSTART.md#download-the-app) walks through it.

### Installing on macOS

1. **Download and open the DMG file**
2. **Drag the app to Applications**
3. **When you first launch the app**, macOS may show a security warning
4. **To fix this warning:**
   - Go to **System Settings > Privacy & Security** and click **"Open Anyway"**

   **Alternatively:**
   - Right-click StenoAI in Applications and select **"Open"**
   - Or run in Terminal: `xattr -cr /Applications/StenoAI.app`
5. **The app will work normally on subsequent launches**

The app updates by installing a newer release, not automatically. You can also build it locally (see below) if you don't want to install a DMG.

### Windows and Linux

The Apple Silicon macOS app is the supported build. Releases from 2026.12.2 on also include a Windows installer (10/11, x64) and a Linux AppImage, built by CI. These are **alpha** builds. CI builds and tests them, but nobody has tried them by hand yet, and they are unsigned, so Windows SmartScreen will warn.

The Windows and Linux builds are **not optimized at all and have a very large file size**. The Linux AppImage is about 1.9 GB because it bundles every GPU backend of Ollama. A Linux `.deb` is not attached to releases for now, since it is over GitHub's 2 GB file limit. Neither platform has a maintainer yet; contributions are welcome. Open work is tracked as issues: [shrink the Linux packages](https://github.com/Zaklamp02/StenoAI/issues/42), [test the builds by hand](https://github.com/Zaklamp02/StenoAI/issues/43) and [find a maintainer](https://github.com/Zaklamp02/StenoAI/issues/44). Please report problems on the issue tracker.

Issues and feedback are welcome on [the issue tracker](https://github.com/Zaklamp02/StenoAI/issues).

## Local Development/Use Locally

Either download the test release DMG or build from source; both are in [the colleague quickstart](custom/COLLEAGUE_QUICKSTART.md).
It contains the supported runtimes, verified native-helper setup, local signing,
permissions, model choices and testing commands.

```sh
custom/setup-signing.sh  # once per Mac; creates a local signing identity
custom/bootstrap.sh     # Node 24 + Python 3.11 + Xcode Command Line Tools
custom/install.sh       # separate installation step
```

## Project Structure

```
stenoai/
├── app/                  # Electron desktop app
├── src/                  # Python backend
├── website/              # Marketing site
├── recordings/           # Audio files
├── transcripts/          # Text output
└── output/              # Summaries
```

## Troubleshooting

### Debug Logs

**Setup wizard debug console:** during first-time setup, expand the debug console panel to see real-time logs of model downloads and service startup.

**Terminal logging (recommended for runtime issues):** launch the app from a terminal to stream all logs (Python subprocess output, Whisper transcription, Ollama API traffic, error stack traces):
```bash
/Applications/StenoAI.app/Contents/MacOS/StenoAI
```

**System Console:**
```bash
# View recent StenographAI-related logs
log show --last 10m --predicate 'process CONTAINS "StenoAI" OR eventMessage CONTAINS "ollama"' --info

# Monitor live logs
log stream --predicate 'eventMessage CONTAINS "ollama" OR process CONTAINS "StenoAI"' --level info
```

### Common Issues

- **Update didn't install**: Auto-updates are applied on next quit. Quit via the **StenoAI → Quit** menu (not just closing the window), then reopen.
- **No system audio / no `[Others]` speaker labels**: On macOS, allow StenoAI to record system audio in **System Settings → Privacy & Security → Screen & System Audio Recording**. Screen Recording access is not required.
- **`stenoai://` deep link doesn't start recording**: Make sure StenographAI has launched at least once after install so the URL scheme is registered. If it still fails, check the terminal log for `Protocol handler registration` output.
- **Recording stops early**: Check microphone permission, System Audio Recording permission (if recording system audio), and available disk space.
- **"Processing failed"**: Usually an Ollama service or model issue — check the terminal logs.
- **Empty transcripts**: Whisper couldn't detect speech — verify audio input levels.
- **Slow processing**: Normal for longer recordings; Ollama is CPU-intensive. If summaries are unusually slow, switch to a lighter model in Settings → AI (Gemma 4 E2B is the lightest/fastest).

### Logs Location
- **User Data**: `~/Library/Application Support/stenoai/`
- **Recordings**: `~/Library/Application Support/stenoai/recordings/`
- **Transcripts**: `~/Library/Application Support/stenoai/transcripts/`
- **Summaries**: `~/Library/Application Support/stenoai/output/`

## License

Licensed under the [MIT License](LICENSE). Based on [StenoAI](https://github.com/stenolabs/stenoai) by Steno Labs; the original copyright notice is kept in the license file.
