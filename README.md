# Claude Code Usage

Monitor your Claude Code usage from the top of your screen, with color-coded progress bars.

- **Linux** — a GNOME Shell extension for the top bar
- **macOS** — a menu bar app

![GNOME 42–49](https://img.shields.io/badge/GNOME-42--49-blue) ![macOS 13+](https://img.shields.io/badge/macOS-13%2B-blue)

## Screenshots

**Linux (GNOME)**

| Top bar indicator | Dropdown widget |
|---|---|
| ![Top bar showing Claude icon and usage percentage](screenshots/top_bar.png) | ![Dropdown showing 5-hour and 7-day usage with progress bars](screenshots/widget.png) |

**macOS**

![macOS menu bar item with the dropdown open, showing 5-hour and 7-day usage](screenshots/macos.png)

## Features

- Real-time 5-hour and 7-day usage tracking
- Color-coded progress bars (orange → red as usage increases)
- Optional green → yellow → red bar color instead (Linux)
- The top-bar bar pulses in red at 85% usage and above, at a speed you choose (Linux)
- Configurable display: percentage text, progress bar, or both
- Configurable refresh interval
- Dark and light appearance
- Two accounts: switch between the usage of two Claude Code logins, labelled by email address (Linux)

## Prerequisites

[Claude Code CLI](https://docs.anthropic.com/en/docs/claude-code) installed and logged in (`claude` command), plus:

- **Linux:** GNOME Shell 42 to 49 (e.g. Ubuntu 22.04 or 24.04). `gnome-shell --version` prints yours.
- **macOS:** macOS 13 or later, Apple silicon or Intel

## Install

The Linux packages are on this repository's [Releases](https://github.com/joominyeo/claude-usage-widget/releases) page. The macOS app is released from a separate private repository, [seoulrobotics/claude_usage_widget_top_bar](https://github.com/seoulrobotics/claude_usage_widget_top_bar/releases), which you need GitHub access to. Each has its own version number.

### Linux

Tested on Ubuntu 22.04 (GNOME Shell 42.9, X11 and Wayland) and Ubuntu 24.04 (GNOME Shell 46.0, Wayland).

GNOME Shell 45 changed how extensions are loaded, so the repository holds two builds of the extension: the top-level `extension.js` and `prefs.js` for GNOME 42 to 44, and `gnome45/` for GNOME 45 and later. The installer and the `.deb` packages pick the right one.

**1. Clone the repository:**

```bash
git clone https://github.com/joominyeo/claude-usage-widget.git
```

**2. Go into it:**

```bash
cd claude-usage-widget
```

**3. Run the installer.** It checks your GNOME Shell version and copies the matching build into your home folder; no `sudo` is needed:

```bash
./install.sh
```

**4. Restart GNOME Shell.** It only reads an extension's files when it starts, so this is also needed after updating the extension.

- **X11:** press `Alt+F2`, type `r`, press Enter
- **Wayland:** log out and log back in (or reboot). Wayland has no other way to restart the shell.

**5. Enable the extension.** Run this in a terminal on the desktop itself, as your normal user (not over SSH and not with `sudo`):

```bash
gnome-extensions enable claude-code-usage@local
```

**6. Check that it is running:**

```bash
gnome-extensions info claude-code-usage@local
```

The last line should say `State: ENABLED` (GNOME 42 to 44) or `State: ACTIVE` (GNOME 45 and later), and the usage indicator appears in the top bar.

**7. If the state is `INITIALIZED`,** all user extensions are switched off on your machine. Turn them back on; the indicator appears right away, without another restart:

```bash
gsettings set org.gnome.shell disable-user-extensions false
```

**8. If the state is `OUT OF DATE`,** the installed copy does not support your GNOME Shell version. See [Fixing an install on Wayland](#fixing-an-install-on-wayland).

#### Linux, from the .deb package

Use this instead of steps 1 to 3 to install the extension system-wide.

**1. Find your GNOME Shell version:**

```bash
gnome-shell --version
```

Each Linux release has two packages. Pick the one for your version:

| GNOME Shell | Ubuntu | Package |
|---|---|---|
| 42 to 44 | 22.04 | `gnome-shell-extension-claude-code-usage_<version>+gnome42_all.deb` |
| 45 to 49 | 24.04 and later | `gnome-shell-extension-claude-code-usage_<version>+gnome45_all.deb` |

**2. Download the package.** Either download it from the newest **Linux** release on the Releases page, or use the [GitHub CLI](https://cli.github.com/). Replace `2026.52.01` with the newest Linux version, and `gnome45` with `gnome42` on GNOME 42 to 44:

```bash
gh release download 2026.52.01 --repo joominyeo/claude-usage-widget --pattern '*gnome45*.deb'
```

**3. Install it.** Run this in the folder that holds the downloaded file:

```bash
sudo apt install ./gnome-shell-extension-claude-code-usage_*_all.deb
```

If `apt` reports unmet dependencies on `gnome-shell`, you downloaded the package for the other GNOME Shell version.

**4.** Continue with steps 4 to 8 above.

#### Fixing an install on Wayland

Use this when the extension is installed on a Wayland session but the indicator does not appear, or shows `!` instead of a percentage. Wayland itself needs no special setup. The failures seen on Wayland machines had these causes:

| Cause | What you see | Fixed by |
|---|---|---|
| GNOME Shell 45 or later (Ubuntu 24.04) with an older copy of the extension, which only supported GNOME 42 to 44 | State `OUT OF DATE` | Steps 2 and 3 |
| GNOME Shell not restarted since the install. Wayland cannot restart it in place, so `Alt+F2`, `r` does nothing | `Extension “claude-code-usage@local” does not exist`, or the old state stays | Step 3 |
| All user extensions switched off | State `INITIALIZED` | Step 5 |
| Claude Code installed as the snap package (`claude-code`), whose login an older copy of the extension did not read | Indicator shows `!` with a 401 or "credentials not found" error | Steps 2 and 3 |

**1. Check the session type and GNOME Shell version.** The first line should say `wayland`:

```bash
echo $XDG_SESSION_TYPE; gnome-shell --version
```

**2. Install the current version.** In your clone of the repository, get the latest code:

```bash
git pull
```

Then run the installer, which copies the build for your GNOME Shell version:

```bash
./install.sh
```

If you use the `.deb` instead, install the package that matches your GNOME Shell version (see [Linux, from the .deb package](#linux-from-the-deb-package)).

**3. Log out and log back in.** This is the only way to restart GNOME Shell on Wayland, and it is needed after every install or update. Save your work first; it closes all open apps.

**4. Enable the extension.** Run this on the desktop itself, as your normal user:

```bash
gnome-extensions enable claude-code-usage@local
```

**5. Turn user extensions on,** in case they are switched off:

```bash
gsettings set org.gnome.shell disable-user-extensions false
```

**6. Check the result:**

```bash
gnome-extensions info claude-code-usage@local
```

The last line should say `State: ACTIVE` (GNOME 45 and later) or `State: ENABLED` (GNOME 42 to 44), and the indicator shows a percentage in the top bar.

### macOS (.dmg)

**1. Download the disk image.** Either download `ClaudeCodeUsage-<version>.dmg` from the newest **macOS** release on the Releases page, or use the [GitHub CLI](https://cli.github.com/) (replace `2026.47.02` with the newest macOS version):

```bash
gh release download 2026.47.02 --repo seoulrobotics/claude_usage_widget_top_bar --pattern '*.dmg'
```

**2.** Open the `.dmg` and drag **Claude Code Usage** into **Applications**.

**3. Clear the download quarantine.** The app is not notarized by Apple, so do this once before the first launch:

```bash
xattr -dr com.apple.quarantine "/Applications/Claude Code Usage.app"
```

Or try to open the app, then allow it under **System Settings > Privacy & Security > Open Anyway**.

**4. Open the app:**

```bash
open "/Applications/Claude Code Usage.app"
```

It runs in the menu bar only (no Dock icon). Choose **Settings > Launch at Login** from its menu to start it automatically.

## Uninstall

### Linux

**1. Disable the extension:**

```bash
gnome-extensions disable claude-code-usage@local
```

**2. Remove it.** If you installed the `.deb`:

```bash
sudo apt remove gnome-shell-extension-claude-code-usage
```

If you installed from source with `install.sh`:

```bash
rm -rf ~/.local/share/gnome-shell/extensions/claude-code-usage@local
```

**3.** Restart GNOME Shell (same as install step 4).

### macOS

Quit the app from its menu and move it from Applications to the Trash.

## Settings

**Linux:** open settings from the dropdown menu, or run:

```bash
gnome-extensions prefs claude-code-usage@local
```

**macOS:** use the **Settings** submenu in the dropdown.

| Setting | Description | Default | Linux | macOS |
|---|---|---|---|---|
| Second account folder | The `CLAUDE_CONFIG_DIR` of a second Claude Code login, e.g. `~/.claude-work`. Empty for one account | (empty) | ✓ | — |
| Show usage for | Which of the two accounts the widget shows, listed by email address. Also switchable from the dropdown | First account | ✓ | — |
| Refresh interval | Seconds between API polls | 120 | ✓ | ✓ |
| Display mode | Text, bar, or both | Both | ✓ | ✓ |
| Panel metric | 5-hour, 7-day, or higher of both | Max | ✓ | ✓ |
| Show icon | Show the Claude icon next to the usage | On | ✓ | ✓ |
| Green-to-red color | Color the bars from green through yellow to red as usage rises, instead of darker shades of orange | Off | ✓ | — |
| Pulse at high usage | Pulse the top-bar bar in red while the panel metric is at 85% or above | On | ✓ | — |
| Pulse speed | Seconds for one pulse, 0.5 to 10; lower is faster | 3 | ✓ | — |
| Dark mode | Dark or light theme for the dropdown | On | ✓ | follows the system appearance |
| Proxy URL | Optional HTTP proxy for API requests | (empty) | ✓ | uses the system proxy settings |
| Launch at login | Start the app when you log in | Off | — | ✓ |

### Two accounts (Linux)

If you run a second Claude Code login with its own config folder, for example through an alias such as

```bash
alias claude2='CLAUDE_CONFIG_DIR="$HOME/.claude-work" claude'
```

enter that folder (`~/.claude-work`) as **Second account folder** in Settings. The dropdown then shows the email address of the account on display and a **Switch to …** item for the other one; **Show usage for** in Settings does the same. When the second account's token expires, the widget renews it by running `claude` with that `CLAUDE_CONFIG_DIR`.

## How It Works

The widget reads the OAuth token that Claude Code saved when you logged in, and polls the Anthropic usage API at the configured interval. It never stores or changes your credentials.

- **Linux:** the token is read from `~/.claude/.credentials.json`. The snap package of Claude Code (`claude-code`) keeps its login in `~/snap/claude-code/common/.claude/.credentials.json` instead, so the widget reads that file too. When both exist it uses the login that stays valid the longest, which is the one Claude Code used last.
- **macOS:** the token is read from the `Claude Code-credentials` item in your login Keychain (falling back to `~/.claude/.credentials.json`). macOS may ask once for permission to read that item.

The saved token expires every few hours. When the usage API rejects it (HTTP 401), the widget runs Claude Code once in the background:

```bash
claude -p ok --model haiku --system-prompt "Reply with the single word OK." --tools "" --disable-slash-commands --strict-mcp-config --no-session-persistence
```

For a login that belongs to the snap package, the widget runs `/snap/bin/claude-code` with the same arguments. Claude Code renews the token and saves it, and the widget reads it again. This sends one very small request, which counts towards your usage. If Claude Code cannot renew the token (the login itself has expired, or `claude` is not installed), it exits without asking anything and the widget shows the 401 error. It then waits 30 minutes before trying the same token again; **Refresh Now** retries straight away.

## Building

On Linux, this writes two packages to `dist/`, `gnome-shell-extension-claude-code-usage_<version>+gnome42_all.deb` for GNOME 42 to 44 and `..._<version>+gnome45_all.deb` for GNOME 45 and later:

```bash
./linux/build-deb.sh
```

On macOS with Xcode, this writes `dist/ClaudeCodeUsage-<version>.dmg`:

```bash
./macos/build.sh
```

The extension code exists twice, as `extension.js` and `prefs.js` at the top level (GNOME 42 to 44) and in `gnome45/` (GNOME 45 and later). Apart from how they import GNOME's modules and start up, the two are the same, so make every change in both.

The Linux version lives in `linux/VERSION`. To release, raise it, commit and push, then push a git tag equal to it: GitHub Actions builds both `.deb` packages and publishes them as a release. A tag that does not match `linux/VERSION` fails without publishing. Create the tag:

```bash
git tag 2026.52.01
```

Then push it:

```bash
git push origin 2026.52.01
```

## Troubleshooting

**"No OAuth token" or "credentials not found" error**
Make sure Claude Code CLI is installed, then run `claude` in your terminal and complete the login flow.

**"Authentication failed (401)" error**
The widget already tried to renew the token by running `claude` in the background, and that did not work. Run `claude` in a terminal and log in again, then click "Refresh Now".

**Either error although Claude Code works in the terminal (Linux)**
Claude Code is keeping its login somewhere the widget does not look. The widget reads `~/.claude/` and the snap package's `~/snap/claude-code/common/.claude/` (see [How It Works](#how-it-works)); an old version of the extension reads only the first. Update the extension and restart GNOME Shell: steps 2 and 3 of [Fixing an install on Wayland](#fixing-an-install-on-wayland).

**Extension not appearing after install (Linux)**
Follow [Fixing an install on Wayland](#fixing-an-install-on-wayland). The same causes and steps apply on X11, except that step 3 becomes `Alt+F2`, `r`, Enter. The switch from step 5 is also at the top of the **GNOME Extensions** app.

**"Claude Code Usage is damaged" or "cannot be opened" (macOS)**
Run the `xattr` command from the install steps, then open the app again.

**Progress bar empty despite usage**
Click "Refresh Now" in the dropdown, or check for errors in the status line.

## License

Copyright © 2026 Cai Yeo. All rights reserved.
