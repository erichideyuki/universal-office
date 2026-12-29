// What is loaded only when a painted ribbon is wanted: the package of universal-ui and the adapter over it. It is reached by
// prepare.ts alone, with a dynamic import, and the module (uui-web.wasm) is beside the file that has the package.
import { load } from '../../vendor/universal-ui/index.js';
import type { RibbonFactory } from '../types.js';
import { createEngineBar } from './bar.js';
import type { Engine } from './contract.js';

/** Rejects when the module cannot be fetched, compiled (the policy of the page) or is of another version. */
export async function loadRibbon(): Promise<RibbonFactory> {
  const engine: Engine = await load();
  if (engine.dead) throw new Error('the ribbon engine stopped before in this page');
  return (container, cfg, ctx, lost) => createEngineBar(engine, container, cfg, ctx, lost);
}
