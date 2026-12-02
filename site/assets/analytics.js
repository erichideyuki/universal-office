// Page views of the published site, with GoatCounter (https://www.goatcounter.com): no cookies, no personal data,
// no consent banner — the count, the page, the referrer, the country and the browser/system. Dashboard:
// https://universaloffice.goatcounter.com. Every page loads this file next to theme.js (the generated documentation
// pages through tools/site/gen-docs.mjs).
//
// Only on universaloffice.org itself: a local copy, a preview, the headless screenshots and the tests never load the
// counter (and never reach goatcounter.com).
(function () {
  var host = location.hostname;
  if (host !== 'universaloffice.org' && host !== 'www.universaloffice.org') return;
  var s = document.createElement('script');
  s.async = true;
  s.src = 'https://gc.zgo.at/count.js';
  s.setAttribute('data-goatcounter', 'https://universaloffice.goatcounter.com/count');
  document.head.appendChild(s);
})();
