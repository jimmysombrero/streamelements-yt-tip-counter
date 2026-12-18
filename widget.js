/* StreamElements custom widget JS tab
 *
 */

// --- configuration (populated from the widget's Settings panel) --------------
const cfg = {
  labelText: 'YouTube Tips:',
  resetCommand: '!tipsreset',
  addCommand: '!tipsadd',
  removeCommand: '!tipsremove',
  resetAfterHours: 0,
  hideWhenZero: false,
  storeKey: 'ytSuperChatTotal',
  debug: false,
};

// --- persisted state --------------------------------------------------------
// Individual events are kept (not just a running sum) so that two copies of the
// widget say the SE editor preview and OBS converge instead of double
// counting: merging is a union by message id.
const MAX_EVENTS = 150;

let state = {
  version: 1,
  startedAt: 0,
  lastEventAt: 0,
  /** Cents from events already pruned out of the list below. */
  carriedCents: 0,
  events: [],
  pruneIds: []
};

let rates = null;
let ratesFetchedAt = 0;
let persistTimer = null;

// Last-resort rates (units per 1 USD) if the rate feed cannot be reached.
const FALLBACK_RATES = {
  usd: 1, eur: 0.92, gbp: 0.77, sek: 10.5, nok: 10.8, dkk: 6.85, jpy: 150,
  cad: 1.38, aud: 1.53, nzd: 1.66, chf: 0.82, pln: 3.95, czk: 22.5, huf: 360,
  ron: 4.57, bgn: 1.8, try: 38, uah: 41, rub: 95, inr: 85, php: 58, idr: 16000,
  myr: 4.4, sgd: 1.34, thb: 34, twd: 32, krw: 1380, hkd: 7.8, vnd: 25000,
  brl: 5.5, mxn: 18.5, ars: 1150, clp: 950, cop: 4100, pen: 3.75, uyu: 42,
  zar: 18.3, ngn: 1550, kes: 129, egp: 48, ils: 3.65, sar: 3.75, aed: 3.67,
  qar: 3.64, pkr: 278, lkr: 300, isk: 138, crc: 510, gtq: 7.7, bob: 6.91,
};

const log = (...args) => {
  if (cfg.debug) console.log('[yt-tips]', ...args);
};

// --- parsing ----------------------------------------------------------------

/**
 * Reads a number written in either convention: "1,234.56" or "1.234,56".
 * Whichever separator comes last is the decimal point.
 */
function parseAmount(raw) {
  let s = String(raw).replace(/\s/g, '');
  const comma = s.lastIndexOf(',');
  const dot = s.lastIndexOf('.');

  if (comma > -1 && dot > -1) {
    s = comma > dot ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  } else if (comma > -1) {
    // Two or fewer trailing digits means it is a decimal comma, not a group separator.
    s = s.length - comma - 1 <= 2 ? s.replace(',', '.') : s.replace(/,/g, '');
  }

  const value = Number(s);
  return Number.isFinite(value) && value > 0 ? value : null;
}

// --- currency ---------------------------------------------------------------

async function loadRates() {
  const urls = [
    'https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/usd.json',
    'https://latest.currency-api.pages.dev/v1/currencies/usd.json',
  ];
  for (const url of urls) {
    try {
      const res = await fetch(url);
      if (!res.ok) continue;
      const body = await res.json();
      if (body && body.usd && Object.keys(body.usd).length > 20) {
        rates = body.usd;
        ratesFetchedAt = Date.now();
        log('exchange rates loaded:', Object.keys(rates).length, 'currencies');
        return;
      }
    } catch (err) {
      log('rate fetch failed', url, err);
    }
  }
  console.warn('[yt-tips] could not fetch exchange rates using built-in approximate rates');
}

function toUsdCents(amount, currency) {
  const code = String(currency).toLowerCase();
  if (code === 'usd') return Math.round((amount + Number.EPSILON) * 100);

  const rate = (rates && rates[code]) || FALLBACK_RATES[code];
  if (!rate || rate <= 0) {
    console.warn(`[yt-tips] unknown currency "${currency}" counted as $0.00`);
    return 0;
  }
  return Math.round((amount / rate + Number.EPSILON) * 100);
}

// --- totals -----------------------------------------------------------------

function totalCents() {
  return state.events.reduce((sum, e) => sum + (e.cents || 0), state.carriedCents || 0);
}

function formatUsd(cents) {
  const sign = cents < 0 ? '-' : '';
  const abs = Math.abs(cents);
  const whole = Math.floor(abs / 100).toLocaleString('en-US');
  return `${sign}$${whole}.${String(abs % 100).padStart(2, '0')}`;
}

let lastRendered = null;

function render() {
  const line = document.getElementById('line');
  const totalEl = document.getElementById('total');
  const labelEl = document.getElementById('label');
  if (!line || !totalEl) return;

  labelEl.textContent = cfg.labelText;
  const next = formatUsd(totalCents());

  if (lastRendered !== null && next !== lastRendered) {
    line.classList.add('bump');
    setTimeout(() => line.classList.remove('bump'), 700);
  }
  lastRendered = next;
  totalEl.textContent = next;

  line.classList.toggle('hide-when-zero', cfg.hideWhenZero && totalCents() === 0);
}

// --- persistence ------------------------------------------------------------

function persist() {
  clearTimeout(persistTimer);
  // Debounced: a burst of Super Chats results in one write, not five.
  persistTimer = setTimeout(() => {
    if (typeof SE_API === 'undefined' || !SE_API.store) return;

    try {
      Promise.resolve(SE_API.store.set(cfg.storeKey, state)).catch((error) => console.warn('[yt-tips] could not persist total', error));
    } catch (error) {
      console.warn('[yt-tips] store.set threw', error);
    }

  }, 800);
}

function prune() {
  if (!Array.isArray(state.pruneIds)) state.pruneIds = [];

  while (state.events.length > MAX_EVENTS) {
    const dropped = state.events.shift();
    state.carriedCents += dropped.cents || 0;
    state.pruneIds.push(dropped.id);
  }

  if (state.pruneIds.length > 500) {
    state.pruneIds = state.pruneIds.slice(-500);
  }
}

/** Union by message id, so concurrent widget instances converge. */
function mergeState(incoming) {
  if (!incoming || !Array.isArray(incoming.events)) return false;

  if (incoming.version > state.version) {
    const cutoff = incoming.startedAt || 0;
    const kept = (state.events || []).filter((e) => e && (e.at || 0) > cutoff);

    state = {...incoming, events: kept};

    if(kept.length) {
      state.lastEventAt = kept.reduce((max, e) => Math.max(max, e.at || 0), state.lastEventAt || 0);
      log('kept ${kept.length} local event(s) that arrived after the peer reset');
    }

    prune();
    return true;
  }

  if (incoming.version < state.version) return false;

  const known = new Set(state.events.map((e) => e.id));

  for (const id of state.pruneIds || []) {
    known.add(id);
  }

  const added = (incoming.events || []).filter((e) => e && !known.has(e.id));
  const carriedGrew = (incoming.carriedCents || 0) > (state.carriedCents || 0);

  if (!added.length && !carriedGrew) return false;

  const theirPruned = new Set(incoming.pruneIds || []);

  state.carriedCents = Math.max(state.carriedCents || 0, incoming.carriedCents || 0);
  state.events = state.events
    .filter((e) => !(carriedGrew && theirPruned.has(e.id)))
    .concat(added)
    .sort((a, b) => (a.at || 0) - (b.at || 0));

  const candidates = [state.startedAt, incoming.startedAt]
    .filter((t) => Number.isFinite(t) && t > 0);

  state.startedAt = candidates.length ? Math.min(...candidates) : Date.now();

  state.lastEventAt = Math.max(state.lastEventAt || 0, incoming.lastEventAt || 0);
  prune();
  return true;
}

function resetTally(reason) {
  state = {
    version: (state.version || 0) + 1,
    startedAt: Date.now(),
    lastEventAt: 0,
    carriedCents: 0,
    events: [],
    pruneIds: []
  };
  lastRendered = null;
  log('tally reset:', reason);
  persist();
  render();
}

async function restore() {
  if (typeof SE_API === 'undefined' || !SE_API.store) {
    render();
    return;
  }

  // Capture the version before the async read so we can tell whether anything
  // mutated our state (e.g. a !tipsreset, or a kvstore merge) while the read
  // was in flight. If it did, we prefer the live state over the read snapshot.
  const versionAtEntry = state.version;

  try {
    const stored = await SE_API.store.get(cfg.storeKey);
    const valid = !!(stored && stored.version >= 1 && Array.isArray(stored.events));

    // Local state changed during the read — keep it, discard the stale snapshot.
    if (state.version !== versionAtEntry) {
      prune();
      render();
      return;
    }

    // Events that arrived in memory while the read was in flight. Computed once,
    // before any branch, so no path can lose them.
    const storedIds = valid ? new Set(stored.events.filter(Boolean).map((e) => e.id)) : new Set();
    const pruned = valid ? new Set(stored.pruneIds || []) : new Set();
    const live = (state.events || []).filter(
      (e) => e && !storedIds.has(e.id) && !pruned.has(e.id)
    );

    const idleMs = valid ? Date.now() - (stored.lastEventAt || stored.startedAt || 0) : 0;
    const staleMs = cfg.resetAfterHours * 3600 * 1000;
    const stale = valid && cfg.resetAfterHours > 0 && idleMs > staleMs;

    if (stale) {
      // New stream: drop the old total, but keep whatever arrived during this
      // stream. Bump the version off the STORED version so this reset wins any
      // later mergeState against a converged peer.
      log(`stored total is ${Math.round(idleMs / 3600000)}h old starting a new stream total`);
      state = {
        version: (stored.version || 0) + 1,
        startedAt: Date.now(),
        lastEventAt: live.reduce((max, e) => Math.max(max, e.at || 0), 0),
        carriedCents: 0,
        events: live,
        pruneIds: []
      };
    } else if (valid) {
      state = stored;
      if (live.length) {
        // live is already deduped against stored events + pruneIds, so a plain
        // concat is safe; re-sort so the list stays time-ordered.
        state.events = state.events.concat(live)
          .sort((a, b) => (a.at || 0) - (b.at || 0));
        state.lastEventAt = live.reduce(
          (max, e) => Math.max(max, e.at || 0),
          state.lastEventAt || 0
        );
        log(`folded ${live.length} event(s) that arrived during restore`);
      }
    } else {
      // No usable stored record: start fresh, keep any in-flight events.
      state.startedAt = Date.now();
      if (live.length) {
        state.events = live;
        state.lastEventAt = live.reduce((max, e) => Math.max(max, e.at || 0), 0);
      }
    }

    prune();
    log('resumed total', formatUsd(totalCents()), `(${state.events.length} events)`);
    // Only skip the write on the no-op resume path (valid record, nothing new).
    if (stale || live.length || !valid) persist();
  } catch (err) {
    log('store.get failed', err);
    state.startedAt = Date.now();
  }
  render();
}

// --- chat handling ----------------------------------------------------------

/** Broadcaster and moderators only. Everyone else is ignored. */
function isPrivileged(data) {
  const isModerator = data.authorDetails.isChatModerator;
  const isOwner = data.authorDetails.isChatOwner;
  // Explicit moderator flag from Twitch.
  if (isModerator === true || isOwner === true) {
    return true;
  } else {
    return false;
  }
}

/**
 * Manual correction from chat, for when the relay misses a Super Chat or posts
 * a wrong amount: "!tipsadd 7.77", "!tipsadd 50 SEK", "!tipsremove 5".
 * Recorded as an ordinary event so it persists, de-duplicates and merges like
 * the rest.
 */
function adjustTotal(sign, args, msgId, nick) {
  const known = new Set(state.events.map((e) => e.id));
  for (const id of state.pruneIds || []) known.add(id);
  if (known.has(msgId)) return;

  const amount = parseAmount(args[0] || '');
  if (!amount) {
    log(`could not read an amount from "${args.join(' ')}" try e.g. !tipsadd 7.77`);
    return;
  }

  const currency = String(args[1] || 'USD').toUpperCase();
  let cents = toUsdCents(amount, currency) * sign;

  // Never let a correction push the visible total below zero.
  if (cents < 0) cents = -Math.min(Math.abs(cents), totalCents());
  if (cents === 0) {
    log('adjustment came to $0.00, nothing to do');
    return;
  }

  state.events.push({ id: msgId, at: Date.now(), amount: amount, currency: currency, manual: true, by: nick, cents: cents });
  state.lastEventAt = Date.now();
  if (!state.startedAt) state.startedAt = Date.now();
  prune();

  log(`${nick} adjusted the total by ${formatUsd(cents)}; total ${formatUsd(totalCents())}`);
  persist();
  render();
}

function handleSuperStickerMessage(event) {
  const snippet = event.data.snippet || {};
  const superStickerDetails = snippet.superStickerDetails;
  if (!superStickerDetails) {
    log('super sticker without details, ignoring', event);
    return;
  }

  const currency = superStickerDetails.currency;
  const msgId = event.data.msgId;
  const amount = Number(superStickerDetails.amountMicros) / 1000000;
  const user = event.data.displayName || (event.data.authorDetails && event.data.authorDetails.displayName) || 'unknown';

  if (!Number.isFinite(amount) || amount <= 0) {
    log('super sticker with invalid amount, ignoring', superStickerDetails);
    return;
  }

  const ytTip = {
    msgId: msgId,
    user: user,
    amount: amount,
    currency: currency,
    at: Date.now()
  }

  log('super sticker info: event', event);
  log('super sticker object', ytTip);

  handleTipData(ytTip);
}

function handleTipMessage(event) {
  const eventData = event.data;
  const user = eventData.username;
  const donationAmount = eventData.amount;
  const currency = eventData.currency;
  const msgId = event.activityId;

  const ytTip = {
    msgId: msgId,
    user: user,
    amount: donationAmount,
    currency: currency,
    at: Date.now()
  }

  handleTipData(ytTip);
}

function handleTipData(ytTip) {
  const amount = Number(ytTip.amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    log('tip with invalid amount', ytTip);
    return;
  }

  if (state.events.some((e) => e.id === ytTip.msgId)) {
    log('duplicate message id, ignoring');
    return;
  }

  const cents = toUsdCents(amount, ytTip.currency);

  state.events.push({
    id: ytTip.msgId,
    at: Date.now(),
    amount: ytTip.amount,
    currency: ytTip.currency,
    cents: cents,
    manual: false,
    by: ytTip.user
  });

  state.lastEventAt = Date.now();
  if (!state.startedAt) state.startedAt = Date.now();
  prune();

  log(`counted ${ytTip.amount} ${ytTip.currency} -> ${formatUsd(cents)}; total ${formatUsd(totalCents())}`);
  persist();
  render();
}

function handleJewels(event) {
  const msgId = event.activityId;
  const user = event.data.username;

  const amount = Number(event.data.amount);

  if (!Number.isFinite(amount) || amount <= 0) {
    log('Jewel event with invalid amount', event.data);
    return;
  }

  const donationAmount = amount / 100;
  const currency = "USD";

  const ytTip = {
    msgId: msgId,
    user: user,
    amount: donationAmount,
    currency: currency,
    at: Date.now()
  };

  handleTipData(ytTip);
}

function handleMessage(event) {
  const data = event.data;
  const msgId = data.id;
  const user = data.displayName;
  const text = data.text;

  if (state.events.some((e) => e.id === msgId)) {
    log('duplicate message id, ignoring');
    return;
  }

  // Compare on the first word so "!tipsremove 5" can never be mistaken for
  // "!tipsreset", and so trailing text is ignored.
  const words = String(text || '').split(/\s+/);
  const command = String(words[0] || '').toLowerCase();
  const args = words.slice(1);
  const is = (setting) => setting && command === setting.toLowerCase();

  if (is(cfg.resetCommand) || is(cfg.addCommand) || is(cfg.removeCommand)) {
    if (!isPrivileged(data)) {
      log('ignoring command from non-moderator', user);
      return;
    }
    if (is(cfg.resetCommand)) resetTally(`chat command from ${user}`);
    else adjustTotal(is(cfg.addCommand) ? 1 : -1, args, msgId, user);
    return;
  }

  return;
}

// --- settings ---------------------------------------------------------------
function applyFields(f) {
  const pick = (key, fallback) => (f[key] === undefined || f[key] === '' ? fallback : f[key]);

  cfg.labelText = String(pick('labelText', cfg.labelText));
  cfg.resetCommand = String(pick('resetCommand', cfg.resetCommand)).trim();
  cfg.addCommand = String(pick('addCommand', cfg.addCommand)).trim();
  cfg.removeCommand = String(pick('removeCommand', cfg.removeCommand)).trim();
  cfg.resetAfterHours = Number(pick('resetAfterHours', cfg.resetAfterHours)) || 0;
  cfg.hideWhenZero = pick('hideWhenZero', 'no') === 'yes';
  cfg.storeKey = String(pick('storeKey', cfg.storeKey)).trim() || 'ytSuperChatTotal';
  cfg.debug = pick('debug', 'no') === 'yes';
}

// --- StreamElements lifecycle ----------------------------------------------

window.addEventListener('onWidgetLoad', (obj) => {
  const detail = (obj && obj.detail) || {};
  applyFields(detail.fieldData || {});
  loadRates();
  restore();

  // Rates are published daily; refresh occasionally for very long streams.
  setInterval(() => {
    if (Date.now() - ratesFetchedAt > 12 * 3600 * 1000) loadRates();
  }, 30 * 60 * 1000);
});

window.addEventListener('onEventReceived', (obj) => {
  const detail = (obj && obj.detail) || {};
  if (!detail.event) return;
  const event = detail.event;

  // StreamElements suffixes some listeners ("tip-latest", "follower-latest"),
  // so compare on the part before the dash the way SE's own widgets do.

  const listener = String(detail.listener);

  if (listener === 'event' && event.type === 'superchat') {
    handleTipMessage(event);
    return;
  } else if (listener === 'event' && event.type === 'jewels') {
    handleJewels(event);
  } else if (listener === 'message' && event.data.snippet && event.data.snippet.type === 'superStickerEvent') {
    handleSuperStickerMessage(event);
    return;
  } else if (listener === 'message') {
    handleMessage(event);
    return;
  }

  // Another copy of this widget updated the shared store.
  if (listener === 'kvstore:update') {
    const payload = (event && event.data) || detail.event || {};
    if (payload.key !== cfg.storeKey) return;
    if (mergeState(payload.value)) render();
  }
});
