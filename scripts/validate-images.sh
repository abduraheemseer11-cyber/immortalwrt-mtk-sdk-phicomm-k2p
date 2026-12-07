#!/usr/bin/env bash
set -euo pipefail
dir="${1:-output}"
limit="${2:-10000000}"
shopt -s nullglob
images=("$dir"/*phicomm_k2p*sysupgrade*.bin)
if ((${#images[@]} == 0)); then
  echo "ERROR: no phicomm_k2p sysupgrade image found in $dir" >&2
  exit 1
fi
{
  echo "WrtMax Phicomm K2P build"
  echo "Target: ramips/mt7621"
  echo "Profile: phicomm_k2p"
  echo "Maximum allowed image size: ${limit} bytes"
  for image in "${images[@]}"; do
    size=$(stat -c '%s' "$image")
    echo "Image: $(basename "$image")"
    echo "Size: ${size} bytes"
    if (( size > limit )); then
      echo "ERROR: image exceeds 10 MB limit" >&2
      exit 1
    fi
    file "$image"
  done
} 
