import test from 'node:test';
import assert from 'node:assert/strict';
import { dashboardWarnings } from '../admin/dashboard.js';

test('dashboard warnings identify email, cookie, migration and backup risks with useful destinations', () => {
  const warnings = dashboardWarnings({
    email: { real_delivery: false },
    health: { https_cookie_secure: false, migrations_pending: 2 },
    backup: null,
  });
  assert.deepEqual(warnings.map(({ id, href }) => [id, href]), [
    ['email-delivery', '#/email/logs'],
    ['secure-cookie', '#/system/security'],
    ['pending-migrations', '#/system/backups'],
    ['missing-backup', '#/system/backups'],
  ]);
});

test('dashboard does not show operational warnings for healthy overview data', () => {
  assert.deepEqual(dashboardWarnings({
    email: { real_delivery: true },
    health: { https_cookie_secure: true, migrations_pending: 0 },
    backup: { status: 'complete' },
  }), []);
});
