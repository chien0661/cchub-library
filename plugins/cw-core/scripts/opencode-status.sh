#!/usr/bin/env bash
# Show where delegated phases stand, from events.jsonl (progress on demand).
# Usage: scripts/opencode-status.sh [TASK-ID|N]      (no arg = all tasks; "3" = TASK-003)
# Columns: task phase state(started|progress|done|failed|blocked) elapsed silent-for last-activity [artifact]
# Stall rule: a running phase with no event for AGENT_STALL_SECONDS (default 300) is shown as STALLED.
. "$(dirname "$0")/lib/agent-events.sh"; load_agent_env
F="$AGENT_EVENTS_FILE"; STALL="${AGENT_STALL_SECONDS:-300}"
T="${1:-}"; [[ "$T" =~ ^[0-9]+$ ]] && T="$(printf 'TASK-%03d' "$T")"
[ -s "$F" ] || { echo "no events yet ($F)"; exit 0; }
jq -R 'fromjson? | select(type == "object" and (.ts | type == "string") and (.ts | test("^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9:.]+Z$")))' "$F" 2>/dev/null | jq -rs --arg t "$T" --argjson now "$(date +%s)" --argjson stall "$STALL" '
  def ts: (.ts | sub("\\.[0-9]+Z$"; "Z") | fromdateiso8601);
  def hms: (if . >= 3600 then "\(. / 3600 | floor)h\(. % 3600 / 60 | floor)m" elif . >= 60 then "\(. / 60 | floor)m\(. % 60)s" else "\(.)s" end);
  [ .[] | select((.agent != "opencode-watch" or .phase != "watch") or .event == "failed") | select($t == "" or .task == $t) | select(.task != "" or .event != "progress") ]
  | group_by([.task, .phase]) | map(
      . as $g | ($g | map(select(.event == "started")) | last // $g[0]) as $st | ($g | last) as $l
      | ($g | map(select(.event == "progress" and .agent != "opencode-plugin" and (.reason | startswith("tools=")))) | last) as $pg
      | ($g | map(select(.event == "failed" or .event == "blocked" or .event == "done")) | last) as $term
      | (if $term and ($term | ts) >= ($st | ts) then $term.event else ($l.event) end) as $state
      | ($now - ($l | ts)) as $silent
      | { key: "\($l.task // "-") \($l.phase // "-")", state: (if ($state == "started" or $state == "progress") and $silent >= $stall then "STALLED" else $state end),
          elapsed: (((if $term and ($term|ts) >= ($st|ts) then ($term|ts) else $now end) - ($st | ts)) | hms),
          silent: ($silent | hms),
          last: ($pg.reason // $l.reason | .[0:90]), art: ($pg.artifact // $l.artifact // "") })
  | .[] | "\(.key)  \(.state | ascii_upcase)  elapsed \(.elapsed)  silent \(.silent)  \(.last)\(if .art != "" then "  [" + .art + "]" else "" end)"' | tail -20
