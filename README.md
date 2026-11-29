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
