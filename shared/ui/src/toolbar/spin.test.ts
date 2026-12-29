import { afterEach, describe, expect, it, vi } from 'vitest';
import { installFakeDom } from '../../../../write/test-support/fake-dom.js';
import { applyField, formatMeasure, parseMeasure } from './spin.js';

describe('applyField: um campo que se aplica', () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  /** Um campo com o foco; como no navegador, sair dele com outro valor dispara o change. */
  function field(dirty: boolean): { input: HTMLInputElement; applied: (Element | null)[]; key: (key: string) => Event } {
    installFakeDom();
    const input = document.body.appendChild(document.createElement('input'));
    const applied: (Element | null)[] = [];
    applyField(input, () => { applied.push(document.activeElement); });
    const blur = input.blur.bind(input);
    input.blur = () => { blur(); if (dirty) input.dispatchEvent(new Event('change')); };
    input.focus();
    return { input, applied, key: (key) => { const e = Object.assign(new Event('keydown', { cancelable: true }), { key }); input.dispatchEvent(e); return e; } };
  }

  it('o Enter aplica uma vez, com o foco já fora do campo: o after() do app o leva ao documento', () => {
    for (const dirty of [true, false]) {
      const { applied, key } = field(dirty);
      expect(key('Enter').defaultPrevented).toBe(true);
      expect(applied).toEqual([document.body]);
    }
  });

  it('sair do campo com outro valor aplica; as outras teclas, não', () => {
    const { input, applied, key } = field(true);
    expect(key('3').defaultPrevented).toBe(false);
    expect(applied).toEqual([]);
    input.blur();
    expect(applied).toHaveLength(1);
  });
});

describe('caixa numérica: medidas', () => {
  it('interpreta número sem unidade na unidade da caixa, com vírgula ou ponto', () => {
    expect(parseMeasure('1,27', 'cm')).toBe(720);
    expect(parseMeasure('1.27', 'cm')).toBe(720);
    expect(parseMeasure('8', 'pt')).toBe(160);
    expect(parseMeasure('-0,5', 'cm')).toBe(-283);
  });
  it('converte qualquer unidade digitada', () => {
    expect(parseMeasure('12 pt', 'cm')).toBe(240);
    expect(parseMeasure('1 pol', 'cm')).toBe(1440);
    expect(parseMeasure('0,5"', 'cm')).toBe(720);
    expect(parseMeasure('10 mm', 'pt')).toBe(567);
    expect(parseMeasure('2 cm', 'in')).toBe(1134);
  });
  it('recusa o que não é medida', () => {
    expect(parseMeasure('abc', 'cm')).toBeNull();
    expect(parseMeasure('3 km', 'cm')).toBeNull();
    expect(parseMeasure('', 'pt')).toBeNull();
  });
  it('formata como o Word pt-BR e en', () => {
    expect(formatMeasure(720, 'cm', 'pt')).toBe('1,27 cm');
    expect(formatMeasure(0, 'cm', 'pt')).toBe('0 cm');
    expect(formatMeasure(160, 'pt', 'pt')).toBe('8 pt');
    expect(formatMeasure(720, 'in', 'en')).toBe('0.5"');
    expect(formatMeasure(170, 'pt', 'en')).toBe('8.5 pt');
  });
});
