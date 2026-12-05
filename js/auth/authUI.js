/**
 * Auth gate for Supabase email/password sign-in.
 * Without Supabase configured, the app runs in local-only mode.
 */
import { getById } from '../utils/dom.js';
import {
    isSupabaseEnabled,
    getSignedInUser,
    signIn,
    signUp,
    signOut,
    subscribeToAuthChanges
} from '../services/supabaseService.js';
import { setAccount } from '../ui/menu.js';

let authListenersBound = false;
let authUnsubscribe = null;

function setAuthMessage(message, isError = false) {
    const el = getById('authMessage');
    if (!el) return;
    el.textContent = message || '';
    el.classList.toggle('is-error', isError);
}

function setBusy(busy) {
    ['signInBtn', 'signUpBtn'].forEach(id => {
        const btn = getById(id);
        if (btn) btn.disabled = busy;
    });
}

function setSignedIn(user) {
    setAccount(user ? user.email || 'your account' : null, user ? handleSignOut : null);
}

function showApp(show) {
    const appShell = getById('appShell');
    const gate = getById('authGate');
    if (appShell) appShell.hidden = !show;
    if (gate) gate.hidden = show;
    if (!show) getById('authEmail')?.focus();
}

function readCredentials() {
    return {
        email: (getById('authEmail')?.value || '').trim(),
        password: getById('authPassword')?.value || ''
    };
}

async function handleSignIn(onAuthenticated) {
    const { email, password } = readCredentials();
    if (!email || !password) {
        setAuthMessage('Enter your email and password.', true);
        return;
    }
    setBusy(true);
    setAuthMessage('Signing in…');
    const { error } = await signIn(email, password);
    setBusy(false);
    if (error) {
        setAuthMessage(error.message || 'Sign in failed. Check your email and password.', true);
        return;
    }
    const user = await getSignedInUser();
    if (user) {
        setSignedIn(user);
        showApp(true);
        setAuthMessage('');
        onAuthenticated();
    }
}

async function handleSignUp() {
    const { email, password } = readCredentials();
    if (!email || !password) {
        setAuthMessage('Enter an email and a password first.', true);
        return;
    }
    if (password.length < 6) {
        setAuthMessage('Use at least 6 characters for the password.', true);
        return;
    }
    setBusy(true);
    setAuthMessage('Creating your account…');
    const { error } = await signUp(email, password);
    setBusy(false);
    if (error) {
        setAuthMessage(error.message || 'Couldn’t create the account.', true);
        return;
    }
    setAuthMessage('Account created. If email confirmation is on, check your inbox, then sign in.');
}

async function handleSignOut() {
    await signOut();
    window.location.reload();
}

function bindListeners(onAuthenticated) {
    if (authListenersBound) return;
    authListenersBound = true;
    getById('authForm')?.addEventListener('submit', e => {
        e.preventDefault();
        handleSignIn(onAuthenticated);
    });
    getById('signUpBtn')?.addEventListener('click', handleSignUp);
}

export async function initAuthGate(onAuthenticated) {
    bindListeners(onAuthenticated);

    const enabled = await isSupabaseEnabled();
    if (!enabled) {
        setSignedIn(null);
        showApp(true);
        onAuthenticated();
        return;
    }

    const user = await getSignedInUser();
    if (user) {
        setSignedIn(user);
        showApp(true);
        onAuthenticated();
    } else {
        setSignedIn(null);
        showApp(false);
    }

    if (authUnsubscribe) authUnsubscribe();
    authUnsubscribe = await subscribeToAuthChanges(async nextUser => {
        setSignedIn(nextUser);
        if (nextUser) {
            showApp(true);
            onAuthenticated();
        } else {
            showApp(false);
        }
    });
}
