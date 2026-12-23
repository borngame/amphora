import { useEffect, useState } from 'react';
import { GoogleAuthProvider, createUserWithEmailAndPassword, onAuthStateChanged, reload, sendEmailVerification, sendPasswordResetEmail, signInWithEmailAndPassword, signInWithPopup, signInWithRedirect, signOut, type User } from 'firebase/auth';
import { auth, firebaseConfigured } from '../lib/firebase';
import Logo from './Logo';

/** Firebase error codes in plain words */
const MESSAGES: Record<string, string> = {
  'auth/invalid-email': 'That email address doesn\u2019t look right.',
  'auth/invalid-credential': 'Wrong email or password.',
  'auth/wrong-password': 'Wrong email or password.',
  'auth/user-not-found': 'Wrong email or password.',
  'auth/email-already-in-use': 'There\u2019s already an account with that email. Sign in instead.',
  'auth/weak-password': 'Use at least 8 characters.',
  'auth/too-many-requests': 'Too many attempts. Wait a few minutes and try again.',
  'auth/network-request-failed': 'Can\u2019t reach the server. Check your connection.',
  'auth/operation-not-allowed': 'That sign-in method isn\u2019t switched on for this project yet.',
  'auth/popup-closed-by-user': 'The Google window was closed before signing in.',
  'auth/cancelled-popup-request': 'The Google window was closed before signing in.',
  'auth/account-exists-with-different-credential': 'That email already has an account. Sign in with your password instead.',
  'auth/unauthorized-domain': 'Google sign-in isn\u2019t allowed on this web address yet.',
};
const message = (e: unknown) => MESSAGES[(e as { code?: string })?.code ?? ''] ?? 'Something went wrong. Try again.';

/**
 * Nothing renders until someone is signed in. Children get the signed-in user.
 */
export function AuthGate({ children }: { children: (user: User) => React.ReactNode }) {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  // bumps after a reload so a freshly verified user re-renders (reload() fires no auth event)
  const [, setTick] = useState(0);
  useEffect(() => (auth ? onAuthStateChanged(auth, setUser) : setUser(null)), []);
  if (user === undefined) return <div className="auth-wrap"><div className="auth-loading"><Logo size={40} /></div></div>;
  if (!user) return <SignIn />;
  // Google accounts arrive verified; password accounts must click the link first
  if (!user.emailVerified) return <Verify user={user} onVerified={() => setTick((t) => t + 1)} />;
  return <>{children(user)}</>;
}

/** Shown after sign-up (or any sign-in) until the email address is confirmed */
function Verify({ user, onVerified }: { user: User; onVerified: () => void }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [note, setNote] = useState('');
  const check = async () => {
    setBusy(true); setErr(''); setNote('');
    try {
      await reload(user);
      if (user.emailVerified) {
        await user.getIdToken(true); // the database checks the verified flag inside the token
        onVerified();
      } else setErr('Not verified yet. Click the link in the email, then try again.');
    } catch (x) { setErr(message(x)); } finally { setBusy(false); }
  };
  const resend = async () => {
    setBusy(true); setErr(''); setNote('');
    try { await sendEmailVerification(user); setNote('Sent. Check your inbox, and your spam folder.'); }
    catch (x) { setErr(message(x)); } finally { setBusy(false); }
  };
  // when they come back to this tab after clicking the link, check by themselves
  useEffect(() => {
    const onFocus = () => { reload(user).then(() => { if (user.emailVerified) user.getIdToken(true).then(onVerified); }).catch(() => {}); };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [user, onVerified]);
  return (
    <div className="auth-wrap">
      <div className="auth-card" role="dialog" aria-modal="true" aria-labelledby="verify-title">
        <div className="auth-brand"><Logo size={44} /><span>Amphora</span></div>
        <h2 id="verify-title" className="auth-h">Check your email</h2>
        <p className="auth-text">We sent a link to <b>{user.email}</b>. Click it to confirm the address, then come back here.</p>
        {err && <p className="auth-err" role="alert">{err}</p>}
        {note && <p className="auth-note" role="status">{note}</p>}
        <button className="primary auth-go" onClick={check} disabled={busy}>{busy ? '…' : 'I\u2019ve verified it'}</button>
        <div className="auth-row">
          <button className="auth-link" onClick={resend} disabled={busy}>Send the link again</button>
          <button className="auth-link" onClick={() => auth && signOut(auth)}>Use a different account</button>
        </div>
      </div>
    </div>
  );
}

const google = new GoogleAuthProvider();
google.setCustomParameters({ prompt: 'select_account' });

function SignIn() {
  const [mode, setMode] = useState<'in' | 'up' | 'reset'>('in');
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [note, setNote] = useState('');

  const go = (m: typeof mode) => { setMode(m); setErr(''); setNote(''); };
  const withGoogle = async () => {
    if (!auth) return;
    setErr(''); setNote(''); setBusy(true);
    try { await signInWithPopup(auth, google); }
    catch (x) {
      // popups blocked (some mobile browsers, strict settings): fall back to a full-page redirect
      if ((x as { code?: string }).code === 'auth/popup-blocked') await signInWithRedirect(auth, google).catch((y) => setErr(message(y)));
      else setErr(message(x));
    } finally { setBusy(false); }
  };
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(''); setNote('');
    if (!auth) return;
    if (mode === 'up' && pw.length < 8) return setErr('Use at least 8 characters.');
    if (mode === 'up' && pw !== pw2) return setErr('The passwords don\u2019t match.');
    setBusy(true);
    try {
      if (mode === 'in') await signInWithEmailAndPassword(auth, email.trim(), pw);
      else if (mode === 'up') { const cred = await createUserWithEmailAndPassword(auth, email.trim(), pw); await sendEmailVerification(cred.user); }
      else { await sendPasswordResetEmail(auth, email.trim()); setNote('If there\u2019s an account for that email, a reset link is on its way.'); }
    } catch (x) {
      // don't reveal whether an address has an account
      if (mode === 'reset' && (x as { code?: string }).code === 'auth/user-not-found') setNote('If there\u2019s an account for that email, a reset link is on its way.');
      else setErr(message(x));
    } finally { setBusy(false); }
  };

  return (
    <div className="auth-wrap">
      <div className="auth-card" role="dialog" aria-modal="true" aria-labelledby="auth-title">
        <div className="auth-brand"><Logo size={44} /><span>Amphora</span></div>
        {!firebaseConfigured ? (
          <p className="auth-err">Sign-in isn’t set up yet: this build has no Firebase config. Add the values from .env.example to .env.local and restart.</p>
        ) : (
          <>
            {mode !== 'reset' ? (
              <div className="seg auth-tabs" role="tablist">
                <button role="tab" aria-selected={mode === 'in'} className={mode === 'in' ? 'on' : ''} onClick={() => go('in')}>Sign in</button>
                <button role="tab" aria-selected={mode === 'up'} className={mode === 'up' ? 'on' : ''} onClick={() => go('up')}>Create account</button>
              </div>
            ) : <h2 id="auth-title" className="auth-h">Reset your password</h2>}
            {mode !== 'reset' && <h2 id="auth-title" className="sr-only">{mode === 'in' ? 'Sign in' : 'Create account'}</h2>}
            {mode !== 'reset' && <>
              <button type="button" className="auth-google" onClick={withGoogle} disabled={busy}>
                <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34.1 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34.1 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>
                Continue with Google
              </button>
              <div className="auth-or"><span>or with email</span></div>
            </>}
            <form onSubmit={submit} className="auth-form">
              <label>Email<input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoFocus /></label>
              {mode !== 'reset' && (
                <label>Password
                  <span className="pw">
                    <input type={show ? 'text' : 'password'} autoComplete={mode === 'in' ? 'current-password' : 'new-password'} required minLength={mode === 'up' ? 8 : undefined} value={pw} onChange={(e) => setPw(e.target.value)} />
                    <button type="button" className="pw-show" onClick={() => setShow((v) => !v)} aria-label={show ? 'Hide password' : 'Show password'}>{show ? 'Hide' : 'Show'}</button>
                  </span>
                </label>
              )}
              {mode === 'up' && <label>Confirm password<input type={show ? 'text' : 'password'} autoComplete="new-password" required value={pw2} onChange={(e) => setPw2(e.target.value)} /></label>}
              {err && <p className="auth-err" role="alert">{err}</p>}
              {note && <p className="auth-note" role="status">{note}</p>}
              <button className="primary auth-go" disabled={busy}>{busy ? '…' : mode === 'in' ? 'Sign in' : mode === 'up' ? 'Create account' : 'Send reset link'}</button>
            </form>
            {mode === 'in' && <button className="auth-link" onClick={() => go('reset')}>Forgot your password?</button>}
            {mode === 'reset' && <button className="auth-link" onClick={() => go('in')}>Back to sign in</button>}
            <p className="auth-fine">Your charts are stored in your account and only you can see them. <a href="/privacy.html" target="_blank" rel="noopener">Privacy policy</a></p>
          </>
        )}
      </div>
    </div>
  );
}

/** "someone@example.com" -> "so••••@ex••••.com" */
export function redactEmail(email: string) {
  const [local, domain = ''] = email.split('@');
  const dot = domain.lastIndexOf('.');
  const name = dot > 0 ? domain.slice(0, dot) : domain, tld = dot > 0 ? domain.slice(dot) : '';
  const hide = (s: string, keep: number) => s.slice(0, keep) + '•'.repeat(Math.min(4, Math.max(2, s.length - keep)));
  return `${hide(local, Math.min(2, local.length - 1))}@${hide(name, Math.min(2, name.length - 1))}${tld}`;
}
