'use strict';

const { GLib, GObject, Gio, St, Clutter, Soup } = imports.gi;
const Main = imports.ui.main;
const PanelMenu = imports.ui.panelMenu;
const PopupMenu = imports.ui.popupMenu;
const ExtensionUtils = imports.misc.extensionUtils;

const API_URL = 'https://api.anthropic.com/api/oauth/usage';

// When the usage API rejects the saved token (HTTP 401), Claude Code is run
// once without a terminal. It renews an expired token by itself and saves it
// back to the credentials file; if the login is gone it exits straight away
// instead of asking to log in. The arguments keep that one request as small
// as possible: cheapest model, one-line system prompt, no tools, no MCP
// servers, nothing saved to the session history.
const RENEW_ARGS = [
    '-p', 'ok',
    '--model', 'haiku',
    '--system-prompt', 'Reply with the single word OK.',
    '--tools', '',
    '--disable-slash-commands',
    '--strict-mcp-config',
    '--no-session-persistence',
];
const RENEW_TIMEOUT_S = 60;        // kill Claude Code if it takes longer
const RENEW_RETRY_S = 30 * 60;     // wait before retrying a token it could not renew

// From this usage (percent) upwards the panel bar turns red and pulses.
const PULSE_THRESHOLD = 85;
const PULSE_MIN_OPACITY = 70;      // of 255, at the dim end of a pulse

// Bar color for the "color-gradient" setting: [usage %, [r, g, b]] stops,
// blended in between.
const GRADIENT_STOPS = [
    [0,   [76, 175, 80]],      // green
    [50,  [242, 192, 55]],     // yellow
    [100, [229, 57, 53]],      // red
];

function gradientColor(usage) {
    const u = Math.min(100, Math.max(0, usage));
    let i = 1;
    while (i < GRADIENT_STOPS.length - 1 && u > GRADIENT_STOPS[i][0]) i++;
    const [u0, c0] = GRADIENT_STOPS[i - 1];
    const [u1, c1] = GRADIENT_STOPS[i];
    const t = (u - u0) / (u1 - u0);
    return '#' + c0.map((c, k) => Math.round(c + (c1[k] - c) * t)
        .toString(16).padStart(2, '0')).join('');
}

// Detect Soup version once — GNOME 42-44 ship Soup 2.4,
// but we handle Soup 3 for forward-compatibility.
const SOUP3 = Soup.get_major_version && Soup.get_major_version() >= 3;

var ClaudeUsageIndicator = GObject.registerClass(
class ClaudeUsageIndicator extends PanelMenu.Button {
    _init() {
        // 0.5 = centre the dropdown under the panel button
        // (0.0 hangs it off to the right of the button's midpoint).
        super._init(0.5, 'Claude Code Usage');

        this._extPath = ExtensionUtils.getCurrentExtension().path;
        this._settings = ExtensionUtils.getSettings();
        this._session = this._createSession();
        this._lastData = null;
        this._pulseMs = 0;            // length of the running pulse, 0 = none
        this._renewProc = null;       // running Claude Code process, if any
        this._renewTimeoutId = null;
        this._renewFailed = null;     // { token, at } of the last failed renewal
        this._destroyed = false;

        // ---- Panel indicator ----
        this._box = new St.BoxLayout({ style_class: 'panel-status-menu-box' });

        this._icon = new St.Icon({
            gicon: Gio.icon_new_for_string(
                GLib.build_filenamev([this._extPath, 'icons', 'claude-symbolic.svg'])),
            style_class: 'system-status-icon',
            icon_size: 16,
        });
        this._box.add_child(this._icon);

        this._panelBarBg = new St.Widget({
            style_class: 'claude-panel-bar-bg',
            y_align: Clutter.ActorAlign.CENTER,
        });
        this._panelBar = new St.Widget({ style_class: 'claude-panel-bar usage-low' });
        this._panelBarBg.add_child(this._panelBar);
        this._box.add_child(this._panelBarBg);

        this._label = new St.Label({
            text: '\u2014',   // em dash
            y_align: Clutter.ActorAlign.CENTER,
            style_class: 'claude-panel-label',
        });
        this._box.add_child(this._label);
        this.add_child(this._box);

        // ---- Dropdown ----
        this._buildMenu();
        this._applyDisplayMode();
        this._applyIconVisibility();

        // ---- React to settings changes ----
        const redraw = () => {
            if (this._lastData) this._updateDisplay(this._lastData);
        };
        this._sigIds = [
            this._settings.connect('changed::refresh-interval', () => this._restartTimer()),
            this._settings.connect('changed::display-mode',     () => {
                this._applyDisplayMode();
                redraw();   // a hidden bar does not pulse
            }),
            this._settings.connect('changed::show-icon',        () => this._applyIconVisibility()),
            this._settings.connect('changed::dark-mode',        () => this._applyTheme()),
            this._settings.connect('changed::proxy-url',        () => this._recreateSession()),
            this._settings.connect('changed::panel-metric',     redraw),
            this._settings.connect('changed::color-gradient',   redraw),
            this._settings.connect('changed::pulse-enabled',    redraw),
            this._settings.connect('changed::pulse-period',     redraw),
        ];

        // ---- Theme ----
        this._applyTheme();

        // ---- Go ----
        this._refreshUsage();
        this._startTimer();
    }

    // ================================================================
    //  Session helpers
    // ================================================================

    _createSession() {
        const session = new Soup.Session();
        const proxy = this._settings.get_string('proxy-url').trim();
        if (proxy) {
            try {
                session.proxy_resolver =
                    Gio.SimpleProxyResolver.new(proxy, null);
            } catch (e) {
                log(`Claude Usage: bad proxy "${proxy}": ${e.message}`);
            }
        }
        return session;
    }

    _recreateSession() {
        if (this._session) this._session.abort();
        this._session = this._createSession();
        this._refreshUsage();
    }

    // ================================================================
    //  Menu
    // ================================================================

    _buildMenu() {
        this._fiveHour  = this._addSection('5-Hour Usage');
        this._addItem(new PopupMenu.PopupSeparatorMenuItem());
        this._sevenDay  = this._addSection('7-Day Usage');
        this._addItem(new PopupMenu.PopupSeparatorMenuItem());

        // Status row (hidden until an error occurs)
        this._statusItem = new PopupMenu.PopupBaseMenuItem({
            reactive: false, can_focus: false,
        });
        this._statusLabel = new St.Label({
            text: '', style_class: 'claude-status-label',
        });
        this._statusItem.add_child(this._statusLabel);
        this._addItem(this._statusItem);
        this._statusItem.visible = false;

        // Refresh
        const refresh = new PopupMenu.PopupMenuItem('Refresh Now');
        refresh.connect('activate', () => this._refreshUsage(true));
        this._addItem(refresh);

        // Settings
        const prefs = new PopupMenu.PopupMenuItem('Settings');
        prefs.connect('activate', () => ExtensionUtils.openPrefs());
        this._addItem(prefs);
    }

    // Every menu item reserves a slot on its leading edge for an
    // ornament (check mark / radio dot). Nothing here uses one, so the
    // empty slot just pushes the content off-centre. Hide it and let
    // .claude-menu-item in the stylesheet set equal padding instead.
    _addItem(item) {
        if (item._ornamentLabel) item._ornamentLabel.hide();
        item.add_style_class_name('claude-menu-item');
        this.menu.addMenuItem(item);
    }

    _addSection(title) {
        const box = new St.BoxLayout({
            style_class: 'claude-usage-section', vertical: true,
        });

        const header = new St.BoxLayout({ vertical: false });
        header.add_child(new St.Label({
            text: title, style_class: 'claude-section-title',
        }));
        const pct = new St.Label({
            text: '\u2014', style_class: 'claude-percent-label',
            x_expand: true, x_align: Clutter.ActorAlign.END,
        });
        header.add_child(pct);
        box.add_child(header);

        const bg = new St.Widget({ style_class: 'claude-progress-bg' });
        const bar = new St.Widget({ style_class: 'claude-progress-bar usage-low' });
        bg.add_child(bar);
        box.add_child(bg);

        const reset = new St.Label({ text: '', style_class: 'claude-reset-label' });
        box.add_child(reset);

        const item = new PopupMenu.PopupBaseMenuItem({
            reactive: false, can_focus: false,
        });
        item.add_child(box);
        this._addItem(item);

        return { pct, bg, bar, reset };
    }

    // ================================================================
    //  Display-mode / icon toggles
    // ================================================================

    _applyDisplayMode() {
        const m = this._settings.get_string('display-mode');
        this._panelBarBg.visible = (m === 'bar' || m === 'both');
        this._label.visible      = (m === 'text' || m === 'both');
    }

    _applyIconVisibility() {
        this._icon.visible = this._settings.get_boolean('show-icon');
    }

    _applyTheme() {
        const dark = this._settings.get_boolean('dark-mode');
        // In GNOME 42, menu.box is the popup-menu-content element
        // that holds both the background and the menu items.
        const box = this.menu.box;
        if (dark) {
            box.remove_style_class_name('claude-light');
            box.add_style_class_name('claude-dark');
        } else {
            box.remove_style_class_name('claude-dark');
            box.add_style_class_name('claude-light');
        }
    }

    // ================================================================
    //  Timer
    // ================================================================

    _startTimer() {
        const s = this._settings.get_int('refresh-interval');
        this._timerId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, s, () => {
            this._refreshUsage();
            return GLib.SOURCE_CONTINUE;
        });
    }

    _stopTimer() {
        if (this._timerId) {
            GLib.source_remove(this._timerId);
            this._timerId = null;
        }
    }

    _restartTimer() { this._stopTimer(); this._startTimer(); }

    // ================================================================
    //  Data fetching
    // ================================================================

    // `manual` is true for "Refresh Now": it lifts the wait after a failed
    // login renewal, so the renewal is tried again straight away.
    _refreshUsage(manual = false) {
        if (manual) this._renewFailed = null;
        this._readToken((token, claude) => this._fetchApi(token, claude));
    }

    // The folders Claude Code may keep its saved login in, each with the
    // command that renews that login (null = look for "claude"). The snap
    // package runs with a home folder of its own, so its login is not in
    // ~/.claude and only its own command can renew it.
    _loginSources() {
        const configDir = GLib.getenv('CLAUDE_CONFIG_DIR');
        if (configDir) return [{ dir: configDir, claude: null }];

        const home = GLib.get_home_dir();
        return [
            { dir: GLib.build_filenamev([home, '.claude']), claude: null },
            {
                dir: GLib.build_filenamev(
                    [home, 'snap', 'claude-code', 'common', '.claude']),
                claude: '/snap/bin/claude-code',
            },
        ];
    }

    // Reads every saved login and passes the token that stays valid the
    // longest, with the command that renews it, to `callback`. That is the
    // login Claude Code used last; one left behind by an install that is no
    // longer used has long expired. With no login at all the problem is
    // shown as an error and `callback` is not called.
    _readToken(callback) {
        const sources = this._loginSources();
        const logins = [];
        let error = null;      // what is wrong with the first, usual folder
        let pending = sources.length;

        sources.forEach((source, index) => {
            const file = Gio.File.new_for_path(
                GLib.build_filenamev([source.dir, '.credentials.json']));

            file.load_contents_async(null, (f, res) => {
                try {
                    const [, bytes] = f.load_contents_finish(res);
                    const json = JSON.parse(new TextDecoder().decode(bytes));
                    const oauth = json.claudeAiOauth;
                    if (oauth && oauth.accessToken) {
                        logins.push({
                            token: oauth.accessToken,
                            expiresAt: Number(oauth.expiresAt) || 0,
                            claude: source.claude,
                        });
                    } else if (index === 0) {
                        error = 'No OAuth token — run "claude" to log in';
                    }
                } catch (e) {
                    // Only the usual folder is reported; the others need not exist.
                    if (index === 0) {
                        const missing = e.matches &&
                            e.matches(Gio.IOErrorEnum, Gio.IOErrorEnum.NOT_FOUND);
                        error = missing
                            ? '~/.claude/.credentials.json not found' : e.message;
                    }
                }

                if (--pending > 0 || this._destroyed) return;
                if (!logins.length) { this._showError(error); return; }
                logins.sort((a, b) => b.expiresAt - a.expiresAt);
                callback(logins[0].token, logins[0].claude);
            });
        });
    }

    // `claude` is the command that renews this token (see _loginSources).
    // `renewed` is true for the one retry after a login renewal, so a token
    // that is still rejected is reported instead of renewed again.
    _fetchApi(token, claude, renewed = false) {
        const msg = Soup.Message.new('GET', API_URL);

        // Headers — Soup 2 vs 3 API (fixes upstream #27)
        const h = SOUP3 ? msg.get_request_headers() : msg.request_headers;
        h.append('Authorization', `Bearer ${token}`);
        h.append('anthropic-beta', 'oauth-2025-04-20');

        if (SOUP3) {
            this._session.send_and_read_async(
                msg, GLib.PRIORITY_DEFAULT, null, (sess, res) => {
                    try {
                        const bytes = sess.send_and_read_finish(res);
                        const status = msg.get_status();
                        if (status !== 200) {
                            this._onHttpError(status, token, claude, renewed);
                            return;
                        }
                        this._handleResponse(
                            new TextDecoder().decode(bytes.get_data()));
                    } catch (e) { this._showError(e.message); }
                });
        } else {
            this._session.queue_message(msg, (_s, _m) => {
                try {
                    if (_m.status_code !== 200) {
                        this._onHttpError(_m.status_code, token, claude, renewed);
                        return;
                    }
                    this._handleResponse(_m.response_body.data);
                } catch (e) { this._showError(e.message); }
            });
        }
    }

    _handleResponse(body) {
        const data = JSON.parse(body);
        this._updateDisplay(data);
    }

    _onHttpError(status, token, claude, renewed) {
        if (status === 401 && !renewed && this._renewLogin(token, claude))
            return;   // the result is shown when Claude Code exits
        this._showHttpError(status);
    }

    // ================================================================
    //  Login renewal
    // ================================================================

    // Runs Claude Code in the background to renew the rejected token.
    // `command` is the one that owns this login, or null to look for
    // "claude". Returns false when no renewal is running or was started,
    // in which case the caller shows the 401 error.
    _renewLogin(staleToken, command) {
        if (this._renewProc) return true;   // an earlier poll already started one

        const failed = this._renewFailed;
        if (failed && failed.token === staleToken &&
            GLib.get_monotonic_time() - failed.at < RENEW_RETRY_S * 1000000)
            return false;

        const claude = command || this._findClaude();
        if (!claude) {
            log('Claude Usage: cannot renew the login, "claude" was not found');
            return false;
        }

        let proc;
        try {
            // stdin is /dev/null unless a flag says otherwise.
            const launcher = new Gio.SubprocessLauncher({
                flags: Gio.SubprocessFlags.STDOUT_SILENCE |
                       Gio.SubprocessFlags.STDERR_SILENCE,
            });
            launcher.set_cwd(GLib.get_home_dir());
            // An npm install of Claude Code needs "node", which sits next to it.
            launcher.setenv('PATH',
                `${GLib.path_get_dirname(claude)}:${GLib.getenv('PATH') || '/usr/bin:/bin'}`,
                true);
            proc = launcher.spawnv([claude, ...RENEW_ARGS]);
        } catch (e) {
            log(`Claude Usage: could not run ${claude}: ${e.message}`);
            return false;
        }

        log(`Claude Usage: token rejected (401), running ${claude} to renew it`);
        this._renewProc = proc;
        this._renewTimeoutId = GLib.timeout_add_seconds(
            GLib.PRIORITY_DEFAULT, RENEW_TIMEOUT_S, () => {
                this._renewTimeoutId = null;
                log(`Claude Usage: Claude Code did not exit in ${RENEW_TIMEOUT_S}s, stopping it`);
                proc.force_exit();
                return GLib.SOURCE_REMOVE;
            });

        proc.wait_async(null, (p, res) => {
            try { p.wait_finish(res); } catch (_) {}
            if (this._destroyed) return;
            this._renewProc = null;
            if (this._renewTimeoutId) {
                GLib.source_remove(this._renewTimeoutId);
                this._renewTimeoutId = null;
            }

            // Assume it failed until the saved token is seen to have changed,
            // so a poll that lands before the file is read cannot start a
            // second renewal. The exit status is not the test.
            this._renewFailed = {
                token: staleToken, at: GLib.get_monotonic_time(),
            };
            this._readToken((token, renewer) => {
                if (token !== staleToken) {
                    log('Claude Usage: Claude Code renewed the token');
                    this._renewFailed = null;
                    this._fetchApi(token, renewer, true);
                } else {
                    log('Claude Usage: Claude Code could not renew the token');
                    this._showHttpError(401);
                }
            });
        });
        return true;
    }

    // GNOME Shell does not always have ~/.local/bin on its PATH.
    _findClaude() {
        const onPath = GLib.find_program_in_path('claude');
        if (onPath) return onPath;

        const home = GLib.get_home_dir();
        const candidates = [
            [home, '.local', 'bin', 'claude'],
            [home, '.claude', 'local', 'claude'],
            [home, '.npm-global', 'bin', 'claude'],
            ['/usr', 'local', 'bin', 'claude'],
        ].map(parts => GLib.build_filenamev(parts));
        return candidates.find(
            path => GLib.file_test(path, GLib.FileTest.IS_EXECUTABLE)) || null;
    }

    // Descriptive HTTP errors (fixes upstream #3, #15)
    _showHttpError(code) {
        const msgs = {
            401: 'Authentication failed (401). Re-run "claude" to log in.',
            403: 'Access denied (403). Check your subscription.',
            429: 'Rate-limited (429). Back off and retry.',
        };
        this._showError(msgs[code] || `API error (HTTP ${code})`);
    }

    // ================================================================
    //  Display update
    // ================================================================

    _updateDisplay(data) {
        this._lastData = data;
        this._clearError();

        const fh = this._readMetric(data.five_hour);
        const sd = this._readMetric(data.seven_day);

        this._fillSection(this._fiveHour, fh.util, fh.resets);
        this._fillSection(this._sevenDay, sd.util, sd.resets);

        // Panel metric — fixes upstream #26 (0% when 5h unavailable)
        const metric = this._settings.get_string('panel-metric');
        let v;
        if (metric === 'five-hour')      v = fh.util !== null ? fh.util : (sd.util || 0);
        else if (metric === 'seven-day') v = sd.util !== null ? sd.util : (fh.util || 0);
        else                              v = Math.max(fh.util || 0, sd.util || 0);

        // Pulse by the rounded figure, the one the label shows.
        const shown = Math.round(v);
        const pulse = shown >= PULSE_THRESHOLD && this._panelBarBg.visible &&
            this._settings.get_boolean('pulse-enabled');

        this._label.set_text(shown + '%');
        this._setBar(this._panelBar, 50, v, pulse);
        this._setPulse(pulse);
    }

    _readMetric(obj) {
        if (!obj || typeof obj.utilization !== 'number')
            return { util: null, resets: null };
        return { util: obj.utilization, resets: obj.resets_at || null };
    }

    _fillSection(sec, util, resetsAt) {
        if (util === null) {
            sec.pct.set_text('N/A');
            sec.bar.set_width(0);
            sec.reset.set_text('');
            return;
        }
        sec.pct.set_text(util.toFixed(1) + '%');
        this._setBar(sec.bar, 240, util);     // 240 matches CSS width
        sec.reset.set_text(resetsAt ? 'Resets ' + this._fmtReset(resetsAt) : '');
    }

    // Fix upstream #23 — bar always fills correctly to 100 %
    // `pulse` is true for a bar that is pulsing, which is always red.
    _setBar(bar, maxPx, usage, pulse = false) {
        const pct = Math.min(100, Math.max(0, usage)) / 100;
        bar.set_width(Math.round(pct * maxPx));

        bar.remove_style_class_name('usage-low');
        bar.remove_style_class_name('usage-medium');
        bar.remove_style_class_name('usage-high');
        bar.remove_style_class_name('usage-critical');
        bar.remove_style_class_name('usage-pulse');

        if (pulse)            bar.add_style_class_name('usage-pulse');
        else if (usage >= 90) bar.add_style_class_name('usage-critical');
        else if (usage >= 70) bar.add_style_class_name('usage-high');
        else if (usage >= 40) bar.add_style_class_name('usage-medium');
        else                  bar.add_style_class_name('usage-low');

        // A color set on the bar itself out-ranks the classes above.
        const gradient = !pulse && this._settings.get_boolean('color-gradient');
        bar.set_style(gradient
            ? `background-color: ${gradientColor(usage)};` : null);
    }

    // Fades the panel bar between full and PULSE_MIN_OPACITY, over and over,
    // for as long as `on` is true. Clutter runs the animation by itself.
    _setPulse(on) {
        const ms = on
            ? Math.round(this._settings.get_double('pulse-period') * 1000) : 0;
        if (ms === this._pulseMs) return;   // already pulsing at this speed
        this._pulseMs = ms;

        const bar = this._panelBar;
        bar.remove_transition('claude-pulse');
        bar.opacity = 255;
        if (!on) return;

        const fade = new Clutter.PropertyTransition({
            property_name: 'opacity',
            duration: Math.round(ms / 2),   // one way; auto-reverse fades back
            progress_mode: Clutter.AnimationMode.EASE_IN_OUT_SINE,
            repeat_count: -1,
            auto_reverse: true,
        });
        fade.set_from(255);
        fade.set_to(PULSE_MIN_OPACITY);
        bar.add_transition('claude-pulse', fade);
    }

    _fmtReset(iso) {
        try {
            const diff = new Date(iso).getTime() - Date.now();
            if (diff <= 0) return 'now';
            const m = Math.floor(diff / 60000);
            const h = Math.floor(m / 60);
            const d = Math.floor(h / 24);
            if (d > 0) return `in ${d}d ${h % 24}h`;
            if (h > 0) return `in ${h}h ${m % 60}m`;
            return `in ${m}m`;
        } catch (_) { return ''; }
    }

    // ================================================================
    //  Error display
    // ================================================================

    _showError(msg) {
        this._label.set_text('!');
        this._panelBar.set_width(0);
        this._setPulse(false);
        this._statusLabel.set_text(msg);
        this._statusItem.visible = true;
        log('Claude Usage: ' + msg);
    }

    _clearError() {
        this._statusItem.visible = false;
        this._statusLabel.set_text('');
    }

    // ================================================================
    //  Cleanup
    // ================================================================

    destroy() {
        this._destroyed = true;
        this._stopTimer();
        if (this._renewTimeoutId) {
            GLib.source_remove(this._renewTimeoutId);
            this._renewTimeoutId = null;
        }
        if (this._renewProc) { this._renewProc.force_exit(); this._renewProc = null; }
        if (this._session) { this._session.abort(); this._session = null; }
        for (const id of this._sigIds) this._settings.disconnect(id);
        this._sigIds = [];
        super.destroy();
    }
});

// ================================================================
//  Extension entry points (GNOME 42-44 legacy API)
// ================================================================

let _indicator;

function init() {}

function enable() {
    _indicator = new ClaudeUsageIndicator();
    Main.panel.addToStatusArea('claude-code-usage', _indicator);
}

function disable() {
    if (_indicator) { _indicator.destroy(); _indicator = null; }
}
