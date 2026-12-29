// The numbers the engine knows things by. A command has one number wherever it is, so it has one state; a place (a menu button,
// the menu of a split, the menu of a tab, a slot) has one each; an entry of a menu gets a new one at each opening.
import type { MenuSource } from '../types.js';
import { FIRST_COMMAND, FIRST_ENTRY, FIRST_PLACE, LAST_COMMAND, LAST_ENTRY, LAST_PLACE } from './contract.js';

/** One range of numbers: the same key has the same number, and a number tells its key. */
class Range {
  private readonly byKey = new Map<string, number>();
  private readonly keys: string[] = [];

  constructor(private readonly first: number, private readonly last: number) {}

  of(key: string): number {
    let n = this.byKey.get(key);
    if (n === undefined) {
      n = this.first + this.keys.length;
      if (n > this.last) throw new RangeError('too many numbers of one kind');
      this.byKey.set(key, n);
      this.keys.push(key);
    }
    return n;
  }

  key(n: number): string | undefined { return this.keys[n - this.first]; }
}

interface Entry { run: () => void; menu?: MenuSource }

export class Numbers {
  private readonly commands = new Range(FIRST_COMMAND, LAST_COMMAND);
  private readonly places = new Range(FIRST_PLACE, LAST_PLACE);
  private next = FIRST_ENTRY;
  /** what each entry does, by the place whose menu it is in */
  private readonly entries = new Map<number, Map<number, Entry>>();

  command(id: string): number { return this.commands.of(id); }
  commandId(n: number): string | undefined { return this.commands.key(n); }

  place(key: string): number { return this.places.of(key); }
  placeKey(n: number): string | undefined { return this.places.key(n); }

  /**
   * The menu of `place` is about to be told again: what its last opening told is forgotten. The numbers go on and do not begin
   * again, so that a menu that is open beside this one (that of a tab, with the menus of its tools) keeps its own.
   */
  openMenu(place: number): (run: () => void, menu?: MenuSource) => number {
    const mine = new Map<number, Entry>();
    this.entries.set(place, mine);
    return (run, menu) => {
      const n = this.next;
      this.next = n === LAST_ENTRY ? FIRST_ENTRY : n + 1;
      mine.set(n, menu ? { run, menu } : { run });
      return n;
    };
  }

  /** What the picked entry does; undefined when its menu was told again or forgotten. */
  picked(entry: number): (() => void) | undefined { return this.entry(entry)?.run; }

  /** The menu of ours that opens beside an entry. */
  menuOf(entry: number): MenuSource | undefined { return this.entry(entry)?.menu; }

  private entry(n: number): Entry | undefined {
    for (const m of this.entries.values()) {
      const e = m.get(n);
      if (e) return e;
    }
    return undefined;
  }

  /** Lets go of what the menus kept. Only after the picks of the last event were told: they come after the menus closed. */
  forgetMenus(): void { this.entries.clear(); }
}
