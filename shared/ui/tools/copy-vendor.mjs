// tsc writes only what it compiles: the ribbon of universal-ui (JavaScript and WebAssembly, src/vendor) goes to dist/ as it is.
import { cpSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const at = (dir) => fileURLToPath(new URL(`../${dir}/vendor/universal-ui`, import.meta.url));
rmSync(at('dist'), { recursive: true, force: true });
cpSync(at('src'), at('dist'), { recursive: true });
