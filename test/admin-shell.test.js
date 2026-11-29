import test from 'node:test';
import assert from 'node:assert/strict';
import { navigationLinkAttributes } from '../admin/ui.js';

test('navigation link exposes the active route accessibly', () => {
  assert.deepEqual(navigationLinkAttributes('social', 'social'), {
    class: 'nav nav-link',
    href: '#/social',
    'aria-current': 'page',
  });
});

test('navigation link does not mark an inactive route as current', () => {
  assert.deepEqual(navigationLinkAttributes('articles', 'dashboard'), {
    class: 'nav nav-link',
    href: '#/articles',
    'aria-current': undefined,
  });
});
