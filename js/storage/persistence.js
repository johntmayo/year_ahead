/**
 * Persistence: localStorage per year, mirrored to Supabase when signed in.
 * The stored shape is unchanged from earlier versions (events gain an `id`).
 */

import { store, makeEventId } from '../store.js';
import { STORAGE_KEY_PREFIX } from '../constants.js';
import {
    isSupabaseEnabled,
    loadYearDataFromCloud,
    saveYearDataToCloud
} from '../services/supabaseService.js';

const YEAR_KEY_PATTERN = new RegExp(`^${STORAGE_KEY_PREFIX}(\\d{4})$`);
const CLOUD_DEBOUNCE_MS = 700;
let cloudTimer = null;

function getStorageKey(year) {
    return `${STORAGE_KEY_PREFIX}${year}`;
}

function storedYears() {
    const years = [];
    for (let i = 0; i < localStorage.length; i++) {
        const match = YEAR_KEY_PATTERN.exec(localStorage.key(i) || '');
        if (match) years.push(Number(match[1]));
    }
    return years.sort();
}

function normalizeEvent(evt, startDate, endDate) {
    return {
        id: evt.id || makeEventId(),
        text: evt.text ?? 'Untitled',
        color: evt.color,
        startDate,
        endDate,
        controllability: evt.controllability || 'high',
        anticipation: !!evt.anticipation,
        recovery: evt.recovery || 'neutral',
        notes: evt.notes || ''
    };
}

function normalizeEvents(data, currentYear) {
    const events = [];
    if (Array.isArray(data.events)) {
        data.events.forEach(evt => {
            if (!evt?.startDate) return;
            if (new Date(`${evt.startDate}T00:00:00`).getFullYear() !== currentYear) return;
            events.push(normalizeEvent(evt, evt.startDate, evt.endDate || evt.startDate));
        });
    } else if (data.events && typeof data.events === 'object') {
        // Legacy shape: { 'YYYY-MM-DD': [events] }
        Object.keys(data.events).forEach(dateKey => {
            if (new Date(`${dateKey}T00:00:00`).getFullYear() !== currentYear) return;
            data.events[dateKey].forEach(evt => events.push(normalizeEvent(evt, dateKey, dateKey)));
        });
    }
    return events;
}

function applyLoadedData(data) {
    const currentYear = store.get('currentYear');
    store.setEvents(normalizeEvents(data, currentYear));

    if (Array.isArray(data.colors) && data.colors.length === store.get('colors').length) {
        store.set('colors', [...data.colors]);
    }
    const categories = { ...(data.categories || {}) };
    store.get('colors').forEach(color => {
        if (categories[color] === undefined) categories[color] = '';
    });
    store.set('categories', categories);
    store.set('valuesDeclaration', data.valuesDeclaration || '');
    store.set('countdownTarget', data.countdownTarget || '');
    store.set('notes', data.notepadText || '');
}

function clearCurrentYearData() {
    store.setEvents([]);
    store.set('valuesDeclaration', '');
    store.set('countdownTarget', '');
    store.set('notes', '');
}

function buildPayload() {
    return {
        events: store.get('events'),
        categories: store.get('categories'),
        colors: store.get('colors'),
        valuesDeclaration: store.get('valuesDeclaration'),
        countdownTarget: store.get('countdownTarget'),
        notepadText: store.get('notes') || '',
        notepadCollapsed: true
    };
}

function scheduleCloudSave(year, data) {
    clearTimeout(cloudTimer);
    cloudTimer = setTimeout(async () => {
        try {
            if (!(await isSupabaseEnabled())) {
                store.set('syncState', 'local');
                return;
            }
            const ok = await saveYearDataToCloud(year, data);
            store.set('syncState', ok ? 'synced' : 'error');
        } catch (error) {
            console.warn('Cloud save failed:', error);
            store.set('syncState', 'error');
        }
    }, CLOUD_DEBOUNCE_MS);
}

/** Save the current year locally now, and to the cloud shortly after. */
export function saveData() {
    const data = buildPayload();
    const currentYear = store.get('currentYear');
    try {
        localStorage.setItem(getStorageKey(currentYear), JSON.stringify(data));
    } catch (error) {
        console.error('Local save failed:', error);
        store.set('syncState', 'error');
        return;
    }
    store.set('syncState', 'saving');
    scheduleCloudSave(currentYear, data);
}

export async function loadData() {
    const currentYear = store.get('currentYear');
    let data = null;

    try {
        if (await isSupabaseEnabled()) {
            data = await loadYearDataFromCloud(currentYear);
            if (data) localStorage.setItem(getStorageKey(currentYear), JSON.stringify(data));
        }
    } catch (error) {
        console.warn('Cloud load failed, falling back to local data.', error);
    }

    if (!data) {
        try {
            const saved = localStorage.getItem(getStorageKey(currentYear));
            if (saved) data = JSON.parse(saved);
        } catch (error) {
            console.error('Local data unreadable:', error);
        }
    }

    if (data) applyLoadedData(data);
    else clearCurrentYearData();
}

/** Download every stored year as one JSON backup. */
export function exportData() {
    const allYears = {};
    storedYears().forEach(year => {
        try {
            allYears[year] = JSON.parse(localStorage.getItem(getStorageKey(year)));
        } catch (error) {
            console.error(`Skipping unreadable data for ${year}:`, error);
        }
    });
    allYears[store.get('currentYear')] = buildPayload();

    const payload = {
        allYears,
        currentYear: store.get('currentYear'),
        exportDate: new Date().toISOString(),
        version: '2.0'
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `year-ahead-backup-${new Date().toISOString().split('T')[0]}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
}

/**
 * Replace stored data with a backup file.
 * @returns {Promise<{ok:boolean, message:string, year?:number}>}
 */
export async function importData(file) {
    let data;
    try {
        data = JSON.parse(await file.text());
    } catch {
        return { ok: false, message: 'That file isn’t valid JSON.' };
    }

    const cloudEnabled = await isSupabaseEnabled().catch(() => false);

    if (data.allYears && data.version === '2.0') {
        const importedYears = Object.keys(data.allYears);
        storedYears().forEach(year => {
            if (!importedYears.includes(String(year))) localStorage.removeItem(getStorageKey(year));
        });
        importedYears.forEach(year => {
            localStorage.setItem(getStorageKey(year), JSON.stringify(data.allYears[year]));
        });
        if (cloudEnabled) {
            await Promise.all(importedYears.map(year => saveYearDataToCloud(Number(year), data.allYears[year])));
        }
        const year = Number(data.currentYear) || store.get('currentYear');
        store.set('currentYear', year);
        await loadData();
        return { ok: true, message: `Imported ${importedYears.length} year${importedYears.length === 1 ? '' : 's'}.`, year };
    }

    if (data.events && data.colors) {
        const year = Number(data.year) || store.get('currentYear');
        localStorage.setItem(getStorageKey(year), JSON.stringify(data));
        if (cloudEnabled) await saveYearDataToCloud(year, data);
        store.set('currentYear', year);
        await loadData();
        return { ok: true, message: `Imported ${year}.`, year };
    }

    return { ok: false, message: 'This doesn’t look like a Year Ahead backup.' };
}
