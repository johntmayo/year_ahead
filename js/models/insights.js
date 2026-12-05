/**
 * Year readout: structural, observational summaries of the calendar.
 * Copy follows the v2 language contract: describe, contextualize, invite reflection.
 */

import { estimateEventPressure } from './pressureModel.js';
import { MONTH_SHORT } from '../constants.js';

const QUARTERS = ['Q1', 'Q2', 'Q3', 'Q4'];

function forEachDayInYear(event, year, callback) {
    const current = new Date(`${event.startDate}T00:00:00`);
    const end = new Date(`${event.endDate}T00:00:00`);
    while (current <= end) {
        if (current.getFullYear() === year) callback(current);
        current.setDate(current.getDate() + 1);
    }
}

export function summarizeYear(events, categories, valuesDeclaration, year) {
    const quarterLoad = [0, 0, 0, 0];
    const categoryDays = {};
    const restorativeMonths = new Set();
    let restorativeDays = 0;
    let drainingDays = 0;
    let totalEventDays = 0;

    events.forEach(event => {
        const pressure = estimateEventPressure(event).score;
        forEachDayInYear(event, year, date => {
            const month = date.getMonth();
            quarterLoad[Math.floor(month / 3)] += pressure;
            totalEventDays += 1;
            if (event.recovery === 'restorative') {
                restorativeDays += 1;
                restorativeMonths.add(month);
            } else if (event.recovery === 'draining') {
                drainingDays += 1;
            }
            const label = (categories[event.color] || '').trim() || 'Unlabeled';
            categoryDays[label] = (categoryDays[label] || 0) + 1;
        });
    });

    const maxQuarter = Math.max(...quarterLoad);
    const ranked = quarterLoad.map((value, idx) => ({ idx, value })).sort((a, b) => b.value - a.value);
    const topCategory = Object.entries(categoryDays).sort((a, b) => b[1] - a[1])[0];

    let pressure = 'Add events to see where estimated load gathers across the year.';
    if (totalEventDays > 0) {
        pressure = ranked[0].value === ranked[3].value
            ? 'Estimated load is spread evenly across the quarters.'
            : `Estimated load gathers in ${QUARTERS[ranked[0].idx]} and is lightest in ${QUARTERS[ranked[3].idx]}.`;
    }

    let recovery = 'No recovery declared yet. Open space doesn’t automatically count as recovery.';
    const declared = restorativeDays + drainingDays;
    if (declared > 0) {
        const pct = Math.round((restorativeDays / declared) * 100);
        recovery = `Of the days you’ve declared, ${pct}% are restorative and ${100 - pct}% draining.`;
        const gaps = MONTH_SHORT.filter((_, i) => !restorativeMonths.has(i));
        if (gaps.length && gaps.length < 12) {
            recovery += ` No restorative blocks in ${gaps.slice(0, 4).join(', ')}${gaps.length > 4 ? ` and ${gaps.length - 4} more` : ''}.`;
        }
    }

    let distribution = 'No category pattern yet.';
    if (topCategory && totalEventDays > 0) {
        const pct = Math.round((topCategory[1] / totalEventDays) * 100);
        distribution = `Time tilts toward “${topCategory[0]}” — ${pct}% of event-days.`;
    }

    let alignment = 'Name what matters most this year to compare intention with how time is planned.';
    const focus = (valuesDeclaration || '').trim();
    if (focus) {
        alignment = topCategory
            ? `You named “${focus}”. The calendar currently tilts toward “${topCategory[0]}”. Does that match your intention?`
            : `You named “${focus}”. Add events to compare it with how the year is shaping up.`;
    }

    return {
        quarterLoad,
        quarterShare: quarterLoad.map(v => (maxQuarter > 0 ? v / maxQuarter : 0)),
        totalEventDays,
        pressure,
        recovery,
        distribution,
        alignment,
        categoryDays
    };
}
