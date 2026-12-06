#!/usr/bin/env python3
"""Wire the WrtMax module into the rt-n56u build tree.

usage: 03-integration.py <trunk> <repo-root>

  * user/www/Makefile packages wrtmax_webui instead of the stock n56u_ribbon_fixed UI
  * user/Makefile builds the new user/wrtmax module (installs the WrtMax tools)
  * user/rc/rc.c runs /sbin/wrtmax-first-boot right before the stock
    /etc/storage/started_script.sh hook (that file has no upstream default)
  * user/dropbear/Makefile gets --disable-zlib so the SSH server does not
    require libz during the build (the K2P menuconfig disables every package
    that would otherwise pull zlib in, so Dropbear's configure test fails with
    "zlib missing"; Dropbear works fine without SSH compression).
"""
import os
import re
import shutil
import sys

MODULE_FILES = {
    "config/first_boot.sh": "wrtmax-first-boot",
    "config/iptables_rules.sh": "wrtmax-firewall",
    "config/wrtmax-ctl.sh": "wrtmax-ctl",
    "config/nvram_defaults.txt": "nvram_defaults.txt",
}


def read(path):
    with open(path, encoding="utf-8", errors="surrogateescape") as fh:
        return fh.read()


def write(path, text):
    with open(path, "w", encoding="utf-8", errors="surrogateescape") as fh:
        fh.write(text)


def sub_once(path, pattern, repl, label, flags=re.M):
    text = read(path)
    new, count = re.subn(pattern, repl, text, flags=flags)
    if count != 1:
        sys.exit("%s: expected one match in %s, found %d" % (label, path, count))
    write(path, new)
    print("%s: patched" % label)


def patch_dropbear_no_zlib(trunk):
    """Append --disable-zlib to every ./configure invocation in dropbear.

    Rationale: the K2P menuconfig disables every optional package that used
    to drag zlib into the target tree, so Dropbear's `checking for deflate in
    -lz` probe fails and aborts the whole build. Dropbear's SSH compression is
    optional; disabling it keeps the build self-contained and shaves a few
    KiB off the image.
    """
    db_mk = os.path.join(trunk, "user", "dropbear", "Makefile")
    if not os.path.isfile(db_mk):
        print("dropbear/Makefile: not present; skipping zlib patch")
        return

    text = read(db_mk)
    if "--disable-zlib" in text:
        print("dropbear/Makefile: --disable-zlib already present")
        return

    # Match ./configure when followed by whitespace, semicolon, line
    # continuation, or end of line. Guard against double-insertion just in
    # case a future upstream already carries the flag on some branches.
    new, count = re.subn(
        r'(\./configure)(?=[\s;\\]|$)',
        r'\1 --disable-zlib',
        text,
    )
    if count == 0:
        sys.exit("dropbear/Makefile: ./configure anchor not found in %s" % db_mk)

    write(db_mk, new)
    print("dropbear/Makefile: patched (--disable-zlib added to %d configure call(s))" % count)


def main():
    if len(sys.argv) != 3:
        sys.exit("usage: 03-integration.py <trunk> <repo-root>")
    trunk, repo = sys.argv[1], sys.argv[2]
    patches_dir = os.path.join(repo, "build", "patches")

    www_mk = os.path.join(trunk, "user", "www", "Makefile")
    sub_once(www_mk, r"^WEBUI_NAME=n56u_ribbon_fixed\s*$", "WEBUI_NAME=wrtmax_webui",
             "www Makefile WEBUI_NAME")

    user_mk = os.path.join(trunk, "user", "Makefile")
    sub_once(user_mk, r"^(dir_y\s+\+=\s+www[ \t]*)$",
             r"\1\ndir_y\t\t\t\t\t\t+= wrtmax", "user Makefile dir_y")

    rc_c = os.path.join(trunk, "user", "rc", "rc.c")
    sub_once(rc_c, r'^([ \t]*)system\("/etc/storage/started_script\.sh &"\);',
             r'\1system("/sbin/wrtmax-first-boot &");\n\1system("/etc/storage/started_script.sh &");',
             "rc.c first-boot hook")

    patch_dropbear_no_zlib(trunk)

    module = os.path.join(trunk, "user", "wrtmax")
    os.makedirs(module, exist_ok=True)
    shutil.copyfile(os.path.join(patches_dir, "wrtmax-module.mk"), os.path.join(module, "Makefile"))
    for source, target in MODULE_FILES.items():
        shutil.copyfile(os.path.join(repo, source), os.path.join(module, target))
    print("user/wrtmax module staged (%d files)" % (len(MODULE_FILES) + 1))


if __name__ == "__main__":
    main()
