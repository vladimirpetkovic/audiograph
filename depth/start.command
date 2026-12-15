#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"

PYTHON="${PYTHON:-python3}"
if [ ! -x .venv/bin/python ]; then
    "$PYTHON" -m venv .venv
fi
.venv/bin/python -m pip install -r requirements.txt
if [[ " $* " != *" --synthetic "* ]]; then
    .venv/bin/python -m pip install 'cmake>=3.13,<4'
    CMAKE_BIN="$("$PWD/.venv/bin/python" -c 'import cmake; print(cmake.CMAKE_BIN_DIR)')"
    export PATH="$CMAKE_BIN:$PWD/.venv/bin:$PATH"
    if [[ "$(uname -s)" == Darwin ]] && command -v xcrun >/dev/null; then
        SDKROOT="${SDKROOT:-$(xcrun --show-sdk-path)}"
        export SDKROOT
        if [[ -f "$SDKROOT/usr/include/c++/v1/cstddef" ]]; then
            export CXXFLAGS="${CXXFLAGS:-} -isystem \"$SDKROOT/usr/include/c++/v1\""
        fi
    fi
    .venv/bin/python -m pip install 'record3d==1.4.1'
fi
exec .venv/bin/python bridge.py "$@"
