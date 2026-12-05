/* NB-ANALYTICS START v1 — Neon Bread Arcade analytics (Google Analytics 4, gtag.js).
   Canonical copy: LogicNerds/neonbread/shared/nb-analytics.js. Every page inlines this block (tools/inject-nb-analytics.py)
   so each game stays one self-contained file.
   - Page views: automatic (each game has its own folder, so the Pages report shows visits per game).
   - Events: game_start, game_end, daily_challenge, party_room, sign_up. Games call NBA.start / NBA.end / NBA.quit.
   - Consent: analytics cookies are off by default in the EU/EEA, UK and Switzerland (Google applies the region from the
     visitor's IP). A small banner asks there; it only shows on the arcade, Bored Games and privacy pages (never inside a
     game) and only when the device's time zone is in Europe. Ad features are off everywhere.
   - Dev devices: open any page with ?nbdev=1 once and that device's hits are tagged internal (?nbdev=0 undoes it). */
(function () {
  'use strict';
  if (window.NBA) return;
  const ID = 'G-YEK2C0XFD1';
  const CONSENT_KEY = 'nb_consent', DEV_KEY = 'nb_dev';
  // EU/EEA + UK + Switzerland (ISO 3166-1 codes) — where analytics cookies need a yes first
  const REGIONS = ['AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR', 'DE', 'GR', 'HU', 'IE', 'IT', 'LV', 'LT', 'LU', 'MT', 'NL', 'PL', 'PT', 'RO', 'SK', 'SI', 'ES', 'SE', 'IS', 'LI', 'NO', 'GB', 'CH'];
  const lsGet = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const lsSet = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { } };

  // ---- dev device flag (?nbdev=1 / ?nbdev=0), removed from the address bar right away
  let devMsg = null;
  try {
    const u = new URL(location.href), v = u.searchParams.get('nbdev');
    if (v != null) {
      lsSet(DEV_KEY, v === '0' ? null : '1');
      devMsg = v === '0' ? 'ANALYTICS: THIS DEVICE COUNTS AGAIN' : 'ANALYTICS: THIS DEVICE IS NOW A DEV DEVICE (NOT COUNTED)';
      u.searchParams.delete('nbdev'); history.replaceState(history.state, '', u.toString());
    }
  } catch (e) { }
  const dev = lsGet(DEV_KEY) === '1';

  // ---- gtag
  window.dataLayer = window.dataLayer || [];
  function gtag() { window.dataLayer.push(arguments); }
  window.gtag = window.gtag || gtag;
  gtag('consent', 'default', { ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied', analytics_storage: 'granted' });
  gtag('consent', 'default', { ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied', analytics_storage: 'denied', region: REGIONS, wait_for_update: 500 });
  const saved = lsGet(CONSENT_KEY);
  if (saved === 'granted' || saved === 'denied') gtag('consent', 'update', { analytics_storage: saved });
  gtag('js', new Date());
  // traffic_type has to be 'set' (it applies to every hit, page_view included); inside config it never reaches the hits
  // The automatic page_view from config skips it too (checked live Dec 5 2026), so dev devices send their page_view by hand.
  if (dev) gtag('set', { traffic_type: 'internal' });
  gtag('config', ID, { allow_google_signals: false, allow_ad_personalization_signals: false, send_page_view: !dev });
  if (dev) gtag('event', 'page_view', { traffic_type: 'internal' });
  try {
    const s = document.createElement('script'); s.async = true; s.src = 'https://www.googletagmanager.com/gtag/js?id=' + ID;
    (document.head || document.documentElement).appendChild(s);
  } catch (e) { }

  function event(name, params) { try { gtag('event', name, Object.assign({}, params || {})); } catch (e) { } }

  // ---- runs: one at a time per page. Starting a new one while another is open ends the old one as 'quit'.
  let run = null;
  const secs = () => run ? Math.max(0, Math.round((Date.now() - run.t) / 1000)) : 0;
  const NBA = {
    id: ID, dev, event,
    // mode: 'solo' | 'party' (same screen) | 'online' | 'cpu'. extra: optional params ({ continued: true } ...)
    start(game, mode, extra) {
      if (run) NBA.end('quit');
      run = { game, mode: mode || 'solo', t: Date.now() };
      event('game_start', Object.assign({ game, mode: run.mode }, extra || {}));
    },
    // result: 'win' | 'lose' | 'complete' | 'quit'. Does nothing when no run is open, so calling it twice is safe.
    end(result, score, extra) {
      if (!run) return;
      const p = Object.assign({ game: run.game, mode: run.mode, result: result || 'complete', duration_sec: secs() }, extra || {});
      if (score != null && isFinite(score)) p.score = Math.max(0, Math.floor(score));
      run = null;
      event('game_end', p);
    },
    quit() { NBA.end('quit'); },
    // party results. ranked: players best first ({ id, score }). meId: this phone's player in an online room
    // (online: win/lose and this player's score); without it (same-screen party): 'complete' and the top score.
    endParty(ranked, meId) {
      if (!run || !ranked || !ranked.length) return;
      const extra = { players: ranked.length };
      if (meId) { const mine = ranked.find(p => p.id === meId); NBA.end(ranked[0].id === meId ? 'win' : 'lose', mine ? mine.score : null, extra); }
      else NBA.end('complete', ranked[0].score, extra);
    },
    active: () => !!run,
    consent: () => lsGet(CONSENT_KEY),
    showBanner: () => banner(true),
  };
  window.NBA = NBA;
  // leaving the page (exit to arcade, closing the tab, back button) mid-run counts as quitting
  window.addEventListener('pagehide', () => { if (run) { NBA.end('quit'); } });

  // ---- consent banner (EU/EEA/UK/CH time zones, non-game pages only)
  const NON_EU = /^Europe\/(Moscow|Minsk|Kiev|Kyiv|Simferopol|Istanbul|Chisinau|Tiraspol|Kaliningrad|Samara|Volgograd|Saratov|Ulyanovsk|Astrakhan|Kirov|Belgrade|Sarajevo|Skopje|Podgorica|Tirane)$/;
  function euZone() {
    let tz = ''; try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (e) { }
    return (/^Europe\//.test(tz) && !NON_EU.test(tz)) || /^Atlantic\/(Canary|Madeira|Azores|Reykjavik)$/.test(tz) || /^Arctic\/Longyearbyen$/.test(tz);
  }
  const bannerPage = () => !!document.querySelector('meta[name="nb-consent-page"]');
  NBA.needsBanner = euZone;
  const CSS = '#nbca{position:fixed;left:50%;bottom:max(12px,env(safe-area-inset-bottom));transform:translateX(-50%);z-index:2147483000;width:min(680px,calc(100% - 20px));box-sizing:border-box;' +
    'display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:10px 14px;padding:12px 14px;background:#0b0620;border:3px solid #00e5ff;box-shadow:0 0 18px rgba(0,229,255,.5);' +
    'font-family:"Press Start 2P",monospace;color:#e9e4ff;font-size:9px;line-height:1.7;text-align:center}' +
    '#nbca p{margin:0;flex:1 1 300px}#nbca a{color:#00e5ff}#nbca button{font-family:inherit;font-size:9px;padding:9px 12px;cursor:pointer;background:#00e5ff;color:#06010d;border:0}' +
    '#nbca button.alt{background:transparent;color:#a99be0;border:2px solid #3a2f78}#nbca button:focus-visible{outline:2px solid #ff2bd6;outline-offset:2px}';
  function banner(force) {
    if (!force && (!bannerPage() || !euZone() || lsGet(CONSENT_KEY))) return;
    if (document.getElementById('nbca')) return;
    const go = () => {
      if (!document.getElementById('nbcaS')) { const st = document.createElement('style'); st.id = 'nbcaS'; st.textContent = CSS; document.head.appendChild(st); }
      const d = document.createElement('div'); d.id = 'nbca'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-label', 'Cookies');
      d.innerHTML = '<p>WE USE GOOGLE ANALYTICS COOKIES TO COUNT VISITS AND SEE WHICH GAMES GET PLAYED. NO ADS. <a href="/privacy/">PRIVACY</a></p>' +
        '<button type="button" data-v="granted">OK</button><button type="button" class="alt" data-v="denied">NO THANKS</button>';
      d.addEventListener('click', e => {
        const v = e.target && e.target.getAttribute && e.target.getAttribute('data-v'); if (!v) return;
        e.stopPropagation(); lsSet(CONSENT_KEY, v); gtag('consent', 'update', { analytics_storage: v }); d.remove();
      });
      // keys pressed on the banner's buttons must not drive the page behind it
      d.addEventListener('keydown', e => e.stopPropagation());
      document.body.appendChild(d);
    };
    if (document.body) go(); else document.addEventListener('DOMContentLoaded', go);
  }
  // footer/privacy links: anything with data-nb-cookies opens the banner; marked .nb-eu-only shows only in EU time zones
  function wireLinks() {
    document.querySelectorAll('[data-nb-cookies]').forEach(el => {
      if (el.classList.contains('nb-eu-only') && euZone()) el.style.display = '';
      if (el._nbca) return; el._nbca = 1;
      el.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); const o = document.getElementById('nbca'); if (o) o.remove(); banner(true); });
    });
  }
  function toast(msg) {
    const go = () => {
      const t = document.createElement('div');
      t.textContent = msg;
      t.style.cssText = 'position:fixed;left:50%;top:14px;transform:translateX(-50%);z-index:2147483001;padding:10px 14px;background:#0b0620;border:3px solid #39ff6a;color:#39ff6a;font:9px/1.6 "Press Start 2P",monospace;text-align:center;max-width:calc(100% - 20px)';
      document.body.appendChild(t); setTimeout(() => t.remove(), 4000);
    };
    if (document.body) go(); else document.addEventListener('DOMContentLoaded', go);
  }
  const boot = () => { banner(false); wireLinks(); if (devMsg) toast(devMsg); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
/* NB-ANALYTICS END */
