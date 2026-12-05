/**
 * Pointer interactions on the canvas, shared by every view:
 *   drag on empty days → create a range
 *   drag an event      → move it (duration kept)
 *   drag a bar's end   → resize it
 *   click              → open (event) or quick-add (day)
 *
 * Views only need to render rows with `data-row-start`, `data-row-days`
 * (and optional `data-min`/`data-max`), day cells with `data-day`,
 * and bars with `.ev[data-id]`.
 */

import { store } from '../store.js';
import { addDays, diffDays, formatRange, maxKey, minKey, pluralDays } from '../utils/date.js';

const THRESHOLD = 4;
let pending = null;
let active = null;
let handlers = {};
let suppressClickUntil = 0;
let chip = null;
let highlighted = [];
let lastRangeKey = '';

export function dateFromPoint(x, y) {
    const el = document.elementFromPoint(x, y);
    const row = el?.closest('[data-row-start]');
    if (!row) return null;
    const rect = row.getBoundingClientRect();
    const cols = Number(row.dataset.rowDays);
    if (!cols || rect.width === 0) return null;
    let col = Math.floor(((x - rect.left) / rect.width) * cols);
    col = Math.max(0, Math.min(cols - 1, col));
    const min = row.dataset.min ? Number(row.dataset.min) : 0;
    const max = row.dataset.max ? Number(row.dataset.max) : cols - 1;
    col = Math.max(min, Math.min(max, col));
    return addDays(row.dataset.rowStart, col);
}

function isInteractiveTarget(target) {
    return !!target.closest('button, input, select, textarea, a, [data-no-drag]');
}

/* ---------- preview ---------- */

export function showRangePreview(start, end, mode = 'create') {
    const key = `${start}|${end}|${mode}`;
    if (key === lastRangeKey) return;
    clearHighlight();
    lastRangeKey = key;
    const n = diffDays(start, end);
    for (let i = 0; i <= n; i++) {
        document.querySelectorAll(`[data-day="${addDays(start, i)}"]`).forEach(cell => {
            cell.classList.add('is-in-range', `is-range-${mode}`);
            if (i === 0) cell.classList.add('is-range-start');
            if (i === n) cell.classList.add('is-range-end');
            highlighted.push(cell);
        });
    }
}

function clearHighlight() {
    highlighted.forEach(cell => cell.classList.remove('is-in-range', 'is-range-create', 'is-range-move', 'is-range-start', 'is-range-end'));
    highlighted = [];
    lastRangeKey = '';
}

function showChip(x, y, text) {
    if (!chip) {
        chip = document.createElement('div');
        chip.className = 'drag-chip';
        chip.setAttribute('aria-hidden', 'true');
        document.body.append(chip);
    }
    chip.textContent = text;
    chip.style.transform = `translate(${Math.round(x + 14)}px, ${Math.round(y + 18)}px)`;
}

export function clearPreview() {
    clearHighlight();
    chip?.remove();
    chip = null;
    document.querySelectorAll('.ev.is-dragging').forEach(el => el.classList.remove('is-dragging'));
    document.body.classList.remove('is-dragging');
}

/* ---------- drag state ---------- */

function rangeFor(state, current) {
    if (state.kind === 'create') {
        return { start: minKey(state.anchorDate, current), end: maxKey(state.anchorDate, current) };
    }
    const evt = store.getEvent(state.eventId);
    if (!evt) return null;
    if (state.kind === 'move') {
        const delta = diffDays(state.grabDate, current);
        return { start: addDays(evt.startDate, delta), end: addDays(evt.endDate, delta) };
    }
    if (state.edge === 'end') return { start: evt.startDate, end: maxKey(current, evt.startDate) };
    return { start: minKey(current, evt.endDate), end: evt.endDate };
}

function update(e) {
    const current = dateFromPoint(e.clientX, e.clientY) || active.lastDate;
    if (!current) return;
    active.lastDate = current;
    const range = rangeFor(active, current);
    if (!range) return;
    active.range = range;
    showRangePreview(range.start, range.end, active.kind === 'create' ? 'create' : 'move');
    const days = diffDays(range.start, range.end) + 1;
    showChip(e.clientX, e.clientY, `${formatRange(range.start, range.end)} · ${pluralDays(days)}`);
}

function start(e) {
    active = pending;
    pending = null;
    document.body.classList.add('is-dragging');
    if (active.kind !== 'create') {
        document.querySelectorAll(`.ev[data-id="${CSS.escape(active.eventId)}"]`).forEach(el => el.classList.add('is-dragging'));
    }
    window.getSelection()?.removeAllRanges();
    update(e);
}

function commit(e) {
    const state = active;
    active = null;
    suppressClickUntil = performance.now() + 250;
    if (!state.range) {
        clearPreview();
        return;
    }
    const { start: s, end: en } = state.range;
    if (state.kind === 'create') {
        chip?.remove();
        chip = null;
        document.body.classList.remove('is-dragging');
        handlers.createRange?.(s, en, { x: e.clientX, y: e.clientY });
        return;
    }
    clearPreview();
    const evt = store.getEvent(state.eventId);
    if (!evt) return;
    if (state.kind === 'move') {
        if (s !== evt.startDate) handlers.move?.(state.eventId, s);
    } else if (s !== evt.startDate || en !== evt.endDate) {
        handlers.resize?.(state.eventId, s, en);
    }
}

/* ---------- listeners ---------- */

function onPointerDown(e) {
    if (e.button !== 0 || active) return;
    const target = e.target;
    const bar = target.closest('.ev');

    if (!bar && isInteractiveTarget(target)) return;
    const date = dateFromPoint(e.clientX, e.clientY);

    if (bar) {
        const handle = target.closest('[data-edge]');
        pending = {
            kind: handle ? 'resize' : 'move',
            edge: handle?.dataset.edge,
            eventId: bar.dataset.id,
            grabDate: date,
            barEl: bar
        };
    } else if (date) {
        if (target.closest('[data-ribbon]')) {
            pending = { kind: 'ribbon', date };
        } else {
            pending = { kind: 'create', anchorDate: date, cell: target.closest('[data-day]') };
        }
    } else {
        return;
    }

    Object.assign(pending, { x: e.clientX, y: e.clientY, pointerType: e.pointerType, lastDate: date });
    if (e.pointerType === 'mouse') e.preventDefault();
}

function onPointerMove(e) {
    if (active) {
        update(e);
        return;
    }
    if (!pending) return;
    const dist = Math.hypot(e.clientX - pending.x, e.clientY - pending.y);
    if (dist <= THRESHOLD) return;
    // Touch drags scroll the page; ribbon presses never drag.
    if (pending.pointerType === 'touch' || pending.kind === 'ribbon') {
        pending = null;
        return;
    }
    if (pending.kind !== 'create' && !pending.grabDate) {
        pending = null;
        return;
    }
    start(e);
}

function onPointerUp(e) {
    if (active) {
        commit(e);
        return;
    }
    if (!pending) return;
    const state = pending;
    pending = null;
    suppressClickUntil = performance.now() + 250;

    if (state.kind === 'ribbon') {
        handlers.zoomToDate?.(state.date);
    } else if (state.kind === 'create') {
        handlers.clickDay?.(state.anchorDate, state.cell, state.pointerType);
    } else {
        handlers.openEvent?.(state.eventId, state.barEl);
    }
}

function onPointerCancel() {
    pending = null;
    if (active) {
        active = null;
        clearPreview();
    }
}

function onEscape(e) {
    if (e.key === 'Escape' && active) {
        active = null;
        clearPreview();
    }
}

/** Swallow native clicks that trail a drag (e.g. ending over a day button). */
function onClickCapture(e) {
    if (performance.now() < suppressClickUntil && !e.target.closest('.day-more')) {
        const fromBar = e.target.closest('.ev');
        if (fromBar || document.body.classList.contains('is-dragging')) {
            e.stopPropagation();
            e.preventDefault();
        }
    }
}

export function initPointer(canvas, nextHandlers) {
    handlers = nextHandlers;
    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('click', onClickCapture, true);
    document.addEventListener('pointermove', onPointerMove);
    document.addEventListener('pointerup', onPointerUp);
    document.addEventListener('pointercancel', onPointerCancel);
    document.addEventListener('keydown', onEscape);
}

export function isDragActive() {
    return !!active;
}
