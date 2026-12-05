/**
 * Date helpers. Dates travel through the app as local `YYYY-MM-DD` keys.
 */

const DAY_MS = 86400000;

export function getDaysInMonth(month, year) {
    return new Date(year, month + 1, 0).getDate();
}

export function isLeapYear(year) {
    return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function daysInYear(year) {
    return isLeapYear(year) ? 366 : 365;
}

export function dateToString(date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

export function stringToDate(dateKey) {
    return new Date(`${dateKey}T00:00:00`);
}

export function makeKey(year, month, day) {
    return `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function todayKey() {
    return dateToString(new Date());
}

/** Shift a key by n days (DST safe: uses calendar arithmetic, not ms). */
export function addDays(dateKey, n) {
    const d = stringToDate(dateKey);
    d.setDate(d.getDate() + n);
    return dateToString(d);
}

/** Whole days from a to b (b - a). */
export function diffDays(a, b) {
    const da = stringToDate(a);
    const db = stringToDate(b);
    return Math.round((Date.UTC(db.getFullYear(), db.getMonth(), db.getDate())
        - Date.UTC(da.getFullYear(), da.getMonth(), da.getDate())) / DAY_MS);
}

export function minKey(a, b) {
    return a <= b ? a : b;
}

export function maxKey(a, b) {
    return a >= b ? a : b;
}

export function eventDuration(evt) {
    return diffDays(evt.startDate, evt.endDate) + 1;
}

export function isMultiDayEvent(evt) {
    return evt.startDate !== evt.endDate;
}

export function isDateInRange(dateKey, startDate, endDate) {
    return dateKey >= startDate && dateKey <= endDate;
}

export function getEventsForDate(events, dateKey) {
    return events.filter(evt => dateKey >= evt.startDate && dateKey <= evt.endDate);
}

/** Day-of-week index of a key (0 = Sunday). */
export function weekday(dateKey) {
    return stringToDate(dateKey).getDay();
}

export function isWeekend(dateKey) {
    const d = weekday(dateKey);
    return d === 0 || d === 6;
}

/** First visible day of the week row that contains `dateKey`. */
export function startOfWeek(dateKey, weekStart = 0) {
    const offset = (weekday(dateKey) - weekStart + 7) % 7;
    return addDays(dateKey, -offset);
}

/* ---------- formatting ---------- */

const fmt = (options) => new Intl.DateTimeFormat(undefined, options);
const fmtLong = fmt({ weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
const fmtMedium = fmt({ weekday: 'short', month: 'short', day: 'numeric' });
const fmtShort = fmt({ month: 'short', day: 'numeric' });
const fmtShortYear = fmt({ month: 'short', day: 'numeric', year: 'numeric' });

export function formatDateForDisplay(dateKey) {
    return fmtLong.format(stringToDate(dateKey));
}

export function formatMedium(dateKey) {
    return fmtMedium.format(stringToDate(dateKey));
}

export function formatShort(dateKey) {
    return fmtShort.format(stringToDate(dateKey));
}

/** "Mar 9 – 20", "Mar 30 – Apr 2", "Mar 9" */
export function formatRange(start, end) {
    if (start === end) return formatShort(start);
    const s = stringToDate(start);
    const e = stringToDate(end);
    if (s.getFullYear() !== e.getFullYear()) {
        return `${fmtShortYear.format(s)} – ${fmtShortYear.format(e)}`;
    }
    if (s.getMonth() === e.getMonth()) {
        return `${fmtShort.format(s)} – ${e.getDate()}`;
    }
    return `${fmtShort.format(s)} – ${fmtShort.format(e)}`;
}

export function pluralDays(n) {
    return `${n} day${n === 1 ? '' : 's'}`;
}

/** "Today", "Tomorrow", "in 5 days", "3 days ago" */
export function relativeDay(dateKey, from = todayKey()) {
    const n = diffDays(from, dateKey);
    if (n === 0) return 'Today';
    if (n === 1) return 'Tomorrow';
    if (n === -1) return 'Yesterday';
    if (n > 0) return `in ${pluralDays(n)}`;
    return `${pluralDays(-n)} ago`;
}
