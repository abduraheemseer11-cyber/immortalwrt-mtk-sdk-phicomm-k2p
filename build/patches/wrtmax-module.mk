# WrtMax module for the rt-n56u romfs pass. Installs the WrtMax tools into the image.
# Source files are staged here by build/patches/03-integration.py.
ifndef ROOTDIR
ROOTDIR=../..
endif

all:

clean:

romfs:
	$(ROMFSINST) /sbin/wrtmax-first-boot
	$(ROMFSINST) /sbin/wrtmax-firewall
	$(ROMFSINST) /sbin/wrtmax-ctl
	$(ROMFSINST) /etc_ro/wrtmax/nvram_defaults.txt
