/* ══════════════════════════════════════════════
   auth.js — "Sign in with Google"
   Google Identity Services hands the browser a signed
   ID token; this module keeps it and shows the person.
   No client secret lives here. When the admin turns
   "require login" on, the Cloudflare worker checks the
   token (and the allow-list) for every AI request and
   for the admin console.
   ══════════════════════════════════════════════ */

const KEY = 'seas.auth.v2';
const GIS_SRC = 'https://accounts.google.com/gsi/client';

export const auth = {
  user: null,
  token: '',
  exp: 0,
  admin: false,
  allowed: true,
  checked: false,
  cfg: { requireLogin: false, googleClientId: '' },
  base: '',
  onChange: null,
};

let clock = 0;

export const idToken = () => auth.token;
export const signedIn = () => Boolean(auth.token) && auth.exp * 1000 > Date.now();
export const loginRequired = () => Boolean(auth.cfg.requireLogin && auth.cfg.googleClientId);
export const displayName = () => auth.user?.name || auth.user?.email?.split('@')[0] || '';

function decode(jwt) {
  try {
    const part = String(jwt).split('.')[1] || '';
    const b64 = part.replace(/-/g, '+').replace(/_/g, '/');
    const bin = atob(b64.padEnd(Math.ceil(b64.length / 4) * 4, '='));
    const json = decodeURIComponent(
      Array.prototype.map.call(bin, (c) => `%${`00${c.charCodeAt(0).toString(16)}`.slice(-2)}`).join('')
    );
    const p = JSON.parse(json);
    return {
      user: { name: p.name || '', email: p.email || '', picture: p.picture || '' },
      exp: Number(p.exp) || Math.floor(Date.now() / 1000) + 3600,
    };
  } catch {
    return null;
  }
}

function restore() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (!saved?.token) return;
    const decoded = decode(saved.token);
    if (!decoded || decoded.exp * 1000 <= Date.now()) {
      localStorage.removeItem(KEY);
      return;
    }
    auth.token = saved.token;
    auth.exp = decoded.exp;
    auth.user = saved.user || decoded.user;
    auth.admin = Boolean(saved.admin);
    auth.allowed = saved.allowed !== false;
  } catch {
    /* ignore a broken session */
  }
}

function persist() {
  try {
    localStorage.setItem(
      KEY,
      JSON.stringify({ token: auth.token, user: auth.user, admin: auth.admin, allowed: auth.allowed })
    );
  } catch {
    /* private mode */
  }
}

const initial = (name) =>
  String(name || '')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase()
    .slice(0, 2) || 'ST';

function note(message, kind = 'info') {
  const el = document.querySelector('#gateNote');
  if (!el) return;
  el.textContent = message || '';
  el.dataset.kind = kind;
}

function paint() {
  const required = loginRequired();
  const locked = required && !signedIn();
  document.body.classList.toggle('is-locked', locked);
  const gate = document.querySelector('#gate');
  if (gate) {
    gate.hidden = !locked;
    gate.setAttribute('aria-hidden', String(!locked));
  }

  const avatar = document.querySelector('#userAvatar');
  if (avatar) {
    const name = displayName();
    avatar.textContent = name ? initial(name) : 'ST';
    avatar.classList.toggle('is-in', Boolean(auth.user));
    avatar.classList.toggle('is-admin', Boolean(auth.admin));
    avatar.title = auth.user
      ? `${auth.user.name || auth.user.email}${auth.admin ? ' · admin' : ''}`
      : 'Sign in with Google';
  }

  const stateEl = document.querySelector('#acctState');
  if (stateEl) {
    stateEl.textContent = auth.user
      ? `${auth.user.name || auth.user.email}${auth.admin ? ' · ADMIN' : ''}`
      : required
        ? 'Sign-in zaroori hai — Google account se continue karein.'
        : auth.cfg.requireLogin
          ? 'Google sign-in on hai, lekin Client ID set nahi hua.'
          : 'Google sign-in abhi off hai — app local mode mein chal raha hai.';
  }
  const mail = document.querySelector('#acctMail');
  if (mail) mail.textContent = auth.user?.email || '—';
  document.querySelector('#acctSignIn')?.classList.toggle('is-hidden', signedIn());
  document.querySelector('#acctSignOut')?.classList.toggle('is-hidden', !signedIn());

  const pill = document.querySelector('#acctPill');
  if (pill) pill.classList.toggle('is-in', Boolean(auth.user));

  auth.onChange?.();
}

async function loadGis() {
  if (window.google?.accounts?.id) return;
  await new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[src="${GIS_SRC}"]`);
    if (existing) {
      existing.addEventListener('load', resolve, { once: true });
      existing.addEventListener('error', () => reject(new Error('Google script blocked')), { once: true });
      return;
    }
    const script = document.createElement('script');
    script.src = GIS_SRC;
    script.async = true;
    script.defer = true;
    script.onload = resolve;
    script.onerror = () => reject(new Error('Google script blocked'));
    document.head.appendChild(script);
  });
}

async function mountButton() {
  const holder = document.querySelector('#googleBtn');
  if (!holder) return;
  if (!auth.cfg.googleClientId) {
    holder.innerHTML = '';
    note('Google Client ID set nahi hua. Admin console → Access mein Client ID daalein (ya Cloudflare par GOOGLE_CLIENT_ID variable set karein).', 'warn');
    return;
  }
  try {
    await loadGis();
    window.google.accounts.id.initialize({
      client_id: auth.cfg.googleClientId,
      callback: onCredential,
      auto_select: false,
      ux_mode: 'popup',
    });
    holder.innerHTML = '';
    window.google.accounts.id.renderButton(holder, {
      theme: 'filled_black',
      size: 'large',
      shape: 'pill',
      text: 'continue_with',
      logo_alignment: 'left',
      width: 300,
    });
  } catch (err) {
    note(`Google sign-in load nahi hua (${err.message}). Internet check karein ya support se rabta karein.`, 'error');
  }
}

async function onCredential(response) {
  const decoded = decode(response?.credential || '');
  if (!decoded) {
    note('Google response samajh nahi aya. Dobara koshish karein.', 'error');
    return;
  }
  auth.token = response.credential;
  auth.exp = decoded.exp;
  auth.user = decoded.user;
  auth.checked = false;
  persist();
  paint();
  const ok = await verify();
  if (ok) {
    note('');
    await mountButton();
  }
}

async function verify() {
  if (!auth.token) return false;
  try {
    const res = await fetch(`${auth.base}/api/whoami`, {
      headers: { 'x-google-token': auth.token },
      cache: 'no-store',
      signal: AbortSignal.timeout(8000),
    });
    if (res.status === 403) {
      const data = await res.json().catch(() => ({}));
      auth.allowed = false;
      note(data.error || 'Yeh Google account is app ke liye allowed nahi hai. Support se rabta karein.', 'error');
      auth.token = '';
      auth.user = null;
      try {
        localStorage.removeItem(KEY);
      } catch {
        /* ignore */
      }
      paint();
      return false;
    }
    if (res.ok) {
      const data = await res.json().catch(() => ({}));
      auth.allowed = data.allowed !== false;
      auth.admin = Boolean(data.admin);
      auth.checked = true;
      persist();
      paint();
      return auth.allowed;
    }
  } catch {
    /* worker unreachable: keep the local session, no false lock-out */
  }
  auth.checked = true;
  paint();
  return true;
}

export async function openGate() {
  const gate = document.querySelector('#gate');
  if (gate) {
    gate.hidden = false;
    gate.setAttribute('aria-hidden', 'false');
  }
  document.body.classList.add('is-locked');
  await mountButton();
}

export async function signIn() {
  await openGate();
  if (auth.cfg.googleClientId && window.google?.accounts?.id) {
    window.google.accounts.id.prompt?.((notification) => {
      if (notification?.isNotDisplayed?.() || notification?.isSkippedMoment?.()) {
        note('One Tap nahi khula — upar wala Google button dabayein.', 'warn');
      }
    });
  }
}

export function signOut() {
  auth.token = '';
  auth.user = null;
  auth.admin = false;
  auth.checked = false;
  try {
    localStorage.removeItem(KEY);
    window.google?.accounts?.id?.disableAutoSelect?.();
  } catch {
    /* ignore */
  }
  paint();
  if (loginRequired()) openGate();
  note('Signed out.', 'info');
}

export async function initAuth({ base = '', cfg, onChange } = {}) {
  auth.cfg = {
    requireLogin: Boolean(cfg?.requireLogin),
    googleClientId: String(cfg?.googleClientId || ''),
  };
  auth.base = base;
  auth.onChange = onChange || null;
  restore();
  paint();

  if (!loginRequired()) return;
  if (signedIn()) {
    const ok = await verify();
    if (!ok) await openGate();
  } else {
    await openGate();
  }

  clearInterval(clock);
  clock = setInterval(() => {
    if (loginRequired() && !signedIn()) {
      auth.token = '';
      auth.user = null;
      paint();
      openGate();
    }
  }, 45000);
}

export function accountEmail() {
  return auth.user?.email || '';
}
