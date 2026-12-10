import test from 'node:test';
import assert from 'node:assert/strict';
import { splitProjectDescription } from '../server/lib/project-description.js';

test('project descriptions split overview, problem, contribution and results headings', () => {
  const result = splitProjectDescription('Overview paragraph.\n\n## The problem\nFragmented workflow.\n\n### My contribution\nBuilt the interface.\n\n## Impact\nFaster completion.');
  assert.equal(result.overview, 'Overview paragraph.');
  assert.deepEqual(result.sections.map(({ key, title, body }) => ({ key, title, body })), [
    { key: 'problem', title: 'The problem', body: 'Fragmented workflow.' },
    { key: 'contribution', title: 'My contribution', body: 'Built the interface.' },
    { key: 'results', title: 'Results', body: 'Faster completion.' },
  ]);
});

test('unstructured descriptions remain an overview and empty sections are omitted', () => {
  assert.deepEqual(splitProjectDescription('A single plain description.'), { overview: 'A single plain description.', sections: [] });
  assert.deepEqual(splitProjectDescription('## The problem\n\n## Results\nOutcome.'), { overview: '', sections: [{ key: 'results', title: 'Results', body: 'Outcome.' }] });
});
