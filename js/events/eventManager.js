/**
 * Event operations. Every mutation saves and can be undone (single-level history).
 */

import { store } from '../store.js';
import { saveData } from '../storage/persistence.js';
import { addDays, diffDays, getEventsForDate, maxKey, minKey } from '../utils/date.js';

const history = [];
const HISTORY_LIMIT = 30;

function snapshot(label) {
    history.push({ label, events: structuredClone(store.get('events')) });
    if (history.length > HISTORY_LIMIT) history.shift();
}

export function canUndo() {
    return history.length > 0;
}

/** Restore the events array to before the last recorded change. */
export function undo() {
    const entry = history.pop();
    if (!entry) return null;
    store.setEvents(entry.events);
    saveData();
    return entry.label;
}

export function normalizeEventFields(data) {
    const start = data.startDate;
    const end = data.endDate || data.startDate;
    return {
        id: data.id,
        text: (data.text ?? '').trim() || 'Untitled',
        color: data.color || store.get('selectedColor'),
        startDate: minKey(start, end),
        endDate: maxKey(start, end),
        controllability: data.controllability || 'high',
        anticipation: !!data.anticipation,
        recovery: data.recovery || 'neutral',
        notes: data.notes || ''
    };
}

export function addEvent(data) {
    snapshot('Create');
    const created = store.addEvent(normalizeEventFields(data));
    store.set('selectedColor', created.color);
    saveData();
    return created;
}

/** Patch an event. Pass {record:false} for keystroke-level edits that shouldn't flood history. */
export function updateEvent(id, updates, { record = true } = {}) {
    const evt = store.getEvent(id);
    if (!evt) return null;
    if (record) snapshot('Edit');

    const next = { ...updates };
    const start = next.startDate ?? evt.startDate;
    const end = next.endDate ?? evt.endDate;
    if (end < start) {
        if ('startDate' in next && !('endDate' in next)) next.endDate = start;
        else next.endDate = start;
    }
    store.updateEvent(id, next);
    if (next.color) store.set('selectedColor', next.color);
    saveData();
    return store.getEvent(id);
}

/** Start a history entry before a run of {record:false} edits (e.g. typing a title). */
export function beginEdit(label = 'Edit') {
    snapshot(label);
}

export function deleteEvent(id) {
    snapshot('Delete');
    const removed = store.deleteEvent(id);
    saveData();
    return removed;
}

export function moveEvent(id, newStartDate) {
    const evt = store.getEvent(id);
    if (!evt || newStartDate === evt.startDate) return evt;
    snapshot('Move');
    const length = diffDays(evt.startDate, evt.endDate);
    store.updateEvent(id, { startDate: newStartDate, endDate: addDays(newStartDate, length) });
    saveData();
    return store.getEvent(id);
}

export function resizeEvent(id, startDate, endDate) {
    const evt = store.getEvent(id);
    if (!evt || (evt.startDate === startDate && evt.endDate === endDate)) return evt;
    snapshot('Resize');
    store.updateEvent(id, { startDate: minKey(startDate, endDate), endDate: maxKey(startDate, endDate) });
    saveData();
    return store.getEvent(id);
}

export function getEventsForDay(dateKey, { visibleOnly = false } = {}) {
    const events = visibleOnly ? store.getVisibleEvents() : store.get('events');
    return getEventsForDate(events, dateKey).sort((a, b) =>
        a.startDate.localeCompare(b.startDate) || (a.text || '').localeCompare(b.text || ''));
}
