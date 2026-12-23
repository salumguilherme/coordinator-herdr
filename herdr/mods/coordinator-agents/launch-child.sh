#!/usr/bin/env bash
# Starts a child terminal that requires a parent, the terminal in HC_TERMINAL_ID, and can put it
# in another space. A child for another space also outlives its parent.
# A parent with no space label counts as being in another space, so its child outlives it.
# --space is for agents: a plain terminal is listed by its directory and moves to the space that
# owns it when it loses focus.
#
#   launch-child.sh [--space <space id>] [hc run flags] -- <program> [args...]
#   launch-child.sh --space spB --bg --name checkout-form -- claude --model sonnet "<brief>"
#
# It does not check that the space id exists.
# Exit 2: usage. Exit 3: no valid parent. Exit 1: hc get failed. Otherwise hc run's own.

usage() {
  echo "launch-child.sh: $1" >&2
  echo "usage: launch-child.sh [--space <space id>] [hc run flags] -- <program> [args...]" >&2
  exit 2
}

space=""
flags=()
previous=""
outlives=""
while [ $# -gt 0 ] && [ "$1" != "--" ]; do
  case "$1" in
    --parent | --parent=* | --no-parent) usage "$1 is not allowed: the parent is HC_TERMINAL_ID" ;;
    --label=herdr.space=*) usage "use --space, not a herdr.space label" ;;
    herdr.space=*) [ "$previous" = "--label" ] && usage "use --space, not a herdr.space label" ;;
  esac
  if [ "$1" = "--space" ]; then
    [ $# -ge 2 ] && [ "${2#-}" = "$2" ] && [ -n "${2##*/}" ] || usage "--space needs a space id"
    space="${2##*/}"
    shift 2
    previous=""
    continue
  fi
  [ "$1" = "--outlive-parent" ] && outlives=1
  flags+=("$1")
  previous="$1"
  shift
done
[ $# -ge 2 ] || usage "a program is needed after --"

parent="$HC_TERMINAL_ID"
if [ -z "$parent" ]; then
  echo "launch-child.sh: a parent is required: HC_TERMINAL_ID is not set" >&2
  exit 3
fi

errors=$(mktemp) || exit 1
terminal=$(hc get "$parent" --json 2>"$errors")
status=$?
error=$(cat "$errors")
rm -f "$errors"
if [ "$status" -ne 0 ]; then
  case "$status $error$terminal" in
    "3 "*'"not_found"'*)
      echo "launch-child.sh: $parent is not a valid parent: no such terminal" >&2
      exit 3
      ;;
  esac
  printf '%s\n' "$error" >&2
  exit 1
fi

placement=()
if [ -n "$space" ]; then
  current=$(printf '%s' "$terminal" | python3 -I -c 'import json, sys; print((json.load(sys.stdin).get("labels") or {}).get("herdr.space", ""))') || exit 1
  placement=(--label "herdr.space=$space")
  [ "$current" = "$space" ] || [ -n "$outlives" ] || placement+=(--outlive-parent)
fi

# The ${a[@]+...} form lets an empty list through bash 3.2.
exec hc run --parent "$parent" ${placement[@]+"${placement[@]}"} ${flags[@]+"${flags[@]}"} "$@"
