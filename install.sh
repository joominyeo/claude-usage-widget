#!/usr/bin/env bash
set -euo pipefail

UUID="claude-code-usage@local"
EXT_DIR="${HOME}/.local/share/gnome-shell/extensions/${UUID}"
SRC_DIR="$(cd "$(dirname "$0")" && pwd)"

# GNOME Shell 45 changed how extensions are loaded, so there are two builds
# of the code: the top-level files for 42-44 and gnome45/ for 45 and later.
# The stylesheet, schema and icon are shared.
if ! command -v gnome-shell > /dev/null; then
    echo "gnome-shell was not found. This extension needs GNOME Shell 42 or later." >&2
    exit 1
fi
SHELL_VERSION="$(gnome-shell --version)"    # e.g. "GNOME Shell 46.0"
SHELL_MAJOR="$(sed -E 's/^[^0-9]*([0-9]+).*/\1/' <<< "${SHELL_VERSION}")"
if ! [[ "${SHELL_MAJOR}" =~ ^[0-9]+$ ]]; then
    echo "Could not read the GNOME Shell version from: ${SHELL_VERSION}" >&2
    exit 1
fi

if (( SHELL_MAJOR < 42 )); then
    echo "${SHELL_VERSION} is too old. This extension needs GNOME Shell 42 or later." >&2
    exit 1
elif (( SHELL_MAJOR < 45 )); then
    CODE_DIR="${SRC_DIR}"
else
    CODE_DIR="${SRC_DIR}/gnome45"
fi

echo "Installing Claude Code Usage extension for ${SHELL_VERSION}..."

mkdir -p "${EXT_DIR}/schemas" "${EXT_DIR}/icons"

cp "${CODE_DIR}/extension.js"  "${EXT_DIR}/"
cp "${CODE_DIR}/prefs.js"      "${EXT_DIR}/"
cp "${CODE_DIR}/metadata.json" "${EXT_DIR}/"
cp "${SRC_DIR}/stylesheet.css" "${EXT_DIR}/"
cp "${SRC_DIR}/schemas/"*.xml  "${EXT_DIR}/schemas/"
cp "${SRC_DIR}/icons/"*.svg    "${EXT_DIR}/icons/"

glib-compile-schemas "${EXT_DIR}/schemas/"

echo ""
echo "Installed to ${EXT_DIR}"

if ! grep -q "\"${SHELL_MAJOR}\"" "${CODE_DIR}/metadata.json"; then
    echo ""
    echo "Warning: ${SHELL_VERSION} is not in this extension's list of supported"
    echo "versions, so GNOME will show it as OUT OF DATE and will not load it."
fi

echo ""
echo "Next steps:"
echo "  1. Restart GNOME Shell:"
echo "     - X11:    press Alt+F2, type 'r', press Enter"
echo "     - Wayland: log out and log back in"
echo "  2. Enable the extension:"
echo "     gnome-extensions enable ${UUID}"
echo ""
echo "Or use GNOME Extensions app / Extension Manager to enable it."
