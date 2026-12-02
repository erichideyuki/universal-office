// Downloads of the desktop app (Beta) — the ONE place with its links.
//
// Universal Write, Universal Sheet and Universal Slides ship together in ONE
// desktop app, Universal Office (Beta), so there is one set of installers.
// Two ways to show them, both filled in by this file (loaded with `defer`):
//
//   <div data-download-panel>…</div>   the landing's panel (index.html #download):
//       [data-dl-version]   gets the version
//       [data-dl-primary]   <a> → the installer of the visitor's OS (Windows by
//                           default); hidden on a phone/tablet, where "Try it
//                           live" becomes the main action (class `mobile`)
//       [data-dl-platforms] gets one column per platform/store, every file
//       [data-dl-all]       <a> → the release page (all files)
//       .live-pick          the "Try it live" button and its editor menu
//   <div class="downloads" data-downloads="write|sheet|slides"></div>
//       compact badges (the documentation pages), naming the editor.
//
// VERSION is set by the site build to the release going out with it
// (tools/site/build-dist.mjs --release, tools/lib/release-links.mjs): keep the
// VERSION line below as it is. A `null` url means "not published there yet" and is
// shown as "soon", not as a link.
(function () {
  // pre-release (Beta): /releases/latest does not reach it, so every link names the tag
  var BASE = 'https://github.com/erichideyuki/universal-office/releases/';
  var VERSION = '0.9.4';
  var TAG = 'v' + VERSION;
  var SUITE = 'Universal Office (Beta)';
  var RELEASE_PAGE = BASE + 'tag/' + TAG;

  var APPS = {
    write: 'Universal Write (Beta)',
    sheet: 'Universal Sheet (Beta)',
    slides: 'Universal Slides (Beta)',
  };

  function file(suffix) { return BASE + 'download/' + TAG + '/Universal-Office-' + VERSION + '-beta' + suffix; }

  // the files of release-desktop.yml (desktop/package.json artifactName)
  var PLATFORMS = [
    { name: 'Windows', groups: [[{ label: 'Installer (.exe)', url: file('-Setup.exe') }]] },
    { name: 'macOS', groups: [
      [{ label: 'Apple Silicon (.dmg)', url: file('-arm64.dmg') }],
      [{ label: 'Intel (.dmg)', url: file('-x64.dmg') }],
    ] },
    { name: 'Linux', groups: [
      [{ label: 'x64:', text: true }, { label: 'AppImage', url: file('-x86_64.AppImage') }, { label: '.deb', url: file('-amd64.deb') },
        { label: '.rpm', url: file('-x86_64.rpm') }, { label: '.tar.gz', url: file('-x64.tar.gz') }],
      [{ label: 'arm64:', text: true }, { label: 'AppImage', url: file('-arm64.AppImage') }, { label: '.deb', url: file('-arm64.deb') },
        { label: '.rpm', url: file('-aarch64.rpm') }, { label: '.tar.gz', url: file('-arm64.tar.gz') }],
    ] },
    { name: 'Stores', groups: [[{ label: 'Snap Store', url: null }], [{ label: 'Flathub', url: null }]] },
  ];

  var UA = navigator.userAgent;
  var MOBILE = /Android|iPhone|iPad|iPod/.test(UA) || (/Macintosh/.test(UA) && navigator.maxTouchPoints > 1);

  // the primary button: the visitor's OS (the platform list always shows every file)
  function primary() {
    var ua = UA;
    // every Mac browser says "Intel Mac OS X": the button is Apple Silicon, Intel is in the list
    if (/Mac/.test(ua)) return { text: 'Download for macOS', small: 'Apple Silicon', url: file('-arm64.dmg') };
    if (/Linux|X11/.test(ua)) return { text: 'Download for Linux', small: 'AppImage', url: file('-x86_64.AppImage') };
    return { text: 'Download for Windows', small: '.exe', url: file('-Setup.exe') };
  }

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  function fillPanel(panel) {
    var v = panel.querySelectorAll('[data-dl-version]');
    for (var i = 0; i < v.length; i++) v[i].textContent = VERSION;
    var all = panel.querySelector('[data-dl-all]');
    if (all) all.href = RELEASE_PAGE;

    var a = panel.querySelector('[data-dl-primary]');
    if (MOBILE) panel.classList.add('mobile');
    if (a && MOBILE) a.hidden = true;
    else if (a) {
      var p = primary();
      a.textContent = p.text;
      a.append(el('small', null, p.small));
      a.href = p.url;
      a.setAttribute('aria-label', p.text + ' — ' + SUITE + ' ' + VERSION);
    }

    var box = panel.querySelector('[data-dl-platforms]');
    if (box) {
      box.textContent = '';
      PLATFORMS.forEach(function (pl) {
        var col = el('div', 'platform');
        col.append(el('h4', null, pl.name));
        var ul = el('ul');
        pl.groups.forEach(function (g) {
          var li = el('li');
          g.forEach(function (item, k) {
            if (k > 0 && !g[k - 1].text) li.append(' · ');
            else if (k > 0) li.append(' ');
            if (item.text) li.append(el('span', 'arch', item.label));
            else if (item.url) {
              var link = el('a', null, item.label);
              link.href = item.url;
              link.rel = 'noopener';
              link.setAttribute('aria-label', SUITE + ' for ' + pl.name + ': ' + item.label + (g[0].text ? ' ' + g[0].label.replace(':', '') : ''));
              li.append(link);
            } else {
              li.className = 'soon';
              li.append(item.label, el('em', null, 'soon'));
            }
          });
          ul.append(li);
        });
        col.append(ul);
        box.append(col);
      });
    }

    // "Try it live": one button, a menu with the three editors
    var pick = panel.querySelector('.live-pick');
    if (pick) {
      var btn = pick.querySelector('button');
      var set = function (open) { pick.classList.toggle('open', open); btn.setAttribute('aria-expanded', String(open)); };
      btn.addEventListener('click', function (e) { e.stopPropagation(); set(!pick.classList.contains('open')); });
      document.addEventListener('click', function (e) { if (!pick.contains(e.target)) set(false); });
      pick.addEventListener('keydown', function (e) { if (e.key === 'Escape') { set(false); btn.focus(); } });
    }
  }

  // compact badges of the documentation pages: one per platform, naming the editor
  var BADGES = [
    { label: 'Windows', url: file('-Setup.exe') },
    // macOS has two dmg (Apple Silicon and Intel): the link goes to the release page
    { label: 'macOS', url: RELEASE_PAGE },
    { label: 'Linux AppImage', url: file('-x86_64.AppImage') },
    { label: 'Snap Store', url: null },
    { label: 'Flathub', url: null },
  ];

  function badge(app, target) {
    var b;
    if (target.url) {
      b = el('a');
      b.href = target.url;
      b.rel = 'noopener';
      b.setAttribute('aria-label', 'Download ' + SUITE + ', with ' + APPS[app] + ', for ' + target.label);
      b.append(el('span', 'dl-k', 'Download for'), el('span', 'dl-v', target.label + ' (Beta)'));
    } else {
      b = el('span', 'soon');
      b.setAttribute('aria-label', SUITE + ' on ' + target.label + ': coming soon');
      b.append(el('span', 'dl-k', target.label), el('span', 'dl-v', 'coming soon'));
    }
    b.classList.add('dl-badge');
    return b;
  }

  function render() {
    var panels = document.querySelectorAll('[data-download-panel]');
    for (var i = 0; i < panels.length; i++) fillPanel(panels[i]);
    var boxes = document.querySelectorAll('[data-downloads]');
    for (var j = 0; j < boxes.length; j++) {
      var box = boxes[j];
      var app = box.getAttribute('data-downloads');
      if (!APPS[app]) continue;
      box.textContent = '';
      for (var k = 0; k < BADGES.length; k++) box.append(badge(app, BADGES[k]));
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', render);
  else render();
})();
