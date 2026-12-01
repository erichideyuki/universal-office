import { describe, expect, it } from 'vitest';
/** the run defaults of a renderer's props (docx-core's DEFAULT_RUN_PROPS, gone with the TS engine) */
const DEFAULT_RUN_PROPS = { bold: false, italic: false, underline: false, strike: false, allCaps: false, smallCaps: false };
import { createMentionPlugin } from './mention-plugin.js';

describe('plugin de mention', () => {
  it('produz fallback textual e medida determinística', () => {
    const plugin = createMentionPlugin({ prefix: '@' });
    const renderer = plugin.inlineRenderers?.[0];
    expect(renderer?.type).toBe('mention');
    expect(renderer?.toText?.({ id: '1', label: 'Ada' })).toBe('@Ada');
    expect(renderer?.measure?.({
      data: { id: '1', label: 'Ada' },
      fallbackText: '@Ada',
      props: { ...DEFAULT_RUN_PROPS },
      sizePt: 11,
      measureText: (text) => text.length * 100,
    })).toEqual({ widthTwips: 580 });
  });
});
