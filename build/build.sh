#!/usr/bin/env bash
#
# WrtMax K2P firmware - unified build script (rt-n56u / Padavan, MediaTek MT7621A).
#
# Pipeline: shallow-clone rt-n56u -> fetch the MIPS toolchain -> reset the trunk
# tree -> apply WrtMax patches -> stage the WebUI -> merge K2P overrides ->
# compile -> collect dist/ -> enforce the 10 MiB image limit.
#
# Usage:  build/build.sh [--version X.Y.Z] [--workdir DIR] [--outdir DIR]
# Env:    RT_N56U_REF   upstream branch or tag to clone (default: master)
#         JOBS          parallel make jobs (default: nproc)
#         CCACHE_DIR    ccache location (default: <workdir>/ccache)
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
VERSION="${WRTMAX_VERSION:-dev}"
WORK="${WORKDIR:-$ROOT/.work}"
OUT="${OUTDIR:-$ROOT/dist}"
REF="${RT_N56U_REF:-master}"
JOBS="${JOBS:-$(nproc)}"
UPSTREAM="https://github.com/hanwckf/rt-n56u"
MODEL="K2P-WRTMAX"
LOG="$ROOT/build.log"

while [ $# -gt 0 ]; do
	case "$1" in
		--version) VERSION="$2"; shift 2 ;;
		--workdir) WORK="$2"; shift 2 ;;
		--outdir)  OUT="$2"; shift 2 ;;
		*) echo "unknown argument: $1" >&2; exit 2 ;;
	esac
done

mkdir -p "$WORK" "$OUT"
: > "$LOG"
exec > >(tee -a "$LOG") 2>&1

log() { printf '\n==> %s\n' "$*"; }
die() { echo "ERROR: $*" >&2; exit 1; }

SRC="$WORK/rt-n56u"
TRUNK="$SRC/trunk"
export WRTMAX_VERSION="$VERSION"

log "WrtMax K2P build ${VERSION} (upstream ref: ${REF}, jobs: ${JOBS})"

# 1. Source: shallow clone, or fast-forward a cached clone.
if [ -d "$SRC/.git" ]; then
	git -C "$SRC" fetch --depth=1 origin "$REF"
	git -C "$SRC" checkout -f FETCH_HEAD
else
	git clone --depth=1 --branch "$REF" "$UPSTREAM" "$SRC"
fi
echo "upstream commit: $(git -C "$SRC" rev-parse HEAD)"

# 2. MIPS toolchain (uClibc 3.4.x cross compiler) via the upstream downloader.
log "Fetching MIPS toolchain"
( cd "$SRC/toolchain-mipsel" && sh ./dl_toolchain.sh )
[ -d "$SRC/toolchain-mipsel/toolchain-3.4.x" ] || die "toolchain directory missing after dl_toolchain.sh"

# 3. Pristine trunk (drops artefacts and patches from any previous run), then patch.
log "Resetting trunk and applying WrtMax patches"
git -C "$SRC" checkout -f -- trunk
git -C "$SRC" clean -fdq -- trunk
python3 "$ROOT/build/patches/01-defaults.py" "$TRUNK/user/shared/defaults.c"
python3 "$ROOT/build/patches/02-httpd-api.py" "$TRUNK"
python3 "$ROOT/build/patches/03-integration.py" "$TRUNK" "$ROOT"

# 4. WebUI: minify and place into the httpd www tree.
log "Staging WebUI"
bash "$ROOT/webui/build_webui.sh" "$TRUNK/user/www/wrtmax_webui"

# 5. Configuration: upstream K2P template first, WrtMax overrides second.
#    build_firmware_modify sources the file, so later assignments win.
log "Merging K2P configuration"
cat "$TRUNK/configs/templates/K2P.config" "$ROOT/build/menuconfig_k2p.config" \
	> "$TRUNK/configs/templates/$MODEL.config"

# 6. Compile. ccache wraps host tools; upstream cross-compiles via its toolchain paths.
log "Compiling firmware"
export CCACHE_DIR="${CCACHE_DIR:-$WORK/ccache}"
export PATH="/usr/lib/ccache:$PATH"
export MAKEFLAGS="-j${JOBS}"
cd "$TRUNK"
fakeroot ./build_firmware_modify "$MODEL"
cd "$ROOT"

# 7. Collect artefacts.
log "Collecting artefacts"
TRX="$(find "$TRUNK/images" -maxdepth 1 -name '*.trx' | head -n 1)"
[ -n "$TRX" ] || die "no .trx image produced; see build.log"
NAME="WrtMax_K2P_${VERSION}.trx"
cp -f "$TRX" "$OUT/$NAME"
( cd "$OUT" && sha256sum "$NAME" > "$NAME.sha256" )

# 8. Enforce the size budget (exits non-zero above 10485760 bytes).
log "Verifying image size"
bash "$ROOT/scripts/verify_size.sh" "$OUT/$NAME"

cp -f "$LOG" "$OUT/build.log"
log "Done: $OUT/$NAME"
