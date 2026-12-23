# Coordinator sidebar for Herdr

![The Coordinator layout](herdr/preview.png)

A [Herdr](https://herdr.dev) layout whose sidebar shows each agent with
the agents it started nested under it. Pin the agents you talk to and they
stay at the top, in the order you drag them. Counts beside a name show how
many questions wait on you, so you answer in one place and never chase a
child agent. Cmd-K jumps to any agent by name.

## How the nesting works

The sidebar reads herdr-core's own `parent` field on each terminal. Any
terminal started with `hc run` from inside another terminal has that
terminal as its parent, so it shows under it. Nothing else is needed: no
skill, no labels.

An agent running in Herdr starts a child like this:

```sh
hc run --bg --name checkout-form --outlive-parent -- claude --model sonnet "<brief>"
```

- `--outlive-parent` keeps the child running if the parent's session ends.
- Leave out `--no-notify`: herdr-core then types a note into the parent
  when the child finishes or blocks, which wakes the parent.
- Subagents from Claude Code's built-in Agent tool run inside the parent's
  process and have no terminal, so they never show in the sidebar. Only
  children started with `hc run` do.

Use `launch-child.sh` for a child that goes in another space, or for a launch
that must have a parent:

```sh
~/.config/herdr-app/mods/coordinator-agents/launch-child.sh --space <space id> --bg --name checkout-form -- claude --model sonnet "<brief>"
```

It uses the terminal in `HC_TERMINAL_ID` as the parent, and a child for another
space outlives that parent. A parent with no space label counts as being in
another space, so its child outlives it. `--space` is for agents: a plain
terminal is listed by its directory and moves to the space that owns it when it
loses focus. The script does not check that the space id exists. To find a space
id, read the `herdr.space` label in `hc get <terminal>`.

To make every Claude Code session do this inside Herdr, add a rule to
`~/.claude/CLAUDE.md` that applies when `$HC_TERMINAL_ID` is set. Each
child is a full Claude Code session, so it loads your whole fixed context
at its start, which costs more than a built-in subagent.

## What the sidebar shows

| In the sidebar | Where it comes from |
|---|---|
| Child rows under a parent | the terminal's `parent`, set by `hc run` |
| The Pinned group | the `herdr.pinned` label, set by right-clicking an agent and choosing Pin to the top |
| Counts after a name | the `inbox.*` labels from the [inbox plugin](https://github.com/petekp/inbox) |
| "Needs you" and the dots | the status herdr-core reports, plus the inbox labels |

The layout works without the inbox plugin, but the counts stay empty.

## Session usage

Claude Code's `/usage` counts only its own session, and a child started
with `hc run` is a separate session. The bottom status bar adds them up for the agent on screen, after the
agent count: its own usage, its subagents' and the total, as an estimated
USD figure at API list prices. Click it for one row per session.

The same figures in a terminal:

```sh
python3 ~/.config/herdr-app/mods/coordinator-usage/usage.py   # inside Herdr
python3 ~/.config/herdr-app/mods/coordinator-usage/usage.py --terminal t16
```

It needs a SessionStart hook in `~/.claude/settings.json` (for Claude Code) and/or
`~/.gemini/config/hooks.json` (for Antigravity), which records which session started
which, so a child stays counted after `hc rm`:

```json
"SessionStart": [{ "hooks": [{ "type": "command", "command": "python3 ~/.config/herdr-app/mods/coordinator-usage/usage.py hook" }] }]
```

For Antigravity (`~/.gemini/config/hooks.json`), `SessionStart` is a flat list under a hook name:

```json
{
  "coordinator-usage": {
    "SessionStart": [{ "type": "command", "command": "python3 ~/.config/herdr-app/mods/coordinator-usage/usage.py hook" }]
  }
}
```

## Install

Paste this into an agent running inside the Herdr app:

```
Set up the Coordinator sidebar by following https://raw.githubusercontent.com/salumguilherme/coordinator-herdr/main/SETUP.md
```

The agent reads [herdr/RECIPE.md](herdr/RECIPE.md) and the layout's files,
tells you what the mods run, and asks before it changes your keys or your
window. It also offers the inbox plugin.

Once a day the sidebar's top row checks for a newer version of the layout
and shows a dot when one exists. The agent asks at install whether to keep
the check.

## Requirements

| Tool | Why |
|---|---|
| [herdr-core](https://herdr.dev) (`hc`) | runs every agent in a terminal that outlives the app |
| [Herdr app](https://herdr.dev) (`herdr-app`) | shows the sidebar |
| [Claude Code](https://claude.com/claude-code) | optional, for the inbox plugin's counts |

## License

MIT
