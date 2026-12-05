/**
 * Year view: the "shape of the year" ribbon above twelve month cards.
 */

import { store } from '../store.js';
import { MONTH_NAMES, MONTH_SHORT } from '../constants.js';
import { addDays, daysInYear, diffDays, formatMedium, makeKey, todayKey, getDaysInMonth } from '../utils/date.js';
import { sortEventsForLayout } from '../layout/lanes.js';
import { renderMonthGrid } from './monthGrid.js';
import { pressureOf } from './bars.js';
import { icon } from '../ui/icons.js';

/** Per-day estimated load and declared recovery for the ribbon. */
export function computeYearShape(year, events) {
    const total = daysInYear(year);
    const first = makeKey(year, 0, 1);
    const load = new Float32Array(total);
    const restorative = new Uint8Array(total);
    const draining = new Uint8Array(total);

    events.forEach(evt => {
        const p = pressureOf(evt);
        const s = Math.max(0, diffDays(first, evt.startDate));
        const e = Math.min(total - 1, diffDays(first, evt.endDate));
        for (let i = s; i <= e; i++) {
            load[i] += p;
            if (evt.recovery === 'restorative') restorative[i] = 1;
            if (evt.recovery === 'draining') draining[i] = 1;
        }
    });
    return { total, first, load, restorative, draining };
}

function renderRibbon(year, events) {
    const { total, first, load, restorative } = computeYearShape(year, events);
    const today = todayKey();
    const todayIdx = diffDays(first, today);

    let loadCells = '';
    let restCells = '';
    for (let i = 0; i < total; i++) {
        const level = Math.min(1, load[i] / 1.4);
        const key = addDays(first, i);
        const lvl = level === 0 ? 0 : Math.max(0.12, level);
        loadCells += `<i style="--l:${lvl.toFixed(2)}" data-day="${key}"></i>`;
        restCells += restorative[i] ? `<i class="on" data-day="${key}"></i>` : '<i></i>';
    }

    let months = '';
    for (let m = 0; m < 12; m++) {
        const offset = diffDays(first, makeKey(year, m, 1));
        const width = getDaysInMonth(m, year);
        months += `<button type="button" class="ribbon-month" data-zoom-month="${m}" style="--x:${offset};--n:${width}">${MONTH_SHORT[m]}</button>`;
    }

    const todayMarker = todayIdx >= 0 && todayIdx < total
        ? `<span class="ribbon-today" style="--x:${todayIdx}" title="Today, ${formatMedium(today)}"></span>`
        : '';

    return `
        <section class="ribbon" aria-label="Shape of ${year}">
            <div class="ribbon-head">
                <h2 class="ribbon-title">Shape of ${year}</h2>
                <div class="ribbon-legend">
                    <span class="legend-item"><span class="legend-swatch is-load"></span>Estimated load</span>
                    <span class="legend-item"><span class="legend-swatch is-rest"></span>Restorative (declared)</span>
                    <button type="button" class="icon-btn icon-btn-sm" data-action="explain-load" aria-label="How load is estimated">${icon('info', { size: 14 })}</button>
                </div>
            </div>
            <div class="ribbon-body" style="--days:${total}">
                <div class="ribbon-months">${months}</div>
                <div class="ribbon-track is-load" data-row-start="${first}" data-row-days="${total}" data-ribbon>${loadCells}</div>
                <div class="ribbon-track is-rest" aria-hidden="true">${restCells}</div>
                ${todayMarker}
            </div>
        </section>`;
}

function renderEmptyHint() {
    return `
        <div class="empty-hint" role="note">
            <span class="empty-hint-icon">${icon('calendar', { size: 18 })}</span>
            <div class="empty-hint-text">
                <strong>Your year is a blank page.</strong>
                <span>Drag across days to block out a stretch of time, or click any day to add one event.</span>
            </div>
            <button type="button" class="btn btn-primary btn-sm" data-action="new-event">${icon('plus', { size: 14 })}<span>New event</span></button>
        </div>`;
}

export function renderYearView(container) {
    const year = store.get('currentYear');
    const weekStart = store.get('weekStart');
    const all = store.get('events');
    const events = sortEventsForLayout(store.getVisibleEvents());

    let cards = '';
    for (let m = 0; m < 12; m++) {
        const monthFirst = makeKey(year, m, 1);
        const monthLast = makeKey(year, m, getDaysInMonth(m, year));
        const count = events.filter(e => e.startDate <= monthLast && e.endDate >= monthFirst).length;
        const meta = count ? `${count} event${count === 1 ? '' : 's'}` : '';
        const isCurrent = year === new Date().getFullYear() && m === new Date().getMonth();
        cards += `
            <section class="mcard${isCurrent ? ' is-current' : ''}" data-month="${m}" style="view-transition-name: month-${m}">
                <header class="mcard-head">
                    <button type="button" class="mcard-title" data-zoom-month="${m}" aria-label="Open ${MONTH_NAMES[m]} ${year}">${MONTH_NAMES[m]}</button>
                    <span class="mcard-meta">${meta}</span>
                </header>
                ${renderMonthGrid({ year, month: m, weekStart, events, mode: 'mini', maxLanes: 3 })}
            </section>`;
    }

    container.innerHTML = `
        <div class="view view-year">
            ${all.length === 0 ? renderEmptyHint() : ''}
            ${renderRibbon(year, events)}
            <div class="year-grid">${cards}</div>
        </div>`;
}
