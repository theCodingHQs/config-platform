import { describe, it, expect } from 'vitest';
import { PART_GUIDE, VISUAL_EFFECTS } from '@config-platform/schema';
import { BUILTIN_SYMBOLS } from '@config-platform/schema/visual-library';
import { API_AREA_NAMES } from '../src/assistant/api-catalog.js';
import { referenceFor } from '../src/assistant/api-reference.js';
import { MANUAL_TOPIC_NAMES, readManual } from '../src/assistant/app-manual.js';
import { HANDBOOK } from '../src/assistant/handbook/index.js';
import { ALL_FUNCTION_NAMES, FUNCTION_WORDS } from '../src/assistant/handbook/expressions.js';
import { EFFECT_WORDS } from '../src/assistant/handbook/visuals.js';
import { checkChanges } from '../src/assistant/change-tools.js';
import { replyGist } from '../src/assistant/proposal-flow.js';
import { withoutSecrets } from '../src/assistant/secrets.js';

/** What api_reference and read_manual pass back at most */
const TOOL_LIMIT = 60_000;

describe("the assistant's handbook", () => {
  it('has a chapter for every area, read with the reference and the manual, within what the tools pass back', () => {
    expect(Object.keys(HANDBOOK).sort()).toEqual([...API_AREA_NAMES].sort());
    for (const area of API_AREA_NAMES) {
      const reference = referenceFor(area);
      expect(reference, area).toContain('## How');
      expect(reference.length, area).toBeLessThan(TOOL_LIMIT);
    }
    for (const topic of MANUAL_TOPIC_NAMES) expect(readManual(topic).length, topic).toBeLessThan(TOOL_LIMIT);
    expect(readManual('visuals')).toMatch(/Visuals \(Studio > Visuals\)[\s\S]*## How visuals work/);
  });

  it('describes every expression function and visual effect the code has', () => {
    expect(ALL_FUNCTION_NAMES.filter((name) => !FUNCTION_WORDS[name])).toEqual([]);
    expect(VISUAL_EFFECTS.filter((effect) => !EFFECT_WORDS[effect])).toEqual([]);
  });

  it('lists the built-in symbols with their inputs, the ready-made parts and the theme colours', () => {
    const visuals = referenceFor('visuals');
    for (const symbol of BUILTIN_SYMBOLS) expect(visuals).toContain(`- ${symbol.id} — ${symbol.name}`);
    expect(visuals).toMatch(/builtin:gauge — Gauge, \d+×\d+: .* Inputs: label \(text = "Value"\), value \(number = 0\), min \(number = 0\), max \(number = 100\)/);
    for (const part of Object.keys(PART_GUIDE)) expect(visuals).toContain(`- ${part}: `);
    expect(visuals).toMatch(/var\(--vis-<name>\) with steel \(/);
  });

  it('no longer tells the assistant things that are not true', () => {
    expect(referenceFor('records')).not.toMatch(/offset, sort/);
    expect(referenceFor('records')).toMatch(/cursor/);
    expect(referenceFor('live')).toMatch(/not their values/);
    expect(referenceFor('library')).not.toMatch(/every workspace on this server/);
    const manual = MANUAL_TOPIC_NAMES.map(readManual).join('\n');
    expect(manual).not.toMatch(/e\.g\. "last 7 days"|a value missing|status bar at the bottom|Excel, CSV or PDF/);
  });
});

describe('checking page drafts before the person sees them', () => {
  const page = (root: unknown, route = '/machines') => ({ name: 'Machines', route, draft: { schemaVersion: 2, id: 'p_1', version: 1, route, state: {}, dataSources: [], root } });

  it('finds props the page would refuse to show, but leaves values worked out from {{ }} to the page', () => {
    const root = {
      id: 'root',
      type: 'stack',
      props: { direction: 'sideways' },
      children: [
        { id: 'title', type: 'text', props: { value: 42 } },
        { id: 'count', type: 'text', props: { value: '{{ ds.ds_m.length }}' } },
        { id: 'big', type: 'visual', props: { visualId: 'vis_1', height: '{{ state.h }}' } },
        { id: 'title', type: 'button', props: { label: 'Go' }, children: [{ id: 'inner', type: 'text', props: { value: 'x' } }] },
        { id: 'odd', type: 'banner', props: {} },
      ],
    };
    const problems = checkChanges([{ method: 'POST', path: '/pages', body: page(root, '/'), summary: 'Page' }]);
    // (the body schema also refuses the unknown block type on its own)
    expect(problems).toEqual(expect.arrayContaining([
      expect.stringMatching(/route "\/" is the app's start page/),
      expect.stringMatching(/block "root" \(stack\): props\.direction: /),
      expect.stringMatching(/block "title" \(text\): props\.value: /),
      'Change 1 (Create a page): two blocks share the id "title"',
      expect.stringMatching(/block "title" \(button\) can't hold children/),
      expect.stringMatching(/block "odd": there is no block type "banner"/),
    ]));
    expect(problems.filter((p) => p.includes('"count"') || p.includes('"big"'))).toEqual([]);
    // A starter is built by the server, so there is nothing to check yet
    expect(checkChanges([{ method: 'POST', path: '/pages', body: { name: 'M', route: '/m', draft: { $starter: 'page', template: 'CRUD list', entity: 'machines' } }, summary: 'Page' }])).toEqual([]);
    expect(checkChanges([{ method: 'PUT', path: '/pages/p_1', body: { ...page({ id: 'root', type: 'stack', props: {}, children: [] }), expectedVersion: 3 }, summary: 'Page' }])).toEqual([]);
  });
});

describe('secrets in what the app hands back', () => {
  it('never reach the assistant, while the rest of the reply does', () => {
    const reply = { id: 'lc_1', name: 'Press push', pushToken: 'lp_abc123', config: { headers: [{ name: 'X-Key', value: 'v' }], password: 'pw' }, maxTokens: 5, tokens: ['a'] };
    const gist = replyGist(reply);
    expect(gist).toContain('"id":"lc_1"');
    expect(gist).not.toMatch(/lp_abc123|"pw"/);
    expect(gist).toContain('"pushToken":"(secret, not shown to the assistant)"');
    expect(withoutSecrets({ token: 'inv_1', role: 'editor' })).toEqual({ token: '(secret, not shown to the assistant)', role: 'editor' });
    // Names that only look similar are left alone
    expect(gist).toContain('"maxTokens":5');
  });
});
