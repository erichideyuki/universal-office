// The desktop app's download links (GitHub Releases of this repository) name one release tag: the app is a
// pre-release (Beta), so /releases/latest does not reach it. The copies in the repository name the release they were
// written for; what is published points at the release going out with it — the site build (tools/site/build-dist.mjs
// --release <version>, passed by the Release workflow) and each npm package README (tools/build-pkg.mjs, the package's
// own version: every package and the desktop app share one version).

const RELEASES = 'github.com/erichideyuki/universal-office/releases/';
const VERSION = String.raw`\d+\.\d+\.\d+(?:-[0-9A-Za-z.]+)?`;
const TAG_LINK = new RegExp(`(${RELEASES.replaceAll('.', '\.')}tag/)v${VERSION}`, 'g');
const FILE_LINK = new RegExp(`(${RELEASES.replaceAll('.', '\.')}download/)v${VERSION}/Universal-Office-${VERSION}-beta`, 'g');

export function checkReleaseVersion(version) {
  if (!new RegExp(`^${VERSION}$`).test(version)) throw new Error(`release version '${version}' is not <major>.<minor>.<patch>`);
  return version;
}

/** Every release link of `text` (tag pages and installer files) pointed at `version`. */
export function pointToRelease(text, version) {
  checkReleaseVersion(version);
  return text
    .replace(TAG_LINK, (_, head) => `${head}v${version}`)
    .replace(FILE_LINK, (_, head) => `${head}v${version}/Universal-Office-${version}-beta`);
}

/** site/assets/downloads.js: its VERSION (the badges build their links from it). Fails if the line is gone. */
export function setDownloadsVersion(js, version) {
  checkReleaseVersion(version);
  // the code line only (a comment that quotes it is left alone)
  const re = /^(\s*var VERSION = ')[^']*(';)/m;
  if (!re.test(js)) throw new Error("downloads.js: no `var VERSION = '…';` line to set");
  return js.replace(re, (_, a, b) => `${a}${version}${b}`);
}
