#!/usr/bin/env python3
"""Wire the WrtMax module into the rt-n56u build tree.

usage: 03-integration.py <trunk> <repo-root>

  * user/www/Makefile packages wrtmax_webui instead of the stock n56u_ribbon_fixed UI
  * user/Makefile builds the new user/wrtmax module (installs the WrtMax tools)
  * user/rc/rc.c runs /sbin/wrtmax-first-boot right before the stock
    /etc/storage/started_script.sh hook (that file has no upstream default)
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

    module = os.path.join(trunk, "user", "wrtmax")
    os.makedirs(module, exist_ok=True)
    shutil.copyfile(os.path.join(patches_dir, "wrtmax-module.mk"), os.path.join(module, "Makefile"))
    for source, target in MODULE_FILES.items():
        shutil.copyfile(os.path.join(repo, source), os.path.join(module, target))
    print("user/wrtmax module staged (%d files)" % (len(MODULE_FILES) + 1))


if __name__ == "__main__":
    main()
