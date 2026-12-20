#!/usr/bin/env python3
"""Token usage for a Claude Code or Antigravity session and the subagents it started with `hc run`.

Claude Code's /usage counts only its own session, and a child started with `hc run` is a
separate session, so this adds them up from the transcripts instead.

  usage.py hook                  SessionStart hook: records which session runs in which
                                 Herdr terminal, and the session of the terminal that started it.
  usage.py [--terminal tX] [--session ID] [--json]
                                 The tree under that terminal's current session (default:
                                 $HC_TERMINAL_ID): the parent, its children, their children,
                                 and the totals. USD is an estimate at API list prices.

The record lives in ~/.local/state/coordinator-usage/sessions.jsonl, so a child stays in its
parent's tree after `hc rm` removes its terminal.
"""

import glob
import json
import os
import subprocess
import sys
import time

STATE_DIR = os.path.join(os.path.expanduser("~"), ".local", "state", "coordinator-usage")
LEDGER = os.path.join(STATE_DIR, "sessions.jsonl")
PROJECTS = os.path.join(os.path.expanduser("~"), ".claude", "projects")
SESSIONS = os.path.join(os.path.expanduser("~"), ".claude", "sessions")
AGY_HOMES = [os.path.join(os.path.expanduser("~"), ".gemini", d, "brain")
             for d in ("antigravity-cli", "antigravity", "antigravity-ide")]

# USD per million tokens: input, output, cache read. Cache writes are 1.25x input for the
# 5 minute cache and 2x for the 1 hour cache. Longest prefix wins. From Anthropic / Google API
# price lists (12/2026); subscriptions are not billed this way, so it is an estimate.
PRICES = [
    ("claude-fable-5-2", 8.00, 40.00, 0.20),
    ("claude-mythos-5-2", 8.00, 40.00, 0.20),
    ("claude-fable-5-1", 10.00, 50.00, 0.25),
    ("claude-mythos-5-1", 10.00, 50.00, 0.25),
    ("claude-fable-5", 10.00, 50.00, 1.00),
    ("claude-mythos-5", 10.00, 50.00, 1.00),
    ("claude-opus-5-5", 4.00, 20.00, 0.20),
    ("claude-opus-5", 5.00, 25.00, 0.50),
    ("claude-opus-4", 5.00, 25.00, 0.50),
    ("claude-sonnet-5-5", 2.00, 10.00, 0.10),
    ("claude-sonnet-5", 2.00, 10.00, 0.20),
    ("claude-sonnet-4", 3.00, 15.00, 0.30),
    ("claude-haiku-5-5", 0.10, 0.50, 0.01),
    ("claude-haiku-4-5", 1.00, 5.00, 0.10),
    ("gemini-4-argon", 4.00, 20.00, 0.20),
    ("gemini-4-carbon", 4.00, 20.00, 0.20),
    ("gemini-4-neon", 3.00, 15.00, 0.15),
    ("gemini-4-hydrogen", 1.50, 7.50, 0.075),
    ("gemini-3.8-flash", 0.75, 3.75, 0.075),
    ("gemini-3.7-flash", 0.75, 3.75, 0.075),
    ("gemini-3.6-flash", 0.75, 3.75, 0.075),
    ("gemini-3.5-flash-lite", 0.10, 0.40, 0.01),
    ("gemini-3.1-pro", 2.00, 12.00, 0.20),
    ("gemini-2.5-pro", 1.25, 10.00, 0.125),
    ("gemini-2.5-flash-lite", 0.10, 0.40, 0.01),
    ("gemini-2.5-flash", 0.30, 1.25, 0.03),
]
# Haiku 5.5 costs 5x for a request whose prompt is over 100K tokens.
HAIKU_55_LONG = 100_000
FAST_MULTIPLIER = 2.0

FIELDS = ("input", "cache_write_5m", "cache_write_1h", "cache_read", "output")


def price_for(model):
    best = None
    for prefix, inp, out, read in PRICES:
        if model.startswith(prefix) and (best is None or len(prefix) > len(best[0])):
            best = (prefix, inp, out, read)
    return best


def request_cost(model, u, speed):
    """USD for one API response's usage, or None when the model has no price here."""
    p = price_for(model)
    if not p:
        return None
    _, inp, out, read = p
    if p[0] == "claude-haiku-5-5":
        prompt = u["input"] + u["cache_write_5m"] + u["cache_write_1h"] + u["cache_read"]
        if prompt > HAIKU_55_LONG:
            inp, out, read = inp * 5, out * 5, read * 5
    cost = (u["input"] * inp + u["cache_write_5m"] * inp * 1.25 + u["cache_write_1h"] * inp * 2
            + u["cache_read"] * read + u["output"] * out) / 1_000_000
    return cost * FAST_MULTIPLIER if speed == "fast" else cost


# ---------------------------------------------------------------- the record

def read_ledger():
    rows = []
    try:
        with open(LEDGER) as f:
            for line in f:
                try:
                    rows.append(json.loads(line))
                except ValueError:
                    pass
    except FileNotFoundError:
        pass
    return rows


def append_ledger(row):
    os.makedirs(STATE_DIR, exist_ok=True)
    with open(LEDGER, "a") as f:
        f.write(json.dumps(row) + "\n")


def hc_json(args):
    try:
        out = subprocess.run(["hc", *args, "--json"], capture_output=True, text=True, timeout=10)
        return json.loads(out.stdout) if out.returncode == 0 else None
    except (OSError, ValueError, subprocess.SubprocessError):
        return None


def session_of_terminal(terminal, rows):
    """The session most recently recorded in that terminal."""
    for row in reversed(rows):
        if row.get("terminal") == terminal:
            return row.get("session")
    return None


def record(session, transcript, terminal, rows, source="hook"):
    """Adds a row unless this session is already recorded in this terminal."""
    if any(r.get("session") == session and r.get("terminal") == terminal for r in rows):
        return None
    info = hc_json(["get", terminal]) or {}
    parent_terminal = info.get("parent")
    row = {
        "at": int(time.time() * 1000),
        "session": session,
        "transcript": transcript,
        "terminal": terminal,
        "name": info.get("name"),
        "cwd": info.get("cwd"),
        "parent_terminal": parent_terminal,
        "parent_session": session_of_terminal(parent_terminal, rows) if parent_terminal else None,
        "source": source,
    }
    append_ledger(row)
    rows.append(row)
    return row


def hook():
    """SessionStart: stdin carries session_id/transcript_path (Claude Code) or
    conversationId/transcriptPath (Antigravity). Never fails the session."""
    try:
        data = json.load(sys.stdin)
        if "conversationId" in data or "hookEventName" in data:
            print("{}")
        terminal = os.environ.get("HC_TERMINAL_ID")
        if not terminal:
            return
        session = data.get("session_id") or data.get("conversationId")
        transcript = data.get("transcript_path") or data.get("transcriptPath")
        if session:
            record(session, transcript, terminal, read_ledger())
    except Exception:
        pass


def sync_live(rows, listing):
    """Records live Claude Code terminals the hook missed (started before it was installed).
    Reads Claude Code's ~/.claude/sessions/<pid>.json for the session in each terminal.
    listing is the output of `hc ls --json`."""
    live = [t for t in (listing or {}).get("terminals", [])
            if t.get("agent") == "claude-code" and t.get("state") == "live"]
    # Parents first, so a child finds its parent's session.
    live.sort(key=lambda t: 1 if t.get("parent") else 0)
    for t in live:
        info = hc_json(["get", t["address"]]) or {}
        pid = (info.get("foreground") or {}).get("pid")
        try:
            with open(os.path.join(SESSIONS, f"{pid}.json")) as f:
                session = json.load(f).get("sessionId")
        except (OSError, ValueError, TypeError):
            continue
        if session:
            record(session, None, t["address"], rows, source="sync")


# ---------------------------------------------------------------- the transcripts

def transcript_paths(session, transcript):
    """The session's transcript and its Agent-tool subagents' transcripts."""
    main = transcript if transcript and os.path.exists(transcript) else None
    if not main:
        found = glob.glob(os.path.join(PROJECTS, "*", f"{session}.jsonl"))
        if not found:
            found = [p for h in AGY_HOMES
                     for p in [os.path.join(h, session, ".system_generated", "logs", "transcript.jsonl")]
                     if os.path.exists(p)]
        main = found[0] if found else None
    if not main:
        return None, []
    if os.path.basename(main) == "transcript.jsonl":
        return main, []
    folder = os.path.join(os.path.dirname(main), session, "subagents")
    subs = [p for p in glob.glob(os.path.join(folder, "*.jsonl")) if os.path.basename(p) != ".DS_Store"]
    return main, sorted(subs, key=lambda p: (os.path.getmtime(p), p))


def empty():
    return {**{k: 0 for k in FIELDS}, "usd": 0.0, "unpriced": 0, "requests": 0}


def add(total, part):
    for k in FIELDS + ("usd", "unpriced", "requests"):
        total[k] += part[k]


def context_of(usage):
    """The prompt size of one API response: everything the model was given."""
    return ((usage.get("input_tokens") or 0) + (usage.get("cache_creation_input_tokens") or 0)
            + (usage.get("cache_read_input_tokens") or 0))


def read_usage(paths, seen, main_chain=True):
    """(per-model sums, context size) over the API responses in these files. A response is
    written as several lines that share its message id, so each id counts once (its last line).
    The context size is the prompt of the last assistant response on the main chain: a session
    transcript also holds sidechain lines (isSidechain), which are not its own conversation. A
    subagent transcript is all sidechain, so main_chain=False reads every line."""
    responses = {}
    context = None
    for path in paths:
        try:
            with open(path) as f:
                for line in f:
                    if '"usage"' not in line and '"PLANNER_RESPONSE"' not in line:
                        continue
                    try:
                        rec = json.loads(line)
                    except ValueError:
                        continue
                    if rec.get("type") == "PLANNER_RESPONSE":
                        usage = {
                            "input_tokens": rec.get("input_tokens") or 0,
                            "cache_read_input_tokens": rec.get("cache_read_tokens") or 0,
                            "output_tokens": rec.get("output_tokens") or 0,
                        }
                        mid = f"agy:{path}:{rec.get('step_index')}"
                        model = rec.get("model") or "unknown"
                        if context_of(usage):
                            context = context_of(usage)
                        if mid not in seen:
                            responses[mid] = (model, usage)
                        continue
                    msg = rec.get("message") or {}
                    usage, mid = msg.get("usage"), msg.get("id")
                    if (usage and msg.get("role") == "assistant" and msg.get("model") != "<synthetic>"
                            and (not main_chain or not rec.get("isSidechain")) and context_of(usage)):
                        context = context_of(usage)
                    if usage and mid and mid not in seen:
                        responses[mid] = (msg.get("model") or "unknown", usage)
        except OSError:
            pass
    seen.update(responses)
    models = {}
    for model, usage in responses.values():
        if model == "<synthetic>":
            continue
        split = usage.get("cache_creation") or {}
        w1h = split.get("ephemeral_1h_input_tokens", 0) or 0
        w5m = split.get("ephemeral_5m_input_tokens")
        if w5m is None:
            w5m = (usage.get("cache_creation_input_tokens") or 0) - w1h
        u = {"input": usage.get("input_tokens") or 0, "cache_write_5m": w5m or 0, "cache_write_1h": w1h,
             "cache_read": usage.get("cache_read_input_tokens") or 0, "output": usage.get("output_tokens") or 0}
        m = models.setdefault(model, empty())
        for k in FIELDS:
            m[k] += u[k]
        m["requests"] += 1
        cost = request_cost(model, u, usage.get("speed"))
        if cost is None:
            m["unpriced"] += 1
        else:
            m["usd"] += cost
    return models, context


AGENT_DONE_AFTER = 600  # a subagent transcript untouched this long (seconds) counts as finished


def agent_tool_agents(subs, seen):
    """One entry per Agent-tool subagent transcript, with its own usage and context size.
    Claude Code writes <id>.meta.json beside each (description, agentType, finished)."""
    agents = []
    for path in subs:
        models, context = read_usage([path], seen, main_chain=False)
        try:
            with open(path[:-len(".jsonl")] + ".meta.json") as f:
                meta = json.load(f)
        except (OSError, ValueError):
            meta = {}
        try:
            idle = time.time() - os.path.getmtime(path)
        except OSError:
            idle = 0
        name = os.path.basename(path)[:-len(".jsonl")]
        agents.append({
            "id": name[len("agent-"):] if name.startswith("agent-") else name,
            "label": meta.get("description") or meta.get("agentType") or name,
            "agent_type": meta.get("agentType"),
            "transcript": path,
            "finished": bool(meta.get("finished")) or idle > AGENT_DONE_AFTER,
            "own": models, "own_total": totals(models), "context_tokens": context,
        })
    return agents


def merge_models(into, models):
    for model, m in models.items():
        add(into.setdefault(model, empty()), m)


def session_usage(session, transcript):
    main, subs = transcript_paths(session, transcript)
    seen = set()
    own, context = read_usage([main] if main else [], seen)
    agents = agent_tool_agents(subs, seen)
    agent_tool = {}
    for a in agents:
        merge_models(agent_tool, a["own"])
    return {"transcript": main, "own": own, "context_tokens": context, "agent_tool": agent_tool, "agents": agents}


def totals(models):
    t = empty()
    for m in models.values():
        add(t, m)
    return t


# ---------------------------------------------------------------- the tree

def models_of(models):
    """Model ids, the one with the most output first."""
    return sorted(models, key=lambda m: -models[m]["output"])


def is_finished(row, rows, live):
    """A subagent is finished when its terminal is gone (hc rm) or the terminal has moved on to
    another session. A terminal that still exists stays live, even when its program has exited
    or is idle. live is {terminal: hc ls entry}, or None
    when hc could not be asked, in which case only the ledger can say."""
    terminal = row.get("terminal")
    if terminal and session_of_terminal(terminal, rows) != row["session"]:
        return True
    if live is None:
        return False
    entry = live.get(terminal)
    return entry is None


def earlier_sessions(row, rows):
    """Sessions recorded before this one in the same terminal (the agent was restarted or cleared)."""
    out = []
    for r in rows:
        if r is row or (r.get("session") == row["session"] and r.get("terminal") == row.get("terminal")):
            break
        if row.get("terminal") and r.get("terminal") == row["terminal"] and r.get("session") != row["session"]:
            out.append(r)
    seen, uniq = set(), []
    for r in out:
        if r["session"] not in seen:
            seen.add(r["session"])
            uniq.append(r)
    return uniq


def build_node(row, rows, live=None, depth=0, visited=None, finished=False, prior=False):
    visited = visited if visited is not None else set()
    visited.add(row["session"])
    use = session_usage(row["session"], row.get("transcript"))
    node = {
        "session": row["session"], "terminal": row.get("terminal"), "name": row.get("name"),
        "cwd": row.get("cwd"), "transcript": use["transcript"],
        "own": use["own"], "agent_tool": use["agent_tool"],
        "own_total": totals(use["own"]), "agent_tool_total": totals(use["agent_tool"]),
        "models": models_of(use["own"]), "context_tokens": use["context_tokens"],
        "agent_tool_agents": use["agents"], "finished": finished, "prior_session": prior,
        "children": [],
    }
    # Subagents of this session, and of the earlier sessions that ran in the same terminal.
    earlier = earlier_sessions(row, rows)
    owners = {row["session"]: False, **{r["session"]: True for r in earlier}}
    kids, seen_kids = [], set()
    for r in rows:
        s = r.get("session")
        if r.get("parent_session") in owners and s not in visited and s not in seen_kids:
            seen_kids.add(s)
            kids.append((r, owners[r["parent_session"]]))
    for r, was_prior in kids:
        node["children"].append(build_node(r, rows, live, depth + 1, visited,
                                           finished=was_prior or is_finished(r, rows, live), prior=was_prior))
    # The earlier sessions' own conversation counts toward this agent.
    node["prior_sessions"] = []
    node["prior_own_total"] = empty()
    for r in earlier:
        pu = session_usage(r["session"], r.get("transcript"))
        if not pu["transcript"]:
            continue
        ps = {"session": r["session"], "own": pu["own"], "own_total": totals(pu["own"]),
              "models": models_of(pu["own"]), "context_tokens": pu["context_tokens"],
              "finished": True, "prior_session": True}
        node["prior_sessions"].append(ps)
        add(node["prior_own_total"], ps["own_total"])
    # Agent-tool subagents the earlier sessions ran.
    node["prior_agent_tool_agents"] = []
    for r in earlier:
        main, subs = transcript_paths(r["session"], r.get("transcript"))
        if main:
            for a in agent_tool_agents(subs, set()):
                node["prior_agent_tool_agents"].append({**a, "finished": True, "prior_session": True})
    node["prior_agent_tool_total"] = empty()
    for a in node["prior_agent_tool_agents"]:
        add(node["prior_agent_tool_total"], a["own_total"])
    node["tree_total"] = empty()
    add(node["tree_total"], node["own_total"])
    add(node["tree_total"], node["agent_tool_total"])
    add(node["tree_total"], node["prior_own_total"])
    node["children_total"] = empty()
    for c in node["children"]:
        add(node["children_total"], c["tree_total"])
    add(node["children_total"], node["prior_agent_tool_total"])
    add(node["tree_total"], node["children_total"])
    node["subagent_count"] = sum(1 + c["subagent_count"] for c in node["children"]) + len(node["prior_agent_tool_agents"])
    return node


# ---------------------------------------------------------------- output

def short(n):
    if n >= 1_000_000:
        return f"{n / 1_000_000:.1f}M"
    if n >= 1_000:
        return f"{n / 1_000:.0f}k"
    return str(n)


def usd(t):
    s = f"${t['usd']:.2f}"
    return s + "*" if t["unpriced"] else s


def models_label(models):
    names = sorted(models, key=lambda m: -models[m]["output"])
    return ", ".join(n.replace("claude-", "") for n in names) or "-"


ROW = "{:<46} {:>8} {:>8} {:>9} {:>8} {:>10} {:>8}"


def line(label, t, context=None):
    writes = t["cache_write_5m"] + t["cache_write_1h"]
    return ROW.format(label[:46], short(t["input"]), short(writes), short(t["cache_read"]), short(t["output"]), usd(t),
                      short(context) if context else "")


def tag(item):
    return " [earlier]" if item.get("prior_session") else " [done]" if item.get("finished") else ""


def print_agents(agents, pad, out):
    for a in agents:
        out.append(line(f"{pad}  Agent: {a['label']}{tag(a)}", a["own_total"], a["context_tokens"]) + f"  {models_label(a['own'])}")


def print_node(node, depth, out, is_root):
    pad = "  " * depth
    who = f"{node['terminal'] or '?'} {node['name'] or ''}".strip() + tag(node)
    out.append(line(f"{pad}{'Parent' if is_root else who}", node["own_total"], node["context_tokens"]) + f"  {models_label(node['own'])}")
    for ps in node.get("prior_sessions", []):
        out.append(line(f"{pad}  earlier session {ps['session'][:8]}", ps["own_total"], ps["context_tokens"]) + f"  {models_label(ps['own'])}")
    print_agents(node["agent_tool_agents"], pad, out)
    print_agents(node["prior_agent_tool_agents"], pad, out)
    if (node["children"] or node["prior_agent_tool_agents"]) and is_root:
        out.append("")
        out.append("Subagents started with hc run")
    for c in node["children"]:
        print_node(c, depth + (0 if is_root else 1), out, False)


def print_tree(node):
    out = [f"Session {node['session']}  terminal {node['terminal'] or '?'}  {node['cwd'] or ''}", ""]
    out.append(ROW.format("", "input", "cache w", "cache r", "output", "USD est.", "context"))
    print_node(node, 0, out, True)
    out.append("")
    out.append(line("Parent (incl. Agent tool, earlier sessions)", _sum(_sum(node["own_total"], node["agent_tool_total"]), node["prior_own_total"])))
    out.append(line(f"Subagents ({node['subagent_count']})", node["children_total"]))
    out.append(line("Total", node["tree_total"]))
    if node["tree_total"]["unpriced"]:
        out.append("* some responses use a model with no price here, so the USD is low")
    out.append("USD is an estimate at API list prices, not a subscription bill.")
    print("\n".join(out))


def _sum(a, b):
    t = empty()
    add(t, a)
    add(t, b)
    return t


# ---------------------------------------------------------------- main

def main(argv):
    if argv[:1] == ["hook"]:
        hook()
        return 0
    terminal = session = None
    as_json = "--json" in argv
    if "--terminal" in argv:
        terminal = argv[argv.index("--terminal") + 1]
    if "--session" in argv:
        session = argv[argv.index("--session") + 1]
    rows = read_ledger()
    listing = hc_json(["ls", "--all"])
    live = {t["address"]: t for t in listing.get("terminals", [])} if listing else None
    if "--no-sync" not in argv and listing:
        sync_live(rows, listing)
    if not session:
        terminal = terminal or os.environ.get("HC_TERMINAL_ID")
        if not terminal:
            print("No terminal: run inside Herdr, or pass --terminal tX or --session ID.", file=sys.stderr)
            return 2
        session = session_of_terminal(terminal, rows)
        if not session:
            print(f"No session recorded for terminal {terminal}.", file=sys.stderr)
            return 1
    row = next((r for r in reversed(rows) if r.get("session") == session), None) or {"session": session}
    node = build_node(row, rows, live)
    if as_json:
        json.dump(node, sys.stdout)
    else:
        print_tree(node)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
