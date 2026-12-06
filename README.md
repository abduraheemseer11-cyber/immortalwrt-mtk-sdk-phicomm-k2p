# WrtMax K2P Padavan Custom Firmware

**WrtMax – FIRMWARE SOLUTIONS** · Support: **776 538 297**

A custom Padavan firmware for the **Phicomm K2P** (MediaTek MT7621A, 128 MB RAM, 16 MB flash), built from the upstream [rt-n56u](https://github.com/codingreality/rt-n56u) Padavan tree. It ships as a single `.trx` image that fits within 10 MiB (10485760 bytes) and is built entirely by GitHub Actions.

## Defaults

| Setting | Default |
|---|---|
| Operation mode | Access Point (`sw_mode=3`), WAN port bridged into the LAN (WAN-as-LAN) |
| Management address | `192.168.1.20`, mask `255.255.255.0`, gateway `192.168.1.1` (static) |
| LAN DHCP (DHCPv4) / DHCPv6 | Off. Clients get addresses from the main router |
| 2.4 GHz SSID | `AbduRaheem_2G`, open, channel 6, 20 MHz |
| 5 GHz SSID | `AbduRaheem_5G`, open, channel 36, 40 MHz |
| Transmit power / country | 100 % / `SA` (both radios) |
| Spanning Tree (STP) | On (`lan_stp=1`) |
| Rogue DHCP guard | On, log-only until an upstream router MAC is set |
| Open ports | TCP 80 only. TCP 22, 23, 443, 8080, 8443 are blocked (SSH opens only in a timed window) |
| Telecom management | `cwmpd` and `tr064` disabled |
| Administrator login | `admin` / `admin`. **Change it on first use** (System → Administrator password) |

## Operation modes

Select a mode under **Operation Modes**. A mode change takes effect after a reboot.

- **Access Point** (default): bridges wired and wireless clients on one LAN.
- **AP WDS (repeater)**: access point that also repeats a parent network over WDS.
- **Client** and **Client WDS**: join an upstream Wi-Fi network. These map to `rt_mode_x` values 3 and 4 and still need on-hardware confirmation (see below).

## Security

- **Spanning Tree** is enabled on the bridge by default to guard against loops.
- **Rogue DHCP protection** drops DHCP server replies (UDP source port 67) on the LAN that do not come from the whitelisted upstream router MAC. Until a MAC is entered, the rule only logs, so the guard cannot break DHCP during setup.
- **SSH** stays closed. Under **Security → Temporary SSH access**, open a window of 1 to 30 minutes. The first-boot watcher closes it automatically when it expires.
- **Login** uses the httpd Basic-auth mechanism. Some browsers may ask for credentials again after the sign-in form.

## WebUI

Open `http://192.168.1.20` in a browser. The single-page app has nine sections: Dashboard, Network, WiFi 2.4 GHz, WiFi 5 GHz, Operation Modes, Security, DHCP / DHCPv6, System, and About.

- Arabic and English, with right-to-left layout for Arabic.
- Light and dark themes using the WrtMax palettes. The logo switches variant with the theme.
- Responsive: the sidebar becomes an off-canvas menu below 900 px. The layout has 16 px gutters and no horizontal scrolling on phones.
- Vanilla JavaScript and CSS, no external dependencies.

## Building with GitHub Actions

Workflow: `.github/workflows/build-firmware.yml` (runner `ubuntu-22.04`, timeout 330 minutes).

| Trigger | Result |
|---|---|
| Push to `main` or pull request | Build; artifact `WrtMax_K2P_<version>` (`dev-<sha>` version) |
| Manual (`workflow_dispatch`) | Build with the `version` input you provide |
| Tag `v*` | Build, then publish a GitHub Release with the image and checksum |

Each run uploads three things from the build:

- `WrtMax_K2P_<version>.trx`: the firmware image.
- `WrtMax_K2P_<version>.trx.sha256`: the checksum.
- `build.log`: the full build log.

The toolchain (`toolchain-mipsel/dl_toolchain.sh`) and the ccache directory are cached between runs.

## Building locally

Requires Ubuntu 22.04 with the packages listed in the workflow's install step.

```bash
bash build/build.sh --version 1.0.0 --workdir .work --outdir dist
```

Environment variables:

- `RT_N56U_REF`: branch or tag of the upstream rt-n56u tree to clone. Default `master`. Commit SHAs are not accepted, because the clone uses `--branch`.
- `WRTMAX_VERSION`: version label, overridden by `--version`.

The build clones the upstream tree shallowly, applies the WrtMax patches, builds the WebUI, merges `build/menuconfig_k2p.config` into the K2P template, and runs `fakeroot ./build_firmware_modify K2P-WRTMAX`. Then it checks the image size.

## Size gate

`scripts/verify_size.sh <image.trx>` parses the TRX header and reports the total size, the budget, and the partition sizes. It exits with status 1 if the image exceeds `LIMIT=10485760` bytes, and with status 2 for usage errors. The CI build runs this gate before uploading anything.

## Repository layout

```
.github/workflows/build-firmware.yml   CI: build, size gate, artifacts, release on tag
build/build.sh                         Unified build driver
build/menuconfig_k2p.config            Kernel and package overrides for the K2P image
build/patches/01-defaults.py           Sets WrtMax NVRAM defaults in upstream defaults.c
build/patches/02-httpd-api.py          Registers the wrtmax.cgi API and the WebUI routes in httpd
build/patches/03-integration.py        Hooks the WebUI, the wrtmax module and first boot into the tree
build/patches/wrtmax_api.c             httpd API handler (validation, NVRAM writes, actions)
build/patches/wrtmax-module.mk         Installs the WrtMax helper scripts into the image
config/first_boot.sh                   First-boot setup, bridge, STP, sysctl, watchdog, SSH timer
config/iptables_rules.sh               Port lockdown and rogue DHCP guard
config/wrtmax-ctl.sh                   Helper: clients, site survey, backup, SSH window, reboot
config/nvram_defaults.txt              Reference list of the factory defaults
scripts/verify_size.sh                 10 MiB image size gate
scripts/package_webui.sh               Conservative minifier for the WebUI
webui/build_webui.sh                   Validates and packages the WebUI
webui/public/                          SPA, login page, styles, scripts, locales, logos
LICENSE                                GPL-2.0
```

## Verification status

**Checked in this repository:**

- All shell, Python, and JavaScript sources parse. Locales are valid JSON with 188 identical keys in English and Arabic. The SVG logos parse as XML.
- The httpd API handler was tested on the host with a harness of 53 cases. It covers input validation, restore atomicity (a bad line applies nothing), authentication, JSON escaping, and body-size limits.
- The size gate passes at exactly 10485760 bytes and fails at one byte more.
- The WebUI was run in headless Chromium against a mocked API. It covered all nine sections, Arabic with RTL, the dark theme, the phone layout (no horizontal overflow, topbar and off-canvas menu working in both directions), and the login error path. No JavaScript errors.
- The patch scripts were checked against upstream rt-n56u sources. Their anchors match, and they are idempotent.

**Not yet verified:** no firmware compile for MIPS has been run in this repository, and nothing has been tested on a device. The first GitHub Actions run is the first full build. Expect to confirm these on hardware:

- The Client and Client WDS mode mapping.
- The MT7621 watchdog feeder. It runs only if `/dev/watchdog` exists, and the stock 3.4 kernel config may not provide a driver for it.
- The exact output formats of the `iwpriv` survey and client commands used by `wrtmax-ctl`.

## Deviations from the specification

- The API is a C handler, `wrtmax.cgi`, registered in httpd's `mime_handlers` table, not a shell CGI under `/www/cgi-bin`. The rt-n56u httpd does not execute shell CGI.
- NVRAM names follow upstream: `rt_country_code`, `rt_auth_mode` (`open` or `psk`), `lan_proto_x`, and `lan_dhcpd_x`. `rt_wpa_mode` is not an open/secure switch.
- Factory reset sets `restore_defaults=1` and reboots, instead of erasing the MTD partition by hand.
- The apt package is `libgmp-dev`, because `libgmp3-dev` is not available on Ubuntu 22.04.
- The rogue DHCP guard is log-only until an upstream MAC is set. Enforcing an empty whitelist would block all DHCP.
- The SquashFS option is XZ (the upstream K2P kernel setting). The specification's LZMA is not used.
- The firmware reference is a branch or tag, not a commit SHA.

## First use checklist

1. Connect to `AbduRaheem_2G` or `AbduRaheem_5G`, or to a LAN port, and open `http://192.168.1.20`.
2. Sign in with `admin` / `admin` and change the password under **System**.
3. Under **Security**, enter the main router's MAC to enforce the rogue DHCP guard.
4. Review the Wi-Fi SSIDs and passwords under **WiFi 2.4 GHz** and **WiFi 5 GHz**. Open networks have no password, so consider switching to WPA2-PSK.

## Support

WrtMax – FIRMWARE SOLUTIONS · **776 538 297**

## License

GPL-2.0. See `LICENSE`.
