#!/bin/bash
#
# Copyright (c) 2019-2020 P3TERX <https://p3terx.com>
#
# File name: diy-part2.sh
# Description: OpenWrt DIY script part 2 (After Update feeds)
#

# 1. تعديل عنوان الـ IP الافتراضي (سيتم تأكيده لاحقاً عبر uci-defaults)
sed -i 's/192.168.1.1/192.168.1.20/g' package/base-files/files/bin/config_generate

# 2. تعديل اسم الراوتر الافتراضي إلى WrtMax
sed -i 's/ImmortalWrt/WrtMax/g' package/base-files/files/bin/config_generate

# 3. تفعيل 802.11k/v/r للتجوال السريع (خاص براوتر K2P)
sed -i 's/RRMEnable=0/RRMEnable=1/g' package/kernel/mt-drivers/mt_wifi/files/mt7615.1.2G.dat
sed -i 's/RRMEnable=0/RRMEnable=1/g' package/kernel/mt-drivers/mt_wifi/files/mt7615.1.5G.dat
sed -i 's/FtSupport=0/FtSupport=1/g' package/kernel/mt-drivers/mt_wifi/files/mt7615.1.2G.dat
sed -i 's/FtSupport=0/FtSupport=1/g' package/kernel/mt-drivers/mt_wifi/files/mt7615.1.5G.dat
echo 'WNMEnable=1' >> package/kernel/mt-drivers/mt_wifi/files/mt7615.1.2G.dat
echo 'WNMEnable=1' >> package/kernel/mt-drivers/mt_wifi/files/mt7615.1.5G.dat

# 4. نسخ مجلد الملفات المخصصة (الشعار، الإعدادات، البانر) إلى النظام
# ملاحظة: تأكد من أنك ترفع مجلد files إلى جذر المستودع
if [ -d "files" ]; then
    echo "Copying custom files overlay..."
    cp -a files/* package/base-files/files/
    chmod +x package/base-files/files/etc/uci-defaults/99-custom-settings
else
    echo "Warning: files directory not found!"
fi

# 5. إزالة حزمة اللغة الصينية لضمان بقاء النظام بالإنجليزية وتوفير المساحة
if [ -f .config ]; then
    sed -i '/CONFIG_PACKAGE_luci-i18n-base-zh-cn=y/d' .config
    sed -i '/CONFIG_LUCI_LANG_zh_Hans=y/d' .config
fi

echo "DIY part 2 completed successfully!"
