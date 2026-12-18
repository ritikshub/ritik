/* ritik.wtf — the booking calendar on /chat/.
   Cal.com's embed is loaded here and only here. Until data-cal on #cal
   is a real Cal.com path, nothing is loaded and the plain links show.

   The calendar is Cal.com's iframe, so the site's stylesheet cannot reach
   inside it. Cal.com lets the host pass colour variables instead; these
   are the site's tokens (assets/site.css) written out as hex, one set per
   lamp. Keep them in step with the tokens if those change. */
(function () {
  var el = document.getElementById('cal');
  if (!el) return;
  var link = el.getAttribute('data-cal') || '';
  if (!link || link.indexOf('USERNAME') === 0) { el.setAttribute('data-live', '0'); return; }

  var PAINT = {
    light: {
      'cal-brand': '#b15026', 'cal-brand-emphasis': '#964420', 'cal-brand-text': '#f9f0de',
      'cal-brand-subtle': '#f7d1bb',
      'cal-text': '#4f4238', 'cal-text-emphasis': '#261d15', 'cal-text-muted': '#6f6459',
      'cal-text-subtle': '#8f857a', 'cal-text-inverted': '#f9f0de',
      'cal-border': '#daccb6', 'cal-border-emphasis': '#c9b99f', 'cal-border-subtle': '#e6dac4',
      'cal-border-muted': '#e6dac4',
      'cal-bg': '#f2e7d1', 'cal-bg-subtle': '#efe2ca', 'cal-bg-muted': '#eadcc4',
      'cal-bg-emphasis': '#e2d2b8', 'cal-bg-inverted': '#261d15'
    },
    dark: {
      'cal-brand': '#e6804d', 'cal-brand-emphasis': '#f0956a', 'cal-brand-text': '#0b0e21',
      'cal-brand-subtle': '#4d2817',
      'cal-text': '#d0c8bb', 'cal-text-emphasis': '#f5f1e7', 'cal-text-muted': '#a99f92',
      'cal-text-subtle': '#887e71', 'cal-text-inverted': '#0b0e21',
      'cal-border': '#2b3147', 'cal-border-emphasis': '#3b4260', 'cal-border-subtle': '#222740',
      'cal-border-muted': '#222740',
      'cal-bg': '#12162b', 'cal-bg-subtle': '#161a30', 'cal-bg-muted': '#1b2036',
      'cal-bg-emphasis': '#262c45', 'cal-bg-inverted': '#f5f1e7'
    }
  };

  (function (C, A, L) {
    var p = function (a, ar) { a.q.push(ar); };
    var d = C.document;
    C.Cal = C.Cal || function () {
      var cal = C.Cal, ar = arguments;
      if (!cal.loaded) { cal.ns = {}; cal.q = cal.q || []; d.head.appendChild(d.createElement('script')).src = A; cal.loaded = true; }
      if (ar[0] === L) { var api = function () { p(api, arguments); }; api.q = api.q || []; p(cal, ar); return; }
      p(cal, ar);
    };
  })(window, 'https://app.cal.com/embed/embed.js', 'init');

  function paint() {
    var light = document.documentElement.dataset.time === 'din';
    window.Cal('ui', {
      theme: light ? 'light' : 'dark',
      hideEventTypeDetails: true,
      hideBranding: true,
      layout: 'month_view',
      cssVarsPerTheme: PAINT
    });
  }

  /* the frame shows only while there is something to show: "wait" holds
     the space with the lotus inking in, "1" once Cal.com says the calendar
     has drawn. if it never says so (blocked, offline, down), the frame goes
     and the note under it, with the email, is what is left. a late answer
     still brings the calendar back. */
  el.setAttribute('data-live', 'wait');
  function live() { clearTimeout(gone); el.setAttribute('data-live', '1'); }
  var gone = setTimeout(function () { el.setAttribute('data-live', '0'); }, 15000);

  window.Cal('init', { origin: 'https://app.cal.com' });
  window.Cal('inline', { elementOrSelector: '#cal', calLink: link, layout: 'month_view' });
  paint();
  window.Cal('on', { action: 'linkReady', callback: live });
  window.Cal('on', { action: 'linkFailed', callback: function () { clearTimeout(gone); el.setAttribute('data-live', '0'); } });

  /* the lamp can be flipped while the calendar is open */
  new MutationObserver(paint).observe(document.documentElement, { attributes: true, attributeFilter: ['data-time'] });
})();
