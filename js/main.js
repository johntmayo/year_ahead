/**
 * Year Ahead — app entry point.
 */

import { store } from './store.js';
import { VIEWS } from './constants.js';
import { loadData, saveData, exportData } from './storage/persistence.js';
import { formatRange, makeKey, todayKey } from './utils/date.js';
import { initTheme, setMode } from './themes/themeManager.js';
import { initAuthGate } from './auth/authUI.js';
import { hydrateIcons, icon } from './ui/icons.js';
import { openPopover, closePopover, toast, isPopoverOpen } from './ui/overlay.js';
import {
    initCanvas, renderCanvas, scheduleRender, setView, stepPeriod, goToday, goToDate,
    zoomToMonth, flashDate
} from './views/canvas.js';
import { initPointer } from './interaction/pointer.js';
import { moveEvent, resizeEvent, undo, canUndo } from './events/eventManager.js';
import { openEditor, isEditorOpen, syncEditor } from './ui/editor.js';
import { openQuickAdd, openDayPopover, setAfterCreate } from './ui/quick.js';
import { initSidebar, renderSidebar } from './ui/sidebar.js';
import { initMenu, openMenu } from './ui/menu.js';
import { initPalette, openPalette } from './ui/palette.js';

const DESKTOP_SIDEBAR = window.matchMedia('(min-width: 1100px)');
const COARSE = window.matchMedia('(pointer: coarse)');
let appInitialized = false;
let dataReady = false;

/* ---------- small helpers ---------- */

const $ = id => document.getElementById(id);

function eventName(evt) {
    return `“${evt?.text || 'Untitled'}”`;
}

function defaultNewDate() {
    const today = todayKey();
    const year = store.get('currentYear');
    if (Number(today.slice(0, 4)) === year) {
        if (store.get('currentView') !== VIEWS.MONTH || Number(today.slice(5, 7)) - 1 === store.get('currentMonth')) return today;
    }
    return makeKey(year, store.get('currentView') === VIEWS.MONTH ? store.get('currentMonth') : 0, 1);
}

function newEvent(anchor) {
    const date = defaultNewDate();
    openQuickAdd(date, date, anchor || $('newEventBtn'), { editableDates: true });
}

/* ---------- sidebar ---------- */

function isSidebarOverlay() {
    return !DESKTOP_SIDEBAR.matches;
}

function applySidebar() {
    const app = $('appShell');
    const open = isSidebarOverlay() ? app.classList.contains('sidebar-open') : store.get('sidebarOpen');
    app.classList.toggle('sidebar-collapsed', !isSidebarOverlay() && !store.get('sidebarOpen'));
    $('sidebarToggle').setAttribute('aria-expanded', String(open));
    $('sidebarScrim').hidden = !(isSidebarOverlay() && app.classList.contains('sidebar-open'));
}

function toggleSidebar(force) {
    const app = $('appShell');
    if (isSidebarOverlay()) {
        const open = force ?? !app.classList.contains('sidebar-open');
        app.classList.toggle('sidebar-open', open);
        if (open) $('sidebarClose').focus();
    } else {
        store.set('sidebarOpen', force ?? !store.get('sidebarOpen'));
        scheduleRender();
    }
    applySidebar();
}

/* ---------- sync status ---------- */

let syncTimer = null;
function renderSyncStatus(state) {
    const el = $('syncStatus');
    if (!el) return;
    clearTimeout(syncTimer);
    el.dataset.state = state;
    if (state === 'saving') {
        el.innerHTML = '<span class="sync-dot" aria-hidden="true"></span><span>Saving…</span>';
    } else if (state === 'synced' || state === 'local') {
        el.innerHTML = `${icon(state === 'synced' ? 'cloud' : 'check', { size: 14 })}<span>${state === 'synced' ? 'Synced' : 'Saved'}</span>`;
        syncTimer = setTimeout(() => { el.dataset.state = 'idle'; }, 2500);
    } else if (state === 'error') {
        el.innerHTML = `${icon('alert-circle', { size: 14 })}<span>Not synced — saved in this browser</span>`;
    } else {
        el.innerHTML = '';
    }
}

/* ---------- explain popover (trust architecture for the ribbon) ---------- */

function explainLoad(anchor) {
    const el = document.createElement('div');
    el.className = 'explain';
    el.innerHTML = `
        <h3>How load is estimated</h3>
        <p>Each event gets a structural estimate from three inputs:</p>
        <ul>
            <li><strong>Duration</strong> <span>60% · inferred from its dates</span></li>
            <li><strong>Low control</strong> <span>25% · set by you</span></li>
            <li><strong>Weighs on me beforehand</strong> <span>15% · set by you</span></li>
        </ul>
        <p>The ribbon adds up overlapping events day by day. Restorative days only appear where you’ve declared them — empty space isn’t assumed to be rest.</p>
        <p class="explain-caveat">Change any event’s inputs in its editor. This is an estimate, not a measurement.</p>`;
    openPopover({ anchor, content: el, label: 'How load is estimated', className: 'popover-explain' });
}

/* ---------- canvas wiring ---------- */

function bindCanvasClicks(canvas) {
    canvas.addEventListener('click', e => {
        const t = e.target;
        const zoom = t.closest('[data-zoom-month]');
        if (zoom) {
            zoomToMonth(Number(zoom.dataset.zoomMonth));
            return;
        }
        const dayBtn = t.closest('.day-num[data-date], .day-more[data-date]');
        if (dayBtn) {
            openDayPopover(dayBtn.dataset.date, dayBtn.closest('[data-day]') || dayBtn);
            return;
        }
        const lines = t.closest('[data-lines]');
        if (lines) {
            store.set('timelineLines', Number(lines.dataset.lines));
            renderCanvas({ transition: true });
            return;
        }
        const action = t.closest('[data-action]')?.dataset.action;
        if (action === 'toggle-gridlines') {
            store.set('flowGridlines', !store.get('flowGridlines'));
            renderCanvas();
        } else if (action === 'new-event') {
            newEvent(t.closest('[data-action]'));
        } else if (action === 'explain-load') {
            explainLoad(t.closest('[data-action]'));
        }
    });
}

function initInteractions(canvas) {
    initPointer(canvas, {
        clickDay(date, cell, pointerType) {
            if (pointerType === 'touch' || COARSE.matches) openDayPopover(date, cell);
            else openQuickAdd(date, date, cell);
        },
        openEvent(id) {
            openEditor(id);
        },
        createRange(start, end, point) {
            openQuickAdd(start, end, point);
        },
        move(id, newStart) {
            const evt = moveEvent(id, newStart);
            toast(`Moved ${eventName(evt)} to ${formatRange(evt.startDate, evt.endDate)}`, { actionLabel: 'Undo', onAction: () => undo() });
        },
        resize(id, start, end) {
            const evt = resizeEvent(id, start, end);
            toast(`${eventName(evt)} now ${formatRange(evt.startDate, evt.endDate)}`, { actionLabel: 'Undo', onAction: () => undo() });
        },
        zoomToDate(date) {
            goToDate(date, { view: VIEWS.MONTH }).then(() => flashDate(date));
        }
    });
    bindCanvasClicks(canvas);
}

/* ---------- chrome ---------- */

function bindChrome() {
    hydrateIcons(document);

    // The brand mark is a ring that fills with the real year's progress.
    const now = new Date();
    const start = new Date(now.getFullYear(), 0, 1);
    const end = new Date(now.getFullYear() + 1, 0, 1);
    document.documentElement.style.setProperty('--year-progress', ((now - start) / (end - start)).toFixed(3));

    document.querySelectorAll('[data-view]').forEach(btn => {
        btn.addEventListener('click', () => setView(btn.dataset.view));
    });
    $('prevPeriod').addEventListener('click', () => stepPeriod(-1));
    $('nextPeriod').addEventListener('click', () => stepPeriod(1));
    $('todayBtn').addEventListener('click', goToday);
    $('searchBtn').addEventListener('click', openPalette);
    $('newEventBtn').addEventListener('click', () => newEvent($('newEventBtn')));
    $('fabNew').addEventListener('click', () => newEvent($('fabNew')));
    $('menuBtn').addEventListener('click', () => openMenu($('menuBtn')));
    $('sidebarToggle').addEventListener('click', () => toggleSidebar());
    $('sidebarClose').addEventListener('click', () => toggleSidebar(false));
    $('sidebarScrim').addEventListener('click', () => toggleSidebar(false));
    DESKTOP_SIDEBAR.addEventListener('change', () => {
        $('appShell').classList.remove('sidebar-open');
        applySidebar();
        scheduleRender();
    });

    const shortcuts = $('shortcutsDialog');
    shortcuts.addEventListener('click', e => {
        if (e.target === shortcuts || e.target.closest('[data-close]')) shortcuts.close();
    });

    const isMac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
    if (!isMac) document.querySelectorAll('.search-kbd').forEach(k => { k.textContent = 'Ctrl K'; });
}

function showShortcuts() {
    $('shortcutsDialog').showModal();
}

function anyDialogOpen() {
    return [...document.querySelectorAll('dialog')].some(d => d.open);
}

function bindKeyboard() {
    document.addEventListener('keydown', e => {
        const t = e.target;
        const typing = t instanceof HTMLElement && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName));

        if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
            e.preventDefault();
            if (!anyDialogOpen()) openPalette();
            return;
        }
        if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === 'z' && !typing) {
            if (canUndo()) {
                e.preventDefault();
                const label = undo();
                syncEditor();
                toast(`Undid ${label.toLowerCase()}`);
            }
            return;
        }
        if (typing || e.metaKey || e.ctrlKey || e.altKey || anyDialogOpen() || isPopoverOpen()) return;

        const key = e.key;
        const actions = {
            n: () => newEvent(),
            '/': () => openPalette(),
            t: () => goToday(),
            '1': () => setView(VIEWS.YEAR),
            '2': () => setView(VIEWS.MONTH),
            '3': () => setView(VIEWS.TIMELINE),
            '4': () => setView(VIEWS.PARAGRAPH),
            j: () => stepPeriod(1),
            k: () => stepPeriod(-1),
            '[': () => toggleSidebar(),
            '?': () => showShortcuts()
        };
        const run = actions[key.length === 1 ? key.toLowerCase() : key] || (key === '?' ? actions['?'] : null);
        if (run) {
            e.preventDefault();
            run();
        }
    });
}

function paletteCommands() {
    return {
        openEvent(evt) {
            goToDate(evt.startDate).then(() => {
                flashDate(evt.startDate);
                openEditor(evt.id);
            });
        },
        zoomToMonth,
        actions: [
            { label: 'New event', kbd: 'N', iconName: 'plus', run: () => newEvent() },
            { label: 'Go to today', kbd: 'T', iconName: 'calendar', run: goToday },
            { label: 'Year view', kbd: '1', iconName: 'view-year', run: () => setView(VIEWS.YEAR) },
            { label: 'Month view', kbd: '2', iconName: 'view-month', run: () => setView(VIEWS.MONTH) },
            { label: 'Timeline view', kbd: '3', iconName: 'view-timeline', run: () => setView(VIEWS.TIMELINE) },
            { label: 'Flow view', kbd: '4', keywords: 'paragraph', iconName: 'view-flow', run: () => setView(VIEWS.PARAGRAPH) },
            { label: 'Toggle side panel', kbd: '[', keywords: 'sidebar overview notes', iconName: 'panel-right', run: () => toggleSidebar() },
            { label: 'Light appearance', keywords: 'theme mode', iconName: 'sun', run: () => setMode('light') },
            { label: 'Dark appearance', keywords: 'theme mode night', iconName: 'moon', run: () => setMode('dark') },
            { label: 'Match system appearance', keywords: 'theme mode auto', iconName: 'monitor', run: () => setMode('system') },
            { label: 'Export backup', keywords: 'download save json', iconName: 'download', run: () => { exportData(); toast('Backup downloaded.'); } },
            { label: 'Keyboard shortcuts', kbd: '?', keywords: 'help', iconName: 'keyboard', run: showShortcuts }
        ]
    };
}

/* ---------- boot ---------- */

function subscribe() {
    const redraw = () => {
        scheduleRender();
        renderSidebar();
    };
    store.subscribe('events', () => {
        redraw();
        syncEditor();
    });
    store.subscribe('categories', redraw);
    store.subscribe('colors', redraw);
    store.subscribe('hiddenColors', redraw);
    store.subscribe('weekStart', () => renderCanvas());
    store.subscribe('currentYear', () => renderSidebar({ force: true }));
    store.subscribe('valuesDeclaration', () => renderSidebar());
    store.subscribe('countdownTarget', () => renderSidebar());
    store.subscribe('syncState', renderSyncStatus);
}

async function initApp() {
    if (appInitialized) return;
    appInitialized = true;
    try {
        bindChrome();
        const canvas = initCanvas();
        await loadData();
        dataReady = true;
        initSidebar(date => goToDate(date));
        initMenu({
            dataReplaced: () => {
                renderSidebar({ force: true });
                renderCanvas({ transition: true });
            },
            showShortcuts
        });
        initPalette(paletteCommands);
        setAfterCreate(evt => flashDate(evt.startDate));
        initInteractions(canvas);
        subscribe();
        applySidebar();
        renderCanvas();
        bindKeyboard();
        document.addEventListener('editor:closed', () => closePopover('replaced'));
    } catch (error) {
        console.error('Error during initialization:', error);
        const content = $('canvasContent');
        if (content) {
            content.innerHTML = `<div class="error-state" role="alert">${icon('alert-circle', { size: 20 })}<div><strong>Year Ahead couldn’t start.</strong><p>Reload the page to try again. Your saved data is still in this browser.</p></div><button type="button" class="btn btn-secondary btn-sm" onclick="location.reload()">Reload</button></div>`;
        }
    }
}

async function init() {
    initTheme();
    try {
        await initAuthGate(initApp);
    } catch (error) {
        console.error('Error during auth initialization:', error);
        $('appShell').hidden = false;
        initApp();
    }
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
else init();

// Persist pending edits if the tab is closed mid-debounce (only once data has loaded).
window.addEventListener('pagehide', () => {
    if (dataReady) saveData();
});
