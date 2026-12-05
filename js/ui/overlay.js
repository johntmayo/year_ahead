/**
 * Lightweight overlay primitives: anchored popover (bottom sheet on phones) and toasts.
 */

import { icon } from './icons.js';

const SHEET_QUERY = window.matchMedia('(max-width: 640px)');
let current = null;

function anchorRect(anchor) {
    if (!anchor) return new DOMRect(window.innerWidth / 2, window.innerHeight / 3, 0, 0);
    if (anchor instanceof Element) return anchor.getBoundingClientRect();
    if ('width' in anchor) return anchor;
    return new DOMRect(anchor.x, anchor.y, 0, 0);
}

function position(el, rect) {
    const margin = 8;
    const gap = 6;
    const { width, height } = el.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    let top = rect.bottom + gap;
    let origin = 'top';
    if (top + height > vh - margin && rect.top - gap - height > margin) {
        top = rect.top - gap - height;
        origin = 'bottom';
    }
    top = Math.max(margin, Math.min(top, vh - height - margin));

    let left = rect.left;
    if (left + width > vw - margin) left = Math.max(margin, rect.right - width);
    left = Math.max(margin, Math.min(left, vw - width - margin));

    el.style.top = `${Math.round(top)}px`;
    el.style.left = `${Math.round(left)}px`;
    el.style.transformOrigin = `${origin} left`;
}

function onDocPointerDown(e) {
    if (!current) return;
    if (current.el.contains(e.target)) return;
    if (current.keepOpenFor?.some(node => node.contains(e.target))) return;
    closePopover('outside');
}

function onDocKeyDown(e) {
    if (e.key === 'Escape' && current) {
        e.stopPropagation();
        closePopover('escape');
    }
}

function onViewportChange() {
    if (current && !current.sheet) closePopover('viewport');
}

/**
 * Open a popover anchored to an element, rect or point.
 * @returns {HTMLElement} the popover element
 */
export function openPopover({ anchor, content, label = '', className = '', onClose, keepOpenFor = [] }) {
    closePopover('replaced');

    const sheet = SHEET_QUERY.matches;
    const el = document.createElement('div');
    el.className = `popover ${sheet ? 'is-sheet' : ''} ${className}`.trim();
    el.setAttribute('role', 'dialog');
    if (label) el.setAttribute('aria-label', label);
    if (typeof content === 'string') el.innerHTML = content;
    else el.append(content);

    let backdrop = null;
    if (sheet) {
        backdrop = document.createElement('div');
        backdrop.className = 'sheet-backdrop';
        document.body.append(backdrop);
        el.insertAdjacentHTML('afterbegin', '<div class="sheet-grabber" aria-hidden="true"></div>');
    }
    document.body.append(el);
    if (!sheet) position(el, anchorRect(anchor));

    current = {
        el,
        backdrop,
        sheet,
        onClose,
        keepOpenFor,
        returnFocus: document.activeElement instanceof HTMLElement ? document.activeElement : null
    };

    requestAnimationFrame(() => {
        el.classList.add('is-open');
        backdrop?.classList.add('is-open');
        const focusTarget = el.querySelector('[autofocus]') || el.querySelector('input, textarea, button, [tabindex="0"]');
        focusTarget?.focus({ preventScroll: true });
        if (focusTarget instanceof HTMLInputElement && focusTarget.type === 'text') focusTarget.select();
    });

    // Defer so the pointer event that opened us doesn't immediately close us.
    setTimeout(() => {
        if (current?.el !== el) return;
        document.addEventListener('pointerdown', onDocPointerDown, true);
    }, 0);
    document.addEventListener('keydown', onDocKeyDown, true);
    window.addEventListener('resize', onViewportChange);
    document.querySelector('.canvas')?.addEventListener('scroll', onViewportChange, { passive: true });

    return el;
}

export function closePopover(reason = 'close') {
    if (!current) return;
    const { el, backdrop, onClose, returnFocus } = current;
    current = null;
    document.removeEventListener('pointerdown', onDocPointerDown, true);
    document.removeEventListener('keydown', onDocKeyDown, true);
    window.removeEventListener('resize', onViewportChange);
    document.querySelector('.canvas')?.removeEventListener('scroll', onViewportChange);

    el.classList.remove('is-open');
    backdrop?.classList.remove('is-open');
    const remove = () => {
        el.remove();
        backdrop?.remove();
    };
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) remove();
    else setTimeout(remove, 140);

    onClose?.(reason);
    if (reason !== 'replaced' && reason !== 'outside' && returnFocus?.isConnected) {
        returnFocus.focus({ preventScroll: true });
    }
}

export function isPopoverOpen() {
    return !!current;
}

/* ---------------- toasts ---------------- */

function toastRegion() {
    let region = document.getElementById('toastRegion');
    if (!region) {
        region = document.createElement('div');
        region.id = 'toastRegion';
        region.className = 'toast-region';
        region.setAttribute('role', 'status');
        region.setAttribute('aria-live', 'polite');
        document.body.append(region);
    }
    return region;
}

/**
 * @param {string} message
 * @param {Object} [opts]
 * @param {string} [opts.actionLabel]
 * @param {Function} [opts.onAction]
 * @param {'neutral'|'error'} [opts.tone]
 * @param {number} [opts.duration]
 */
export function toast(message, { actionLabel, onAction, tone = 'neutral', duration = 5000 } = {}) {
    const region = toastRegion();
    // One toast at a time: undo always reverts the latest change, so an older
    // toast's Undo button would act on the wrong thing.
    region.querySelectorAll('.toast').forEach(old => {
        old.classList.remove('is-open');
        setTimeout(() => old.remove(), 160);
    });
    const el = document.createElement('div');
    el.className = `toast toast-${tone}`;

    const text = document.createElement('span');
    text.className = 'toast-text';
    text.textContent = message;
    el.append(text);

    if (actionLabel && onAction) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'toast-action';
        button.innerHTML = `${actionLabel === 'Undo' ? icon('undo', { size: 14 }) : ''}<span>${actionLabel}</span>`;
        button.onclick = () => {
            onAction();
            dismiss();
        };
        el.append(button);
    }

    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'toast-close';
    close.setAttribute('aria-label', 'Dismiss');
    close.innerHTML = icon('x', { size: 14 });
    close.onclick = () => dismiss();
    el.append(close);

    region.append(el);
    requestAnimationFrame(() => el.classList.add('is-open'));

    let timer = setTimeout(dismiss, duration);
    el.addEventListener('pointerenter', () => clearTimeout(timer));
    el.addEventListener('pointerleave', () => {
        timer = setTimeout(dismiss, 2000);
    });

    function dismiss() {
        clearTimeout(timer);
        el.classList.remove('is-open');
        setTimeout(() => el.remove(), 160);
    }

    return dismiss;
}
