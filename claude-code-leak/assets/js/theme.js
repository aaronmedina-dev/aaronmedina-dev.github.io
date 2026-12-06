// Light and dark theme for the claude-code-leak pages.
// This doc site is self-contained, so this is its own copy of the main site's /assets/js/theme.js.
// Keep the two in step: they share one localStorage key, so a choice made anywhere on the site holds here.
// Loaded in <head>, before the stylesheet paints, so a page never flashes the wrong theme.
(function () {
    const KEY = 'theme';
    const THEME_COLOR = { dark: '#0a0f1a', light: '#f8fafc' };
    const SUN = '<svg class="theme-icon-sun" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/></svg>';
    const MOON = '<svg class="theme-icon-moon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>';

    const root = document.documentElement;
    const media = window.matchMedia ? window.matchMedia('(prefers-color-scheme: light)') : null;

    // Storage can be missing or blocked (a private window, cleared site data): the browser's setting then decides.
    function storedTheme() {
        try {
            const value = window.localStorage.getItem(KEY);
            return value === 'light' || value === 'dark' ? value : null;
        } catch (err) {
            return null;
        }
    }

    function storeTheme(theme) {
        try {
            if (theme === null) {
                window.localStorage.removeItem(KEY);
            } else {
                window.localStorage.setItem(KEY, theme);
            }
        } catch (err) {
            return;
        }
    }

    function browserTheme() {
        return media && media.matches ? 'light' : 'dark';
    }

    function currentTheme() {
        return root.getAttribute('data-theme') === 'light' ? 'light' : 'dark';
    }

    function labelButtons(theme) {
        const label = theme === 'light' ? 'Switch to dark theme' : 'Switch to light theme';
        document.querySelectorAll('[data-theme-toggle]').forEach(function (button) {
            button.setAttribute('aria-label', label);
            button.setAttribute('title', label);
        });
    }

    function applyTheme(theme) {
        const isChange = root.getAttribute('data-theme') !== theme;
        root.setAttribute('data-theme', theme);
        const meta = document.querySelector('meta[name="theme-color"]');
        if (meta) meta.setAttribute('content', THEME_COLOR[theme]);
        labelButtons(theme);
        if (isChange) document.dispatchEvent(new CustomEvent('themechange', { detail: { theme: theme } }));
    }

    // A choice that matches the browser's setting is not kept: the page goes back to following the browser.
    function toggleTheme() {
        const next = currentTheme() === 'light' ? 'dark' : 'light';
        storeTheme(next === browserTheme() ? null : next);
        applyTheme(next);
    }

    function initButtons() {
        document.querySelectorAll('[data-theme-toggle]').forEach(function (button) {
            button.innerHTML = SUN + MOON;
            button.hidden = false;
            button.addEventListener('click', toggleTheme);
        });
        applyTheme(currentTheme());
    }

    applyTheme(storedTheme() || browserTheme());

    if (media && media.addEventListener) {
        media.addEventListener('change', function () {
            if (storedTheme() === null) applyTheme(browserTheme());
        });
    }

    // A choice made in another tab reaches this one.
    window.addEventListener('storage', function (e) {
        if (e.key === KEY || e.key === null) applyTheme(storedTheme() || browserTheme());
    });

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initButtons);
    } else {
        initButtons();
    }
})();
