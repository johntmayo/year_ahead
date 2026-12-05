/**
 * Timeline view: the year as continuous horizontal tracks (1, 2 or 4 lines),
 * split on month boundaries so each line reads as a half or a quarter.
 */

import { store } from '../store.js';
import { MONTH_NAMES, MONTH_SHORT } from '../constants.js';
import { addDays, diffDays, getDaysInMonth, isWeekend, makeKey, todayKey, weekday } from '../utils/date.js';
import { layoutRow, sortEventsForLayout } from '../layout/lanes.js';
import { renderBar, renderRamp } from './bars.js';
import { icon } from '../ui/icons.js';

const LINE_LABELS = {
    1: () => '',
    2: idx => (idx === 0 ? 'First half' : 'Second half'),
    4: idx => `Q${idx + 1}`
};

function lineRanges(year, lines) {
    const monthsPerLine = 12 / lines;
    const ranges = [];
    for (let i = 0; i < lines; i++) {
        const m0 = i * monthsPerLine;
        const m1 = m0 + monthsPerLine - 1;
        ranges.push({ start: makeKey(year, m0, 1), end: makeKey(year, m1, getDaysInMonth(m1, year)), m0, m1 });
    }
    return ranges;
}

export function renderTimelineView(container) {
    const year = store.get('currentYear');
    const lines = store.get('timelineLines');
    const weekStart = store.get('weekStart');
    const events = sortEventsForLayout(store.getVisibleEvents());
    const today = todayKey();

    const ranges = lineRanges(year, lines);
    const cols = Math.max(...ranges.map(r => diffDays(r.start, r.end) + 1));

    const sections = ranges.map((range, idx) => {
        const days = diffDays(range.start, range.end) + 1;
        const layout = layoutRow(range.start, days, events, { ramps: true });
        const lanes = Math.max(lines === 1 ? 6 : lines === 2 ? 4 : 3, layout.laneCount);

        let monthsHtml = '';
        for (let m = range.m0; m <= range.m1; m++) {
            const x = diffDays(range.start, makeKey(year, m, 1));
            const n = getDaysInMonth(m, year);
            monthsHtml += `<button type="button" class="tl-month" data-zoom-month="${m}" style="--x:${x};--n:${n}" aria-label="Open ${MONTH_NAMES[m]}">`
                + `<span class="tl-month-name">${lines === 1 ? MONTH_SHORT[m] : MONTH_NAMES[m]}</span></button>`;
        }

        let dayCells = '';
        let ticks = '';
        for (let c = 0; c < days; c++) {
            const key = addDays(range.start, c);
            const cls = ['tl-day'];
            if (isWeekend(key)) cls.push('is-weekend');
            if (key === today) cls.push('is-today');
            else if (key < today) cls.push('is-past');
            if (key.endsWith('-01')) cls.push('is-month-start');
            dayCells += `<div class="${cls.join(' ')}" data-day="${key}"></div>`;
            if (lines > 1 && weekday(key) === weekStart) {
                ticks += `<span class="tl-tick" style="--x:${c}">${Number(key.slice(8))}</span>`;
            }
        }

        const todayIdx = diffDays(range.start, today);
        const todayLine = todayIdx >= 0 && todayIdx < days
            ? `<span class="tl-today" style="--x:${todayIdx}" aria-hidden="true"></span>` : '';

        const content = layout.segments.map(seg => renderRamp(seg) + renderBar(seg)).join('');
        const label = LINE_LABELS[lines](idx);

        return `
            <section class="tl-line" aria-label="${label || year}">
                ${label ? `<h3 class="tl-line-label">${label}</h3>` : ''}
                <div class="tl-frame" style="--frame-cols:${cols};--days:${days}">
                    <div class="tl-months">${monthsHtml}</div>
                    <div class="tl-ticks" aria-hidden="true">${ticks}</div>
                    <div class="tl-track" data-row-start="${range.start}" data-row-days="${days}" style="--lanes:${lanes};--cols:${days}">
                        <div class="tl-days">${dayCells}</div>
                        <div class="tl-events">${content}</div>
                        ${todayLine}
                    </div>
                </div>
            </section>`;
    }).join('');

    const options = [1, 2, 4].map(n => {
        const label = n === 1 ? 'Year' : n === 2 ? 'Halves' : 'Quarters';
        return `<button type="button" class="seg-btn${n === lines ? ' is-active' : ''}" data-lines="${n}" aria-pressed="${n === lines}">${label}</button>`;
    }).join('');

    container.innerHTML = `
        <div class="view view-timeline lines-${lines}">
            <div class="view-bar">
                <div class="segmented segmented-sm" role="group" aria-label="Timeline rows">${options}</div>
                <span class="view-bar-note">${icon('clock', { size: 14 })}Faded lead-ins mark events that weigh on you beforehand.</span>
            </div>
            <div class="tl-scroll">${sections}</div>
        </div>`;
}
