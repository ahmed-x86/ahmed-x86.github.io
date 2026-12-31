/**
 * home-data.js — DRY data layer for the homepage grids.
 * All project / media content lives here; the HTML stays template-free.
 */
(function () {

    /* ── Projects ─────────────────────────────────────────────────── */
    const PROJECTS = [
        {
            title: 'Tux Store',
            href: '/tux-store',
            repo: 'https://github.com/ahmed-x86/tux_store',
            desc: 'A graphical app store for Arch Linux built with Rust and Slint on top of pacman and libalpm.',
        },
        {
            title: 'GRUB Fixer',
            href: '/grub-fixer',
            repo: 'https://github.com/ahmed-x86/grub-fixer',
            i18nTitle: 'proj-grub-title',
            i18nDesc:  'proj-grub-desc',
            desc: 'A universal, automated recovery tool to repair GRUB on UEFI systems with a single command.',
        },
        {
            title: 'HardPlayer',
            href: '/hardplayer',
            repo: 'https://github.com/ahmed-x86/hardplayer',
            i18nTitle: 'proj-hardplayer-title',
            i18nDesc:  'proj-hardplayer-desc',
            desc: 'A lightweight, high-performance modular media player built with Python, PyQt6, and the MPV Engine.',
        },
        {
            title: 'ahmed_x86_asm Extension',
            href: '/ahmed-x86-asm',
            repo: 'https://github.com/ahmed-x86/ahmed_x86_asm',
            i18nTitle: 'proj-vscode-asm-title',
            i18nDesc:  'proj-vscode-asm-desc',
            desc: 'A smart VS Code extension to compile, link, and run x86/x64 Assembly instantly on Linux & Windows.',
        },
        {
            title: 'C/C++ RunX',
            href: '/c-cpp-runx',
            repo: 'https://github.com/ahmed-x86/c_cpp_runx',
            i18nTitle: 'proj-runx-title',
            i18nDesc:  'proj-runx-desc',
            desc: 'The ultimate VS Code extension to instantly compile, run, and cross-compile C/C++ using GCC, TCC, and Wine.',
        },
        {
            title: 'ASM Development Environment',
            href: '/asm-env',
            repo: 'https://github.com/ahmed-x86/asm',
            i18nTitle: 'proj-asm-title',
            i18nDesc:  'proj-asm-desc',
            desc: 'An extension-like setup to run and debug Assembly natively on VS Code and VSCodium.',
        },
        {
            title: 'Hyprland Dotfiles',
            href: '/hyprland-dotfiles',
            repo: 'https://github.com/ahmed-x86/hyprland_dotfiles',
            i18nTitle: 'proj-hyprland-title',
            i18nDesc:  'proj-hyprland-desc',
            desc: 'My personal Hyprland configuration. Focused on productivity and a clean Arch Linux setup.',
        },
        {
            title: 'gh-radar for Waybar',
            href: '/gh-radar',
            repo: 'https://github.com/ahmed-x86/gh-radar',
            i18nTitle: 'proj-ghradar-title',
            i18nDesc:  'proj-ghradar-desc',
            desc: 'A dynamic Waybar module that monitors your GitHub activity in real-time.',
        },
        {
            title: 'GitHub Heatmap for Waybar',
            href: '/waybar-github-rolling-contributions',
            repo: 'https://github.com/ahmed-x86/waybar-github-rolling-contributions',
            i18nTitle: 'proj-ghheatmap-title',
            i18nDesc:  'proj-ghheatmap-desc',
            desc: 'A custom widget fetching your 7-day rolling GitHub contributions.',
        },
        {
            title: 'Waybar Hijri Calendar',
            href: '/waybar-hijri-calendar',
            repo: 'https://github.com/ahmed-x86/waybar_hijri_calendar',
            i18nTitle: 'proj-hijri-title',
            i18nDesc:  'proj-hijri-desc',
            desc: 'A stable Python script for an RTL-fixed, dynamic Hijri calendar.',
        },
        {
            title: 'Waybar Mobile Charge Indicator',
            href: '/mobile-charge-indicator',
            repo: 'https://github.com/ahmed-x86/mobile_charge_indicator_waybar',
            i18nTitle: 'proj-charge-title',
            i18nDesc:  'proj-charge-desc',
            desc: 'Show your Android mobile battery status in Waybar via KDE Connect.',
        },
        {
            title: 'Automation Scripts',
            href: null,
            repo: 'https://github.com/ahmed-x86/my_scripts',
            i18nTitle: 'proj-scripts-title',
            i18nDesc:  'proj-scripts-desc',
            desc: 'A collection of bash scripts to automate daily tasks on Arch Linux.',
        },
    ];

    /* ── Media ─────────────────────────────────────────────────────── */
    const MEDIA = [
        {
            title: 'Wallpapers Gallery',
            href: '/wallpapers',
            i18nTitle:  'proj-wallpapers-title',
            i18nDesc:   'proj-wallpapers-desc',
            i18nBtn:    'btn-browse-wallpapers',
            desc: 'A curated collection of 4K minimalist wallpapers.',
            btnLabel: 'Browse Wallpapers',
        },
        {
            title: 'Linux Gatherings',
            href: '/linux-gatherings',
            i18nTitle:  'proj-gatherings-title',
            i18nDesc:   'proj-gatherings-desc',
            i18nBtn:    'btn-view-gatherings',
            desc: 'Explore gatherings and events around Linux and open-source.',
            btnLabel: 'View Linux Gatherings',
        },
    ];

    /* ── Helpers ───────────────────────────────────────────────────── */
    function i18nAttr(key) {
        return key ? ` data-i18n="${key}"` : '';
    }

    function buildProjectCard(p) {
        const titleTag = p.href
            ? `<a href="${p.href}"${i18nAttr(p.i18nTitle)}>${p.title}</a>`
            : `<span${i18nAttr(p.i18nTitle)}>${p.title}</span>`;

        return `
<div class="project-card-enhanced">
  <h3>${titleTag}</h3>
  <p${i18nAttr(p.i18nDesc)}>${p.desc}</p>
  <div class="card-footer">
    <a href="${p.repo}" target="_blank" class="btn btn--primary" data-i18n="btn-view-repo">View Repository</a>
  </div>
</div>`;
    }

    function buildMediaCard(m) {
        return `
<div class="media-card">
  <h3><a href="${m.href}"${i18nAttr(m.i18nTitle)}>${m.title}</a></h3>
  <p${i18nAttr(m.i18nDesc)}>${m.desc}</p>
  <a href="${m.href}" class="btn btn--primary"${i18nAttr(m.i18nBtn)}>${m.btnLabel}</a>
</div>`;
    }

    /* ── Render ────────────────────────────────────────────────────── */
    function render() {
        const pg = document.getElementById('projects-grid');
        const mg = document.getElementById('media-grid');
        if (pg) pg.innerHTML = PROJECTS.map(buildProjectCard).join('');
        if (mg) mg.innerHTML = MEDIA.map(buildMediaCard).join('');
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', render);
    } else {
        render();
    }

})();
