# Set up the Coordinator sidebar

You are a coding agent helping someone set up the Coordinator sidebar for
Herdr on their computer. Work through the steps below in order. Before each install, tell
them in one line what you will install and why, and wait for their yes. Skip
anything already installed: check first, and say what you found.

Never use `sudo`, never edit shell startup files yourself, and never type a
password, token or sign-in for them. When a step needs them, give them the
exact command or click, and wait until they say it is done.

## What gets installed

| Tool | What it does | Needed |
|---|---|---|
| herdr-core (`hc`) | Runs each agent session in a terminal that stays alive | yes |
| Herdr app | Shows every session, with child agents nested under the agent that started them | yes |
| Inbox plugin | One pane for every question, task and finding across sessions | recommended |
| Vignette | Screenshot tool that sends drawings to and from agent sessions; macOS 14 or later | optional |
| Coordinator layout | The sidebar from this repo: pinned agents first, child agents nested, inbox counts and colored agent tiles | yes |

## 1. Check the basics

Run `uname -sm`, `git --version`, `curl --version`, `tar --version` and
`claude --version`. Report what is missing.

- Herdr runs on macOS (Apple silicon) and on Linux (x86_64 and arm64), which
  this setup covers. On Linux it needs a desktop session. On an Intel Mac,
  on Windows, or on a Linux machine reached only over SSH, stop and say so.
  The layout has been tested on macOS only.

## 2. Herdr and herdr-core

Skip when `hc --version` works and Herdr.app is in `~/Applications` or
`/Applications` (on Linux, when `herdr-app` runs). Otherwise download
Herdr's installer, read it, and tell them in two lines what it does before
running it:

```sh
curl -fsSL https://releases.herdr.dev/app/install.sh -o /tmp/herdr-install.sh
cat /tmp/herdr-install.sh
sh /tmp/herdr-install.sh
```

It installs the app, into `~/Applications` on macOS, and herdr-core with
its `hc` command into `~/.local/bin` when no herdr-core is installed. It
needs no `sudo`. If `~/.local/bin/hc --version` works but `hc --version`
does not, `~/.local/bin` is not on their PATH. Ask them to add this line to
their shell's startup file, such as `~/.zshrc`:

```sh
export PATH="$HOME/.local/bin:$PATH"
```

Until they open a new terminal, this session cannot run `hc` by name, so
use `~/.local/bin/hc` for the checks below.

Then ask them to open Herdr once. If herdr-core did not install, Herdr
offers to install it when it opens.

## 3. The Inbox plugin

Skip when `claude plugin list` shows `inbox`. Otherwise:

```sh
claude plugin marketplace add petekp/inbox
claude plugin install inbox@inbox
```

It takes effect in new Claude Code sessions, and in open ones after
`/reload-plugins`. Inside the Herdr app, the first `/inbox` offers to
install its Herdr panel: tell them to press Install.

## 4. Vignette (optional, macOS only)

Ask whether they want it. If they do:

```sh
url=$(curl -fsSL https://api.github.com/repos/petekp/vignette/releases/latest \
  | python3 -c 'import json,sys; print(next(a["browser_download_url"] for a in json.load(sys.stdin)["assets"] if a["name"].endswith(".dmg")))')
curl -fL "$url" -o /tmp/Vignette.dmg
hdiutil attach -nobrowse -quiet /tmp/Vignette.dmg -mountpoint /tmp/vignette-dmg
cp -R /tmp/vignette-dmg/Vignette.app /Applications/ || { mkdir -p ~/Applications && cp -R /tmp/vignette-dmg/Vignette.app ~/Applications/; }
hdiutil detach -quiet /tmp/vignette-dmg
```

If a command fails after the attach, still run the detach.

Then ask them to open Vignette. Its first launch asks for a screenshot
shortcut, folder access and Accessibility permission, and offers to add its
Claude Code plugin. Those choices are theirs.

## 5. The Coordinator layout

It is a Herdr layout from this repo. Its sidebar lists pinned agents first,
in the order they drag them, with each agent's children under it. The tab
bar hides while a pinned agent's tab shows. Each agent gets a colored tile,
and the inbox's counts follow its name. Their own layout stays, and they can
switch back.

Clone this repo first, unless it is already on their computer:
`git clone https://github.com/salumguilherme/coordinator-herdr.git ~/src/coordinator-herdr`.

1. Read `~/src/coordinator-herdr/herdr/RECIPE.md` and every file in
   `~/src/coordinator-herdr/herdr/`. Tell them in a few lines what the mods run
   and read. They run `git` in each space's folder, `hc machine ls` every
   15 seconds, and `hc label` to store each agent's color. They watch each
   local repo's git folder, and load icons from Herdr's own
   `workspace-chrome` mod. The top row fetches one small file from this
   repo on GitHub once a day, to say when a newer version of the layout
   exists. Ask whether to keep that check. On a no, set
   `CHECK_FOR_UPDATES` to `false` in the copied top-row mod's `main.js`,
   `mods/coordinator-topbar/main.js` unless the install renamed it.
2. Add it the way the section "Layouts and mods other people made" in
   `~/.config/herdr-app/AGENTS.md` describes. Copy
   `herdr/layouts/coordinator.json` and its settings picture
   `herdr/layouts/coordinator.png` into `~/.config/herdr-app/layouts/`.
   Copy each folder in `herdr/mods/` into `~/.config/herdr-app/mods/`.
   Never overwrite. When a name is taken, rename the new one in every place
   the recipe's "Watch out" section lists.
3. `herdr/keys.json` binds Cmd-K to the agent jumper while this layout
   shows. Before merging it into their `~/.config/herdr-app/keys.json`, tell
   them three things and ask. An edited keys file counts as theirs, so
   Herdr's new default shortcuts stop arriving. The binding overrides any
   Cmd-K they bound in `global`. A Cmd-K in their `terminal` section still
   wins.
4. The session usage in the status bar needs a SessionStart hook in `~/.claude/settings.json`
   (for Claude Code) and/or `~/.gemini/config/hooks.json` (for Antigravity)
   (see "Session usage" in the README). Tell them which settings file it edits,
   and ask before adding it.
5. Run `herdr-app check` on each mod you copied.
6. Switching changes their window, so ask first. Then run
   `herdr-app do layout.switch --name coordinator`.
7. If they declined the Inbox plugin in section 3, say that the sidebar's
   counts stay empty without it, and offer it once more.

The files are copies, so `git pull` does not update them. When the top row
says a newer version exists, follow "Updating" in `herdr/RECIPE.md`. It
keeps the files they edited.

## 6. Check it all

Run `hc --version` and `claude plugin list`. `herdr-app status` should show
no mod errors. Report each result in one line.

## 7. Hand over

Tell them how the nesting works, in these words or close to them:

1. An agent started with `hc run` from inside another agent's terminal
   shows under it in the sidebar. Subagents from Claude Code's built-in
   Agent tool do not.
2. Right-click an agent and choose Pin to the top to keep it at the top.
3. To make Claude Code sessions start their subagents with `hc run` inside
   Herdr, add a rule to `~/.claude/CLAUDE.md`. Offer to write it, and point
   them to "How the nesting works" in this repo's README.md.

Finish by listing what you installed, what you skipped and why, and any step
still waiting on them.
