'use strict';

const { Adw, Gtk, Gio } = imports.gi;
const ExtensionUtils = imports.misc.extensionUtils;

function init() {}

function fillPreferencesWindow(window) {
    const settings = ExtensionUtils.getSettings();

    const page = new Adw.PreferencesPage({
        title: 'Settings',
        icon_name: 'preferences-system-symbolic',
    });
    window.add(page);

    // ---- Polling ----
    const pollGroup = new Adw.PreferencesGroup({
        title: 'Polling',
        description: 'How often to refresh usage data from the API',
    });
    page.add(pollGroup);

    const refreshSpin = new Gtk.SpinButton({
        adjustment: new Gtk.Adjustment({
            lower: 30, upper: 600,
            step_increment: 10, page_increment: 60,
            value: settings.get_int('refresh-interval'),
        }),
        valign: Gtk.Align.CENTER,
    });
    settings.bind('refresh-interval', refreshSpin.get_adjustment(), 'value',
        Gio.SettingsBindFlags.DEFAULT);

    const refreshRow = new Adw.ActionRow({
        title: 'Refresh interval',
        subtitle: 'Seconds between API polls',
        activatable_widget: refreshSpin,
    });
    refreshRow.add_suffix(refreshSpin);
    pollGroup.add(refreshRow);

    // ---- Panel ----
    const panelGroup = new Adw.PreferencesGroup({
        title: 'Panel',
        description: 'Customize the top-bar indicator',
    });
    page.add(panelGroup);

    // Display mode
    const modeCombo = new Gtk.ComboBoxText({ valign: Gtk.Align.CENTER });
    const modeMap = ['text', 'bar', 'both'];
    const modeLabels = ['Percentage text', 'Progress bar', 'Both'];
    modeLabels.forEach((l, i) => modeCombo.append(modeMap[i], l));
    modeCombo.set_active_id(settings.get_string('display-mode'));
    modeCombo.connect('changed', () => {
        const id = modeCombo.get_active_id();
        if (id) settings.set_string('display-mode', id);
    });

    const modeRow = new Adw.ActionRow({
        title: 'Display mode',
        subtitle: 'What to show next to the icon',
        activatable_widget: modeCombo,
    });
    modeRow.add_suffix(modeCombo);
    panelGroup.add(modeRow);

    // Panel metric
    const metricCombo = new Gtk.ComboBoxText({ valign: Gtk.Align.CENTER });
    const metricMap = ['max', 'five-hour', 'seven-day'];
    const metricLabels = ['Higher of 5h / 7d', '5-hour only', '7-day only'];
    metricLabels.forEach((l, i) => metricCombo.append(metricMap[i], l));
    metricCombo.set_active_id(settings.get_string('panel-metric'));
    metricCombo.connect('changed', () => {
        const id = metricCombo.get_active_id();
        if (id) settings.set_string('panel-metric', id);
    });

    const metricRow = new Adw.ActionRow({
        title: 'Panel metric',
        subtitle: 'Which utilization number to display',
        activatable_widget: metricCombo,
    });
    metricRow.add_suffix(metricCombo);
    panelGroup.add(metricRow);

    // Show icon
    const iconSwitch = new Gtk.Switch({
        active: settings.get_boolean('show-icon'),
        valign: Gtk.Align.CENTER,
    });
    settings.bind('show-icon', iconSwitch, 'active',
        Gio.SettingsBindFlags.DEFAULT);

    const iconRow = new Adw.ActionRow({
        title: 'Show icon',
        subtitle: 'Display the Claude icon in the panel',
        activatable_widget: iconSwitch,
    });
    iconRow.add_suffix(iconSwitch);
    panelGroup.add(iconRow);

    // ---- Usage bar ----
    const barGroup = new Adw.PreferencesGroup({
        title: 'Usage bar',
        description: 'Bar color and the alert at high usage',
    });
    page.add(barGroup);

    // Green-to-red color
    const gradientSwitch = new Gtk.Switch({
        active: settings.get_boolean('color-gradient'),
        valign: Gtk.Align.CENTER,
    });
    settings.bind('color-gradient', gradientSwitch, 'active',
        Gio.SettingsBindFlags.DEFAULT);

    const gradientRow = new Adw.ActionRow({
        title: 'Green-to-red color',
        subtitle: 'From green through yellow to red as usage rises',
        activatable_widget: gradientSwitch,
    });
    gradientRow.add_suffix(gradientSwitch);
    barGroup.add(gradientRow);

    // Pulse
    const pulseSwitch = new Gtk.Switch({
        active: settings.get_boolean('pulse-enabled'),
        valign: Gtk.Align.CENTER,
    });
    settings.bind('pulse-enabled', pulseSwitch, 'active',
        Gio.SettingsBindFlags.DEFAULT);

    const pulseRow = new Adw.ActionRow({
        title: 'Pulse at high usage',
        subtitle: 'Pulse the panel bar in red at 85% and above',
        activatable_widget: pulseSwitch,
    });
    pulseRow.add_suffix(pulseSwitch);
    barGroup.add(pulseRow);

    // Pulse speed
    const pulseSpin = new Gtk.SpinButton({
        adjustment: new Gtk.Adjustment({
            lower: 0.5, upper: 10,
            step_increment: 0.5, page_increment: 1,
            value: settings.get_double('pulse-period'),
        }),
        digits: 1,
        valign: Gtk.Align.CENTER,
    });
    settings.bind('pulse-period', pulseSpin.get_adjustment(), 'value',
        Gio.SettingsBindFlags.DEFAULT);

    const pulseSpeedRow = new Adw.ActionRow({
        title: 'Pulse speed',
        subtitle: 'Seconds for one pulse; lower is faster',
        activatable_widget: pulseSpin,
    });
    pulseSpeedRow.add_suffix(pulseSpin);
    barGroup.add(pulseSpeedRow);
    settings.bind('pulse-enabled', pulseSpeedRow, 'sensitive',
        Gio.SettingsBindFlags.GET);

    // ---- Appearance ----
    const appearGroup = new Adw.PreferencesGroup({
        title: 'Appearance',
        description: 'Theme settings for the dropdown menu',
    });
    page.add(appearGroup);

    // Dark mode toggle
    const darkSwitch = new Gtk.Switch({
        active: settings.get_boolean('dark-mode'),
        valign: Gtk.Align.CENTER,
    });
    settings.bind('dark-mode', darkSwitch, 'active',
        Gio.SettingsBindFlags.DEFAULT);

    const darkRow = new Adw.ActionRow({
        title: 'Dark mode',
        subtitle: 'Use dark theme for the dropdown (default: on)',
        activatable_widget: darkSwitch,
    });
    darkRow.add_suffix(darkSwitch);
    appearGroup.add(darkRow);

    // ---- Network ----
    const netGroup = new Adw.PreferencesGroup({
        title: 'Network',
        description: 'Optional HTTP proxy for API requests',
    });
    page.add(netGroup);

    const proxyEntry = new Gtk.Entry({
        text: settings.get_string('proxy-url'),
        placeholder_text: 'http://localhost:8080',
        valign: Gtk.Align.CENTER,
        hexpand: true,
    });
    proxyEntry.connect('changed', () =>
        settings.set_string('proxy-url', proxyEntry.get_text()));

    const proxyRow = new Adw.ActionRow({
        title: 'Proxy URL',
        subtitle: 'Leave empty for direct connection',
        activatable_widget: proxyEntry,
    });
    proxyRow.add_suffix(proxyEntry);
    netGroup.add(proxyRow);

    // ---- Copyright ----
    const aboutGroup = new Adw.PreferencesGroup();
    page.add(aboutGroup);

    const copyrightRow = new Adw.ActionRow({
        title: '\u00A9 2026 Cai Yeo',
        subtitle: 'Claude Code Usage',
    });
    aboutGroup.add(copyrightRow);
}
