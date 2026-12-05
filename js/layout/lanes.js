/**
 * Lane layout for all-day event bars.
 *
 * A "row" is any run of consecutive days drawn left-to-right (a calendar week,
 * a timeline line, a flow row). Every event that overlaps the row becomes one
 * segment; segments are packed into the fewest lanes so bars never overlap and
 * a multi-day event stays one continuous bar within the row.
 */

import { addDays, diffDays, eventDuration } from '../utils/date.js';
import { ANTICIPATION_RAMP_DAYS } from '../constants.js';

/** Stable visual ordering: earlier first, then longer first. */
export function sortEventsForLayout(events) {
    return [...events].sort((a, b) => {
        if (a.startDate !== b.startDate) return a.startDate < b.startDate ? -1 : 1;
        const dur = eventDuration(b) - eventDuration(a);
        if (dur !== 0) return dur;
        return (a.text || '').localeCompare(b.text || '');
    });
}

/**
 * @param {string} rowStart - date key of column 0
 * @param {number} cols - number of columns in the row
 * @param {Array} events - pre-sorted events (sortEventsForLayout)
 * @param {Object} [opts]
 * @param {number} [opts.minCol=0] - first column that belongs to this row (month clamp)
 * @param {number} [opts.maxCol=cols-1] - last column that belongs to this row
 * @param {boolean} [opts.ramps=false] - reserve space for anticipation ramps
 * @returns {{segments:Array, laneCount:number, perDay:Array<Array>}}
 */
export function layoutRow(rowStart, cols, events, opts = {}) {
    const minCol = opts.minCol ?? 0;
    const maxCol = opts.maxCol ?? cols - 1;
    const rowFirst = addDays(rowStart, minCol);
    const rowLast = addDays(rowStart, maxCol);

    const segments = [];
    events.forEach(evt => {
        const rampDays = opts.ramps && evt.anticipation ? ANTICIPATION_RAMP_DAYS : 0;
        const occupiedStart = rampDays ? addDays(evt.startDate, -rampDays) : evt.startDate;
        if (evt.endDate < rowFirst || occupiedStart > rowLast) return;

        const startCol = Math.max(minCol, diffDays(rowStart, evt.startDate));
        const endCol = Math.min(maxCol, diffDays(rowStart, evt.endDate));
        const rampStartCol = Math.max(minCol, diffDays(rowStart, occupiedStart));

        segments.push({
            event: evt,
            // The visible bar (may be empty when only the ramp falls in this row)
            startCol,
            span: endCol - startCol + 1,
            hasBar: evt.endDate >= rowFirst && evt.startDate <= rowLast,
            // Pre-event ramp
            rampStartCol: rampDays ? rampStartCol : null,
            rampSpan: rampDays ? Math.max(0, Math.min(startCol, maxCol + 1) - rampStartCol) : 0,
            // Packing interval
            packStart: rampDays ? rampStartCol : startCol,
            packEnd: endCol,
            continuesLeft: evt.startDate < rowFirst,
            continuesRight: evt.endDate > rowLast,
            lane: 0
        });
    });

    segments.sort((a, b) => a.packStart - b.packStart || (b.packEnd - b.packStart) - (a.packEnd - a.packStart));

    const laneEnds = [];
    segments.forEach(seg => {
        let lane = laneEnds.findIndex(end => end < seg.packStart);
        if (lane === -1) {
            lane = laneEnds.length;
            laneEnds.push(seg.packEnd);
        } else {
            laneEnds[lane] = seg.packEnd;
        }
        seg.lane = lane;
    });

    const perDay = Array.from({ length: cols }, () => []);
    segments.forEach(seg => {
        if (!seg.hasBar) return;
        for (let c = seg.startCol; c < seg.startCol + seg.span; c++) perDay[c].push(seg);
    });

    return { segments, laneCount: laneEnds.length, perDay };
}

/**
 * Split segments into those that fit in `maxLanes` and per-column overflow counts.
 * When a row overflows, the last lane is given to the "+N more" affordance.
 */
export function clampLanes(layout, maxLanes) {
    if (layout.laneCount <= maxLanes) {
        return { visible: layout.segments, hiddenPerDay: layout.perDay.map(() => 0), lanesUsed: layout.laneCount };
    }
    const usable = Math.max(0, maxLanes - 1);
    const visible = layout.segments.filter(seg => seg.lane < usable);
    const hiddenPerDay = layout.perDay.map(list => list.filter(seg => seg.lane >= usable).length);
    return { visible, hiddenPerDay, lanesUsed: maxLanes };
}
