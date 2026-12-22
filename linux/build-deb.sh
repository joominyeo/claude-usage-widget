#!/usr/bin/env bash
# Builds two .deb packages into dist/: one for GNOME Shell 42 to 44 (the
# top-level code) and one for GNOME Shell 45 to 49 (gnome45/).
set -euo pipefail
umask 022

PKG="gnome-shell-extension-claude-code-usage"
UUID="claude-code-usage@local"
SRC_DIR="$(cd "$(dirname "$0")/.." && pwd)"
DIST_DIR="${SRC_DIR}/dist"
VERSION="$(tr -d '[:space:]' < "${SRC_DIR}/linux/VERSION")"

if ! [[ "${VERSION}" =~ ^[0-9]+(\.[0-9]+)*$ ]]; then
    echo "linux/VERSION is not a dotted number: '${VERSION}'" >&2
    exit 1
fi
for tool in dpkg-deb glib-compile-schemas; do
    if ! command -v "${tool}" > /dev/null; then
        echo "${tool} was not found (Ubuntu packages: dpkg, libglib2.0-bin)." >&2
        exit 1
    fi
done

WORK_DIR="$(mktemp -d)"
trap 'rm -rf "${WORK_DIR}"' EXIT
mkdir -p "${DIST_DIR}"

# build <name> <code folder> <first GNOME version> <first unsupported version>
build() {
    local name="$1" code="$2" min="$3" max="$4"
    local root="${WORK_DIR}/${name}"
    local ext="${root}/usr/share/gnome-shell/extensions/${UUID}"
    local full="${VERSION}+${name}"
    local out="${DIST_DIR}/${PKG}_${full}_all.deb"

    install -d "${root}/DEBIAN" "${ext}/schemas" "${ext}/icons"
    install -m 644 "${code}/extension.js" "${code}/prefs.js" \
        "${code}/metadata.json" "${SRC_DIR}/stylesheet.css" "${ext}/"
    install -m 644 "${SRC_DIR}"/schemas/*.xml "${ext}/schemas/"
    install -m 644 "${SRC_DIR}"/icons/*.svg "${ext}/icons/"
    glib-compile-schemas --strict "${ext}/schemas"

    # "~" sorts before everything, so 45~beta counts as 45, not as 44.
    cat > "${root}/DEBIAN/control" <<EOF
Package: ${PKG}
Version: ${full}
Section: gnome
Priority: optional
Architecture: all
Maintainer: Cai Yeo <joominyeo@users.noreply.github.com>
Installed-Size: $(du -sk --apparent-size "${root}/usr" | cut -f1)
Depends: gnome-shell (>= ${min}~), gnome-shell (<< ${max}~)
Homepage: https://github.com/joominyeo/claude-usage-widget
Description: Claude Code usage in the GNOME top bar
 Shows the 5-hour and 7-day usage of a Claude Code login in the GNOME Shell
 top bar, with color-coded progress bars. Needs the Claude Code CLI,
 installed and logged in.
 .
 This build is for GNOME Shell ${min} to $((max - 1)).
EOF

    dpkg-deb --root-owner-group -Zxz --build "${root}" "${out}"
}

build gnome42 "${SRC_DIR}"         42 45
build gnome45 "${SRC_DIR}/gnome45" 45 50
