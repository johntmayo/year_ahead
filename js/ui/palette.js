/**
 * Command palette (⌘K or /): search events, jump to months and views, run actions.
 */

import { store } from '../store.js';
import { MONTH_NAMES } from '../constants.js';
import { escapeAttr, escapeHtml } from '../utils/sanitize.js';
import { formatRange, relativeDay, todayKey } from '../utils/date.js';
import { icon } from './icons.js';

let dialog = null;
let input = null;
let list = null;
let items = [];
let activeIndex = 0;
let commands = () => [];

function score(text, query) {
    const t = text.toLowerCase();
    if (!query) return 1;
    if (t.startsWith(query)) return 3;
    if (t.split(/\s+/).some(w => w.startsWith(query))) return 2;
    return t.includes(query) ? 1 : 0;
}

function buildItems(query) {
    const q = query.trim().toLowerCase();
    const year = store.get('currentYear');
    const results = [];

    const events = store.get('events')
        .map(evt => {
            const hay = `${evt.text || ''} ${store.categoryName(evt.color) || ''} ${evt.notes || ''}`;
            return { evt, s: score(hay, q) };
        })
        .filter(x => x.s > 0)
        .sort((a, b) => b.s - a.s || a.evt.startDate.localeCompare(b.evt.startDate));

    const eventLimit = q ? 8 : 5;
    const today = todayKey();
    const pool = q ? events : events.filter(x => x.evt.endDate >= today);
    pool.slice(0, eventLimit).forEach(({ evt }) => {
        results.push({
            group: q ? `Events in ${year}` : 'Coming up',
            label: evt.text || 'Untitled',
            meta: `${formatRange(evt.startDate, evt.endDate)} · ${relativeDay(evt.startDate)}`,
            color: evt.color,
            run: () => commands().openEvent(evt)
        });
    });

    if (q) {
        MONTH_NAMES.forEach((name, m) => {
            if (score(name, q)) {
                results.push({ group: 'Go to', label: `${name} ${year}`, iconName: 'view-month', run: () => commands().zoomToMonth(m) });
            }
        });
    }

    commands().actions
        .filter(action => score(`${action.label} ${action.keywords || ''}`, q) > 0)
        .forEach(action => results.push({ group: 'Actions', ...action }));

    return results;
}

function render() {
    if (!items.length) {
        list.innerHTML = `<p class="palette-empty">No matches for “${escapeHtml(input.value)}”.</p>`;
        input.removeAttribute('aria-activedescendant');
        return;
    }
    let html = '';
    let group = null;
    items.forEach((item, i) => {
        if (item.group !== group) {
            if (group !== null) html += '</ul>';
            group = item.group;
            html += `<div class="palette-group">${escapeHtml(group)}</div><ul role="group" aria-label="${escapeAttr(group)}">`;
        }
        const lead = item.color
            ? `<span class="cat-dot" style="--c:${escapeAttr(item.color)}" aria-hidden="true"></span>`
            : `<span class="palette-icon">${icon(item.iconName || 'arrow-right', { size: 15 })}</span>`;
        html += `<li id="pal-${i}" role="option" class="palette-item${i === activeIndex ? ' is-active' : ''}" aria-selected="${i === activeIndex}" data-index="${i}">`
            + `${lead}<span class="palette-label">${escapeHtml(item.label)}</span>`
            + `${item.meta ? `<span class="palette-meta">${escapeHtml(item.meta)}</span>` : ''}`
            + `${item.kbd ? `<kbd>${escapeHtml(item.kbd)}</kbd>` : ''}</li>`;
    });
    html += '</ul>';
    list.innerHTML = html;
    input.setAttribute('aria-activedescendant', `pal-${activeIndex}`);
    list.querySelector('.is-active')?.scrollIntoView({ block: 'nearest' });
}

function refresh() {
    items = buildItems(input.value);
    activeIndex = 0;
    render();
}

function run(index) {
    const item = items[index];
    if (!item) return;
    dialog.close();
    item.run();
}

export function openPalette() {
    if (!dialog) {
        dialog = document.getElementById('paletteDialog');
        dialog.innerHTML = `
            <div class="palette">
                <div class="palette-search">
                    ${icon('search', { size: 18 })}
                    <input type="text" role="combobox" aria-expanded="true" aria-controls="paletteList" aria-autocomplete="list" placeholder="Search events, months, actions…" autocomplete="off" spellcheck="false" aria-label="Search">
                    <kbd>esc</kbd>
                </div>
                <div class="palette-list" id="paletteList" role="listbox" aria-label="Results"></div>
            </div>`;
        input = dialog.querySelector('input');
        list = dialog.querySelector('.palette-list');
        input.addEventListener('input', refresh);
        input.addEventListener('keydown', e => {
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                e.preventDefault();
                if (!items.length) return;
                activeIndex = (activeIndex + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
                render();
            } else if (e.key === 'Enter') {
                e.preventDefault();
                run(activeIndex);
            }
        });
        list.addEventListener('click', e => {
            const li = e.target.closest('[data-index]');
            if (li) run(Number(li.dataset.index));
        });
        list.addEventListener('pointermove', e => {
            const li = e.target.closest('[data-index]');
            if (li && Number(li.dataset.index) !== activeIndex) {
                activeIndex = Number(li.dataset.index);
                list.querySelectorAll('.palette-item').forEach(el => {
                    const on = Number(el.dataset.index) === activeIndex;
                    el.classList.toggle('is-active', on);
                    el.setAttribute('aria-selected', String(on));
                });
            }
        });
        dialog.addEventListener('click', e => {
            if (e.target === dialog) dialog.close();
        });
    }
    input.value = '';
    refresh();
    dialog.showModal();
    input.focus();
}

export function initPalette(getCommands) {
    commands = getCommands;
}
