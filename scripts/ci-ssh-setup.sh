#!/usr/bin/env bash
# Shared production SSH setup for Forgejo deploy steps. Source this from a step
# that has DEPLOY_SSH_KEY / DEPLOY_KNOWN_HOSTS in its environment; it writes the
# key material to mode-600 temp files, exports SSH_OPTS/SCP_OPTS/REMOTE, and
# removes the files when the sourcing shell exits.
set -euo pipefail

: "${DEPLOY_SSH_KEY:?DEPLOY_SSH_KEY is required}"
: "${DEPLOY_KNOWN_HOSTS:?DEPLOY_KNOWN_HOSTS is required}"
: "${DEPLOY_SSH_PORT:?DEPLOY_SSH_PORT is required}"
: "${DEPLOY_USER:?DEPLOY_USER is required}"
: "${DEPLOY_HOST:?DEPLOY_HOST is required}"

SSH_KEY=$(mktemp)
KNOWN_HOSTS=$(mktemp)
printf '%s\n' "$DEPLOY_SSH_KEY" > "$SSH_KEY"
printf '%s\n' "$DEPLOY_KNOWN_HOSTS" > "$KNOWN_HOSTS"
chmod 600 "$SSH_KEY" "$KNOWN_HOSTS"
trap 'rm -f "$SSH_KEY" "$KNOWN_HOSTS"' EXIT

SSH_OPTS="-p $DEPLOY_SSH_PORT -o StrictHostKeyChecking=yes -o BatchMode=yes -o ConnectTimeout=15 -o ServerAliveInterval=15 -o UserKnownHostsFile=$KNOWN_HOSTS -i $SSH_KEY"
SCP_OPTS="-P $DEPLOY_SSH_PORT -o StrictHostKeyChecking=yes -o BatchMode=yes -o ConnectTimeout=15 -o ServerAliveInterval=15 -o UserKnownHostsFile=$KNOWN_HOSTS -i $SSH_KEY"
REMOTE="$DEPLOY_USER@$DEPLOY_HOST"

export SSH_KEY KNOWN_HOSTS SSH_OPTS SCP_OPTS REMOTE
