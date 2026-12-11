# WrtMax Firmware for Phicomm K2P

Welcome to the **WrtMax** custom firmware project for the Phicomm K2P. 

This repository builds a highly customized version of **ImmortalWrt (18.06-k5.4)** tailored specifically for the K2P hardware (MT7621 + MT7615). It includes the MTK SDK Hardware NAT (HWNAT) for maximum performance.

---

## ⚠️ CRITICAL SECURITY WARNINGS
This firmware is configured out-of-the-box to act as a **Dumb Access Point (AP)** with open networks. Please read carefully:

1. **No Password:** The Web UI (LuCI) and SSH login use `root` with **NO PASSWORD**. You must set a password immediately after the first login via the Web UI.
2. **Open Wi-Fi:** The Wi-Fi networks are **OPEN** (no encryption). Anyone nearby can connect. Set a WPA2/WPA3 password immediately.
3. **Restricted Ports:** The firewall is configured to **REJECT** all incoming traffic on the LAN interface, **except** for Port `80` (HTTP) and Port `443` (HTTPS). Port 22 (SSH) is **CLOSED**. You can only manage the router via the Web UI.

---

## 🌟 Custom Features (WrtMax Edition)

- **Branding:** Custom WrtMax logo and SSH banner.
- **Language:** English only (Chinese language packages are removed to save space).
- **IP Address:** `192.168.1.20` (Static).
- **Network Mode:** The WAN port is merged into the LAN bridge. The router acts as a pure wireless switch/AP.
- **DHCP:** Disabled on the LAN interface. (Your main router must provide IP addresses via DHCP).
- **Wi-Fi 2.4GHz:** 
  - SSID: `AbduRaheem_2G` (Open)
  - Channel: `6` | Width: `20MHz` | TX Power: `30dBm`
- **Wi-Fi 5GHz:** 
  - SSID: `ABDURAHEEM_5G` (Open)
  - Channel: `36` | Width: `40MHz` | TX Power: `24dBm`

### 📦 Included Core Packages
Based on the original K2P build, this firmware includes:
- **Proxy Tools:** `luci-app-ssr-plus` (or `passwall` depending on the seed used), `xray-core`, `ipt2socks`, `ChinaDNS-NG`.
- **Network/IPTV:** `luci-app-mwan3`, `luci-app-udpxy`, `luci-app-upnp`, `luci-app-ddns`.
- **Performance:** MTK SDK HWNAT, TCP BBR, Fullcone NAT, `zram-swap`.
- **Roaming:** 802.11k/v/r enabled.

---

## 💾 How to Flash

The flashing procedure is the same as standard OpenWrt for the K2P.
If you are using the **Breed bootloader** (highly recommended), select the **"Generic" (公版)** flash layout during the flashing process.

1. Download the `squashfs-sysupgrade.bin` or `factory.bin` from the **Actions** artifacts or **Releases** page.
2. Access your Breed Web UI (usually `192.168.1.1`).
3. Upload the firmware and ensure the layout is set to "Generic".
4. Wait for the router to reboot.
5. Connect to the router at `http://192.168.1.20` to access the LuCI Web UI.

---

## 🛠️ Build Information

This firmware is compiled automatically using GitHub Actions. 

- **Source:** `padavanonly/immortalwrt` (Linux 5.10)
- **Target:** `ramips/mt7621` (Phicomm K2P)
- **Build Environment:** Ubuntu 22.04

---

## 🙏 Credits & Acknowledgments

This project is a customized fork based on the great work of the OpenWrt community:
- [KevinMX/actions-immortalwrt-mtk-sdk-phicomm-k2p](https://github.com/KevinMX/actions-immortalwrt-mtk-sdk-phicomm-k2p) - The base repository.
- [padavanonly/immortalwrt](https://github.com/padavanonly/immortalwrt) - MTK SDK HWNAT support.
- [P3TERX/Actions-OpenWrt](https://github.com/P3TERX/Actions-OpenWrt) - The CI template.
- [MeIsReallyBa](https://github.com/meisreallyba) and the Chinese OpenWrt community for the K2P MT76 drivers.
- [OpenWrt](https://github.com/openwrt/openwrt) and [ImmortalWrt](https://github.com/immortalwrt).

## License
[MIT](https://github.com/P3TERX/Actions-OpenWrt/blob/main/LICENSE) © P3TERX
