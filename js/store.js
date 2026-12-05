/**
 * Centralized state with a small publish-subscribe store.
 * Events carry a stable `id`; UI code addresses events by id, never by array index.
 */

import { DEFAULT_COLORS, VIEWS } from './constants.js';

const PREFS_KEY = 'yearAheadPrefs';

function readPrefs() {
    try {
        return JSON.parse(localStorage.getItem(PREFS_KEY) || '{}') || {};
    } catch {
        return {};
    }
}

function writePrefs(prefs) {
    try {
        localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
    } catch {
        /* storage unavailable: preferences simply don't persist */
    }
}

export function makeEventId() {
    if (globalThis.crypto?.randomUUID) return crypto.randomUUID();
    return `evt-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

const today = new Date();
const prefs = readPrefs();
const validViews = Object.values(VIEWS);

const initialState = {
    colors: [...DEFAULT_COLORS],
    selectedColor: DEFAULT_COLORS[0],
    currentView: validViews.includes(prefs.view) ? prefs.view : VIEWS.YEAR,
    currentMonth: today.getMonth(),
    currentYear: today.getFullYear(),
    events: [],
    categories: {},
    hiddenColors: Array.isArray(prefs.hiddenColors) ? prefs.hiddenColors : [],
    valuesDeclaration: '',
    countdownTarget: '',
    notes: '',
    timelineLines: [1, 2, 4].includes(prefs.timelineLines) ? prefs.timelineLines : 2,
    weekStart: prefs.weekStart === 1 ? 1 : 0,
    sidebarOpen: prefs.sidebarOpen !== false,
    flowGridlines: prefs.flowGridlines !== false,
    syncState: 'idle'
};

const PERSISTED_PREFS = ['currentView', 'timelineLines', 'weekStart', 'sidebarOpen', 'hiddenColors', 'flowGridlines'];
const PREF_NAMES = {
    currentView: 'view',
    timelineLines: 'timelineLines',
    weekStart: 'weekStart',
    sidebarOpen: 'sidebarOpen',
    hiddenColors: 'hiddenColors',
    flowGridlines: 'flowGridlines'
};

class Store {
    constructor() {
        this.state = structuredClone(initialState);
        this.listeners = new Map();
        this.state.colors.forEach(color => {
            this.state.categories[color] = '';
        });
    }

    get(key) {
        return key ? this.state[key] : this.state;
    }

    set(key, value) {
        const oldValue = this.state[key];
        this.state[key] = value;
        if (PERSISTED_PREFS.includes(key)) this.persistPrefs();
        this.notify(key, value, oldValue);
    }

    persistPrefs() {
        const next = {};
        PERSISTED_PREFS.forEach(key => {
            next[PREF_NAMES[key]] = this.state[key];
        });
        writePrefs(next);
    }

    subscribe(key, callback) {
        if (!this.listeners.has(key)) this.listeners.set(key, new Set());
        this.listeners.get(key).add(callback);
        return () => this.listeners.get(key).delete(callback);
    }

    notify(key, newValue, oldValue) {
        this.listeners.get(key)?.forEach(callback => callback(newValue, oldValue));
        this.listeners.get('*')?.forEach(callback => callback(key, newValue, oldValue));
    }

    /* ---------- events ---------- */

    getEvent(id) {
        return this.state.events.find(evt => evt.id === id) || null;
    }

    addEvent(event) {
        const withId = event.id ? event : { ...event, id: makeEventId() };
        this.state.events.push(withId);
        this.notify('events', this.state.events);
        return withId;
    }

    updateEvent(id, updates) {
        const event = this.getEvent(id);
        if (!event) return null;
        Object.assign(event, updates);
        this.notify('events', this.state.events);
        return event;
    }

    deleteEvent(id) {
        const idx = this.state.events.findIndex(evt => evt.id === id);
        if (idx === -1) return null;
        const [removed] = this.state.events.splice(idx, 1);
        this.notify('events', this.state.events);
        return removed;
    }

    setEvents(events) {
        this.state.events = events;
        this.notify('events', this.state.events);
    }

    /* ---------- categories ---------- */

    updateCategory(color, name) {
        this.state.categories[color] = name;
        this.notify('categories', this.state.categories);
    }

    updateColor(index, newColor) {
        const oldColor = this.state.colors[index];
        if (!oldColor || oldColor === newColor) return;
        this.state.colors[index] = newColor;

        if (this.state.categories[oldColor] !== undefined) {
            this.state.categories[newColor] = this.state.categories[oldColor];
            delete this.state.categories[oldColor];
        } else {
            this.state.categories[newColor] = '';
        }

        this.state.events.forEach(evt => {
            if (evt.color === oldColor) evt.color = newColor;
        });

        if (this.state.selectedColor === oldColor) this.state.selectedColor = newColor;
        if (this.state.hiddenColors.includes(oldColor)) {
            this.set('hiddenColors', this.state.hiddenColors.map(c => (c === oldColor ? newColor : c)));
        }

        this.notify('colors', this.state.colors);
        this.notify('categories', this.state.categories);
        this.notify('events', this.state.events);
    }

    toggleColorVisibility(color) {
        const hidden = new Set(this.state.hiddenColors);
        if (hidden.has(color)) hidden.delete(color);
        else hidden.add(color);
        this.set('hiddenColors', [...hidden]);
    }

    /** Events the canvas should draw (respects category filters). */
    getVisibleEvents() {
        const hidden = new Set(this.state.hiddenColors);
        return this.state.events.filter(evt => !hidden.has(evt.color));
    }

    categoryName(color) {
        const name = (this.state.categories[color] || '').trim();
        return name || null;
    }
}

export const store = new Store();
