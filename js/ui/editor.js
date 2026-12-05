/**
 * Event editor: a side sheet (full-height sheet on phones) for one event.
 * Edits apply live; Delete offers Undo.
 */

import { store } from '../store.js';
import { escapeAttr, escapeHtml } from '../utils/sanitize.js';
import { eventDuration, formatDateForDisplay, pluralDays } from '../utils/date.js';
import { estimateEventPressure } from '../models/pressureModel.js';
import { updateEvent, deleteEvent, beginEdit, undo } from '../events/eventManager.js';
import { renderCategoryPicker, bindCategoryPicker } from './categoryPicker.js';
import { icon } from './icons.js';
import { toast, closePopover } from './overlay.js';

let dialog = null;
let currentId = null;

function pressureWord(score) {
    if (score >= 0.6) return 'Heavy';
    if (score >= 0.35) return 'Moderate';
    if (score > 0.12) return 'Light';
    return 'Minimal';
}

function segmented(name, value, options, label) {
    const buttons = options.map(([val, text]) =>
        `<button type="button" class="seg-btn${val === value ? ' is-active' : ''}" data-field="${name}" data-value="${val}" aria-pressed="${val === value}">${text}</button>`
    ).join('');
    return `<div class="segmented segmented-block" role="group" aria-label="${escapeAttr(label)}">${buttons}</div>`;
}

function pressureMarkup(evt) {
    const est = estimateEventPressure(evt);
    const pct = Math.round(est.score * 100);
    const comp = (key, label, note) => {
        const share = Math.round(est.components[key] * est.weights[key] * 100);
        const max = Math.round(est.weights[key] * 100);
        return `<li><span class="trust-label">${label}</span><span class="trust-bar" style="--v:${share};--m:${max}"><i></i></span><span class="trust-val">${share}<small>/${max}</small></span><span class="trust-note">${note}</span></li>`;
    };
    return `
        <div class="pressure-meter" style="--v:${pct}">
            <div class="pressure-head">
                <span class="pressure-label">Estimated load</span>
                <span class="pressure-word">${pressureWord(est.score)}</span>
            </div>
            <div class="pressure-track" role="meter" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}" aria-label="Estimated load"><i></i></div>
        </div>
        <details class="trust">
            <summary>${icon('info', { size: 14 })}<span>How this is estimated</span></summary>
            <ul class="trust-list">
                ${comp('duration', 'Duration', `Inferred from dates · ${pluralDays(eventDuration(evt))}`)}
                ${comp('controllability', 'Low control', 'Set by you above')}
                ${comp('anticipation', 'Anticipation', 'Set by you above')}
            </ul>
            <p class="trust-caveat">A structural estimate from duration, control and anticipation. It can’t know how this will actually feel, and empty days don’t automatically mean recovery. Your judgment comes first.</p>
        </details>`;
}

function render(evt) {
    const notes = escapeHtml(evt.notes || '');
    return `
        <form method="dialog" class="editor" style="--c:${escapeAttr(evt.color)}" novalidate>
            <header class="editor-head">
                <span class="editor-swatch" aria-hidden="true"></span>
                <input class="editor-title" name="text" value="${escapeAttr(evt.text)}" placeholder="Untitled" aria-label="Event title" autocomplete="off" maxlength="140">
                <button type="button" class="icon-btn" data-action="close" aria-label="Close editor">${icon('x', { size: 18 })}</button>
            </header>
            <div class="editor-body">
                <div class="field-row">
                    <div class="field">
                        <label for="editorStart">Starts</label>
                        <input id="editorStart" type="date" name="startDate" value="${escapeAttr(evt.startDate)}" required>
                    </div>
                    <div class="field">
                        <label for="editorEnd">Ends</label>
                        <input id="editorEnd" type="date" name="endDate" value="${escapeAttr(evt.endDate)}" min="${escapeAttr(evt.startDate)}" required>
                    </div>
                </div>
                <p class="field-hint" data-role="duration">${pluralDays(eventDuration(evt))} · ${escapeHtml(formatDateForDisplay(evt.startDate))}</p>

                <div class="field">
                    <span class="field-label" id="editorCatLabel">Category</span>
                    ${renderCategoryPicker(evt.color, 'chips')}
                </div>

                <div class="field">
                    <label for="editorNotes">Notes</label>
                    <textarea id="editorNotes" name="notes" rows="3" placeholder="Details, reminders, context">${notes}</textarea>
                </div>

                <section class="editor-section" aria-labelledby="weighsTitle">
                    <header class="editor-section-head">
                        <h3 id="weighsTitle">How it weighs on you</h3>
                        <p>These shape the year’s load estimate. Nothing here is graded.</p>
                    </header>
                    <div class="field">
                        <span class="field-label">How much control you have</span>
                        ${segmented('controllability', evt.controllability || 'high', [['high', 'High control'], ['low', 'Low control']], 'Control')}
                    </div>
                    <label class="switch-row">
                        <span class="switch-text">
                            <span>Weighs on me beforehand</span>
                            <small>Adds a faded lead-in before it on the timeline</small>
                        </span>
                        <input type="checkbox" role="switch" class="switch" name="anticipation" ${evt.anticipation ? 'checked' : ''}>
                    </label>
                    <div class="field">
                        <span class="field-label">Recovery, as you’d declare it</span>
                        ${segmented('recovery', evt.recovery || 'neutral', [['restorative', 'Restorative'], ['neutral', 'Neutral'], ['draining', 'Draining']], 'Recovery')}
                    </div>
                    <div data-role="pressure">${pressureMarkup(evt)}</div>
                </section>
            </div>
            <footer class="editor-foot">
                <button type="button" class="btn btn-ghost btn-danger" data-action="delete">${icon('trash', { size: 15 })}<span>Delete</span></button>
                <span class="editor-saved" aria-live="polite">Changes save automatically</span>
                <button type="submit" class="btn btn-primary" value="done">Done</button>
            </footer>
        </form>`;
}

function refreshDerived() {
    const evt = store.getEvent(currentId);
    if (!evt || !dialog) return;
    const form = dialog.querySelector('.editor');
    form.style.setProperty('--c', evt.color);
    const trustOpen = dialog.querySelector('.trust')?.open;
    dialog.querySelector('[data-role="pressure"]').innerHTML = pressureMarkup(evt);
    if (trustOpen) dialog.querySelector('.trust').open = true;
    dialog.querySelector('[data-role="duration"]').textContent =
        `${pluralDays(eventDuration(evt))} · ${formatDateForDisplay(evt.startDate)}`;
    const end = dialog.querySelector('input[name="endDate"]');
    end.min = evt.startDate;
    if (end.value !== evt.endDate) end.value = evt.endDate;
    const start = dialog.querySelector('input[name="startDate"]');
    if (start.value !== evt.startDate) start.value = evt.startDate;
}

function bind() {
    const form = dialog.querySelector('.editor');
    const title = form.querySelector('.editor-title');

    title.addEventListener('focus', () => beginEdit('Rename'), { once: true });
    title.addEventListener('input', () => updateEvent(currentId, { text: title.value }, { record: false }));
    title.addEventListener('keydown', e => {
        if (e.key === 'Enter') {
            e.preventDefault();
            closeEditor();
        }
    });

    form.querySelectorAll('input[type="date"]').forEach(input => {
        input.addEventListener('change', () => {
            if (!input.value) return;
            updateEvent(currentId, { [input.name]: input.value });
            refreshDerived();
        });
    });

    const notes = form.querySelector('textarea[name="notes"]');
    notes.addEventListener('focus', () => beginEdit('Notes'), { once: true });
    notes.addEventListener('input', () => updateEvent(currentId, { notes: notes.value }, { record: false }));

    form.querySelector('input[name="anticipation"]').addEventListener('change', e => {
        updateEvent(currentId, { anticipation: e.target.checked });
        refreshDerived();
    });

    form.querySelectorAll('.seg-btn[data-field]').forEach(btn => {
        btn.addEventListener('click', () => {
            const group = btn.parentElement;
            group.querySelectorAll('.seg-btn').forEach(b => {
                const on = b === btn;
                b.classList.toggle('is-active', on);
                b.setAttribute('aria-pressed', String(on));
            });
            updateEvent(currentId, { [btn.dataset.field]: btn.dataset.value });
            refreshDerived();
        });
    });

    bindCategoryPicker(form, color => {
        updateEvent(currentId, { color });
        refreshDerived();
    });

    form.querySelector('[data-action="close"]').addEventListener('click', closeEditor);
    form.querySelector('[data-action="delete"]').addEventListener('click', () => {
        const evt = store.getEvent(currentId);
        if (!evt) return;
        const name = evt.text || 'Untitled';
        deleteEvent(currentId);
        closeEditor();
        toast(`Deleted “${name}”`, { actionLabel: 'Undo', onAction: () => undo() });
    });
    form.addEventListener('submit', e => {
        e.preventDefault();
        closeEditor();
    });
}

export function openEditor(id) {
    const evt = store.getEvent(id);
    if (!evt) return;
    closePopover('replaced');
    currentId = id;
    if (!dialog) {
        dialog = document.getElementById('editorDialog');
        dialog.addEventListener('close', () => {
            currentId = null;
            document.dispatchEvent(new CustomEvent('editor:closed'));
        });
        dialog.addEventListener('click', e => {
            if (e.target === dialog) closeEditor();
        });
    }
    dialog.innerHTML = render(evt);
    bind();
    if (!dialog.open) dialog.showModal();
    const title = dialog.querySelector('.editor-title');
    if (evt.text === 'Untitled' || !evt.text) {
        title.focus();
        title.select();
    } else {
        dialog.querySelector('[data-action="close"]').focus();
    }
}

export function closeEditor() {
    if (dialog?.open) dialog.close();
}

export function isEditorOpen() {
    return !!dialog?.open;
}

/** Keep the sheet in sync if the event changes elsewhere (e.g. undo). */
export function syncEditor() {
    if (!dialog?.open || !currentId) return;
    if (!store.getEvent(currentId)) closeEditor();
}
