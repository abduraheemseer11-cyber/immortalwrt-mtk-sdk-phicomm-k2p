#!/usr/bin/env bash
#
# Copies the WrtMax WebUI into a www directory and minifies it, so the SquashFS
# footprint stays small. Minification is conservative: comments and indentation
# are removed, JavaScript statements are never joined, and HTML text nodes keep
# their whitespace.
#
# usage: scripts/package_webui.sh <public-dir> <dest-dir>
set -euo pipefail

SRC="${1:?usage: package_webui.sh <public-dir> <dest-dir>}"
DEST="${2:?usage: package_webui.sh <public-dir> <dest-dir>}"

[ -d "$SRC" ] || { echo "ERROR: public dir not found: $SRC" >&2; exit 1; }

rm -rf "$DEST"
mkdir -p "$DEST"
cp -R "$SRC/." "$DEST/"

python3 - "$DEST" <<'PY'
import json
import os
import re
import sys

root = sys.argv[1]
total_in = 0
total_out = 0


def minify_html(text):
    text = re.sub(r"<!--.*?-->", "", text, flags=re.S)
    lines = [line.strip() for line in text.splitlines()]
    return "\n".join(line for line in lines if line) + "\n"


def minify_css(text):
    text = re.sub(r"/\*.*?\*/", "", text, flags=re.S)
    text = re.sub(r"\s+", " ", text)
    text = re.sub(r"\s*([{};:,>])\s*", r"\1", text)
    return text.strip() + "\n"


def minify_js(text):
    text = re.sub(r"/\*.*?\*/", "", text, flags=re.S)
    lines = []
    for line in text.splitlines():
        stripped = line.strip()
        if not stripped or stripped.startswith("//"):
            continue
        lines.append(stripped)
    return "\n".join(lines) + "\n"


def minify_svg(text):
    text = re.sub(r"<!--.*?-->", "", text, flags=re.S)
    text = re.sub(r">\s+<", "><", text)
    return text.strip() + "\n"


def minify_json(text):
    return json.dumps(json.loads(text), ensure_ascii=False, separators=(",", ":")) + "\n"


HANDLERS = {
    ".html": minify_html,
    ".css": minify_css,
    ".js": minify_js,
    ".svg": minify_svg,
    ".json": minify_json,
}

for dirpath, _, filenames in os.walk(root):
    for name in filenames:
        path = os.path.join(dirpath, name)
        ext = os.path.splitext(name)[1].lower()
        handler = HANDLERS.get(ext)
        if handler is None:
            continue
        with open(path, encoding="utf-8") as fh:
            original = fh.read()
        minified = handler(original)
        with open(path, "w", encoding="utf-8") as fh:
            fh.write(minified)
        total_in += len(original.encode("utf-8"))
        total_out += len(minified.encode("utf-8"))
        print("  minified %-28s %6d -> %6d bytes" % (os.path.relpath(path, root),
                                                     len(original.encode("utf-8")),
                                                     len(minified.encode("utf-8"))))

print("WebUI text assets: %d -> %d bytes" % (total_in, total_out))
PY
