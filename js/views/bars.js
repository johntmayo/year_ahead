/**
 * Shared markup for event bars, anticipation ramps and day labels.
 */

import { store } from '../store.js';
import { escapeHtml, escapeAttr } from '../utils/sanitize.js';
import { formatDateForDisplay, formatRange, eventDuration, pluralDays } from '../utils/date.js';
import { estimateEventPressure } from '../models/pressureModel.js';

const pressureCache = new WeakMap();

export function pressureOf(evt) {
    const key = `${evt.startDate}|${evt.endDate}|${evt.controllability}|${evt.anticipation}`;
    const cached = pressureCache.get(evt);
    if (cached && cached.key === key) return cached.score;
    const score = estimateEventPressure(evt).score;
    pressureCache.set(evt, { key, score });
    return score;
}

export function eventTooltip(evt) {
    const category = store.categoryName(evt.color);
    const parts = [evt.text || 'Untitled', `${formatRange(evt.startDate, evt.endDate)} (${pluralDays(eventDuration(evt))})`];
    if (category) parts.push(category);
    return parts.join(' · ');
}

/**
 * @param {Object} seg - segment from layoutRow
 * @param {Object} [opts]
 * @param {boolean} [opts.handles=true] - render resize handles on true ends
 */
export function renderBar(seg, { handles = true } = {}) {
    if (!seg.hasBar) return '';
    const evt = seg.event;
    const classes = ['ev'];
    if (seg.continuesLeft) classes.push('is-cont-l');
    if (seg.continuesRight) classes.push('is-cont-r');
    if (seg.span === 1) classes.push('is-narrow');

    const style = `--c:${escapeAttr(evt.color)};--w:${pressureOf(evt).toFixed(2)};--col:${seg.startCol};--span:${seg.span};--lane:${seg.lane}`;
    const startHandle = handles && !seg.continuesLeft ? '<span class="ev-handle ev-handle-start" data-edge="start" aria-hidden="true"></span>' : '';
    const endHandle = handles && !seg.continuesRight ? '<span class="ev-handle ev-handle-end" data-edge="end" aria-hidden="true"></span>' : '';

    return `<div class="${classes.join(' ')}" data-id="${escapeAttr(evt.id)}" style="${style}" title="${escapeAttr(eventTooltip(evt))}">`
        + `${startHandle}<span class="ev-label">${escapeHtml(evt.text || 'Untitled')}</span>${endHandle}</div>`;
}

export function renderRamp(seg) {
    if (!seg.rampSpan) return '';
    const evt = seg.event;
    const style = `--c:${escapeAttr(evt.color)};--col:${seg.rampStartCol};--span:${seg.rampSpan};--lane:${seg.lane}`;
    return `<div class="ev-ramp" style="${style}" aria-hidden="true" title="${escapeAttr(`Anticipation before ${evt.text || 'event'}`)}"></div>`;
}

export function dayAriaLabel(dateKey, count) {
    const base = formatDateForDisplay(dateKey);
    return count ? `${base}, ${count} event${count === 1 ? '' : 's'}` : base;
}
