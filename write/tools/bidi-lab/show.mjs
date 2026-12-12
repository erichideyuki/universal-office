// Prints fixtures of the bidi oracle: per line the elements (L/R, text, OriginX) and the visual order as segments.
//   node write/tools/bidi-lab/show.mjs <case,case> [word,ppt,xl,xl-context]
import fs from 'node:fs';
const dir=new URL('../../../core/tests/fixtures/bidi-oracle/', import.meta.url);
const apps = process.argv[3] ? process.argv[3].split(',') : ['word'];
for (const name of process.argv[2].split(',')) for (const app of apps) {
  const f = new URL(name+'.'+app+'.json', dir); if (!fs.existsSync(f)) continue;
  const j = JSON.parse(fs.readFileSync(f,'utf8'));
  console.log('==', name, app, j.base, JSON.stringify(j.text));
  for (const l of j.lines) {
    console.log('  line', l.range.join('-'), l.elements.map(e => (e.bidi ? 'R' : 'L') + JSON.stringify(e.text) + '@' + e.x).join(' '));
    // visual: segments
    const segs=[]; for (const [o,p] of l.visual){ const s=segs.at(-1); if(s&&s.p===p&&((p===0&&o===s.e+1)||(p===1&&o===s.e-1))) s.e=o; else segs.push({p,b:o,e:o}); }
    console.log('    visual', segs.map(s=>(s.p?'R':'L')+(s.b===s.e?s.b:s.b+'..'+s.e)).join(' '));
  }
  if (j.undrawn.length) console.log('  undrawn', j.undrawn.map(i=>i+':'+j.text.charCodeAt(i).toString(16)).join(' '));
  if (j.extra.length) console.log('  extra', JSON.stringify(j.extra));
  if (j.mirrors.length) console.log('  mirrors', j.mirrors.map(m=>`${m.ch}@${m.offset} p${m.parity} ${m.mirrored?'MIRRORED':'plain'}(${m.gid}/${m.plain}/${m.mirror})`).join(' '));
}
