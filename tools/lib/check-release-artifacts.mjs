#!/usr/bin/env node
// The version INSIDE the release artifacts is the release's: every npm tarball (.tgz) and NuGet package (.nupkg) in the
// given folders must carry exactly <version>, and so must every dependency on another package of the project
// (@universal-office/* on npm, UniversalOffice.* on NuGet: exact versions, "[x.y.z]" on NuGet). The Release workflow
// (publish-packages.yml) runs it on the build run's packages and again right before `npm stage publish` and
// `dotnet nuget push`, so the tag v<version> and the version on npm and nuget.org cannot differ.
//
//   node tools/lib/check-release-artifacts.mjs <version> <folder>...
//
// Needs `tar` and `unzip` on the PATH (the Ubuntu runners have both).
import { execFileSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';

const [version, ...dirs] = process.argv.slice(2);
if (!version || !dirs.length || !/^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/.test(version)) {
  console.error('usage: check-release-artifacts.mjs <version> <folder>...');
  process.exit(2);
}

const errors = [];
let checked = 0;

function checkNpm(file) {
  const m = JSON.parse(execFileSync('tar', ['-xOzf', file, 'package/package.json'], { encoding: 'utf8' }));
  if (m.version !== version) errors.push(`${file}: ${m.name}@${m.version}, expected ${version}`);
  for (const field of ['dependencies', 'peerDependencies', 'optionalDependencies']) {
    for (const [dep, range] of Object.entries(m[field] || {})) {
      if (dep.startsWith('@universal-office/') && range !== version) {
        errors.push(`${file}: ${m.name} ${field} ${dep}@${range}, expected exactly ${version}`);
      }
    }
  }
}

function checkNuget(file) {
  const xml = execFileSync('unzip', ['-p', file, '*.nuspec'], { encoding: 'utf8' });
  const id = /<id>([^<]+)<\/id>/.exec(xml)?.[1];
  const v = /<version>([^<]+)<\/version>/.exec(xml)?.[1];
  if (v !== version) errors.push(`${file}: ${id} ${v}, expected ${version}`);
  for (const [, dep, range] of xml.matchAll(/<dependency\s+id="([^"]+)"\s+version="([^"]+)"/g)) {
    if (/^UniversalOffice\./i.test(dep) && range !== `[${version}]`) {
      errors.push(`${file}: ${id} depends on ${dep} ${range}, expected [${version}]`);
    }
  }
}

for (const dir of dirs) {
  for (const name of readdirSync(dir)) {
    const file = join(dir, name);
    if (name.endsWith('.tgz')) checkNpm(file);
    else if (name.endsWith('.nupkg')) checkNuget(file);
    else continue;
    checked++;
  }
}

if (!checked) errors.push(`no .tgz or .nupkg in ${dirs.join(', ')}`);
for (const e of errors) console.log(`::error::${e}`);
if (errors.length) process.exit(1);
console.log(`${checked} package(s) at ${version}, their project dependencies too`);
