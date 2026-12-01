import { describe, expect, it } from 'vitest';
import { bisectLE, frozenExtent, pxToIndex, indexScreenPos, boundaryAt, MergeIndex } from '../src/grid-layout.js';

// grade de 5 colunas de 50px: edges[i] = borda esquerda da coluna i+1
const EDGES = [0, 50, 100, 150, 200, 250];

describe('bisectLE', () => {
  it('devolve o maior índice i com arr[i] <= x', () => {
    expect(bisectLE(EDGES, -1)).toBe(0);
    expect(bisectLE(EDGES, 0)).toBe(0);
    expect(bisectLE(EDGES, 49)).toBe(0);
    expect(bisectLE(EDGES, 50)).toBe(1);
    expect(bisectLE(EDGES, 260)).toBe(5);
  });
});

describe('pxToIndex — hit-test px→célula com panes congelados', () => {
  it('sem freeze: aplica scroll direto', () => {
    expect(pxToIndex(EDGES, 25, 0, 0, 5)).toBe(1);
    expect(pxToIndex(EDGES, 25, 0, 100, 5)).toBe(3); // 25+100 → col 3
  });

  it('clique na faixa congelada ignora o scroll', () => {
    // 1 coluna congelada (0..50px fixos), scroll 100
    expect(pxToIndex(EDGES, 25, 1, 100, 5)).toBe(1);
    expect(pxToIndex(EDGES, 49.9, 1, 100, 5)).toBe(1);
  });

  it('clique após a faixa congelada soma o scroll', () => {
    // px 60 com scroll 100 → x=160 → col 4
    expect(pxToIndex(EDGES, 60, 1, 100, 5)).toBe(4);
    // exatamente na borda do freeze (50) já é área rolável
    expect(pxToIndex(EDGES, 50, 1, 100, 5)).toBe(4);
    // scroll 0: contíguo ao freeze
    expect(pxToIndex(EDGES, 60, 1, 0, 5)).toBe(2);
  });

  it('fora do grid → null', () => {
    expect(pxToIndex(EDGES, -5, 1, 0, 5)).toBeNull();
    expect(pxToIndex(EDGES, 60, 1, 300, 5)).toBeNull(); // além de maxIndex
  });
});

describe('indexScreenPos / frozenExtent', () => {
  it('congelado é fixo; rolável desloca', () => {
    expect(frozenExtent(EDGES, 0)).toBe(0);
    expect(frozenExtent(EDGES, 2)).toBe(100);
    expect(indexScreenPos(EDGES, 1, 1, 999)).toBe(0);   // col 1 congelada
    expect(indexScreenPos(EDGES, 3, 1, 40)).toBe(60);   // 100 − 40
    expect(indexScreenPos(EDGES, 3, 0, 40)).toBe(60);   // sem freeze, mesmo scroll
  });
});


describe('boundaryAt — zona de agarre do resize no cabeçalho', () => {
  // EDGES: colunas de 50px; borda final da coluna k em k*50
  it('borda exata e tolerância ±3', () => {
    expect(boundaryAt(EDGES, 50, 0, 0, 5)).toBe(1);
    expect(boundaryAt(EDGES, 48, 0, 0, 5)).toBe(1);
    expect(boundaryAt(EDGES, 52, 0, 0, 5)).toBe(1);
    expect(boundaryAt(EDGES, 46, 0, 0, 5)).toBeNull();  // longe demais
    expect(boundaryAt(EDGES, 25, 0, 0, 5)).toBeNull();  // meio da célula
  });
  it('com scroll: borda da coluna rolada', () => {
    // scroll 30: borda da col 2 (grid 100) está na tela em 70
    expect(boundaryAt(EDGES, 70, 0, 30, 5)).toBe(2);
  });
  it('com freeze: faixa congelada não recebe scroll e tem preferência na linha do split', () => {
    // 1 col congelada; scroll 100. Borda da col 1 fica fixa em 50.
    expect(boundaryAt(EDGES, 50, 1, 100, 5)).toBe(1);
    // ambíguo na linha do split (col 1 congelada × col 3 rolada): congelada vence
    expect(boundaryAt(EDGES, 52, 1, 100, 5)).toBe(1);
    // fora da zona congelada, soma o scroll: tela 55 + scroll 45 → grid 100 → col 2
    expect(boundaryAt(EDGES, 55, 1, 45, 5)).toBe(2);
  });
});

describe('MergeIndex — mescla que cobre a célula', () => {
  it('acha a mescla por blocos e as enormes pela lista grande', () => {
    const ix = new MergeIndex([{ c1: 2, r1: 2, c2: 3, r2: 4 }, { c1: 1, r1: 100, c2: 16384, r2: 200 }]);
    expect(ix.at(3, 4)).toEqual({ c1: 2, r1: 2, c2: 3, r2: 4 });
    expect(ix.at(4, 4)).toBeUndefined();
    expect(ix.at(9000, 150)).toEqual({ c1: 1, r1: 100, c2: 16384, r2: 200 });
  });
});
