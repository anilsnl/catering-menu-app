#!/usr/bin/env bash
# Collects the screenshots the UX review panel works from (docs/quality-gates.md › UX review panel).
#
# Runs every Playwright test whose title marks it as a screenshot test ("screenshots", or the legacy Turkish
# title "ekran görüntüleri") in the given apps, for both projects (desktop and 390 px mobile), and copies the
# PNGs into .ux-shots/<app>/<project>/<test-output-dir>--<file>.png.
#
# Usage: TENANT=aroma-yemek scripts/dev/ux-shots.sh [admin] [menu] [ui]   (default: admin menu)
# Env:   E2E_PORT  preview server port (apps run one after another); LANG must be UTF-8 for Turkish text.
set -euo pipefail

root="$(git rev-parse --show-toplevel)"
out="$root/.ux-shots"
apps=("$@")
[ ${#apps[@]} -eq 0 ] && apps=(admin menu)
export TENANT="${TENANT:-aroma-yemek}"
export LANG="${LANG:-C.UTF-8}"

rm -rf "$out"
mkdir -p "$out"
for app in "${apps[@]}"; do
  case "$app" in
    ui) dir="$root/packages/ui" ;;
    *) dir="$root/apps/$app" ;;
  esac
  rm -rf "$dir/test-results"
  (cd "$dir" && npx playwright test --grep "screenshots|ekran görüntüleri" --reporter=line) || {
    echo "Screenshot tests failed in $app; fix them before reviewing." >&2
    exit 1
  }
  while IFS= read -r png; do
    rel="${png#"$dir/test-results/"}"
    test_dir="${rel%%/*}"
    project="desktop"
    [[ "$test_dir" == *-mobil* || "$test_dir" == *-mobile* ]] && project="mobile"
    mkdir -p "$out/$app/$project"
    cp "$png" "$out/$app/$project/${test_dir}--$(basename "$png")"
  done < <(find "$dir/test-results" -name '*.png' -not -name '*-diff.png' -not -name '*-actual.png' | sort)
done

find "$out" -name '*.png' | sort
echo "$(find "$out" -name '*.png' | wc -l) screenshots in $out"
