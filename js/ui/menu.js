/**
 * Settings menu (the ⋯ button): appearance, week start, backup, account.
 */

import { store } from '../store.js';
import { escapeHtml } from '../utils/sanitize.js';
import { getModePreference, setMode } from '../themes/themeManager.js';
import { exportData, importData } from '../storage/persistence.js';
import { openPopover, closePopover, toast } from './overlay.js';
import { icon } from './icons.js';

let account = { email: null, onSignOut: null };
let onDataReplaced = () => {};
let onShowShortcuts = () => {};

export function setAccount(email, onSignOut) {
    account = { email, onSignOut };
}

function seg(name, current, options) {
    return options.map(([value, label, ico]) =>
        `<button type="button" class="seg-btn${value === current ? ' is-active' : ''}" data-${name}="${value}" aria-pressed="${value === current}">${ico ? icon(ico, { size: 14 }) : ''}<span>${label}</span></button>`
    ).join('');
}

function render() {
    const mode = getModePreference();
    const weekStart = String(store.get('weekStart'));
    return `
        <div class="menu">
            <div class="menu-group">
                <span class="menu-label" id="menuAppearance">Appearance</span>
                <div class="segmented segmented-block" role="group" aria-labelledby="menuAppearance">
                    ${seg('mode', mode, [['light', 'Light', 'sun'], ['dark', 'Dark', 'moon'], ['system', 'Auto', 'monitor']])}
                </div>
            </div>
            <div class="menu-group">
                <span class="menu-label" id="menuWeek">Week starts on</span>
                <div class="segmented segmented-block" role="group" aria-labelledby="menuWeek">
                    ${seg('week', weekStart, [['0', 'Sunday'], ['1', 'Monday']])}
                </div>
            </div>
            <div class="menu-sep" role="separator"></div>
            <button type="button" class="menu-item" data-action="export">${icon('download')}<span>Export backup</span><span class="menu-hint">All years, .json</span></button>
            <button type="button" class="menu-item" data-action="import">${icon('upload')}<span>Import backup…</span></button>
            <input type="file" accept=".json,application/json" hidden data-role="import-file">
            <button type="button" class="menu-item" data-action="shortcuts">${icon('keyboard')}<span>Keyboard shortcuts</span><kbd>?</kbd></button>
            <div class="menu-sep" role="separator"></div>
            ${account.email
                ? `<div class="menu-account"><span class="menu-account-label">Signed in as</span><span class="menu-account-email">${escapeHtml(account.email)}</span></div>
                   <button type="button" class="menu-item" data-action="signout">${icon('log-out')}<span>Sign out</span></button>`
                : `<div class="menu-account"><span class="menu-account-label">Saved in this browser.</span><span class="menu-account-note">Export a backup now and then to keep it safe.</span></div>`}
        </div>`;
}

export function openMenu(anchor) {
    const el = document.createElement('div');
    el.innerHTML = render();
    const menu = el.firstElementChild;

    menu.querySelectorAll('[data-mode]').forEach(btn => btn.addEventListener('click', () => {
        setMode(btn.dataset.mode);
        menu.querySelectorAll('[data-mode]').forEach(b => {
            b.classList.toggle('is-active', b === btn);
            b.setAttribute('aria-pressed', String(b === btn));
        });
    }));
    menu.querySelectorAll('[data-week]').forEach(btn => btn.addEventListener('click', () => {
        store.set('weekStart', Number(btn.dataset.week));
        menu.querySelectorAll('[data-week]').forEach(b => {
            b.classList.toggle('is-active', b === btn);
            b.setAttribute('aria-pressed', String(b === btn));
        });
    }));

    const fileInput = menu.querySelector('[data-role="import-file"]');
    menu.querySelector('[data-action="export"]').addEventListener('click', () => {
        exportData();
        closePopover('done');
        toast('Backup downloaded.');
    });
    menu.querySelector('[data-action="import"]').addEventListener('click', () => fileInput.click());
    fileInput.addEventListener('change', async () => {
        const file = fileInput.files?.[0];
        if (!file) return;
        closePopover('done');
        if (!window.confirm('Importing replaces the data for every year in this browser with the backup. Continue?')) return;
        const result = await importData(file);
        toast(result.message, { tone: result.ok ? 'neutral' : 'error' });
        if (result.ok) onDataReplaced();
    });
    menu.querySelector('[data-action="shortcuts"]').addEventListener('click', () => {
        closePopover('done');
        onShowShortcuts();
    });
    menu.querySelector('[data-action="signout"]')?.addEventListener('click', () => account.onSignOut?.());

    openPopover({ anchor, content: menu, label: 'Settings', className: 'popover-menu' });
}

export function initMenu({ dataReplaced, showShortcuts }) {
    onDataReplaced = dataReplaced;
    onShowShortcuts = showShortcuts;
}
