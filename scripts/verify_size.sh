#!/usr/bin/env bash
#
# Enforces the 10 MiB image budget and prints a Kernel vs RootFS breakdown.
#
# usage: scripts/verify_size.sh <image.trx>
# exit:  0 within budget, 1 over budget or not a valid TRX image, 2 bad usage
set -euo pipefail

LIMIT=10485760
IMG="${1:-}"

if [ -z "$IMG" ]; then
	echo "usage: verify_size.sh <image.trx>" >&2
	exit 2
fi
if [ ! -f "$IMG" ]; then
	echo "ERROR: image not found: $IMG" >&2
	exit 1
fi

python3 - "$IMG" "$LIMIT" <<'PY'
import struct
import sys

path, limit = sys.argv[1], int(sys.argv[2])
with open(path, "rb") as fh:
    data = fh.read()
total = len(data)

print("== WrtMax image size report ==")
print("file:       %s" % path)
print("total:      %d bytes (%.2f MiB)" % (total, total / 1048576.0))
print("budget:     %d bytes (%.2f MiB)" % (limit, limit / 1048576.0))

# TRX v1 header: magic, total length, crc32, flags, version, three partition offsets.
if total < 28 or data[:4] != b"HDR0":
    print("ERROR: not a TRX image (missing HDR0 magic)")
    sys.exit(1)

magic, length, crc, flags, version, off0, off1, off2 = struct.unpack("<4sIIHHIII", data[:28])
print("trx:        length=%d crc32=0x%08x version=%d flags=0x%04x" % (length, crc, version, flags))
if length != total:
    print("WARNING: TRX length field (%d) differs from file size (%d)" % (length, total))

starts = sorted({off for off in (off0, off1, off2) if off and off < total})
if not starts or starts[0] != off0:
    starts = sorted(set([off0] + starts))

parts = []
for index, start in enumerate(starts):
    end = starts[index + 1] if index + 1 < len(starts) else total
    parts.append((start, end - start))

names = ["kernel", "rootfs", "extra"]
print("partitions:")
for index, (start, size) in enumerate(parts):
    name = names[index] if index < len(names) else "part%d" % index
    print("  %-8s offset=%-9d size=%-9d (%5.2f%% of image, %.2f MiB)"
          % (name, start, size, 100.0 * size / total, size / 1048576.0))
if len(parts) < 2:
    print("WARNING: fewer than two partitions detected; check the TRX layout")

if total > limit:
    print("FAIL: image exceeds the budget by %d bytes" % (total - limit))
    sys.exit(1)
print("PASS: %d bytes of headroom under the budget" % (limit - total))
PY
