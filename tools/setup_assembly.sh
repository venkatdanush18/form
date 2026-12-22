#!/usr/bin/env bash
# Kept for older instructions. The steps live in tools/setup.mjs, which also works on Windows.
exec node "$(dirname "${BASH_SOURCE[0]}")/setup.mjs" "$@"
