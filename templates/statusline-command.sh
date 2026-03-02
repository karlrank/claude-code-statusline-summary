#!/bin/bash

# === Configuration (managed by claude-code-statusline-summary installer) ===
SUMMARY_ENABLED=true
SUMMARY_MODEL="sonnet"
SUMMARY_MAX_LENGTH=100
REFRESH_FIRST_N=3
REFRESH_INTERVAL=7
CACHE_MAX_AGE_DAYS=7
CONTEXT_ENABLED=true
COST_ENABLED=true
GIT_DIFF_ENABLED=true
MODEL_ENABLED=false
DURATION_ENABLED=false
# === End Configuration ===

# Validate SUMMARY_MODEL against allowlist
case "$SUMMARY_MODEL" in
  sonnet|haiku|opus) ;;
  *) SUMMARY_ENABLED=false ;;
esac

# ANSI color codes
CYAN=$'\033[36m'
YELLOW=$'\033[33m'
GREEN=$'\033[32m'
RED=$'\033[31m'
DIM=$'\033[2m'
BOLD=$'\033[1m'
RESET=$'\033[0m'

input=$(cat)

# Extract fields via single jq call for performance
eval "$(echo "$input" | jq -r '
  @sh "current_dir=\(.workspace.current_dir // "")",
  @sh "transcript=\(.transcript_path // "")",
  @sh "cost=\(.cost.total_cost_usd // 0)",
  @sh "session_id=\(.session_id // "")",
  @sh "pct=\(.context_window.used_percentage // 0)",
  @sh "model_name=\(.model.display_name // "")",
  @sh "duration_ms=\(.cost.total_duration_ms // 0)"
' 2>/dev/null)"

# Validate current_dir is an absolute path to an existing directory
if [[ ! "$current_dir" =~ ^/ ]] || [ ! -d "$current_dir" ]; then
    current_dir=""
fi

# Sanitize session_id to alphanumeric, hyphens, underscores only
session_id=$(printf '%s' "$session_id" | tr -cd 'a-zA-Z0-9_-')
if [ "${#session_id}" -gt 128 ]; then
    session_id=""
fi

# Strip non-printable chars from values used in output
folder_name=$(basename "$current_dir" 2>/dev/null | tr -cd '[:print:]')

# Build output segments
segments=()

# --- AI-powered session summary ---
CACHE_DIR="$HOME/.claude/statusline-cache"

if [[ "$CACHE_DIR" != "$HOME"/* ]]; then
    SUMMARY_ENABLED=false
fi

summary=""

if [ "$SUMMARY_ENABLED" = true ] && [ -n "$session_id" ] && [ -n "$transcript" ] && [ -f "$transcript" ]; then
    mkdir -p "$CACHE_DIR"

    # Clean up old cache entries (only if marker is stale)
    cleanup_marker="$CACHE_DIR/.last_cleanup"
    if [ ! -f "$cleanup_marker" ] || [ "$(find "$cleanup_marker" -mtime +1 2>/dev/null)" ]; then
        find "$CACHE_DIR" -type f -name '[!.]*' -mtime +"$CACHE_MAX_AGE_DAYS" -delete 2>/dev/null
        touch "$cleanup_marker"
    fi

    cache_file="$CACHE_DIR/$session_id"
    msg_count=$(grep -c '"type":"user"' "$transcript" 2>/dev/null || echo 0)
    needs_refresh=false

    if [ -f "$cache_file" ]; then
        summary=$(head -1 "$cache_file")
        cached_msg_count=$(tail -1 "$cache_file" | grep -E '^[0-9]+$')
        cached_msg_count=${cached_msg_count:-0}

        msgs_since_cache=$((msg_count - cached_msg_count))

        # Refresh every message for the first N, then every M messages after
        if [ "$msg_count" -le "$REFRESH_FIRST_N" ] && [ "$msg_count" -gt "$cached_msg_count" ]; then
            needs_refresh=true
        elif [ "$msgs_since_cache" -ge "$REFRESH_INTERVAL" ]; then
            needs_refresh=true
        fi
    else
        needs_refresh=true
    fi

    if [ "$needs_refresh" = true ]; then
        # Extract user messages to capture intent
        context=$(jq -r '
            select(.type == "user") |
            if (.message.content | type) == "string" then .message.content
            elif (.message.content | type) == "array" then
                [.message.content[] | select(.type == "text") | .text] | join(" ")
            else empty end
        ' "$transcript" 2>/dev/null | tr -d '\0' | head -c 1500)

        if [ -n "$context" ]; then
            # Pass user context via stdin to avoid shell interpolation
            result=$(printf '%s' "$context" | claude -p --model "$SUMMARY_MODEL" \
                "You are a labeling machine. Based on the user messages provided via stdin, output ONLY a 10-15 word label describing what the user is trying to accomplish. Focus on their goal, not on implementation details. No punctuation, no explanation, no questions, just the label. Examples: 'Add dark mode toggle to the user settings page', 'Fix login redirect bug when session token expires', 'Refactor database query layer to use connection pooling'" \
                2>/dev/null | head -1 | cut -c1-"$SUMMARY_MAX_LENGTH")

            if [ -n "$result" ]; then
                # Atomic cache write via temp file + rename
                tmp_cache=$(mktemp "$CACHE_DIR/.tmp.XXXXXX")
                printf '%s\n%s\n' "$result" "$msg_count" > "$tmp_cache"
                mv -f "$tmp_cache" "$cache_file"
                summary="$result"
            fi
        fi
    fi
fi

# Strip non-printable chars from summary before display
summary=$(printf '%s' "$summary" | tr -cd '[:print:]')

if [ -n "$summary" ]; then
    segments+=("${CYAN}${summary}${RESET}")
else
    segments+=("${CYAN}${folder_name}${RESET}")
fi

# --- Model name ---
if [ "$MODEL_ENABLED" = true ] && [ -n "$model_name" ]; then
    segments+=("${BOLD}${model_name}${RESET}")
fi

# --- Context usage percentage ---
if [ "$CONTEXT_ENABLED" = true ]; then
    segments+=("${YELLOW}${pct}% ctx${RESET}")
fi

# --- Session cost ---
if [ "$COST_ENABLED" = true ]; then
    cost_display=$(printf '$%.2f' "$cost")
    segments+=("${DIM}${cost_display}${RESET}")
fi

# --- Session duration ---
if [ "$DURATION_ENABLED" = true ] && [ "$duration_ms" -gt 0 ] 2>/dev/null; then
    total_secs=$((duration_ms / 1000))
    mins=$((total_secs / 60))
    secs=$((total_secs % 60))
    if [ "$mins" -gt 0 ]; then
        segments+=("${DIM}${mins}m${secs}s${RESET}")
    else
        segments+=("${DIM}${secs}s${RESET}")
    fi
fi

# --- Git diff stats ---
if [ "$GIT_DIFF_ENABLED" = true ] && [ -n "$current_dir" ]; then
    if git -C "$current_dir" rev-parse --git-dir > /dev/null 2>&1; then
        diff_output=$(git -C "$current_dir" --no-optional-locks diff HEAD 2>/dev/null \
            | grep -E '^\+|^-' | grep -v -E '^\+\+\+|^---')

        if [ -n "$diff_output" ]; then
            added=$(echo "$diff_output" | grep -c '^+' || echo 0)
            removed=$(echo "$diff_output" | grep -c '^-' || echo 0)

            if [ "$added" -gt 0 ] || [ "$removed" -gt 0 ]; then
                segments+=("${GREEN}+${added}${RESET}/${RED}-${removed}${RESET}")
            fi
        fi
    fi
fi

# Join segments with " | " separator
IFS=' | '
echo "${segments[*]}"
