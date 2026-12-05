/**
 * Quick-add popover (from a click or a drag) and the day popover (a day's agenda).
 */

import { store } from '../store.js';
import { escapeAttr, escapeHtml } from '../utils/sanitize.js';
import { eventDuration, formatDateForDisplay, formatRange, pluralDays, stringToDate } from '../utils/date.js';
import { addEvent, getEventsForDay, undo } from '../events/eventManager.js';
import { renderCategoryPicker, bindCategoryPicker, categoryLabel } from './categoryPicker.js';
import { openPopover, closePopover, toast } from './overlay.js';
import { openEditor } from './editor.js';
import { clearPreview, showRangePreview } from '../interaction/pointer.js';
import { icon } from './icons.js';

let afterCreate = () => {};

export function setAfterCreate(fn) {
    afterCreate = fn;
}

/**
 * @param {string} start
 * @param {string} end
 * @param {Element|DOMRect|{x:number,y:number}} anchor
 * @param {Object} [opts]
 * @param {boolean} [opts.editableDates=false] - show date inputs (used by the New event button)
 */
export function openQuickAdd(start, end, anchor, { editableDates = false } = {}) {
    let color = store.get('selectedColor');
    const days = pluralDays(eventDuration({ startDate: start, endDate: end }));
    const colors = store.get('colors');

    const when = editableDates
        ? `<div class="quick-dates">
                <label><span class="sr-only">Starts</span><input type="date" name="startDate" value="${escapeAttr(start)}" required></label>
                <span class="quick-dates-sep" aria-hidden="true">–</span>
                <label><span class="sr-only">Ends</span><input type="date" name="endDate" value="${escapeAttr(end)}" min="${escapeAttr(start)}" required></label>
           </div>`
        : `<div class="quick-when">${icon('calendar', { size: 14 })}<span>${escapeHtml(formatRange(start, end))}</span><span class="quick-days">${days}</span></div>`;

    const form = document.createElement('form');
    form.className = 'quick';
    form.innerHTML = `
        <input class="quick-title" name="text" placeholder="Add a title" aria-label="Event title" autocomplete="off" maxlength="140" autofocus>
        ${when}
        <div class="quick-cat">
            ${renderCategoryPicker(color, 'swatches')}
            <span class="quick-cat-name" data-role="catName">${escapeHtml(categoryLabel(color, colors.indexOf(color)))}</span>
        </div>
        <div class="quick-actions">
            <button type="button" class="btn btn-ghost btn-sm" data-action="more">More options</button>
            <button type="submit" class="btn btn-primary btn-sm">Add event</button>
        </div>`;

    showRangePreview(start, end, 'create');

    if (editableDates) {
        const startInput = form.querySelector('input[name="startDate"]');
        const endInput = form.querySelector('input[name="endDate"]');
        startInput.addEventListener('change', () => {
            if (!startInput.value) return;
            start = startInput.value;
            endInput.min = start;
            if (!end || end < start) {
                end = start;
                endInput.value = start;
            }
            showRangePreview(start, end, 'create');
        });
        endInput.addEventListener('change', () => {
            if (!endInput.value) return;
            end = endInput.value < start ? start : endInput.value;
            endInput.value = end;
            showRangePreview(start, end, 'create');
        });
    }

    bindCategoryPicker(form, picked => {
        color = picked;
        form.querySelector('[data-role="catName"]').textContent = categoryLabel(picked, store.get('colors').indexOf(picked));
        form.querySelector('.quick-title').focus();
    });

    const create = () => {
        const text = form.querySelector('.quick-title').value.trim();
        return addEvent({ text: text || 'Untitled', color, startDate: start, endDate: end });
    };

    form.addEventListener('submit', e => {
        e.preventDefault();
        const evt = create();
        closePopover('done');
        afterCreate(evt);
        toast(`Added “${evt.text}”`, { actionLabel: 'Undo', onAction: () => undo() });
    });

    form.querySelector('[data-action="more"]').addEventListener('click', () => {
        const evt = create();
        closePopover('done');
        openEditor(evt.id);
    });

    openPopover({
        anchor,
        content: form,
        label: `New event, ${formatRange(start, end)}`,
        className: 'popover-quick',
        onClose: () => clearPreview()
    });
}

function recoveryBadge(evt) {
    if (evt.recovery === 'restorative') return `<span class="badge badge-rest">${icon('leaf', { size: 12 })}Restorative</span>`;
    if (evt.recovery === 'draining') return '<span class="badge badge-drain">Draining</span>';
    return '';
}

export function openDayPopover(dateKey, anchor) {
    const events = getEventsForDay(dateKey);
    const hidden = new Set(store.get('hiddenColors'));
    const date = stringToDate(dateKey);
    const weekday = date.toLocaleDateString(undefined, { weekday: 'long' });
    const label = date.toLocaleDateString(undefined, { month: 'long', day: 'numeric' });

    const list = events.length
        ? `<ul class="daypop-list">${events.map(evt => `
            <li>
                <button type="button" class="daypop-item${hidden.has(evt.color) ? ' is-filtered' : ''}" data-id="${escapeAttr(evt.id)}" style="--c:${escapeAttr(evt.color)}">
                    <span class="cat-dot" aria-hidden="true"></span>
                    <span class="daypop-text">
                        <span class="daypop-title">${escapeHtml(evt.text || 'Untitled')}</span>
                        <span class="daypop-meta">${escapeHtml(evt.startDate === evt.endDate ? 'All day' : `${formatRange(evt.startDate, evt.endDate)} · ${pluralDays(eventDuration(evt))}`)}${hidden.has(evt.color) ? ' · hidden by filter' : ''}</span>
                    </span>
                    ${recoveryBadge(evt)}
                </button>
            </li>`).join('')}</ul>`
        : '<p class="daypop-empty">Nothing planned.</p>';

    const el = document.createElement('div');
    el.className = 'daypop';
    el.innerHTML = `
        <header class="daypop-head">
            <div>
                <div class="daypop-dow">${escapeHtml(weekday)}</div>
                <div class="daypop-date">${escapeHtml(label)}</div>
            </div>
            <button type="button" class="icon-btn" data-action="close" aria-label="Close">${icon('x', { size: 16 })}</button>
        </header>
        ${list}
        <button type="button" class="btn btn-secondary btn-block" data-action="add">${icon('plus', { size: 14 })}<span>Add event on ${escapeHtml(label)}</span></button>`;

    el.querySelectorAll('.daypop-item').forEach(btn => {
        btn.addEventListener('click', () => openEditor(btn.dataset.id));
    });
    el.querySelector('[data-action="close"]').addEventListener('click', () => closePopover('close'));
    el.querySelector('[data-action="add"]').addEventListener('click', () => {
        const rect = el.getBoundingClientRect();
        closePopover('replaced');
        openQuickAdd(dateKey, dateKey, anchor instanceof Element && anchor.isConnected ? anchor : rect);
    });

    openPopover({ anchor, content: el, label: formatDateForDisplay(dateKey), className: 'popover-day' });
}
