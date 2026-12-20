#!/bin/sh
# Only server-rendered print documents, never a user-controlled URL.
set -eu
for arg do last=$arg; done
case "$last" in file:///tmp/s2-print-*/print.html) ;; *) exit 64;; esac
exec /usr/bin/chromium-headless-shell --no-sandbox --disable-dev-shm-usage \
  --disable-extensions --disable-javascript --host-resolver-rules="MAP * ~NOTFOUND" "$@"
