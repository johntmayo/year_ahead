/**
 * Application constants
 */

export const MONTH_NAMES = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'
];

export const MONTH_SHORT = MONTH_NAMES.map(name => name.slice(0, 3));

export const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const DAY_LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

export const DEFAULT_COLORS = [
    '#FF6B6B', '#4ECDC4', '#45B7D1', '#FFA07A',
    '#98D8C8', '#F7DC6F', '#BB8FCE', '#85C1E2'
];

export const VIEWS = {
    YEAR: 'year',
    MONTH: 'month',
    TIMELINE: 'timeline',
    PARAGRAPH: 'paragraph'
};

export const VIEW_LABELS = {
    year: 'Year',
    month: 'Month',
    timeline: 'Timeline',
    paragraph: 'Flow'
};

export const STORAGE_KEY_PREFIX = 'planner';

export const MIN_YEAR = 2000;
export const MAX_YEAR = 2100;

export const TIMELINE_LINE_OPTIONS = [1, 2, 4];

/** Days of pre-event "anticipation ramp" drawn before events that weigh on you. */
export const ANTICIPATION_RAMP_DAYS = 4;
