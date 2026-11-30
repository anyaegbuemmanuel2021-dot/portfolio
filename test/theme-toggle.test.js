import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import vm from 'node:vm';

const root = process.cwd();
const read = (path) => readFileSync(join(root, path), 'utf8');

function runTheme(savedTheme = 'dark') {
  const listeners = {};
  const attributes = {};
  const storage = new Map(savedTheme == null ? [] : [['theme', savedTheme]]);
  const icon = { className: '' };
  const button = {
    attributes: {},
    addEventListener(type, callback) { listeners[type] = callback; },
    setAttribute(name, value) { this.attributes[name] = value; },
    querySelector(selector) { return selector === 'i' ? icon : null; }
  };
  const document = {
    documentElement: {
      setAttribute(name, value) { attributes[name] = value; },
      getAttribute(name) { return attributes[name] || null; }
    },
    getElementById(id) { return id === 'themeToggle' ? button : null; }
  };
  const localStorage = {
    getItem(key) { return storage.has(key) ? storage.get(key) : null; },
    setItem(key, value) { storage.set(key, String(value)); }
  };
  assert.ok(existsSync(join(root, 'public/assets/js/theme.js')), 'shared theme controller must exist and handle the theme toggle');
  vm.runInNewContext(read('public/assets/js/theme.js'), { document, localStorage });
  return { attributes, storage, button, icon, listeners };
}

test('article theme toggle switches both ways, updates its accessible label and persists the choice', () => {
  const state = runTheme('dark');
  assert.equal(state.attributes['data-theme'], 'dark');
  assert.equal(typeof state.listeners.click, 'function');
  state.listeners.click();
  assert.equal(state.attributes['data-theme'], 'light');
  assert.equal(state.storage.get('theme'), 'light');
  assert.match(state.button.attributes['aria-label'], /dark mode/i);
  assert.match(state.icon.className, /fa-moon/);
  state.listeners.click();
  assert.equal(state.attributes['data-theme'], 'dark');
  assert.equal(state.storage.get('theme'), 'dark');
  assert.match(state.button.attributes['aria-label'], /light mode/i);
  assert.match(state.icon.className, /fa-sun/);
});

test('invalid or missing saved theme safely defaults to dark mode', () => {
  assert.equal(runTheme('unknown').attributes['data-theme'], 'dark');
  assert.equal(runTheme(null).attributes['data-theme'], 'dark');
});

test('article listing and individual article pages both load the shared theme controller', () => {
  for (const page of ['public/articles.html', 'public/article.html']) {
    assert.match(read(page), /assets\/js\/theme\.js/);
  }
});
