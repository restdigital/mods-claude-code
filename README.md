<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/logo-dark.svg">
    <source media="(prefers-color-scheme: light)" srcset="assets/logo-light.svg">
    <img src="assets/logo-dark.svg" width="240" alt="Mods Claude Code">
  </picture>
</p>

<p align="center">
  <img alt="MIT license" src="https://img.shields.io/badge/license-MIT-ffffff?style=flat-square&labelColor=151515">
  <img alt="Claude Code 4 mods" src="https://img.shields.io/badge/Claude%20Code-4%20mods-ffffff?style=flat-square&labelColor=151515">
</p>

# Mods Claude Code — Jauge+, Cap, Fil, Plume

> Four small personal mods for the Claude Code desktop app: context gauge and session handoff, clickable next steps, task progress bars, and a prompt-polishing button.

A mod changes the interface or behavior of Claude Code. Each of these four mods is an independent plugin: install only the ones you want.

## ✦ Inspiration

These mods are inspired by the work of Tony Lotis.

## ✦ The mods

| Mod | What it does |
|---|---|
| **Jauge+** `0.13.8` | Context gauge above the input box, weekly usage budget, and **handoff**: when context fills up, Claude writes a handoff in `STATE.md` and `DECISIONS.md`, has it cold-reviewed, then clears the chat and resumes on its own without waiting for your confirmation. Handoff also triggers when Claude writes "Relais prêt" at the end of a handoff. Nothing is cleared if the review fails. The gauge updates every 5 s, even during a long reply, and marks your handoff threshold. Works at the root of a multi-project folder too by tracking the `STATE.md` written in the sub-project. |
| **Cap** `0.9.0` | Off by default (`/cap question on` to enable). When enabled: if a reply ends work with no planned next step, proposes 3 clickable next steps. Nothing is sent without your click. Stays silent if a next step is already announced, a subagent is running, a task list is open, or Claude asks a question. |
| **Fil** `0.24.1` | One progress bar per conversation (task list, active reply, subagents), shared across all your conversations. Advances continuously with elapsed time in a colored pill and an estimated remaining time. When Claude pauses waiting for your reply, the bar pauses (amber, frozen timer), and any question rings even after the task list finishes. Plays a beep on finish and a double chime on pause (CC0 Freesound audio, works on Windows too). Can also track scheduled Windows Task Scheduler routines listed in `~/.claude/fil-routines.json` (`[{ "nom": "My routine", "dossier": "<logs folder>" }]`). `/fil vider` clears finished bars, `/fil son` tests the sound. |
| **Plume** `0.5.0` | A button that rewrites your voice dictation (typos, flow, structure) using Sonnet without inventing anything. Code, links and paths are protected; if the reply is cut off, your original text stays intact. |

## ✦ Preview

The mods in action inside the Claude Code desktop app: one progress bar per conversation (Fil), the context gauge with its handoff threshold (Jauge+), and the handoff / prompt-polish buttons (Jauge+ and Plume).

<p align="center">
  <img src="assets/apercu-en-cours.png" alt="Preview: active tasks and subagents, context gauge, handoff and prompt-polish buttons" width="100%">
</p>

Once work finishes, the bars turn green. A subagent that hands back to its parent is marked as escalated in amber.

<p align="center">
  <img src="assets/apercu-termine.png" alt="Preview: completed tasks in green, escalated subagent in amber" width="100%">
</p>

## ✦ Requirements

- **Claude Code desktop app**, installed and signed in. These mods target its desktop UI and do not run in standalone CLI mode.
- **Windows**: developed and tested on Windows. Fil audio uses PowerShell and `C:\Windows\Media` sounds; behavior on macOS or Linux is **unknown** (untested).
- **A project folder with a `STATE.md`** at its root, only if you use Jauge+ handoff. The other three mods do not need it.

Nothing else to install: no Node setup, no API key, no extra account.

## ✦ Step-by-step install

1. Open the Claude Code desktop app in any folder.
2. Add this repository as a plugin marketplace:

```
/plugin marketplace add restdigital/mods-claude-code
```

3. Install the mods you want. They are independent:

```
/plugin install jauge-plus@mods-perso
/plugin install cap@mods-perso
/plugin install fil@mods-perso
/plugin install plume@mods-perso
```

4. Open a **new conversation** (mods do not load into an already-open conversation).
5. Check: the context gauge appears above the input box (Jauge+), along with the handoff and prompt-polish buttons.

To disable a mod: `claude plugin disable <mod>@mods-perso`.

**On another PC:** repeat these five steps. The mods store no personal data or settings; preferences (`/jauge seuil`, etc.) are set per machine.

## ✦ Using the mods

| Mod | Commands & usage |
|---|---|
| **Jauge+** | `/jauge relais` triggers handoff now (or click the handoff button). `/jauge seuil 55` sets threshold (default 60%). `/jauge auto off` switches auto-handoff to a reminder, `/jauge auto on` re-enables it. `/jauge masquer` / `/jauge afficher` hide or show the gauge without stopping tracking. `/jauge aide` lists commands. |
| **Cap** | `/cap question on` enables the 3 clickable next-step chips; `/cap question off` disables them (default). |
| **Fil** | Automatic: one bar per conversation. Tracks scheduled routines listed in `~/.claude/fil-routines.json`. `/fil vider` clears finished bars, `/fil son` tests audio. |
| **Plume** | Write or dictate your prompt, then click the polish button. The rewritten text replaces the input box so you can review before sending. |

## ✦ Setting up a project for Jauge+ handoff

Handoff clears the conversation when context fills up, then resumes with a fresh Claude. To preserve everything, Claude writes two files at your project root:

- **`STATE.md`**: exact project state. You only need to create an empty file; Claude rewrites it at handoff.
- **`DECISIONS.md`**: one line per decision, `YYYY-MM-DD — decision — why`. Created automatically if missing.

Create an empty `STATE.md` at your project root:

```
echo. > STATE.md
```

Sample files are in [`exemples/STATE.exemple.md`](exemples/STATE.exemple.md) and [`exemples/DECISIONS.exemple.md`](exemples/DECISIONS.exemple.md). Real `STATE.md` and `DECISIONS.md` files are gitignored so they stay local. Never store keys or passwords in them.

## ✦ Troubleshooting

- **Nothing shows up**: open a new conversation after installing and make sure you are in the desktop app.
- **Handoff does not trigger**: `STATE.md` is missing at the root of the workspace folder.
- **No sound with Fil**: run `/fil son` to test; non-Windows behavior is untested.
- **One mod gets in the way**: disable it with `claude plugin disable <mod>@mods-perso`; the others keep working.

## ✦ Data & privacy

- No extra network calls, no keys, no `.env` reading.
- **Jauge+** reads/writes `STATE.md` and `DECISIONS.md` in your workspace and keeps backups in `.passations/`.
- **Cap** asks Haiku whether the last reply ended without a next step and reads the next-action line of `STATE.md` if present.
- **Fil** writes one small session file per conversation in `~/.claude/fil-sessions` to share progress bars.
- **Plume** sends the input box text to Sonnet only when you click the button.

## ✦ Known limits

- Built for the Claude Code desktop app; untested elsewhere.
