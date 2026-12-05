/**
 * Flow view (formerly "Paragraph"): the year as one continuous stream of days
 * that wraps like text. Week and month boundaries don't break the line.
 */

import { store } from '../store.js';
import { DAY_LETTERS, MONTH_SHORT } from '../constants.js';
import { addDays, daysInYear, isWeekend, makeKey, todayKey, weekday } from '../utils/date.js';
import { layoutRow, sortEventsForLayout } from '../layout/lanes.js';
import { renderBar, renderRamp, dayAriaLabel } from './bars.js';
import { icon } from '../ui/icons.js';

const MIN_DAY_WIDTH = 46;

export function flowColumns(canvas) {
    const styles = getComputedStyle(canvas);
    const width = canvas.clientWidth - parseFloat(styles.paddingLeft) - parseFloat(styles.paddingRight) - 2;
    return Math.max(7, Math.floor(width / MIN_DAY_WIDTH));
}

export function renderFlowView(container, canvas) {
    const year = store.get('currentYear');
    const gridlines = store.get('flowGridlines');
    const events = sortEventsForLayout(store.getVisibleEvents());
    const total = daysInYear(year);
    const first = makeKey(year, 0, 1);
    const cols = flowColumns(canvas);
    const today = todayKey();

    let rows = '';
    for (let offset = 0; offset < total; offset += cols) {
        const rowStart = addDays(first, offset);
        const days = Math.min(cols, total - offset);
        const layout = layoutRow(rowStart, cols, events, { maxCol: days - 1, ramps: true });

        let cells = '';
        for (let c = 0; c < days; c++) {
            const key = addDays(rowStart, c);
            const cls = ['fl-day'];
            if (isWeekend(key)) cls.push('is-weekend');
            if (key === today) cls.push('is-today');
            else if (key < today) cls.push('is-past');
            const isMonthStart = key.endsWith('-01');
            if (isMonthStart) cls.push('is-month-start');
            const monthIdx = Number(key.slice(5, 7)) - 1;
            const label = isMonthStart
                ? `<span class="fl-month">${MONTH_SHORT[monthIdx]}</span>`
                : `<span class="fl-dow">${DAY_LETTERS[weekday(key)]}</span>`;
            cells += `<div class="${cls.join(' ')}" data-day="${key}">`
                + `<button type="button" class="day-num" data-date="${key}" tabindex="-1" aria-label="${dayAriaLabel(key, layout.perDay[c].length)}">${Number(key.slice(8))}</button>${label}</div>`;
        }

        const content = layout.segments.map(seg => renderRamp(seg) + renderBar(seg)).join('');
        rows += `<div class="fl-row" data-row-start="${rowStart}" data-row-days="${cols}" data-max="${days - 1}" style="--cols:${cols};--lanes:${Math.max(1, layout.laneCount)}">`
            + `<div class="fl-days">${cells}</div><div class="fl-events">${content}</div></div>`;
    }

    container.innerHTML = `
        <div class="view view-flow${gridlines ? '' : ' no-grid'}">
            <div class="view-bar">
                <button type="button" class="btn btn-ghost btn-sm${gridlines ? ' is-active' : ''}" data-action="toggle-gridlines" aria-pressed="${gridlines}">${icon('grid', { size: 14 })}<span>Gridlines</span></button>
                <span class="view-bar-note">The year as one continuous line of days, wrapping like a paragraph.</span>
            </div>
            <div class="fl-body">${rows}</div>
        </div>`;
}
