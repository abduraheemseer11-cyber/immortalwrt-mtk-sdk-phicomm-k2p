#!/usr/bin/env bash
#
# Stages the WrtMax WebUI into the rt-n56u www tree (user/www/wrtmax_webui).
# The stock Padavan UI is not used by this build (see 03-integration.py), so the
# destination is recreated from scratch on every run.
#
# usage: webui/build_webui.sh <dest-dir>
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DEST="${1:?usage: build_webui.sh <dest-dir>}"
PUBLIC="$ROOT/webui/public"

for required in index.html login.html css/theme-light.css css/theme-dark.css \
	css/layout.css css/rtl.css js/app.js js/i18n.js js/theme.js js/api.js \
	locales/en.json locales/ar.json assets/logo.svg assets/logo-dark.svg; do
	[ -f "$PUBLIC/$required" ] || { echo "ERROR: missing WebUI file: $required" >&2; exit 1; }
done

bash "$ROOT/scripts/package_webui.sh" "$PUBLIC" "$DEST"

# The staged tree must be served as-is: no leftovers from the source layout.
find "$DEST" -name '*.md' -delete
echo "WebUI staged at $DEST"
