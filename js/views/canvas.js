/**
 * Canvas controller: renders the active view, owns navigation between
 * periods and zoom levels, and keyboard movement across days.
 */

import { store } from '../store.js';
import { VIEWS, VIEW_LABELS, MONTH_NAMES, MONTH_SHORT, MIN_YEAR, MAX_YEAR } from '../constants.js';
import { addDays, todayKey, formatDateForDisplay } from '../utils/date.js';
import { saveData, loadData } from '../storage/persistence.js';
import { renderYearView } from './yearView.js';
import { renderMonthView } from './monthView.js';
import { renderTimelineView } from './timelineView.js';
import { renderFlowView, flowColumns } from './flowView.js';

const REDUCED_MOTION = window.matchMedia('(prefers-reduced-motion: reduce)');
let canvas = null;
let content = null;
let focusDate = todayKey();
let renderQueued = false;

function viewRenderer(view) {
    switch (view) {
        case VIEWS.MONTH: return renderMonthView;
        case VIEWS.TIMELINE: return renderTimelineView;
        case VIEWS.PARAGRAPH: return renderFlowView;
        default: return renderYearView;
    }
}

function withTransition(update, enabled) {
    if (!enabled || REDUCED_MOTION.matches || !document.startViewTransition) {
        update();
        return;
    }
    // A new transition (fast key presses) skips the running one; that's expected.
    const transition = document.startViewTransition(update);
    transition.ready.catch(() => {});
    transition.finished.catch(() => {});
}

function syncChrome() {
    const view = store.get('currentView');
    const year = store.get('currentYear');
    const month = store.get('currentMonth');

    const label = document.getElementById('periodLabel');
    if (label) {
        label.innerHTML = view === VIEWS.MONTH
            ? `<span class="period-month"><span class="pm-long">${MONTH_NAMES[month]}</span><span class="pm-short">${MONTH_SHORT[month]}</span></span> <span class="period-year">${year}</span>`
            : `<span class="period-year">${year}</span>`;
    }
    const prev = document.getElementById('prevPeriod');
    const next = document.getElementById('nextPeriod');
    const unit = view === VIEWS.MONTH ? 'month' : 'year';
    prev?.setAttribute('aria-label', `Previous ${unit}`);
    next?.setAttribute('aria-label', `Next ${unit}`);

    document.querySelectorAll('[data-view]').forEach(btn => {
        const on = btn.dataset.view === view;
        btn.classList.toggle('is-active', on);
        btn.setAttribute('aria-pressed', String(on));
    });

    document.documentElement.dataset.view = view;
    document.title = view === VIEWS.MONTH
        ? `${MONTH_NAMES[month]} ${year} · Year Ahead`
        : `${year} · ${VIEW_LABELS[view]} · Year Ahead`;
}

function restoreFocusTarget() {
    const buttons = content.querySelectorAll('.day-num[data-date]');
    if (!buttons.length) return;
    let target = content.querySelector(`.day-num[data-date="${focusDate}"]`)
        || content.querySelector(`.day-num[data-date="${todayKey()}"]`)
        || buttons[0];
    target.tabIndex = 0;
}

export function renderCanvas({ transition = false } = {}) {
    if (!content) return;
    const run = () => {
        const scrollTop = canvas.scrollTop;
        const prevScrollX = content.querySelector('.tl-scroll')?.scrollLeft;
        viewRenderer(store.get('currentView'))(content, canvas);
        syncChrome();
        restoreFocusTarget();
        if (!transition) canvas.scrollTop = scrollTop;
        restoreTimelineScroll(transition ? undefined : prevScrollX);
    };
    withTransition(run, transition);
}

/**
 * On narrow screens the timeline scrolls sideways. Keep its position across
 * re-renders, and open it with today in view rather than at January.
 */
function restoreTimelineScroll(prevScrollX) {
    const tl = content.querySelector('.tl-scroll');
    if (!tl || tl.scrollWidth <= tl.clientWidth) return;
    if (prevScrollX != null) {
        tl.scrollLeft = prevScrollX;
        return;
    }
    const marker = tl.querySelector('.tl-today');
    if (!marker) return;
    const offset = marker.getBoundingClientRect().left - tl.getBoundingClientRect().left;
    tl.scrollLeft = Math.max(0, offset - tl.clientWidth / 3);
}

/** Coalesce bursts of store changes into one render per frame. */
export function scheduleRender() {
    if (renderQueued) return;
    renderQueued = true;
    requestAnimationFrame(() => {
        renderQueued = false;
        renderCanvas();
    });
}

export function setView(view) {
    if (!Object.values(VIEWS).includes(view) || view === store.get('currentView')) return;
    store.set('currentView', view);
    canvas.scrollTop = 0;
    renderCanvas({ transition: true });
}

export async function changeYear(year) {
    if (year < MIN_YEAR || year > MAX_YEAR || year === store.get('currentYear')) return;
    saveData();
    store.set('currentYear', year);
    document.body.classList.add('is-loading-year');
    try {
        await loadData();
    } finally {
        document.body.classList.remove('is-loading-year');
    }
    renderCanvas({ transition: true });
}

export async function stepPeriod(direction) {
    if (store.get('currentView') === VIEWS.MONTH) {
        let month = store.get('currentMonth') + direction;
        let year = store.get('currentYear');
        if (month < 0) { month = 11; year -= 1; }
        if (month > 11) { month = 0; year += 1; }
        store.set('currentMonth', month);
        if (year !== store.get('currentYear')) await changeYear(year);
        else renderCanvas({ transition: true });
        return;
    }
    await changeYear(store.get('currentYear') + direction);
}

export async function goToDate(dateKey, { view } = {}) {
    const year = Number(dateKey.slice(0, 4));
    const month = Number(dateKey.slice(5, 7)) - 1;
    focusDate = dateKey;
    store.set('currentMonth', month);
    if (view && view !== store.get('currentView')) store.set('currentView', view);
    if (year !== store.get('currentYear')) await changeYear(year);
    else renderCanvas({ transition: true });
    revealDate(dateKey);
}

export function goToday() {
    goToDate(todayKey()).then(() => flashDate(todayKey()));
}

export function zoomToMonth(month) {
    store.set('currentMonth', month);
    store.set('currentView', VIEWS.MONTH);
    canvas.scrollTop = 0;
    renderCanvas({ transition: true });
}

export function revealDate(dateKey) {
    const cell = content.querySelector(`[data-day="${dateKey}"]`);
    if (!cell) return;
    const rect = cell.getBoundingClientRect();
    const box = canvas.getBoundingClientRect();
    if (rect.top < box.top || rect.bottom > box.bottom) {
        cell.scrollIntoView({ block: 'center', behavior: REDUCED_MOTION.matches ? 'auto' : 'smooth' });
    }
}

export function flashDate(dateKey) {
    content.querySelectorAll(`[data-day="${dateKey}"]`).forEach(cell => {
        cell.classList.remove('is-flash');
        void cell.offsetWidth;
        cell.classList.add('is-flash');
    });
}

/* ---------- keyboard movement across days ---------- */

function onCanvasKeyDown(e) {
    const btn = e.target.closest?.('.day-num[data-date]');
    if (!btn) return;
    const view = store.get('currentView');
    const rowStep = view === VIEWS.PARAGRAPH ? flowColumns(canvas) : 7;
    const deltas = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -rowStep, ArrowDown: rowStep };
    let delta = deltas[e.key];
    if (e.key === 'Home') delta = -((Number(btn.dataset.date.slice(8)) - 1));
    if (delta === undefined) return;
    e.preventDefault();

    const next = addDays(btn.dataset.date, delta);
    const move = () => {
        const target = content.querySelector(`.day-num[data-date="${next}"]`);
        if (!target) return false;
        content.querySelectorAll('.day-num[tabindex="0"]').forEach(el => { el.tabIndex = -1; });
        target.tabIndex = 0;
        target.focus();
        focusDate = next;
        announce(formatDateForDisplay(next));
        return true;
    };
    if (move()) return;
    if (Number(next.slice(0, 4)) !== store.get('currentYear') || view === VIEWS.MONTH) {
        goToDate(next).then(move);
    }
}

function announce(text) {
    const live = document.getElementById('liveRegion');
    if (live) live.textContent = text;
}

export function initCanvas() {
    canvas = document.getElementById('canvas');
    content = document.getElementById('canvasContent');
    canvas.addEventListener('keydown', onCanvasKeyDown);
    canvas.addEventListener('focusin', e => {
        const btn = e.target.closest?.('.day-num[data-date]');
        if (btn) focusDate = btn.dataset.date;
    });

    let lastSize = '';
    const ro = new ResizeObserver(() => {
        const view = store.get('currentView');
        const size = view === VIEWS.MONTH
            ? `${canvas.clientHeight}`
            : view === VIEWS.PARAGRAPH ? `${flowColumns(canvas)}` : 'static';
        if (size !== lastSize) {
            const first = lastSize === '';
            lastSize = size;
            if (!first) scheduleRender();
        }
    });
    ro.observe(canvas);
    return canvas;
}

export function getCanvas() {
    return canvas;
}
