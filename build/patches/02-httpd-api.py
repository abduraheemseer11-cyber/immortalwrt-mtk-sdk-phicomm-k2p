#!/usr/bin/env python3
"""Integrate the WrtMax management API into the rt-n56u httpd.

usage: 02-httpd-api.py <trunk>

The rt-n56u httpd does not execute shell CGI scripts. It dispatches URLs to C
handlers registered in mime_handlers[] (web_ex.c). This patch therefore:

  * copies wrtmax_api.c into user/httpd/ and #includes it in web_ex.c,
  * registers wrtmax.cgi (JSON API), wrtmax-backup.txt (config backup) and
    the static WebUI types, all behind the httpd Basic-auth gate,
  * makes "/" serve index.html instead of index.asp.
"""
import os
import shutil
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
INCLUDE = '#include "wrtmax_api.c"\n'
MARK = "struct mime_handler mime_handlers[] = {\n"
TABLE = (
    "\t/* WrtMax management API and WebUI static types (see wrtmax_api.c) */\n"
    '\t{ "wrtmax.cgi*", "application/json", no_cache_IE, do_wrtmax_input, do_wrtmax_output, 1 },\n'
    '\t{ "wrtmax-backup.txt*", "application/force-download", NULL, NULL, do_wrtmax_backup, 1 },\n'
    '\t{ "**.html", "text/html", NULL, NULL, do_file, 1 },\n'
    '\t{ "**.css", "text/css", NULL, NULL, do_file, 1 },\n'
    '\t{ "**.js", "text/javascript", NULL, NULL, do_file, 1 },\n'
    '\t{ "**.json", "application/json", NULL, NULL, do_file, 1 },\n'
)


def read(path):
    with open(path, encoding="utf-8", errors="surrogateescape") as fh:
        return fh.read()


def write(path, text):
    with open(path, "w", encoding="utf-8", errors="surrogateescape") as fh:
        fh.write(text)


def main():
    if len(sys.argv) != 2:
        sys.exit("usage: 02-httpd-api.py <trunk>")
    trunk = sys.argv[1]
    httpd = os.path.join(trunk, "user", "httpd")
    web_ex = os.path.join(httpd, "web_ex.c")
    httpd_c = os.path.join(httpd, "httpd.c")

    for path in (web_ex, httpd_c):
        if not os.path.isfile(path):
            sys.exit("missing upstream file: %s" % path)

    shutil.copyfile(os.path.join(HERE, "wrtmax_api.c"), os.path.join(httpd, "wrtmax_api.c"))

    text = read(web_ex)
    if INCLUDE not in text:
        if text.count(MARK) != 1:
            sys.exit("mime_handlers anchor not found exactly once in web_ex.c")
        text = text.replace(MARK, INCLUDE + "\n" + MARK + TABLE, 1)
        write(web_ex, text)
        print("web_ex.c: WrtMax API included and registered")
    else:
        print("web_ex.c: already patched")

    index_old = 'file = "index.asp";'
    text = read(httpd_c)
    if text.count(index_old) == 1:
        write(httpd_c, text.replace(index_old, 'file = "index.html";', 1))
        print("httpd.c: default document is index.html")
    elif text.count('file = "index.html";') == 1:
        print("httpd.c: already patched")
    else:
        sys.exit("default document anchor not found in httpd.c")


if __name__ == "__main__":
    main()
