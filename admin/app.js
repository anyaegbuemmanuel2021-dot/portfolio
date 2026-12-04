import { h, $, api, session, toast, modal, confirmBox, form, table, badge, fmtDate, bytes, lineChart, navigationLinkAttributes, dashboardWarnings } from './ui.js';
import { contentView, articlesView, categoriesTab, mediaView, leadsView, emailView, adsView, analyticsView, socialPostsView } from './views.js';
const app = $('#app');
const NAV = [['dashboard', 'Dashboard', '▦'], ['content', 'Website content', '✎'], ['articles', 'Articles', '▤'], ['social', 'Social publishing', '◉'], ['media', 'Media', '▧'], ['leads', 'Leads & CRM', '☎'], ['email', 'Email', '✉'], ['ads', 'Advertising', '₦'], ['analytics', 'Visitor intelligence', '↗'], ['system', 'Security & system', '⚙']];
session.onExpire = () => { session.admin = null; renderLogin('Your session expired. Please sign in again.'); };

// ---------- login / reset ----------
function renderLogin(note) {
  const reset = (location.hash.match(/^#reset=(.+)$/) || [])[1]; 
  const email = h('input', { type: 'email', id: 'em', autocomplete: 'username', required: true }), pw = h('input', { type: 'password', id: 'pw', autocomplete: 'current-password', required: true, 'aria-describedby': 'password-visibility-help' });
  const passwordWrap = h('div', { class: 'password-field' }, pw);
  const togglePassword = h('button', { class: 'password-toggle', type: 'button', 'aria-label': 'Show password', 'aria-controls': 'pw', 'aria-pressed': 'false', title: 'Show password', onclick: () => {
    const visible = pw.type === 'password';
    pw.type = visible ? 'text' : 'password';
    togglePassword.textContent = visible ? 'Hide' : 'Show';
    togglePassword.setAttribute('aria-label', visible ? 'Hide password' : 'Show password');
    togglePassword.setAttribute('aria-pressed', String(visible));
    togglePassword.title = visible ? 'Hide password' : 'Show password';
  } }, 'Show');
  passwordWrap.append(togglePassword);
  const msg = h('div', { class: 'err', role: 'alert' }, note || '');
  if (reset) { const np = h('input', { id: 'reset-new-password', type: 'password', autocomplete: 'new-password', minlength: '12', maxlength: '200' }); app.replaceChildren(h('div', { class: 'login' }, h('h1', {}, 'Set a new password'), h('label', {}, 'New password (12+ chars, upper, lower, digit)'), passwordVisibility(np, 'new password'), msg, h('button', { class: 'btn primary', onclick: async () => { try { await api('POST', '/auth/reset', { token: reset, password: np.value }); history.replaceState(null, '', '/admin/'); toast('Password updated. Sign in.', 'ok'); renderLogin(); } catch (e) { msg.textContent = e.message; } } }, 'Update password'))); return; }
  const go = async ev => { ev.preventDefault(); msg.textContent = ''; try { const r = await api('POST', '/auth/login', { email: email.value, password: pw.value }); session.csrf = r.data.csrf; session.admin = r.data.admin; start(); } catch (e) { msg.textContent = e.message; } };
  app.replaceChildren(h('div', { class: 'login' }, h('h1', {}, 'Admin sign in'),
    h('form', { onsubmit: go }, h('label', { for: 'em' }, 'Email'), email, h('label', { for: 'pw' }, 'Password'), passwordWrap, msg,
      h('div', { class: 'row' }, h('button', { class: 'btn primary', type: 'submit' }, 'Sign in'), h('button', { class: 'btn', type: 'button', onclick: async () => { if (!email.value) { msg.textContent = 'Enter your email first.'; return; } await api('POST', '/auth/forgot', { email: email.value }).catch(() => {}); toast('If that account exists, a reset link was sent.', 'ok'); } }, 'Forgot password')))));
  email.focus();
}

// ---------- shell + router ----------
function shell(content) {
  const activeRoute = route()[0];
  const activeItem = NAV.find(([key]) => key === activeRoute);
  let menuToggle;
  function closeNav() {
    side.classList.remove('open');
    scrim.classList.remove('open');
    menuToggle?.setAttribute('aria-expanded', 'false');
  }
  const navGroup = (label, keys) => h('section', { class: 'nav-group', 'aria-label': label },
    h('p', { class: 'nav-group-label' }, label),
    ...keys.map(key => {
      const item = NAV.find(([routeKey]) => routeKey === key);
      if (!item) return null;
      const [routeKey, title, symbol] = item;
      return h('a', { ...navigationLinkAttributes(routeKey, activeRoute), onclick: closeNav },
        h('span', { class: 'nav-icon', 'aria-hidden': 'true' }, symbol),
        h('span', { class: 'nav-label' }, title)
      );
    })
  );
  const side = h('nav', { id: 'admin-navigation', class: 'side', 'aria-label': 'Main navigation' },
    h('div', { class: 'side-brand' },
      h('a', { class: 'admin-brand', href: '#/dashboard', 'aria-label': 'Portfolio admin dashboard' },
        h('span', { class: 'admin-brand-mark', 'aria-hidden': 'true' }, 'P'),
        h('span', { class: 'admin-brand-copy' }, h('strong', {}, 'Portfolio'), h('small', {}, 'CONTROL STUDIO'))
      )
    ),
    h('div', { class: 'nav-groups' },
      navGroup('Overview', ['dashboard']),
      navGroup('Workspace', ['content', 'articles', 'social', 'media']),
      navGroup('Business', ['leads', 'email', 'ads']),
      navGroup('Insights', ['analytics', 'system'])
    ),
    h('div', { class: 'side-footer' },
      h('a', { class: 'nav nav-utility', href: '/', target: '_blank', rel: 'noopener' },
        h('span', { class: 'nav-icon', 'aria-hidden': 'true' }, '↗'),
        h('span', { class: 'nav-label' }, 'View live site')
      ),
      h('button', { class: 'btn side-signout', onclick: async () => {
        await api('POST', '/auth/logout').catch(() => {});
        session.admin = null;
        renderLogin();
      } }, 'Sign out')
    )
  );
  const scrim = h('div', { class: 'scrim', onclick: closeNav, 'aria-hidden': 'true' });
  menuToggle = h('button', {
    class: 'btn sm top-menu',
    type: 'button',
    'aria-label': 'Open navigation menu',
    'aria-controls': 'admin-navigation',
    'aria-expanded': 'false',
    onclick: () => {
      const open = !side.classList.contains('open');
      side.classList.toggle('open', open);
      scrim.classList.toggle('open', open);
      menuToggle.setAttribute('aria-expanded', String(open));
    }
  }, '☰');
  const top = h('header', { class: 'top' },
    menuToggle,
    h('div', { class: 'top-context' },
      h('span', { class: 'top-eyebrow' }, 'PORTFOLIO CONTROL'),
      h('strong', {}, activeItem?.[1] || 'Dashboard')
    ),
    h('span', { class: 'top-account' }, session.admin?.email || 'Administrator')
  );
  app.replaceChildren(h('div', { class: 'shell' },
    side,
    h('div', { class: 'shell-content' },
      top,
      h('main', { class: 'main', id: 'view', tabindex: '-1' }, content)
    ),
    scrim
  ));
}
const route = () => (location.hash.replace(/^#\/?/, '').split('?')[0] || 'dashboard').split('/');
async function render() {
  if (!session.admin) return renderLogin();
  const [r, a, b] = route(); const qs = (location.hash.split('?')[1] || ''); let v;
  try {
    v = r === 'content' ? contentView(a) : r === 'articles' ? (a === 'categories' ? h('div', {}, h('div', { class: 'row between' }, h('h1', {}, 'Categories'), h('a', { href: '#/articles' }, '← Articles')), h('div', { class: 'panel' }, categoriesTab())) : h('div', {}, h('div', { class: 'row' }, h('a', { class: 'btn sm', href: '#/articles/categories' }, 'Manage categories')), articlesView(a))) : r === 'social' ? socialPostsView(a === 'posts' ? 'posts' : a === 'calendar' ? 'calendar' : 'overview') : r === 'media' ? mediaView() : r === 'leads' ? leadsView() : r === 'email' ? emailView(a, qs) : r === 'ads' ? adsView(a) : r === 'analytics' ? analyticsView() : r === 'system' ? systemView(a) : await dashboard();
  } catch (e) { v = h('p', { class: 'err' }, e.message); }
  shell(v); $('#view').focus({ preventScroll: true }); window.scrollTo(0, 0);
}
window.addEventListener('hashchange', render);

// ---------- dashboard ----------
async function dashboard() {
  const o = (await api('GET', '/system/overview')).data;
  const health = o.health || {};
  const warnings = dashboardWarnings(o);
  const metric = (value, label, note) => h('article', { class: 'dashboard-metric' },
    h('span', { class: 'dashboard-metric-label' }, label),
    h('strong', { class: 'dashboard-metric-value' }, value ?? '—'),
    h('span', { class: 'dashboard-metric-note' }, note)
  );
  const metricGroup = (title, note, items) => h('section', { class: 'dashboard-section' },
    h('div', { class: 'dashboard-section-heading' }, h('h2', {}, title), h('p', {}, note)),
    h('div', { class: 'cards dashboard-metrics' }, ...items)
  );
  const quickAction = (href, label, detail) => h('a', { class: 'dashboard-action', href },
    h('span', { class: 'dashboard-action-title' }, label),
    h('span', { class: 'dashboard-action-detail' }, detail),
    h('span', { class: 'dashboard-action-arrow', 'aria-hidden': 'true' }, '↗')
  );
  return h('div', { class: 'dashboard' },
    h('section', { class: 'dashboard-hero' },
      h('div', {},
        h('p', { class: 'dashboard-eyebrow' }, 'PORTFOLIO CONTROL STUDIO'),
        h('h1', {}, 'Dashboard'),
        h('p', { class: 'dashboard-intro' }, 'A clear view of your audience, content, business activity and platform health.')
      ),
      h('div', { class: 'dashboard-hero-actions' },
        h('a', { class: 'btn primary', href: '#/articles/new' }, 'Create article'),
        h('a', { class: 'btn', href: '#/social/posts' }, 'Social posts')
      )
    ),
    warnings.length
      ? h('section', { class: 'dashboard-alerts', 'aria-label': 'Operational alerts' },
          ...warnings.map(w => h('a', { class: 'notice dashboard-alert', href: w.href, 'data-alert': w.id },
            h('span', { class: 'dashboard-alert-mark', 'aria-hidden': 'true' }, '!'),
            h('span', { class: 'dashboard-alert-message' }, w.message),
            h('span', { class: 'dashboard-alert-arrow', 'aria-hidden': 'true' }, '↗')
          ))
        )
      : h('p', { class: 'dashboard-healthy', role: 'status' }, 'No outstanding operational warnings were reported.'),
    metricGroup('Audience & content', 'Portfolio activity over the last 30 days.', [
      metric(o.visitors, 'Unique visitors', 'Last 30 days'),
      metric(o.page_views, 'Page views', 'Last 30 days'),
      metric(o.articles?.published, 'Published articles', 'Live on your portfolio'),
      metric(o.articles?.draft, 'Draft articles', 'Not yet published'),
      metric(o.articles?.views, 'Article views', 'Tracked readership'),
      metric(o.project_views, 'Project views', 'Tracked project interest')
    ]),
    metricGroup('Business activity', 'Lead pipeline and email delivery totals.', [
      metric(o.contact_submissions, 'Contact submissions', 'Website inquiries'),
      metric(o.leads?.new, 'New leads', 'Awaiting qualification'),
      metric(o.leads?.qualified, 'Qualified leads', 'In your pipeline'),
      metric(o.leads?.converted, 'Converted leads', 'Marked as won'),
      metric((o.email?.sent ?? 0) + ' / ' + (o.email?.failed ?? 0), 'Emails sent / failed', 'Provider-reported totals')
    ]),
    metricGroup('Advertising', 'Advertising activity reported by the existing system.', [
      metric(o.ads?.impressions, 'Ad impressions', 'Recorded impressions'),
      metric(o.ads?.clicks, 'Ad clicks', 'Recorded clicks')
    ]),
    h('div', { class: 'grid2 dashboard-detail-grid' },
      h('section', { class: 'panel dashboard-chart-panel' },
        h('div', { class: 'dashboard-panel-heading' }, h('h2', {}, 'Traffic trend'), h('span', { class: 'dashboard-panel-note' }, 'Last 30 days')),
        lineChart(o.series || [], [{ k: 'views', color: '#d1ad70', label: 'Views' }, { k: 'visitors', color: '#4bb8ae', label: 'Visitors' }])
      ),
      h('section', { class: 'panel dashboard-health-panel' },
        h('div', { class: 'dashboard-panel-heading' }, h('h2', {}, 'System health'), h('a', { href: '#/system/security' }, 'View system')),
        h('dl', { class: 'kv' },
          h('dt', {}, 'Database'), h('dd', {}, health.database || 'Unknown'),
          h('dt', {}, 'Media storage'), h('dd', {}, (o.storage?.media_files ?? '—') + ' files · ' + bytes(o.storage?.media_bytes) + ' · ' + (o.storage?.provider || 'unknown')),
          h('dt', {}, 'Last backup'), h('dd', {}, o.backup ? fmtDate(o.backup.created_at) + ' · ' + o.backup.status : 'No backup recorded'),
          h('dt', {}, 'Email provider'), h('dd', {}, health.email_provider || 'Unknown'),
          h('dt', {}, 'AI assistant'), h('dd', {}, health.ai || 'Unknown'),
          h('dt', {}, 'Migrations'), h('dd', {}, health.migrations_pending ? health.migrations_pending + ' pending' : 'Up to date')
        ),
        db_bar(o.storage?.db_bytes)
      )
    ),
    h('div', { class: 'grid2 dashboard-detail-grid' },
      h('section', { class: 'panel' },
        h('div', { class: 'dashboard-panel-heading' }, h('h2', {}, 'Recent leads'), h('a', { href: '#/leads' }, 'Open CRM')),
        table([
          { label: 'Name', render: l => h('a', { href: '#/leads' }, l.name) },
          { label: 'Status', render: l => badge(l.status) },
          { label: 'Received', render: l => fmtDate(l.created_at) }
        ], o.recent_leads || [], { empty: 'No leads have been recorded yet.' })
      ),
      h('section', { class: 'panel dashboard-quick-actions' },
        h('div', { class: 'dashboard-panel-heading' }, h('h2', {}, 'Quick access'), h('span', { class: 'dashboard-panel-note' }, 'Common tasks')),
        quickAction('#/content/projects', 'Manage projects', 'Update portfolio work'),
        quickAction('#/articles', 'Manage articles', 'Write and publish content'),
        quickAction('#/media', 'Media library', 'Browse uploaded assets'),
        quickAction('#/leads', 'Open leads & CRM', 'Review business inquiries')
      )
    )
  );
}
const db_bar = b => b == null ? null : h('div', {}, h('div', { class: 'help' }, `Neon free tier ≈ 0.5–1 GB (verify current limits): ${(b / 1073741824 * 100).toFixed(1)}% of 1 GB`), h('progress', { max: 100, value: Math.min(100, b / 1073741824 * 100), 'aria-label': 'Database usage' }));

// Reusable, keyboard-accessible visibility control for password inputs.
function passwordVisibility(input, description) {
  const toggle = h('button', {
    class: 'password-toggle', type: 'button',
    'aria-label': 'Show ' + description,
    'aria-controls': input.id,
    'aria-pressed': 'false',
    onclick: () => {
      const visible = input.type === 'password';
      input.type = visible ? 'text' : 'password';
      toggle.textContent = visible ? 'Hide' : 'Show';
      toggle.setAttribute('aria-label', (visible ? 'Hide ' : 'Show ') + description);
      toggle.setAttribute('aria-pressed', String(visible));
    }
  }, 'Show');
  const wrap = h('div', { class: 'password-field' }, input, toggle);
  return wrap;
}

// ---------- security & system ----------
function systemView(tab = 'security') {
  const tabs = { security: 'Security', backups: 'Backups & migration', audit: 'Audit & logs' }; const body = h('div', { class: 'panel' });
  const views = {
    security: async () => {
      const posture = (await api('GET', '/system/security-status')).data.checks || []; const ss = (await api('GET', '/auth/sessions')).data; const cur = h('input', { id: 'system-current-password', type: 'password', autocomplete: 'current-password', 'aria-label': 'Current password' }), nxt = h('input', { id: 'system-new-password', type: 'password', autocomplete: 'new-password', 'aria-label': 'New password' });
      {
        body.append(h('section', { class: 'security-posture', 'aria-label': 'Security posture' }, h('h2', {}, 'Security posture'), h('p', { class: 'help' }, 'Configuration checks only. No secret values are displayed.'), h('div', { class: 'security-check-grid' }, ...posture.map(c => h('article', { class: 'security-check ' + c.status }, h('div', { class: 'row between' }, h('strong', {}, c.label), badge(c.status)), h('p', {}, c.detail))))), h('h2', {}, 'Change password'), h('label', {}, 'Current password'), passwordVisibility(cur, 'current password'), h('label', {}, 'New password (12+ chars, upper, lower, digit)'), passwordVisibility(nxt, 'new password'), h('p', {}, h('button', { class: 'btn primary', onclick: async () => { await api('POST', '/auth/password', { current: cur.value, next: nxt.value }).then(() => { toast('Password changed; other sessions signed out', 'ok'); cur.value = nxt.value = ''; }, e => toast(e.message, 'bad')); } }, 'Change password')),
          h('h2', {}, 'Active sessions'), table([{ label: 'Device', k: 'user_agent' }, { label: 'Signed in', render: s => fmtDate(s.created_at) }, { label: 'Last seen', render: s => fmtDate(s.last_seen_at) }, { label: '', render: s => s.current ? badge('ok') : '' }], ss), h('p', {}, h('button', { class: 'btn', onclick: async () => { await api('POST', '/auth/sessions/revoke-others'); toast('Other sessions revoked', 'ok'); render(); } }, 'Sign out other sessions')));
      }
    },
    backups: async () => {
      const hist = (await api('GET', '/backups')).data; const mg = (await api('GET', '/migrations')).data;
      body.append(h('h2', {}, 'Download a full database backup'), h('p', { class: 'help' }, 'A JSON export of every table (includes password hashes and leads — store it privately). Sessions and reset tokens are excluded. Media files are separate: use npm run media-migrate or your object-storage tools.'), h('button', { class: 'btn primary', onclick: async () => { try { const { blob, checksum } = await api('POST', '/backups/export', undefined, { blob: true }); const a = h('a', { href: URL.createObjectURL(blob), download: `portfolio-backup-${new Date().toISOString().slice(0, 10)}.json` }); document.body.append(a); a.click(); a.remove(); toast('Backup downloaded. SHA-256: ' + (checksum || '').slice(0, 12) + '…', 'ok'); } catch (e) { toast(e.message, 'bad'); } } }, 'Export backup (JSON)'),
        h('h2', {}, 'History'), table([{ label: 'When', render: b => fmtDate(b.created_at) }, { label: 'Kind', k: 'kind' }, { label: 'Status', render: b => badge(b.status) }, { label: 'Size', render: b => bytes(b.size_bytes) }, { label: 'SHA-256', render: b => (b.checksum || '').slice(0, 12) }], hist, { empty: 'No backups yet.' }),
        h('h2', {}, 'Migrations'), h('p', {}, `${mg.applied.length} applied · ${mg.pending.length} pending${mg.drift.length ? ' · DRIFT: ' + mg.drift.join(', ') : ''}`), table([{ label: 'Version', k: 'version' }, { label: 'Name', k: 'name' }, { label: 'Applied', render: m => fmtDate(m.applied_at) }], mg.applied),
        h('h2', {}, 'Move to another PostgreSQL host'), h('p', { class: 'help' }, 'Restoring into another database is done from the command line for safety: npm run migrate, npm run import — see docs/MIGRATION.md.'), h('h2', {}, 'Data retention'), h('button', { class: 'btn', onclick: async () => { if (await confirmBox('Delete analytics older than the retention period and logs older than 30 days?', 'Purge')) await api('POST', '/system/purge').then(r => toast(`Purged ${r.data.purged_rows} rows`, 'ok'), e => toast(e.message, 'bad')); } }, 'Purge old analytics'));
    },
    audit: async () => { const a = (await api('GET', '/system/audit')).data, s = (await api('GET', '/system/security-events')).data, l = (await api('GET', '/system/logs')).data; body.append(h('h2', {}, 'Audit log'), table([{ label: 'When', render: x => fmtDate(x.created_at) }, { label: 'Admin', k: 'email' }, { label: 'Action', k: 'action' }, { label: 'Entity', k: 'entity' }], a), h('h2', {}, 'Security events'), table([{ label: 'When', render: x => fmtDate(x.created_at) }, { label: 'Type', k: 'type' }, { label: 'Email', k: 'email' }], s), h('h2', {}, 'Application warnings/errors'), table([{ label: 'When', render: x => fmtDate(x.created_at) }, { label: 'Level', k: 'level' }, { label: 'Message', k: 'message' }], l, { empty: 'None.' })); },
  };
  views[tab]?.().catch(e => body.append(h('p', { class: 'err' }, e.message)));
  return h('div', {}, h('h1', {}, 'Security & system'), h('div', { class: 'tabs', role: 'tablist' }, Object.entries(tabs).map(([k, l]) => h('a', { class: 'btn', role: 'tab', 'aria-selected': String(k === tab), href: '#/system/' + k }, l))), body);
}

let sessionRefreshTimer = null;
function keepAdminSessionFresh() {
  if (sessionRefreshTimer) return;
  const refresh = async () => {
    if (!session.admin || document.visibilityState !== 'visible') return;
    try {
      const r = await api('GET', '/auth/me', undefined, { quiet: true });
      session.csrf = r.data.csrf;
      session.admin = r.data.admin;
    } catch (error) {
      if (error.status === 401) session.onExpire();
    }
  };
  // Refresh well inside the server's 60-minute idle window while the admin
  // dashboard is actively open. The server's absolute session expiry remains
  // unchanged, and hidden tabs do not generate background traffic.
  sessionRefreshTimer = setInterval(refresh, 10 * 60 * 1000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') refresh();
  });
}
async function start() { keepAdminSessionFresh(); await render(); }
(async () => { try { const r = await api('GET', '/auth/me', undefined, { quiet: true }); session.csrf = r.data.csrf; session.admin = r.data.admin; await start(); } catch { /* not signed in */ render(); } })();
