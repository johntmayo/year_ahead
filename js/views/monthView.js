/**
 * Month view: one month filling the canvas, lanes sized to the available height.
 */

import { store } from '../store.js';
import { sortEventsForLayout } from '../layout/lanes.js';
import { renderMonthGrid } from './monthGrid.js';
import { addDays, getDaysInMonth, makeKey, startOfWeek } from '../utils/date.js';

const NUM_HEIGHT = 30;
const LANE_HEIGHT = 22;
const LANE_GAP = 3;
const HEAD_HEIGHT = 34;

function weeksInMonth(year, month, weekStart) {
    const first = makeKey(year, month, 1);
    const last = makeKey(year, month, getDaysInMonth(month, year));
    let weeks = 0;
    for (let d = startOfWeek(first, weekStart); d <= last; d = addDays(d, 7)) weeks++;
    return weeks;
}

export function renderMonthView(container, canvas) {
    const year = store.get('currentYear');
    const month = store.get('currentMonth');
    const weekStart = store.get('weekStart');
    const events = sortEventsForLayout(store.getVisibleEvents());

    const weeks = weeksInMonth(year, month, weekStart);
    const styles = getComputedStyle(canvas);
    const padY = parseFloat(styles.paddingTop) + parseFloat(styles.paddingBottom);
    const available = Math.max(420, canvas.clientHeight - padY - HEAD_HEIGHT - 2);
    const rowHeight = Math.max(92, available / weeks);
    const maxLanes = Math.max(2, Math.floor((rowHeight - NUM_HEIGHT - 6) / (LANE_HEIGHT + LANE_GAP)));

    container.innerHTML = `
        <div class="view view-month" style="--row-h:${Math.floor(rowHeight)}px">
            <div class="month-sheet" style="view-transition-name: month-${month}">
                ${renderMonthGrid({ year, month, weekStart, events, mode: 'full', maxLanes })}
            </div>
        </div>`;
}
