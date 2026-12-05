/**
 * Sidebar: orientation (today, countdown, up next), categories, intention,
 * year readout and notes for the current year.
 */

import { store } from '../store.js';
import { escapeAttr, escapeHtml } from '../utils/sanitize.js';
import {
    daysInYear, diffDays, formatRange, makeKey, relativeDay, todayKey, formatMedium
} from '../utils/date.js';
import { summarizeYear } from '../models/insights.js';
import { saveData } from '../storage/persistence.js';
import { icon } from './icons.js';
import { openEditor } from './editor.js';
import { categoryLabel } from './categoryPicker.js';

const UPCOMING_LIMIT = 5;
let root = null;
let onGoToDate = () => {};

function eventKey(evt) {
    // Legacy countdown key format, kept for stored data compatibility.
    return `${evt.startDate}__${evt.endDate}__${evt.color}__${evt.text}`;
}

function findCountdown(events) {
    const target = store.get('countdownTarget');
    if (!target) return null;
    return events.find(evt => evt.id === target || eventKey(evt) === target) || null;
}

/* ---------- sections ---------- */

function renderProgress() {
    const year = store.get('currentYear');
    const total = daysInYear(year);
    const today = todayKey();
    const thisYear = Number(today.slice(0, 4));
    let elapsed = 0;
    let caption;
    if (year < thisYear) {
        elapsed = total;
        caption = `${year} is complete`;
    } else if (year > thisYear) {
        caption = `Starts ${relativeDay(makeKey(year, 0, 1))}`;
    } else {
        elapsed = diffDays(makeKey(year, 0, 1), today) + 1;
        caption = `${total - elapsed} days left`;
    }
    const pct = Math.round((elapsed / total) * 100);
    return `
        <section class="side-section side-progress" aria-label="Year progress">
            <div class="progress-top">
                <span class="progress-day">${year === thisYear ? `Day ${elapsed}` : year}<span class="progress-of"> ${year === thisYear ? `of ${total}` : ''}</span></span>
                <span class="progress-caption">${escapeHtml(caption)}</span>
            </div>
            <div class="progress-track" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}" aria-label="${pct}% of ${year} elapsed"><i style="width:${pct}%"></i></div>
        </section>`;
}

function renderUpcoming() {
    const year = store.get('currentYear');
    const today = todayKey();
    const events = store.get('events');
    const anchor = Number(today.slice(0, 4)) === year ? today : makeKey(year, 0, 1);
    const upcoming = events
        .filter(evt => evt.endDate >= anchor)
        .sort((a, b) => a.startDate.localeCompare(b.startDate));
    const countdown = findCountdown(events);

    let countdownHtml = '';
    if (countdown) {
        const n = diffDays(today, countdown.startDate);
        const big = n > 0 ? n : n === 0 ? 'Today' : Math.abs(n);
        const unit = n > 0 ? `day${n === 1 ? '' : 's'} until` : n === 0 ? '' : `day${n === -1 ? '' : 's'} since`;
        countdownHtml = `
            <div class="countdown" style="--c:${escapeAttr(countdown.color)}">
                <div class="countdown-num">${big}</div>
                <div class="countdown-text">
                    <span class="countdown-unit">${unit}</span>
                    <button type="button" class="countdown-title" data-open="${escapeAttr(countdown.id)}">${escapeHtml(countdown.text || 'Untitled')}</button>
                    <span class="countdown-date">${escapeHtml(formatMedium(countdown.startDate))}</span>
                </div>
                <button type="button" class="icon-btn icon-btn-sm" data-unpin aria-label="Stop counting down">${icon('x', { size: 14 })}</button>
            </div>`;
    }

    const list = upcoming.slice(0, UPCOMING_LIMIT).map(evt => {
        const pinned = countdown?.id === evt.id;
        const ongoing = evt.startDate <= today && evt.endDate >= today;
        const when = ongoing ? 'Now' : relativeDay(evt.startDate, today);
        return `
            <li class="up-item" style="--c:${escapeAttr(evt.color)}">
                <button type="button" class="up-main" data-open="${escapeAttr(evt.id)}">
                    <span class="cat-dot" aria-hidden="true"></span>
                    <span class="up-text">
                        <span class="up-title">${escapeHtml(evt.text || 'Untitled')}</span>
                        <span class="up-meta">${escapeHtml(formatRange(evt.startDate, evt.endDate))}</span>
                    </span>
                    <span class="up-when${ongoing ? ' is-now' : ''}">${escapeHtml(when)}</span>
                </button>
                <button type="button" class="icon-btn icon-btn-sm up-pin${pinned ? ' is-on' : ''}" data-pin="${escapeAttr(evt.id)}" aria-pressed="${pinned}" aria-label="${pinned ? 'Counting down' : 'Count down to'} ${escapeAttr(evt.text || 'event')}">${icon('pin', { size: 13 })}</button>
            </li>`;
    }).join('');

    const empty = `<p class="side-empty">Nothing ahead in ${year} yet.</p>`;
    return `
        <section class="side-section" aria-labelledby="upTitle">
            <h2 class="side-title" id="upTitle">Up next</h2>
            ${countdownHtml}
            ${upcoming.length ? `<ul class="up-list">${list}</ul>` : empty}
        </section>`;
}

function renderCategories() {
    const colors = store.get('colors');
    const hidden = new Set(store.get('hiddenColors'));
    const year = store.get('currentYear');
    const yearFirst = makeKey(year, 0, 1);
    const yearLast = makeKey(year, 11, 31);
    const days = {};
    store.get('events').forEach(evt => {
        const s = evt.startDate < yearFirst ? yearFirst : evt.startDate;
        const e = evt.endDate > yearLast ? yearLast : evt.endDate;
        days[evt.color] = (days[evt.color] || 0) + Math.max(0, diffDays(s, e) + 1);
    });

    const rows = colors.map((color, i) => {
        const name = store.categoryName(color) || '';
        const off = hidden.has(color);
        const count = days[color] || 0;
        return `
            <li class="cat-row${off ? ' is-off' : ''}" style="--c:${escapeAttr(color)}">
                <label class="cat-swatch" title="Change color">
                    <input type="color" value="${escapeAttr(color.toLowerCase())}" data-color-idx="${i}" aria-label="Color for ${escapeAttr(categoryLabel(color, i))}">
                </label>
                <input class="cat-input" type="text" value="${escapeAttr(name)}" placeholder="Name color ${i + 1}" data-category="${escapeAttr(color)}" aria-label="Name for color ${i + 1}" maxlength="40">
                <span class="cat-count" title="Event-days in ${year}">${count ? `${count}d` : ''}</span>
                <button type="button" class="icon-btn icon-btn-sm" data-toggle-color="${escapeAttr(color)}" aria-pressed="${!off}" aria-label="${off ? 'Show' : 'Hide'} ${escapeAttr(categoryLabel(color, i))}">${icon(off ? 'eye-off' : 'eye', { size: 14 })}</button>
            </li>`;
    }).join('');

    return `
        <section class="side-section" aria-labelledby="catTitle">
            <div class="side-title-row">
                <h2 class="side-title" id="catTitle">Categories</h2>
                ${hidden.size ? `<button type="button" class="link-btn" data-show-all>Show all</button>` : ''}
            </div>
            <ul class="cat-list">${rows}</ul>
        </section>`;
}

function renderReadout() {
    const year = store.get('currentYear');
    const s = summarizeYear(store.get('events'), store.get('categories'), store.get('valuesDeclaration'), year);
    const bars = s.quarterShare.map((v, i) => `
        <div class="q-bar" title="Q${i + 1} estimated load">
            <span class="q-fill" style="--v:${v.toFixed(3)}"></span>
            <span class="q-label">Q${i + 1}</span>
        </div>`).join('');
    return `
        <section class="side-section" aria-labelledby="readTitle">
            <h2 class="side-title" id="readTitle">Year readout</h2>
            ${s.totalEventDays ? `<div class="q-chart" aria-hidden="true">${bars}</div>` : ''}
            <dl class="readout">
                <div><dt>Load</dt><dd>${escapeHtml(s.pressure)}</dd></div>
                <div><dt>Recovery</dt><dd>${escapeHtml(s.recovery)}</dd></div>
                <div><dt>Distribution</dt><dd>${escapeHtml(s.distribution)}</dd></div>
                <div><dt>Intention</dt><dd>${escapeHtml(s.alignment)}</dd></div>
            </dl>
            <details class="trust trust-compact">
                <summary>${icon('info', { size: 14 })}<span>What’s inferred vs. what you entered</span></summary>
                <p><strong>Inferred:</strong> load from each event’s duration, plus how events stack up across days.</p>
                <p><strong>You entered:</strong> control, “weighs on me beforehand” and recovery for each event — change them in the event editor.</p>
                <p class="trust-caveat">These are structural observations, not a diagnosis or a score.</p>
            </details>
        </section>`;
}

function renderStatic() {
    const year = store.get('currentYear');
    return `
        <div data-slot="progress"></div>
        <div data-slot="upcoming"></div>
        <section class="side-section" aria-labelledby="intentTitle">
            <h2 class="side-title" id="intentTitle">What matters most this year?</h2>
            <textarea id="valuesInput" class="side-textarea" rows="2" maxlength="280" placeholder="In your own words. Optional — it’s a reflection anchor, not a goal tracker." aria-labelledby="intentTitle"></textarea>
        </section>
        <div data-slot="categories"></div>
        <div data-slot="readout"></div>
        <section class="side-section" aria-labelledby="notesTitle">
            <h2 class="side-title" id="notesTitle">Notes for <span data-role="notes-year">${year}</span></h2>
            <textarea id="notesInput" class="side-textarea side-notes" rows="5" placeholder="Thoughts, reminders, things to plan." aria-labelledby="notesTitle"></textarea>
        </section>`;
}

/* ---------- updates ---------- */

function fill(slot, html) {
    const el = root.querySelector(`[data-slot="${slot}"]`);
    if (el) el.innerHTML = html;
}

export function renderSidebar({ force = false } = {}) {
    if (!root) return;
    fill('progress', renderProgress());
    fill('upcoming', renderUpcoming());
    const editingCategory = root.querySelector('.cat-input:focus, .cat-swatch input:focus');
    if (force || !editingCategory) fill('categories', renderCategories());
    fill('readout', renderReadout());

    const values = root.querySelector('#valuesInput');
    if (values && document.activeElement !== values) values.value = store.get('valuesDeclaration') || '';
    const notes = root.querySelector('#notesInput');
    if (notes && document.activeElement !== notes) notes.value = store.get('notes') || '';
    const notesYear = root.querySelector('[data-role="notes-year"]');
    if (notesYear) notesYear.textContent = store.get('currentYear');
}

function bind() {
    root.addEventListener('click', e => {
        const open = e.target.closest('[data-open]');
        if (open) {
            const evt = store.getEvent(open.dataset.open);
            if (evt) {
                onGoToDate(evt.startDate);
                openEditor(evt.id);
            }
            return;
        }
        const pin = e.target.closest('[data-pin]');
        if (pin) {
            const id = pin.dataset.pin;
            store.set('countdownTarget', store.get('countdownTarget') === id ? '' : id);
            saveData();
            renderSidebar();
            return;
        }
        if (e.target.closest('[data-unpin]')) {
            store.set('countdownTarget', '');
            saveData();
            renderSidebar();
            return;
        }
        const toggle = e.target.closest('[data-toggle-color]');
        if (toggle) {
            store.toggleColorVisibility(toggle.dataset.toggleColor);
            return;
        }
        if (e.target.closest('[data-show-all]')) store.set('hiddenColors', []);
    });

    root.addEventListener('change', e => {
        const t = e.target;
        if (t.matches('.cat-swatch input[type="color"]')) {
            store.updateColor(Number(t.dataset.colorIdx), t.value.toUpperCase());
            saveData();
            renderSidebar({ force: true });
        } else if (t.matches('.cat-input')) {
            store.updateCategory(t.dataset.category, t.value.trim());
            saveData();
        }
    });

    root.addEventListener('input', e => {
        const t = e.target;
        if (t.id === 'valuesInput') {
            store.set('valuesDeclaration', t.value);
            saveData();
        } else if (t.id === 'notesInput') {
            store.set('notes', t.value);
            saveData();
        } else if (t.matches('.cat-swatch input[type="color"]')) {
            t.closest('.cat-row')?.style.setProperty('--c', t.value);
        }
    });

    root.addEventListener('keydown', e => {
        if (e.key === 'Enter' && e.target.matches('.cat-input')) e.target.blur();
    });
}

export function initSidebar(goToDate) {
    onGoToDate = goToDate;
    root = document.getElementById('sidebarContent');
    root.innerHTML = renderStatic();
    bind();
    renderSidebar({ force: true });
}
