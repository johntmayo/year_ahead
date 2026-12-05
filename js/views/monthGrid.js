/**
 * Month grid used by the Year view (mini) and Month view (full).
 * Each week is a row with day cells underneath an absolutely-positioned lane layer.
 */

import { DAY_NAMES, DAY_LETTERS } from '../constants.js';
import { addDays, diffDays, getDaysInMonth, isWeekend, makeKey, startOfWeek, todayKey } from '../utils/date.js';
import { layoutRow, clampLanes } from '../layout/lanes.js';
import { renderBar, dayAriaLabel } from './bars.js';

/**
 * @param {Object} p
 * @param {number} p.year
 * @param {number} p.month
 * @param {number} p.weekStart
 * @param {Array} p.events - sorted visible events
 * @param {'mini'|'full'} p.mode
 * @param {number} p.maxLanes
 * @param {number} [p.minLanes=0]
 */
export function renderMonthGrid({ year, month, weekStart, events, mode, maxLanes, minLanes = 0 }) {
    const first = makeKey(year, month, 1);
    const last = makeKey(year, month, getDaysInMonth(month, year));
    const today = todayKey();

    const labels = mode === 'mini' ? DAY_LETTERS : DAY_NAMES;
    let head = '<div class="mgrid-head" aria-hidden="true">';
    for (let i = 0; i < 7; i++) {
        const dow = (weekStart + i) % 7;
        head += `<span class="${dow === 0 || dow === 6 ? 'is-weekend' : ''}">${labels[dow]}</span>`;
    }
    head += '</div>';

    let body = '';
    for (let rowStart = startOfWeek(first, weekStart); rowStart <= last; rowStart = addDays(rowStart, 7)) {
        const minCol = Math.max(0, diffDays(rowStart, first));
        const maxCol = Math.min(6, diffDays(rowStart, last));
        const layout = layoutRow(rowStart, 7, events, { minCol, maxCol });
        const { visible, hiddenPerDay, lanesUsed } = clampLanes(layout, maxLanes);
        const lanes = Math.max(minLanes, lanesUsed);

        let cells = '';
        for (let c = 0; c < 7; c++) {
            const key = addDays(rowStart, c);
            if (c < minCol || c > maxCol) {
                const outsideNum = mode === 'full' ? `<span class="day-num is-outside">${Number(key.slice(8))}</span>` : '';
                cells += `<div class="day is-outside" aria-hidden="true">${outsideNum}</div>`;
                continue;
            }
            const cls = ['day'];
            if (isWeekend(key)) cls.push('is-weekend');
            if (key === today) cls.push('is-today');
            else if (key < today) cls.push('is-past');
            const count = layout.perDay[c].length;
            const hidden = hiddenPerDay[c];
            const more = hidden
                ? `<button type="button" class="day-more" data-date="${key}" tabindex="-1" aria-label="${hidden} more on ${key}">+${hidden}</button>`
                : '';
            cells += `<div class="${cls.join(' ')}" data-day="${key}">`
                + `<button type="button" class="day-num" data-date="${key}" tabindex="-1" aria-label="${dayAriaLabel(key, count)}">${Number(key.slice(8))}</button>`
                + `${more}</div>`;
        }

        const bars = visible.map(seg => renderBar(seg, { handles: mode === 'full' })).join('');
        body += `<div class="wk" data-row-start="${rowStart}" data-row-days="7" data-min="${minCol}" data-max="${maxCol}" style="--lanes:${lanes};--more-lane:${Math.max(0, maxLanes - 1)}">`
            + `<div class="wk-days">${cells}</div><div class="wk-events">${bars}</div></div>`;
    }

    return `<div class="mgrid mgrid-${mode}" data-month="${month}">${head}<div class="mgrid-body">${body}</div></div>`;
}
