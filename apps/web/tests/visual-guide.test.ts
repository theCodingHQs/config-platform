import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { PART_GUIDE, VIS_COLOR_TOKENS, VIS_EDITOR_TOKENS, VISUAL_FUNCTIONS, VISUAL_FUNCTION_DOCS } from '@config-platform/schema';
import { SHAPES } from '../src/visuals/shapes';

// The Studio assistant learns visuals from lists in the schema package; these keep them true to the app
describe("the assistant's visuals guide", () => {
  it('describes every ready-made part and exactly its properties', () => {
    expect(Object.keys(PART_GUIDE).sort()).toEqual(SHAPES.map((s) => s.type).sort());
    for (const shape of SHAPES) expect(Object.keys(PART_GUIDE[shape.type].props).sort(), shape.type).toEqual(shape.props.map((p) => p.name).sort());
  });

  it('lists every drawing colour token the stylesheet defines', () => {
    const css = readFileSync(path.resolve(__dirname, '../src/styles/tokens.css'), 'utf8');
    const defined = new Set([...css.matchAll(/--vis-([a-z-]+):/g)].map((m) => m[1]));
    expect([...defined].sort()).toEqual([...Object.keys(VIS_COLOR_TOKENS), ...VIS_EDITOR_TOKENS].sort());
  });

  it('documents every visual-only function', () => {
    expect(VISUAL_FUNCTION_DOCS.map((d) => d.name).sort()).toEqual(Object.keys(VISUAL_FUNCTIONS).sort());
  });
});
