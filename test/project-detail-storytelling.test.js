import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const source = await readFile(new URL('../public/assets/js/project-detail.js', import.meta.url), 'utf8');

function element(tagName) {
  return {
    tagName: tagName.toUpperCase(), className: '', textContent: '', children: [], childNodes: [],
    appendChild(child) { this.children.push(child); this.childNodes.push(child); return child; },
    replaceChildren(...children) { this.children = [...children]; this.childNodes = [...children]; },
    setAttribute() {},
  };
}

async function renderProject(description) {
  const root = element('div');
  const document = { title: '', getElementById(id) { return id === 'projectDetail' ? root : null; }, createElement: element };
  const window = { PortfolioAPI: { get: async () => ({ data: { title: 'Case study', summary: 'A short summary', description, tags: ['Node.js'] } }) } };
  vm.runInNewContext(source, { document, window, location: { pathname: '/projects/case-study' }, URL, Promise });
  await new Promise(resolve => setImmediate(resolve));
  const findAll = (node, tag) => [ ...(node.tagName === tag ? [node] : []), ...node.children.flatMap(child => findAll(child, tag)) ];
  return { headings: findAll(root, 'H2').map(node => node.textContent), paragraphs: findAll(root, 'P').map(node => node.textContent) };
}

test('project detail separates problem, contribution and results from the overview', async () => {
  const rendered = await renderProject('Overview paragraph.\n\n## The problem\nThe workflow was fragmented.\n\n## My contribution\nI built the core interface.\n\n## Results\nThe workflow became clearer.');
  assert.deepEqual(rendered.headings.slice(0, 4), ['Overview', 'The problem', 'My contribution', 'Results']);
  assert.ok(rendered.paragraphs.some(text => text.includes('Overview paragraph.')));
  assert.ok(rendered.paragraphs.some(text => text.includes('The workflow was fragmented.')));
  assert.ok(rendered.paragraphs.some(text => text.includes('I built the core interface.')));
  assert.ok(rendered.paragraphs.some(text => text.includes('The workflow became clearer.')));
});
