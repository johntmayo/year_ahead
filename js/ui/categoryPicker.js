/**
 * Category picker shared by quick-add and the editor.
 */

import { store } from '../store.js';
import { escapeAttr, escapeHtml } from '../utils/sanitize.js';

export function categoryLabel(color, index) {
    return store.categoryName(color) || `Color ${index + 1}`;
}

/**
 * @param {string} selected - selected color
 * @param {'chips'|'swatches'} variant
 */
export function renderCategoryPicker(selected, variant = 'chips') {
    const colors = store.get('colors');
    const items = colors.map((color, i) => {
        const label = categoryLabel(color, i);
        const on = color === selected;
        const named = !!store.categoryName(color);
        return `<button type="button" class="cat-option${on ? ' is-selected' : ''}${named ? '' : ' is-unnamed'}" role="radio" aria-checked="${on}" data-color="${escapeAttr(color)}" style="--c:${escapeAttr(color)}" title="${escapeAttr(label)}" tabindex="${on ? 0 : -1}">`
            + `<span class="cat-dot" aria-hidden="true"></span>${variant === 'chips' ? `<span class="cat-name">${escapeHtml(label)}</span>` : `<span class="sr-only">${escapeHtml(label)}</span>`}</button>`;
    }).join('');
    return `<div class="cat-picker cat-picker-${variant}" role="radiogroup" aria-label="Category">${items}</div>`;
}

/** Wire radio behavior; calls onPick(color). */
export function bindCategoryPicker(root, onPick) {
    const picker = root.querySelector('.cat-picker');
    if (!picker) return;
    const options = [...picker.querySelectorAll('.cat-option')];
    const select = (btn, focus = false) => {
        options.forEach(o => {
            const on = o === btn;
            o.classList.toggle('is-selected', on);
            o.setAttribute('aria-checked', String(on));
            o.tabIndex = on ? 0 : -1;
        });
        if (focus) btn.focus();
        onPick(btn.dataset.color);
    };
    options.forEach((btn, i) => {
        btn.addEventListener('click', () => select(btn));
        btn.addEventListener('keydown', e => {
            const dir = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
            if (!dir) return;
            e.preventDefault();
            select(options[(i + dir + options.length) % options.length], true);
        });
    });
}
