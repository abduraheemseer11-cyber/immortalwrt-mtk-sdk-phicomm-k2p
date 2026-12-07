# WrtMax Firmware Solutions — Phicomm K2P

ImmortalWrt-based AP firmware build project for **Phicomm K2P (MT7621A, 16 MB SPI-NOR)**.

## Build

1. Upload this repository to GitHub.
2. Open **Actions** and run **Build WrtMax K2P** (or push to `main`).
3. Download the `WrtMax-K2P-firmware` artifact.
4. Inspect `build-info.txt` and the SHA256 file before flashing.

The workflow uses the ImmortalWrt 24.10.5 ramips/mt7621 ImageBuilder and the
`phicomm_k2p` device profile. It does not compile a new kernel from source.
The exact ImageBuilder archive must remain available from the configured
ImmortalWrt download mirror.

## Firmware size limit

The workflow checks the resulting sysupgrade image and **fails if it exceeds
10,485,760 bytes (10 MiB)**. This is a build gate, not a promise: the actual image size
depends on the selected release, target profile and packages. Do not flash an
image if the workflow reports that it exceeds the limit.

## Target / hardware warning

This repository targets the official `phicomm_k2p` profile only. Verify the
router label, board revision and flash layout before flashing. Do not use it
on Phicomm K2, K2P B1/Broadcom variants, or another router that merely looks
similar. Keep a working Breed recovery path and a backup of the original
firmware.

## Default AP profile

- LAN management address: `192.168.1.20/24`
- DHCP server and DHCPv6 server: disabled
- WAN is merged into the LAN switch VLAN (all five Ethernet ports intended as LAN)
- 2.4 GHz: `AbduRaheem_2G`, open, channel 6, 20 MHz
- 5 GHz: `AbduRaheem_5G`, open, channel 36, 40 MHz
- STP enabled on the LAN bridge
- Country code default: `PA` (Panama); change this to the actual country before use
- Root password: empty, as requested
- Web management: HTTP on port 80

## Security warnings

This requested configuration is intentionally insecure:
- An open Wi-Fi network allows nearby users to join.
- An empty root password is unsafe. SSH password login is disabled in the
  generated defaults where supported; set a root password immediately.
- HTTP is unencrypted. Anyone on the same network may observe or alter the
  management session. Restrict management to a trusted wired segment.
- Do not expose port 80 or SSH to the public Internet.

The lightweight WrtMax page is a local status/configuration front end, not a
full LuCI replacement. The build intentionally excludes large LuCI packages
to protect the 16 MB flash budget. Advanced system administration remains
available through SSH after setting a password.

## Tx power and channel availability

The requested value `100` is not a valid 100 dBm radio power. The firmware
leaves transmit power at the radio/driver regulatory maximum and sets the
country code. Actual channels and EIRP are constrained by the hardware,
calibration data and local law. The channel selector lists the channels
reported by the running radio; it cannot enable illegal or unsupported
frequencies.

## Rogue DHCP protection

A transparent AP cannot safely guess which Ethernet port is the trusted
upstream DHCP path. An optional bridge nftables filter is included but is
**disabled by default**. To enable it, first identify the physical bridge
port connected to the trusted upstream router, then set it in
`/etc/config/wrtmax` as `trusted_uplink` and enable the service. Enabling it
with the wrong port can block legitimate DHCP replies and disconnect clients.

## Build contents

- `.github/workflows/build.yml` — GitHub Actions ImageBuilder workflow
- `files/` — defaults, branding and lightweight web interface
- `scripts/` — image size validation and build metadata
