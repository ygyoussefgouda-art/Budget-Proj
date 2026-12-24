// Runs before the app renders so the page never flashes the wrong theme or text direction.
(function () {
  var pref = 'system';
  var lang = null;
  try {
    pref = localStorage.getItem('sb-theme') || 'system'; // default: follow the phone
    lang = localStorage.getItem('bm-lang'); // 'en' | 'ar' | null (= follow the device)
  } catch (e) {}
  if (lang !== 'ar' && lang !== 'en') {
    // Default: the device's language (Arabic phones get Arabic, everything else English).
    lang = 'en';
    var list = navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || ''];
    for (var i = 0; i < list.length; i++) {
      var base = String(list[i] || '').toLowerCase().split('-')[0];
      if (base === 'ar' || base === 'en') { lang = base; break; }
    }
  }
  var light = pref === 'light' || (pref === 'system' && window.matchMedia && matchMedia('(prefers-color-scheme: light)').matches);
  var root = document.documentElement;
  root.setAttribute('data-theme', light ? 'light' : 'dark');
  // The theme too (theme.ts keeps this copy), so the loading screen opens in its colours. Removed themes map to their replacement.
  try {
    var look = localStorage.getItem('sb-look');
    if (look === 'midnight-ink' || look === 'espresso' || look === 'denim') look = 'silver'; // 6.0.0; the other old ones open in Racing Green
    if (look === 'crimson' || look === 'sea-glass' || look === 'silver') root.setAttribute('data-look', look);
  } catch (e) {}
  root.setAttribute('lang', lang);
  root.setAttribute('dir', lang === 'ar' ? 'rtl' : 'ltr');
})();
