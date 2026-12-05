#!/usr/bin/env bash
# Prints the head SHA, mergeable state and check-run results of one or more pull requests (GitHub REST via `gh`).
# Usage: scripts/dev/pr-checks.sh <pr-number>...
set -euo pipefail
# Owner/name from the origin URL (gh's GraphQL-based `repo view` is not used on purpose).
slug="$(git remote get-url origin | sed -E 's#(\.git)?$##; s#^.*[:/]([^/]+/[^/]+)$#\1#')"
repo="repos/$slug"
for pr in "$@"; do
  read -r sha state < <(gh api "$repo/pulls/$pr" --jq '"\(.head.sha) \(.mergeable_state)"')
  checks=$(gh api "$repo/commits/$sha/check-runs" --jq '[.check_runs[] | "\(.name): \(.conclusion // .status)"] | join("; ")')
  echo "#$pr ${sha:0:7} $state | $checks"
done
