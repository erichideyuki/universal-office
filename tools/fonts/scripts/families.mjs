// The open families the catalog's SCRIPT_SUBSTITUTES name outside CJK (Noto, and Casement Signs from open-metric-fonts) (shared/fonts/src/catalog.ts; record
// core/docs/modules/uo-fonts.md, "Script fallbacks measured in Office (2026-12)"): the TrueType files of the official
// google/fonts repository (SIL OFL 1.1, glyf outlines — the painters draw TrueType quadratic outlines only and uo-pdf
// embeds FontFile2 only), pinned by the same commit as the CJK sources (tools/fonts/cjk/families.mjs) and by sha256.
// Shared by fonts-scripts.mjs and the NuGet gatherer (core/dotnet/UniversalOffice.Fonts).
import { GOOGLE_FONTS_COMMIT } from '../cjk/families.mjs';

export { GOOGLE_FONTS_COMMIT };

/**
 * `family` as the catalog names it; `file` the stem of the output (`<file>-regular.ttf`, `<file>-bold.ttf`, lower-case
 * family without spaces — the BUNDLED entry of catalog.ts); `dir` the google/fonts directory; `source` the TTF in it
 * (variable `[wght]`/`[wdth,wght]`, or a static Regular); `sha256` its digest at GOOGLE_FONTS_COMMIT and `licenseSha256`
 * the digest of the directory's `OFL.txt` (each carries its own copyright line); `weights` the static faces written
 * (400 → regular, 700 → bold): both where the source has a wght axis reaching 700, regular only for a static source.
 */
const F = (family, dir, source, sha256, licenseSha256, weights = [400, 700]) =>
  ({ family, file: family.toLowerCase().replace(/ /g, ''), dir: `ofl/${dir}`, source, sha256, licenseSha256, weights });

/** open-metric-fonts (the Office symbol stand-ins of tools/fonts/symbols come from the same commit). */
export const OPEN_METRIC_FONTS = { repo: 'open-metric-fonts/open-metric-fonts', commit: '8a53bd180cb72578a98c09ebd993f8da9e95d7d3' };

/**
 * A metric-compatible stand-in from open-metric-fonts: a static TTF written unchanged, with the directory's OFL.txt and
 * FONTLOG.txt (`fontlogSha256`) in its licence file.
 */
const M = (family, dir, source, sha256, licenseSha256, fontlogSha256) =>
  ({ ...F(family, dir, source, sha256, licenseSha256, [400]), ...OPEN_METRIC_FONTS, dir: `fonts/${dir}`, fontlogSha256 });

export const FAMILIES = [
  // Arabic, Hebrew, Syriac, Thaana
  F('Noto Sans Arabic', 'notosansarabic', 'NotoSansArabic[wdth,wght].ttf', '63111b5b2e074dd48cc67692e0a2726d86ee94c1c37fe8598257b7b4e87e869e', '07fc70bfeb985cc1a87a8587d0a0c80bab11c86c9dc3fd95b6f0cb332f983e96'),
  F('Noto Naskh Arabic', 'notonaskharabic', 'NotoNaskhArabic[wght].ttf', '67b5a525a661b607971fbd3f96a81b89d3a768e74534fca84f18ac97e6fab72f', 'a7a5a25eb188bf1cd96982030d53e23c33485c69b1044a562254226857ee13af'),
  F('Noto Sans Hebrew', 'notosanshebrew', 'NotoSansHebrew[wdth,wght].ttf', '7ef36a2c3593758cdb622e1bdef4f84523e92fbc3ccc667438dd80ff54c2de88', '9b9fe028b5ba74d231659a1bbaf0ed09b11e759d1ca6a070999e16d151616b47'),
  F('Noto Serif Hebrew', 'notoserifhebrew', 'NotoSerifHebrew[wdth,wght].ttf', '93caef921360788dc3b0e32136bb26f16bc57717ec482d48fc7fd43820617165', '9b9fe028b5ba74d231659a1bbaf0ed09b11e759d1ca6a070999e16d151616b47'),
  F('Noto Sans Syriac', 'notosanssyriac', 'NotoSansSyriac[wght].ttf', '775585cc3c12877115d588f70af3aa140c78cb440f9d42c98273bf05bed3f6b1', '6442860dad2700aabece2ac7252680b1a5bfc0987cec1ca0c3d605ab8f0b7975'),
  F('Noto Sans Thaana', 'notosansthaana', 'NotoSansThaana[wght].ttf', 'a296795c892a9ec2b0f4d3af315568506ef9fd55920386170992d3935d8866ca', '5de6fbfe9ca25509fd60e47be3fab3cc236abe20bc1b123a5c2bd12f067fd13c'),
  // Indic
  F('Noto Sans Devanagari', 'notosansdevanagari', 'NotoSansDevanagari[wdth,wght].ttf', '14ec4af41f27482216d1c2229f417ff9b1425e1babb014e57d1d40d03229853e', 'a216f6f8d85c7228093e0ee5e258d9d377e6671f68acb4db1930b29583d0f331'),
  F('Noto Sans Bengali', 'notosansbengali', 'NotoSansBengali[wdth,wght].ttf', 'dcd42978094e584a849c84a51450eeac40c8826057d566ea6d4b9627a403a05a', '754f0e221aa7d5a915489f3bf1f20fe53ddc35ab2834a4d91656d78f9622de70'),
  F('Noto Sans Gurmukhi', 'notosansgurmukhi', 'NotoSansGurmukhi[wdth,wght].ttf', '1e6f728fa620e566f842d81e220265813faa12771214765d289c98e035adc5f2', '3f7451b7e2c8381be0c5712f7b0dd5c2d75fe787ae16a99f18b7fa45627a0fde'),
  F('Noto Sans Gujarati', 'notosansgujarati', 'NotoSansGujarati[wdth,wght].ttf', '9901d8552f1dd5d2c50dbd4caa6f6e174e74e8264f06594ab259ae6e7b1ac428', 'c0b88977aa18b5e4fd05d646d560da89fde61b6581fa4507cb00dd90bd1bf7d4'),
  F('Noto Sans Oriya', 'notosansoriya', 'NotoSansOriya[wdth,wght].ttf', '910342275d619081b896b4ed25fd9ad6ff320c25591b810de1fcc4beb153ba82', 'c90ff15ade263a49148e35af34e9c177c6d56881e81260b29f10123e9e227eca'),
  F('Noto Sans Tamil', 'notosanstamil', 'NotoSansTamil[wdth,wght].ttf', 'aa3a9b321f4b0bb2c40203ffbde9af89713227866e0e13f76e5b9eeea727cf88', 'f8ff8ce7d0a81bf8d5e121c635ef027250c531f2fd37d5988b8dd6e45f19d7f1'),
  F('Noto Sans Telugu', 'notosanstelugu', 'NotoSansTelugu[wdth,wght].ttf', 'e618af7bf999df192ed4f388eba2e563f2b5015034e9cbb317b5bd793bd7334d', '481c72a8f1b4f645a7e6b10326be41b2da2c15cb470ff48a07fab773eed00102'),
  F('Noto Sans Kannada', 'notosanskannada', 'NotoSansKannada[wdth,wght].ttf', 'cca4f3b3a8cb12fb261f1b43baf5d2f7f59d90fe123d41f0065ed3a183997ec9', '9d49a4e56df9b36403b139f48bf07fd87cc5e716cb3203c54b04b674adb16238'),
  F('Noto Sans Malayalam', 'notosansmalayalam', 'NotoSansMalayalam[wdth,wght].ttf', '312e0e7c3cc15fa09eb42a8f749eeb246b593ed420e3c81aafe8d910c3a6fb56', '1df18163a0bf60f02131401ba1609df90051f40c4047684dda1c8a2e9586f7f2'),
  F('Noto Sans Sinhala', 'notosanssinhala', 'NotoSansSinhala[wdth,wght].ttf', '9bd93e407a278075be403324063bc94a7e306c44de4df81214e932330c22eecf', '2d6f7c43bce61f4b1919379f901bc613484f5285f520b6d29bb7c1f31b17e841'),
  // Southeast Asian, Tibetan
  F('Noto Sans Thai', 'notosansthai', 'NotoSansThai[wdth,wght].ttf', '5a1c559bb539583c8a1fd99d1c5b9491e5e14478c9cd2bd0970d5c3096cc9ef8', '2e98fd23a52d253db8612cd5942c8f2ff4111b21d2367050fdca91d8ccc374a0'),
  F('Noto Serif Thai', 'notoserifthai', 'NotoSerifThai[wdth,wght].ttf', '34a7ad11647c845303aabdde639059806c56b84719e5d2ceb28eb038711bdf53', '2e98fd23a52d253db8612cd5942c8f2ff4111b21d2367050fdca91d8ccc374a0'),
  F('Noto Sans Lao', 'notosanslao', 'NotoSansLao[wdth,wght].ttf', '9608b94603a82d09a8038946f9775242f99e3b3459b7f1e4d5b335b578cd7ab3', 'a42993999944845fb5af693ea678a372a053db1f0981d55e911dcfa9d330f279'),
  F('Noto Sans Khmer', 'notosanskhmer', 'NotoSansKhmer[wdth,wght].ttf', 'f37a8431a0c5d5ed2f81a767417546aca576a81fb7eff9c924d46aecf828f2ca', 'be0407f060aea48787ff9e75d8d3aedef70aef113b3ce9aca26fdaacd10b1870'),
  F('Noto Sans Myanmar', 'notosansmyanmar', 'NotoSansMyanmar[wdth,wght].ttf', '7abbbfbe2514105d7ce94937aee3feb2ba89b73a256c8b77b5866bd9b83e32ec', '246a75859267af7da466823969d2e2b407ed8455ee5f74f4c8d63d8783be9b57'),
  F('Noto Serif Tibetan', 'notoseriftibetan', 'NotoSerifTibetan[wght].ttf', '060ec022b04c306de3f58d051fb0e1cf81a5b610c5910fbfc43bba154c057cda', '0077789fc3cb20f358278ba4c6437eb14ade97d4d3e3281eaa42853efcd9dc8b'),
  // the rest of the scripts
  F('Noto Serif Georgian', 'notoserifgeorgian', 'NotoSerifGeorgian[wdth,wght].ttf', 'a13a90c44a612ab80f79032d3edbbc7f6757f0c6b1613dba1a92f38077cccc57', '8c02263c5d73d40544f9ed91e30c4e947407057a3cc430d7b786189aeceff6df'),
  F('Noto Serif Armenian', 'notoserifarmenian', 'NotoSerifArmenian[wdth,wght].ttf', '9354b74384d093d59f9a4ad958e188808d58b6f15debeaab18e07bc432f8ce0c', '0468358b316f69f405b55cadf8a8314e16e3610b8feaad96772bd5d968112d02'),
  F('Noto Sans Ethiopic', 'notosansethiopic', 'NotoSansEthiopic[wdth,wght].ttf', '0dbccc00b22d180ebd6a4bd8a733918a29e709fa6798023adc3e6cd40da65077', '72606b23f312cb25973958f2892d4d2c2012deabadbf0f763232624a9649fc69'),
  F('Noto Sans NKo', 'notosansnko', 'NotoSansNKo-Regular.ttf', '97954444367ad6708c36e85a89aec2830720e34968398d9caf07e7c3307c7993', 'ddddb5913f75b8f4af1e50386b5ecdfa909b58685994f120b116a3ae5a1c8c48', [400]),
  F('Noto Sans Tifinagh', 'notosanstifinagh', 'NotoSansTifinagh-Regular.ttf', 'b08755bdee9835ebbca1095460e36a9e2f3ae396919fd0fa2377d9b4a3388f7e', '030b53206585ee108e261d15e3674ea3f8969cd59bbeccbd0028027a0eb22d6a', [400]),
  F('Noto Sans Cherokee', 'notosanscherokee', 'NotoSansCherokee[wght].ttf', '865d9e644f5011f2020a10325b7242f85c9c8ef0edece00e5ed743e5dfb275fd', 'd7f9ca0cf1b9bcb7e94697bce31b2ec7a5571c51deb8f1f2f411ddf9a67859dd'),
  F('Noto Sans Canadian Aboriginal', 'notosanscanadianaboriginal', 'NotoSansCanadianAboriginal[wght].ttf', '81b0f7e7ca48b28e343bb6a523a066743acedfbb29f374cbe4501e6d5f08f7af', '507cc466e43d021662b9e9320a55a81798d293ed6a4a80c8d519f917bd90fdeb'),
  F('Noto Sans Mongolian', 'notosansmongolian', 'NotoSansMongolian-Regular.ttf', 'caea465b44ff4a2c0ab7bc4a2da4abcb1cf10658d70c5e49f08c9e07ae589c3a', 'dbaad9386f1579930e60139d1cf36913da6c45f032433798bb8bf2e5912c8467', [400]),
  F('Noto Sans Yi', 'notosansyi', 'NotoSansYi-Regular.ttf', 'ee4de376a1e4f3c4bc7e116f4f46538348716b8408b86a0fc18c1c6128d2e56d', 'e231e5bdb5cea3b5a3a9055d3ddc8ea9225dd9eb46db6404a8cd8b0cb5b0c4dc', [400]),
  // symbols, mathematics, emoji (monochrome). Casement Signs stands in for Segoe UI Symbol with ITS advances and
  // vertical metrics (measured 2026-12-14 against seguisym.ttf: the same 7,536 code points, every advance equal, the same
  // win/hhea/typo metrics) — in place of Noto Sans Symbols 2, which a host may still have installed (`OPEN_SYMBOL_FALLBACKS`)
  M('Casement Signs', 'casement-signs', 'CasementSigns.ttf', '4c18d2e0a3a0940c77c6e765efae4976e3f9de3f25852eb64f59f4bfcd2a3431', 'a87a8e7966a57b90958d5718b9b91ba899cbffeaead3ef7cb48f2e716c795261', '0c8ae701b9d64941dae5a94a4205e681702f575a4aef6babe849b110aa5f5f3b'),
  F('Noto Sans Math', 'notosansmath', 'NotoSansMath-Regular.ttf', '3f495fe933c06786e4d5f6d86b8ee70b6753a68ee3b9d87528726de0f6e2c47d', '403a95275b469061b7d4371c328e0ada3bc7d63328abe2e88aad5cd243b2fe21', [400]),
  F('Noto Emoji', 'notoemoji', 'NotoEmoji[wght].ttf', 'de6c18832938afc99caf132b39d6a30a19bac7f2e812e28db2535b4608d27551', '500bb1ccf43df7bbb522112f9133a52b16e1c35e809632f5d8609b179152de5b'),
];

/** `regular` / `bold`: the file variant of a weight. */
export const variantOf = (weight) => (weight >= 700 ? 'bold' : 'regular');

/** The repository and commit a family comes from (google/fonts at GOOGLE_FONTS_COMMIT unless the family names another). */
export const originOf = (f) => ({ repo: f.repo ?? 'google/fonts', commit: f.commit ?? GOOGLE_FONTS_COMMIT });

/** The raw URL of a file of a family's directory at the pinned commit. */
export const rawUrl = (f, name) => {
  const { repo, commit } = originOf(f);
  return `https://raw.githubusercontent.com/${repo}/${commit}/${f.dir}/${encodeURIComponent(name)}`;
};
