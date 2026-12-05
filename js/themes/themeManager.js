/**
 * Theme: light, dark, or follow the system. Colors live in CSS tokens; this
 * only resolves the mode onto <html data-mode>.
 */

const STORAGE_KEY = 'yearAheadMode';
const MODES = ['light', 'dark', 'system'];
const media = window.matchMedia('(prefers-color-scheme: dark)');
const listeners = new Set();

export function getModePreference() {
    try {
        const saved = localStorage.getItem(STORAGE_KEY);
        return MODES.includes(saved) ? saved : 'system';
    } catch {
        return 'system';
    }
}

export function getResolvedMode() {
    const pref = getModePreference();
    if (pref === 'system') return media.matches ? 'dark' : 'light';
    return pref;
}

function apply() {
    const resolved = getResolvedMode();
    document.documentElement.dataset.mode = resolved;
    document.documentElement.style.colorScheme = resolved;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', resolved === 'dark' ? '#151413' : '#F6F5F2');
    listeners.forEach(fn => fn(getModePreference(), resolved));
}

export function setMode(mode) {
    if (!MODES.includes(mode)) return;
    try {
        localStorage.setItem(STORAGE_KEY, mode);
    } catch {
        /* preference won't persist */
    }
    apply();
}

export function onModeChange(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
}

export function initTheme() {
    apply();
    media.addEventListener('change', () => {
        if (getModePreference() === 'system') apply();
    });
}
