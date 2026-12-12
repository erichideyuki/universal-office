// The CJK families sliced "like Google Fonts" (record core/docs/modules/uo-fonts.md, "CJK slices (2026-12)"): the open
// Noto Sans/Serif JP, SC, TC and KR variable TrueType files of the official google/fonts repository (SIL OFL 1.1, glyf
// outlines — the painters draw TrueType quadratic outlines only and uo-pdf embeds FontFile2 only, so never the CFF
// Noto CJK OTFs), pinned by commit and sha256. Shared by fetch-plans.mjs, gen-table.mjs and fonts-cjk.mjs; the Python
// slicer reads the same list from the JSON this module prints (`node families.mjs`).
import { pathToFileURL } from 'node:url';

/** The google/fonts commit the sources are read from (2026-12-11). */
export const GOOGLE_FONTS_COMMIT = '97b86ff6f36da243cc5de16185f9e82eebec2970';

/** The weights instanced from each variable file. */
export const WEIGHTS = [400, 700];

/**
 * `file` is the stem of the slice files (`<file>-<weight>-<slice>.ttf`) and of the plan (`plans/<file>.json`); `dir`
 * the google/fonts directory; `source` the variable TTF in it; `sha256` its digest at GOOGLE_FONTS_COMMIT and
 * `licenseSha256` the digest of the directory's `OFL.txt` (the Sans and the Serif directories each carry their own
 * copyright line). The last two letters of `file` are the region (jp, sc, tc, kr).
 */
export const FAMILIES = [
  { family: 'Noto Sans JP', file: 'notosansjp', dir: 'ofl/notosansjp', source: 'NotoSansJP[wght].ttf', sha256: 'c2f3b4d463500a2ddcd3849cded1fceeb9fd6d1c32e6cbecd568453ba50fc68f',
    licenseSha256: '1c05c68c34f9708415aada51f17e1b0092d2cea709bf4a94cd38114f9e73d7d9' },
  { family: 'Noto Serif JP', file: 'notoserifjp', dir: 'ofl/notoserifjp', source: 'NotoSerifJP[wght].ttf', sha256: '2fd527ba12b6a44ec30d796d633360da0aeba6c5d4af1304ce12bb4dc15a7dfc',
    licenseSha256: '5e0da210fb04058a8c0087985d2d456b931c2579811a49655721d3cf0c36b6d6' },
  { family: 'Noto Sans SC', file: 'notosanssc', dir: 'ofl/notosanssc', source: 'NotoSansSC[wght].ttf', sha256: 'a3041811a78c361b1de50f953c805e0244951c21c5bd412f7232ef0d899af0da',
    licenseSha256: '1c05c68c34f9708415aada51f17e1b0092d2cea709bf4a94cd38114f9e73d7d9' },
  { family: 'Noto Serif SC', file: 'notoserifsc', dir: 'ofl/notoserifsc', source: 'NotoSerifSC[wght].ttf', sha256: '050080d9255a86808f2945bffac582b31ef32bc36411ce29563b4961670c66f9',
    licenseSha256: '5e0da210fb04058a8c0087985d2d456b931c2579811a49655721d3cf0c36b6d6' },
  { family: 'Noto Sans TC', file: 'notosanstc', dir: 'ofl/notosanstc', source: 'NotoSansTC[wght].ttf', sha256: '864727d210d54f2537bbe23b3a839436c3992af72de9322af5270897246bd44f',
    licenseSha256: '1c05c68c34f9708415aada51f17e1b0092d2cea709bf4a94cd38114f9e73d7d9' },
  { family: 'Noto Serif TC', file: 'notoseriftc', dir: 'ofl/notoseriftc', source: 'NotoSerifTC[wght].ttf', sha256: '0077e18f57c6908f4a000969880940bdb0dad057c0e8d98b49dc364c3d1b09c6',
    licenseSha256: '5e0da210fb04058a8c0087985d2d456b931c2579811a49655721d3cf0c36b6d6' },
  { family: 'Noto Sans KR', file: 'notosanskr', dir: 'ofl/notosanskr', source: 'NotoSansKR[wght].ttf', sha256: '194018e6b2b293a7964f037b25c0249ce1418bc9ab3c971060a03aa57861e252',
    licenseSha256: '1c05c68c34f9708415aada51f17e1b0092d2cea709bf4a94cd38114f9e73d7d9' },
  { family: 'Noto Serif KR', file: 'notoserifkr', dir: 'ofl/notoserifkr', source: 'NotoSerifKR[wght].ttf', sha256: '11f8d5de6f1b79195efba3828aaa2ec95c1178f5ae976fb23c8d53250a9938f3',
    licenseSha256: '5e0da210fb04058a8c0087985d2d456b931c2579811a49655721d3cf0c36b6d6' },
];

/** The other family of the same region (Sans <-> Serif): they share Google's plan and the slice ids. */
export const siblingOf = (f) => FAMILIES.find((g) => g !== f && g.file.slice(-2) === f.file.slice(-2));

/** The raw URL of a file of a family's google/fonts directory at the pinned commit. */
export const rawUrl = (f, name) =>
  `https://raw.githubusercontent.com/google/fonts/${GOOGLE_FONTS_COMMIT}/${f.dir}/${encodeURIComponent(name)}`;

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.stdout.write(
    JSON.stringify({
      commit: GOOGLE_FONTS_COMMIT,
      weights: WEIGHTS,
      families: FAMILIES.map((f) => ({ ...f, url: rawUrl(f, f.source), licenseUrl: rawUrl(f, 'OFL.txt') })),
    }),
  );
}
