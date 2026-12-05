import { h, api, toast, modal, confirmBox, form, table, badge, pager, fmtDate, bytes, lineChart, session, replaceChildren } from './ui.js';
const T = (k, label, extra = {}) => ({ k, label, ...extra });
const PUB = T('is_published', 'Published', { type: 'bool', def: true }), ORD = T('sort_order', 'Order', { type: 'number' });
export const pickImage = () => new Promise(res => { let done = false; const fin = u => { if (!done) { done = true; res(u); } }; const box = h('div', {}); const m = modal('Choose media', box, { onClose: () => fin(null) }); mediaGrid(box, { type: 'image', pick: f => { fin(f.url); m.close(); } }); });
const opt = { pickImage };

// ---------- generic CRUD manager (content, ads, email templates …) ----------
function crud(entity, fields, cols, { title, sortable, revisions, extraActions, canCreate = true } = {}) {
  const root = h('div', {}); const state = { q: '' };
  async function load() {
    const r = await api('GET', `/admin/${entity}?limit=200&q=${encodeURIComponent(state.q)}`); const rows = r.data;
    const t = table([...cols, { label: '', actions: true, render: row => h('div', { class: 'row' },
      sortable && h('button', { class: 'btn sm', 'aria-label': 'Move up', onclick: () => move(rows, row, -1) }, '↑'), sortable && h('button', { class: 'btn sm', 'aria-label': 'Move down', onclick: () => move(rows, row, 1) }, '↓'),
      extraActions?.(row, load), h('button', { class: 'btn sm', onclick: () => edit(row) }, 'Edit'), h('button', { class: 'btn sm danger', onclick: async () => { if (await confirmBox('Delete this item permanently?')) { await api('DELETE', `/admin/${entity}/${row.id}`).then(() => { toast('Deleted', 'ok'); load(); }, e => toast(e.message, 'bad')); } } }, 'Delete')) }], rows);
    root.replaceChildren(h('div', { class: 'row between' }, h('input', { class: 'grow', type: 'search', placeholder: 'Search…', 'aria-label': 'Search', value: state.q, oninput: e => { clearTimeout(state.t); state.t = setTimeout(() => { state.q = e.target.value; load(); }, 300); } }), canCreate && h('button', { class: 'btn primary', onclick: () => edit(null) }, '+ New')), h('div', { style: undefined }, t));
  }
  async function move(rows, row, d) { const ids = rows.map(r => r.id), i = ids.indexOf(row.id), j = i + d; if (j < 0 || j >= ids.length) return; [ids[i], ids[j]] = [ids[j], ids[i]]; await api('POST', `/admin/${entity}/reorder`, { ids }); load(); }
  function edit(row) {
    const f = form(fields, row || {}, opt); const body = h('div', {}, f.el);
    const save = h('button', { class: 'btn primary', onclick: async () => { f.setErrors(); save.disabled = true; try { const d = f.get(); for (const k in d) if (d[k] === '' ) d[k] = null; row ? await api('PUT', `/admin/${entity}/${row.id}`, d) : await api('POST', `/admin/${entity}`, d); m.close(); toast('Saved', 'ok'); load(); } catch (e) { f.setErrors(e.details); toast(e.message, 'bad'); } save.disabled = false; } }, 'Save');
    body.append(h('div', { class: 'row' }, save, h('button', { class: 'btn', onclick: () => m.close() }, 'Cancel'), row && revisions && h('button', { class: 'btn', onclick: () => history(row, m) }, 'History')));
    const m = modal((row ? 'Edit ' : 'New ') + (title || entity), body);
  }
  async function history(row, parent) { const r = (await api('GET', `/admin/${entity}/${row.id}/revisions`)).data; const b = h('div', {}, r.length ? r.map(v => h('div', { class: 'row between' }, h('span', {}, fmtDate(v.created_at)), h('button', { class: 'btn sm', onclick: async () => { if (await confirmBox('Restore this earlier version?', 'Restore')) { await api('POST', `/admin/${entity}/${row.id}/restore/${v.id}`); m2.close(); parent.close(); toast('Restored', 'ok'); load(); } } }, 'Restore'))) : h('p', { class: 'muted' }, 'No earlier versions yet.')); const m2 = modal('Version history', b); }
  load().catch(e => toast(e.message, 'bad')); return root;
}
const pubBadge = r => badge(r.is_published ? 'published' : 'draft');
export const contentTabs = {
  settings: () => { const root = h('div', {}); api('GET', '/admin/settings').then(s => { const f = form([T('site_title', 'Site title'), T('site_tagline', 'Tagline'), T('project_count', 'Projects completed / builds shown on homepage (before +)', { type: 'number', help: 'Edit the number shown before the plus sign on the homepage. The public site displays it as 12+.' }), T('contact_email', 'Public contact email'), T('contact_phone', 'Public phone number'), T('contact_location', 'Public location'), T('education', 'Education / institution'), T('portfolio_url', 'Portfolio URL', { help: 'Updates every Portfolio link and displayed portfolio address across the public website. It does not change your hosting domain.' }), T('whatsapp_number', 'WhatsApp number (digits, with country code)', { help: 'Used by the site; lead hand-off uses WHATSAPP_NUMBER on the server.' }), T('footer_tagline', 'Footer tagline'), T('footer_text', 'Footer text'), T('contact_intro', 'Contact page introduction', { type: 'textarea' }), T('service_cta_title', 'Services call-to-action title'), T('service_cta_body', 'Services call-to-action text', { type: 'textarea' }), T('about_story_1', 'About story paragraph 1', { type: 'textarea', rows: 3 }), T('about_story_2', 'About story paragraph 2', { type: 'textarea', rows: 3 }), T('about_story_3', 'About story paragraph 3', { type: 'textarea', rows: 3 }), T('about_story_4', 'About story paragraph 4', { type: 'textarea', rows: 3 }), T('certifications_json', 'Certifications (JSON array)', { type: 'textarea', rows: 5, help: 'JSON array with title and issuer fields.' }), T('pricing_json', 'Pricing cards (JSON array)', { type: 'textarea', rows: 8, help: 'Each item: title, icon, price, description, features (array), popular (boolean).' }), T('process_json', 'Process cards (JSON array)', { type: 'textarea', rows: 8, help: 'Each item: title, icon, description.' }), T('seo_default_title', 'Default SEO title'), T('seo_default_description', 'Default SEO description', { type: 'textarea' }), T('canonical_base', 'Canonical base URL', { help: 'e.g. https://yourname.com.ng — used in sitemap.' }), T('page_home_visible', 'Show Home page', { type: 'bool', def: true }), T('page_about_visible', 'Show About page', { type: 'bool', def: true }), T('page_projects_visible', 'Show Projects page', { type: 'bool', def: true }), T('page_services_visible', 'Show Services page', { type: 'bool', def: true }), T('page_articles_visible', 'Show Articles page', { type: 'bool', def: true }), T('page_contact_visible', 'Show Contact page', { type: 'bool', def: true })], s.data); root.append(f.el, h('button', { class: 'btn primary', onclick: async () => { await api('PUT', '/admin/settings', f.get()).then(() => toast('Saved', 'ok'), e => toast(e.message, 'bad')); } }, 'Save settings')); }); return root; },
  biography: () => { const root = h('div', {}); api('GET', '/admin/biography').then(s => {
    const data = s.data || {}; const f = form([T('headline', 'Headline'), T('body', 'Biography', { type: 'textarea', rows: 8 }), T('photo_url', 'Profile photo URL', { type: 'image' }), T('cv_url', 'CV / résumé URL', { type: 'text', help: 'Upload a PDF or DOCX below, or choose an existing file from Media.' })], data, opt);
    const photoFile = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp,image/gif', class: 'sr', 'aria-label': 'Upload profile photo' });
    const cvFile = h('input', { type: 'file', accept: 'application/pdf,.pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,.docx', class: 'sr', 'aria-label': 'Upload CV' });
    const upload = async (input, key) => { const file = input.files?.[0]; if (!file) return; try { const r = await api('POST', '/media/upload', file, { raw: true, filename: file.name }); const target = f.el.querySelector('[name="' + key + '"]'); if (target) { target.value = r.data.url; target.dispatchEvent(new Event('input', { bubbles: true })); target.dispatchEvent(new Event('change', { bubbles: true })); target.focus(); } toast('Uploaded. Select Save profile to publish the new ' + (key === 'photo_url' ? 'profile photo' : 'CV') + '.', 'ok'); } catch (e) { toast(e.message, 'bad'); } finally { input.value = ''; } };
    photoFile.onchange = () => upload(photoFile, 'photo_url'); cvFile.onchange = () => upload(cvFile, 'cv_url');
    root.append(h('h2', {}, 'Profile and CV'), f.el, h('div', { class: 'row' }, h('label', { class: 'btn', }, 'Upload new profile photo', photoFile), h('label', { class: 'btn', }, 'Upload new CV / résumé', cvFile), h('button', { class: 'btn primary', onclick: async () => { f.setErrors(); await api('PUT', '/admin/biography', f.get()).then(() => toast('Profile saved', 'ok'), e => { f.setErrors(e.details); toast(e.message, 'bad'); }); } }, 'Save profile')));
  }).catch(e => root.append(h('p', { class: 'err' }, e.message))); return root; },
  services: () => crud('services', [T('title', 'Title', { required: true }), T('slug', 'Slug (auto)'), T('summary', 'Summary'), T('description', 'Description', { type: 'textarea', rows: 6 }), T('tags', 'Feature bullets (comma-separated)', { type: 'textarea', rows: 3 }), T('icon', 'Icon / emoji'), T('price_note', 'Price note'), ORD, PUB], [{ label: 'Title', k: 'title' }, { label: 'Status', render: pubBadge }], { sortable: 1, revisions: 1, title: 'service' }),
  projects: () => crud('projects', [T('title', 'Title', { required: true }), T('slug', 'Slug (auto)'), T('summary', 'Summary'), T('description', 'Description', { type: 'textarea', rows: 6 }), T('url', 'Live URL / path', { type: 'text' }), T('repo_url', 'Repository URL'), T('category', 'Category', { type: 'select', options: [['portfolio', 'Portfolio & Agency'], ['business', 'Business Sites'], ['ui', 'JS Apps']], help: 'Projects appear under the matching category on the public Projects page.' }), T('tags', 'Tags (comma separated)'), T('cover_url', 'Cover image', { type: 'image' }), T('is_featured', 'Featured', { type: 'bool' }), ORD, PUB], [{ label: 'Title', k: 'title' }, { label: 'Category', k: 'category' }, { label: 'Status', render: pubBadge }], { sortable: 1, revisions: 1, title: 'project' }),
  skills: () => crud('skills', [T('name', 'Name', { required: true }), T('category', 'Category'), T('level', 'Level (0-100)', { type: 'number' }), ORD, PUB], [{ label: 'Skill', k: 'name' }, { label: 'Level', k: 'level' }, { label: 'Status', render: pubBadge }], { sortable: 1, revisions: 1, title: 'skill' }),
  experience: () => crud('experience', [T('role', 'Role', { required: true }), T('organization', 'Organization'), T('location', 'Location'), T('start_date', 'Start'), T('end_date', 'End'), T('description', 'Description', { type: 'textarea' }), ORD, PUB], [{ label: 'Role', k: 'role' }, { label: 'Organization', k: 'organization' }, { label: 'Status', render: pubBadge }], { sortable: 1, revisions: 1, title: 'experience' }),
  testimonials: () => crud('testimonials', [T('author_name', 'Author', { required: true }), T('author_role', 'Role / company'), T('quote', 'Quote', { type: 'textarea', required: true }), T('avatar_url', 'Avatar', { type: 'image' }), T('rating', 'Rating (1-5)', { type: 'number' }), ORD, PUB], [{ label: 'Author', k: 'author_name' }, { label: 'Status', render: pubBadge }], { sortable: 1, revisions: 1, title: 'testimonial' }),
  social: () => crud('social_links', [T('platform', 'Platform', { required: true }), T('url', 'URL', { required: true }), T('icon', 'Icon class'), ORD, PUB], [{ label: 'Platform', k: 'platform' }, { label: 'URL', k: 'url' }, { label: 'Status', render: pubBadge }], { sortable: 1, revisions: 1, title: 'link' }),
  navigation: () => crud('navigation_items', [T('label', 'Label', { required: true }), T('url', 'URL', { required: true }), T('location', 'Location', { type: 'select', options: ['header', 'footer'] }), ORD, PUB], [{ label: 'Label', k: 'label' }, { label: 'URL', k: 'url' }, { label: 'Where', k: 'location' }], { sortable: 1, revisions: 1, title: 'nav item' }),
  sections: () => crud('homepage_sections', [T('key', 'Key (a-z, 0-9, -)', { required: true }), T('title', 'Title'), T('body', 'Body', { type: 'textarea', rows: 6 }), ORD, PUB], [{ label: 'Key', k: 'key' }, { label: 'Title', k: 'title' }, { label: 'Status', render: pubBadge }], { sortable: 1, revisions: 1, title: 'section' }),
  pageContent: () => crud('page_content', [T('page_key', 'Page key (home, about, projects, services, contact, privacy-policy, terms, data-deletion)', { required: true }), T('section_key', 'Section key', { required: true }), T('title', 'Heading / title'), T('body', 'Content (Markdown supported)', { type: 'textarea', rows: 12, help: 'Supports headings, bold, italic, lists and links. HTML is not accepted.' }), T('data', 'Additional structured content (JSON)', { type: 'textarea', rows: 5, help: 'Optional advanced fields for custom page sections.' }), T('image_url', 'Image', { type: 'image' }), T('image_alt', 'Image description'), T('button_text', 'Primary button text'), T('button_url', 'Primary button URL'), T('secondary_button_text', 'Secondary button text'), T('secondary_button_url', 'Secondary button URL'), T('seo_title', 'SEO title'), T('seo_description', 'SEO description', { type: 'textarea', rows: 3 }), T('canonical_url', 'Canonical URL'), ORD, PUB], [{ label: 'Page', k: 'page_key' }, { label: 'Section', k: 'section_key' }, { label: 'Title', k: 'title' }, { label: 'Status', render: pubBadge }], { sortable: 1, revisions: 1, title: 'page content' }),
};
export function contentView(tab = 'settings') {
  const labels = { settings: 'Settings & SEO', biography: 'Biography', services: 'Services', projects: 'Projects', skills: 'Skills', experience: 'Experience', testimonials: 'Testimonials', social: 'Social links', navigation: 'Navigation', sections: 'Homepage sections', pageContent: 'All page content' };
  const body = h('div', { class: 'panel' }, (contentTabs[tab] || contentTabs.settings)());
  return h('div', {}, h('h1', {}, 'Website content'), h('p', { class: 'muted' }, 'Manage database-backed page sections here. The public site renders safe Markdown content; page layout and styling remain in the application.'), h('div', { class: 'tabs', role: 'tablist' }, Object.entries(labels).map(([k, l]) => h('a', { class: 'btn', role: 'tab', 'aria-selected': String(k === tab), href: '#/content/' + k }, l))), body);
}

// ---------- articles ----------
export function articlesView(id) { return id ? articleEditor(id) : articleList(); }
function articleList() {
  const root = h('div', {}), st = { page: 1, status: '', q: '', from: '', to: '', sort: 'updated', category_id: '' }; const list = h('div', {});
  const search = h('input', { class: 'grow', type: 'search', placeholder: 'Search article titles and excerpts…', 'aria-label': 'Search articles', oninput: e => { clearTimeout(st.t); st.t = setTimeout(() => { st.q = e.target.value; st.page = 1; load(); }, 300); } });
  const status = h('select', { class: 'grow', 'aria-label': 'Filter by article status', onchange: e => { st.status = e.target.value; st.page = 1; load(); } }, ['', 'draft', 'published', 'scheduled'].map(s => h('option', { value: s }, s ? s[0].toUpperCase() + s.slice(1) : 'All statuses')));
  const from = h('input', { type: 'date', 'aria-label': 'Updated from', title: 'Updated from', onchange: e => { st.from = e.target.value; st.page = 1; load(); } });
  const category = h('select', { 'aria-label': 'Filter by category', onchange: e => { st.category_id = e.target.value; st.page = 1; load(); } }, h('option', { value: '' }, 'All categories'));
  const to = h('input', { type: 'date', 'aria-label': 'Updated to', title: 'Updated to', onchange: e => { st.to = e.target.value; st.page = 1; load(); } });
  const sort = h('select', { 'aria-label': 'Sort articles', onchange: e => { st.sort = e.target.value; st.page = 1; load(); } }, [['updated','Recently updated'],['oldest','Oldest updated'],['title','Title A–Z']].map(([value,label]) => h('option',{value},label)));
  async function load() {
    const params = new URLSearchParams({ page: String(st.page), limit: '15', sort: st.sort });
    for (const [key, value] of Object.entries({ status: st.status, q: st.q, from: st.from, to: st.to, category_id: st.category_id })) if (value) params.set(key, value);
    try {
      const r = await api('GET', '/admin/articles?' + params.toString());
      list.replaceChildren(table([{ label: 'Title', render: a => h('a', { href: '#/articles/' + a.id }, a.title) }, { label: 'Status', render: a => badge(a.status) }, { label: 'Updated', render: a => fmtDate(a.updated_at) }, { label: '', actions: true, render: a => h('div', { class: 'row' }, a.status === 'published' && h('a', { class: 'btn sm', href: '/articles/' + a.slug, target: '_blank', rel: 'noopener' }, 'View'), h('a', { class: 'btn sm', href: '#/articles/' + a.id, 'aria-label': 'Edit ' + a.title }, 'Edit'), h('button', { class: 'btn sm danger', onclick: async () => { if (await confirmBox(`Permanently delete “${a.title}” and its article images, tags and revisions?`, 'Delete article')) { try { await api('DELETE', '/admin/articles/' + a.id); toast('Article deleted', 'ok'); await load(); } catch (e) { toast(e.message || 'Could not delete article', 'bad'); } } } }, 'Delete')) }], r.data, { empty: 'No articles match these filters.' }), pager(r.meta, p => { st.page = p; load(); }));
    } catch (e) { list.replaceChildren(h('p', { class: 'err' }, e.message || 'Could not load articles')); }
  }
  const clear = h('button', { class: 'btn sm', onclick: () => { st.status = st.q = st.from = st.to = st.category_id = ''; st.sort = 'updated'; st.page = 1; search.value = from.value = to.value = ''; status.value = category.value = ''; sort.value = 'updated'; load(); } }, 'Clear filters');
  root.append(h('div', { class: 'row between' }, h('div', {}, h('h1', {}, 'Articles'), h('p', { class: 'muted' }, 'Search, organize and manage your published, draft and scheduled content.')), h('a', { class: 'btn primary', href: '#/articles/new' }, '+ New article')),
    h('section', { class: 'article-filters panel' }, h('div', { class: 'row' }, search, status, sort), h('div', { class: 'row' }, category, h('label', {}, 'Updated from', from), h('label', {}, 'Updated to', to), clear)), list);
  api('GET', '/admin/article_categories?limit=100').then(r => { for (const c of r.data || []) category.append(h('option', { value: c.id }, c.name)); }).catch(e => toast(e.message, 'bad'));
  load(); return root;
}
async function generateArticleInstrumental(options = {}) {
  // Original cinematic ambient instrumental: felt-piano-like keys, warm sustained strings,
  // soft bass and a delicate top-line. Entirely local; no paid API or copied recording.
  const sampleRate = 24000, seconds = Math.max(12, Math.min(48, Number(options.duration) || 24)), frames = sampleRate * seconds;
  const instruments = new Set(options.instruments || ['piano', 'strings', 'bass', 'pad']);
  const style = options.style || 'cinematic', mood = options.mood || 'elegant';
  const moodGain = ({ calm: .82, emotional: .92, confident: 1.04, uplifting: 1.12, focused: .96, elegant: .9 })[mood] || 1;
  const left = new Float32Array(frames), right = new Float32Array(frames);
  const hz = n => 440 * Math.pow(2, (n - 69) / 12);
  const addVoice = (midi, start, duration, velocity, voice = 'piano', pan = 0) => {
    const from = Math.max(0, Math.floor(start * sampleRate));
    const count = Math.min(Math.floor(duration * sampleRate), frames - from);
    if (count <= 0) return;
    const f = hz(midi), partials = voice === 'piano'
      ? [1, .52, .29, .16, .09, .045, .022]
      : voice === 'strings' ? [1, .32, .18, .09, .045] : [1, .18, .06];
    const phases = partials.map(() => Math.random() * Math.PI * 2);
    const attack = voice === 'strings' ? .42 : voice === 'pad' ? .75 : .008;
    const decay = voice === 'piano' ? 1.45 + Math.max(0, midi - 60) * .012 : .16;
    const sustain = voice === 'piano' ? .22 : voice === 'pad' ? .9 : .72;
    const release = voice === 'strings' ? .8 : voice === 'pad' ? 1.2 : .28;
    const lpan = Math.sqrt((1 - pan) * .5), rpan = Math.sqrt((1 + pan) * .5);
    for (let i = 0; i < count; i++) {
      const t = i / sampleRate, remain = (count - i) / sampleRate;
      const env = Math.min(1, t / attack) * (voice === 'piano'
        ? (.78 * Math.exp(-decay * t) + .22 * Math.exp(-.32 * t))
        : (sustain + (1 - sustain) * Math.exp(-.9 * t)) * Math.min(1, remain / release));
      let tone = 0;
      for (let p = 0; p < partials.length; p++) {
        const h = p + 1;
        const detune = voice === 'strings' && p > 0 ? 1 + (p % 2 ? .0018 : -.0012) : 1;
        tone += partials[p] * Math.sin(2 * Math.PI * f * h * detune * t + phases[p]);
      }
      const fundamental = voice === 'bass' ? Math.sin(2 * Math.PI * f * t) : 0;
      const hammer = voice === 'piano' ? Math.exp(-t * 110) * Math.sin(2 * Math.PI * f * 5.1 * t) * .10 : 0;
      const value = (tone + fundamental * .7 + hammer) * env * velocity;
      left[from + i] += value * lpan;
      right[from + i] += value * rpan;
    }
  };
  const progression = [
    { bass: 36, chord: [60,64,67,71], arp: [72,76,79,83], melody: [84,83,79,76,79,76,72,76] },
    { bass: 33, chord: [57,60,64,67], arp: [69,72,76,79], melody: [81,79,76,72,76,79,84,83] },
    { bass: 41, chord: [53,57,60,64], arp: [65,69,72,76], melody: [81,84,81,79,76,79,81,84] },
    { bass: 43, chord: [55,59,62,67], arp: [67,71,74,79], melody: [83,86,83,79,81,79,74,79] },
    { bass: 36, chord: [60,64,67,71], arp: [72,76,79,83], melody: [84,88,86,83,79,83,79,76] },
    { bass: 33, chord: [57,60,64,67], arp: [69,72,76,79], melody: [81,84,83,79,76,79,76,72] },
    { bass: 41, chord: [53,57,60,64], arp: [65,69,72,76], melody: [81,84,88,84,81,79,76,79] },
    { bass: 43, chord: [55,59,62,67], arp: [67,71,74,79], melody: [83,86,83,79,76,79,76,72] }
  ];
  progression.forEach((bar, index) => {
    const barSeconds = seconds / progression.length, beat = barSeconds / 8, base = index * barSeconds;
    // Selectable layers: every instrument can be independently enabled or omitted.
    if (instruments.has('strings')) bar.chord.forEach((note, i) => addVoice(note - 12, base, barSeconds * 1.05, .075 - i * .006, 'strings', (i - 1.5) * .42));
    if (instruments.has('pad')) bar.chord.forEach((note, i) => addVoice(note - 12, base, barSeconds * 1.08, .035 - i * .002, 'pad', (i - 1.5) * .34));
    if (instruments.has('bass')) {
      addVoice(bar.bass, base, barSeconds * .86, .16, 'bass', -.18);
      addVoice(bar.bass + 12, base + barSeconds * .5, barSeconds * .42, .075, 'bass', .12);
      if (style === 'afro-inspired') addVoice(bar.bass + 7, base + beat * 3, beat * 2.2, .105, 'bass', .2);
    }
    if (instruments.has('piano')) for (let step = 0; step < 8; step++) {
      const at = base + step * beat;
      const sparse = style === 'ambient' || style === 'minimal-piano';
      if (!sparse || step % 2 === 0) addVoice(bar.arp[step % 4] + (step > 3 ? 12 : 0), at, beat * 2.05, step % 2 ? .115 : .145, 'piano', step % 2 ? .24 : -.24);
      if (step === 0 || (style !== 'ambient' && step === 4) || (style === 'corporate' && step === 6)) bar.chord.slice(0, 3).forEach((note, j) => addVoice(note, at, beat * 3.2, .055, 'piano', (j - 1) * .28));
      if (style === 'jazz' && (step === 3 || step === 7)) addVoice(bar.chord[3] + 12, at, beat * 2.1, .07, 'piano', .2);
      if (style === 'afro-inspired' && (step === 3 || step === 7)) addVoice(bar.arp[(step + 1) % 4], at, beat * 1.25, .09, 'piano', .18);
      if ((step === 2 || step === 6) && style !== 'minimal-piano') addVoice(bar.melody[step], at + .08, beat * 2.3, style === 'inspirational' ? .15 : .105, 'piano', .12);
    }
    if (instruments.has('strings') && index % 2 === 1 && style !== 'minimal-piano') [0, 2, 4, 6].forEach(step =>
      addVoice(bar.melody[step] + 12, base + step * beat + .12, beat * 1.9, .045, 'strings', .32));
  });

  // Gentle stereo room reflections; short cross-channel echoes add depth without clouding the keys.
  const dryL = left.slice(), dryR = right.slice();
  for (let i = 900; i < frames; i++) {
    left[i] += dryR[i - 900] * .105 + dryL[i - 4200] * .055;
    right[i] += dryL[i - 900] * .105 + dryR[i - 4200] * .055;
  }
  let peak = 0;
  for (let i = 0; i < frames; i++) peak = Math.max(peak, Math.abs(left[i]), Math.abs(right[i]));
  const gain = peak > 0 ? (.82 * moodGain) / peak : 1;
  const wav = new ArrayBuffer(44 + frames * 4), view = new DataView(wav);
  const write = (offset, value) => { for (let i = 0; i < value.length; i++) view.setUint8(offset + i, value.charCodeAt(i)); };
  write(0, 'RIFF'); view.setUint32(4, wav.byteLength - 8, true); write(8, 'WAVE'); write(12, 'fmt ');
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 2, true);
  view.setUint32(24, sampleRate, true); view.setUint32(28, sampleRate * 4, true);
  view.setUint16(32, 4, true); view.setUint16(34, 16, true); write(36, 'data'); view.setUint32(40, frames * 4, true);
  for (let i = 0; i < frames; i++) {
    const fade = Math.min(1, i / (sampleRate * .9), (frames - i) / (sampleRate * 1.8));
    const l = Math.tanh(left[i] * gain * 1.18) * fade;
    const r = Math.tanh(right[i] * gain * 1.18) * fade;
    view.setInt16(44 + i * 4, Math.max(-1, Math.min(1, l)) * 32767, true);
    view.setInt16(46 + i * 4, Math.max(-1, Math.min(1, r)) * 32767, true);
  }
  return new Blob([wav], { type: 'audio/wav' });
}
function articleEditor(id) {
  const root = h('div', {}); let art = { title: '', content_md: '', tags: [], status: 'draft' }; const cats = [];
  const ta = h('textarea', { id: 'md', rows: 18, 'aria-label': 'Article body (Markdown)' }); const prev = h('div', { class: 'preview', hidden: true });
  const wrap = (a, b = a) => { const s = ta.selectionStart, e = ta.selectionEnd, v = ta.value; ta.value = v.slice(0, s) + a + (v.slice(s, e) || 'text') + b + v.slice(e); ta.focus(); };
  const line = p => { const s = ta.value.lastIndexOf('\n', ta.selectionStart - 1) + 1; ta.value = ta.value.slice(0, s) + p + ta.value.slice(s); ta.focus(); };
  const tools = h('div', { class: 'toolbar', role: 'toolbar', 'aria-label': 'Formatting' }, [['H2', () => line('## ')], ['H3', () => line('### ')], ['B', () => wrap('**')], ['I', () => wrap('*')], ['• List', () => line('- ')], ['1. List', () => line('1. ')], ['❝', () => line('> ')], ['Link', () => { const u = prompt('Link URL (https://…)'); if (u) wrap('[', `](${u})`); }], ['Image', async () => { const u = await pickImage(); if (u) { const s = ta.selectionStart; ta.value = ta.value.slice(0, s) + `\n![describe image](${u})\n` + ta.value.slice(s); } }]].map(([l, f]) => h('button', { type: 'button', class: 'btn sm', onclick: f }, l)), h('button', { type: 'button', class: 'btn sm', id: 'pv', onclick: async e => { if (prev.hidden) { const r = await api('POST', '/admin/markdown-preview', { md: ta.value }); prev.innerHTML = r.data.html; /* server-escaped Markdown */ prev.hidden = false; ta.hidden = true; e.target.textContent = 'Edit'; } else { prev.hidden = true; ta.hidden = false; e.target.textContent = 'Preview'; } } }, 'Preview'));
  const meta = () => form([T('title', 'Title', { required: true }), T('slug', 'URL slug', { help: 'Auto-generated from title if empty.' }), T('excerpt', 'Subtitle / excerpt', { type: 'textarea', rows: 3, help: 'Used as the title for TikTok photo posts. Keep it concise.' }), T('featured_image_url', 'Featured image', { type: 'image' }), T('category_id', 'Category', { type: 'select', options: [['', '— none —'], ...cats.map(c => [c.id, c.name])] }), T('tags', 'Tags (comma separated)'), T('seo_title', 'SEO title'), T('seo_description', 'SEO description', { type: 'textarea', rows: 3 }), T('canonical_url', 'Canonical URL'), T('music_url', 'Background music URL', { help: 'Generated automatically when publishing. You can leave this empty.' }), T('status', 'Status', { type: 'select', options: ['draft', 'published', 'scheduled'] }), T('publish_at', 'Publish at (for scheduled)', { type: 'datetime' })], { ...art, tags: (art.tags || []).map(t => t.name || t).join(', ') }, opt);
  let f;
  async function createAndAttachMusic() {
    // A three-week rotation: 21 distinct style/mood pairings, generated locally on demand.
    const musicRotation = [
      ['cinematic','elegant'],['corporate','confident'],['ambient','calm'],
      ['inspirational','uplifting'],['jazz','focused'],['afro-inspired','uplifting'],
      ['minimal-piano','emotional'],['cinematic','confident'],['corporate','focused'],
      ['ambient','elegant'],['inspirational','emotional'],['jazz','elegant'],
      ['afro-inspired','confident'],['minimal-piano','calm'],['cinematic','uplifting'],
      ['corporate','elegant'],['ambient','focused'],['inspirational','confident'],
      ['jazz','calm'],['afro-inspired','emotional'],['minimal-piano','focused']
    ];
    const day = h('select', { 'aria-label': 'Three-week music rotation' },
      musicRotation.map(([styleName,moodName], index) => h('option', { value: String(index), selected: index === 0 },
        'Day ' + (index + 1) + ' · ' + styleName.replace(/-/g,' ') + ' · ' + moodName)));
    const style = h('select', { 'aria-label': 'Music style' },
      [['cinematic','Cinematic'],['corporate','Corporate'],['ambient','Ambient'],['inspirational','Inspirational'],['jazz','Jazz lounge'],['afro-inspired','Afro-inspired'],['minimal-piano','Minimal piano']].map(([v,l]) => h('option', { value: v }, l)));
    const mood = h('select', { 'aria-label': 'Music mood' },
      [['elegant','Elegant'],['calm','Calm'],['emotional','Emotional'],['confident','Confident'],['uplifting','Uplifting'],['focused','Focused']].map(([v,l]) => h('option', { value: v }, l)));
    const duration = h('select', { 'aria-label': 'Music duration' },
      [['16','16 seconds'],['24','24 seconds'],['32','32 seconds'],['40','40 seconds']].map(([v,l]) => h('option', { value: v }, l)));
    const checks = ['piano','strings','bass','pad'].map(name => {
      const input = h('input', { type: 'checkbox', checked: true, 'aria-label': name });
      return { name, input, row: h('label', { class: 'row' }, input, name[0].toUpperCase() + name.slice(1)) };
    });
    const syncRotation = () => {
      const preset = musicRotation[Number(day.value)] || musicRotation[0];
      style.value = preset[0];
      mood.value = preset[1];
    };
    day.onchange = syncRotation;
    const panel = h('div', { class: 'article-music-settings' },
      h('p', { class: 'help' }, 'Choose from 21 original music directions — one for every day of a three-week rotation. Each track is composed locally when selected; no paid music API is used.'),
      h('label', {}, 'Three-week music choices', day),
      h('label', {}, 'Style', style), h('label', {}, 'Mood', mood), h('label', {}, 'Duration', duration),
      h('p', {}, 'Instruments'), h('div', { class: 'row' }, ...checks.map(x => x.row)));
    const choice = await new Promise(resolve => {
      let settled = false;
      const finish = value => { if (settled) return; settled = true; picker.close(); resolve(value); };
      const picker = modal('Choose your article music', h('div', {}, panel,
        h('div', { class: 'row' },
          h('button', { class: 'btn primary', type: 'button', onclick: () => finish({ style: style.value, mood: mood.value, duration: Number(duration.value), instruments: checks.filter(x => x.input.checked).map(x => x.name) }) }, 'Generate music'),
          h('button', { class: 'btn', type: 'button', onclick: () => finish(null) }, 'Cancel'))),
        { onClose: () => { if (!settled) { settled = true; resolve(null); } } });
    });
    if (!choice) return null;
    if (!choice.instruments.length) throw new Error('Choose at least one instrument.');
    choice.rotationDay = Number(day.value) + 1;
    const input = f.el.querySelector('[name="music_url"]');
    if (!input) throw new Error('Background music field is unavailable. Reopen the article editor and try again.');
    while (true) {
      toast('Generating your selected music style…', 'ok');
      const blob = await generateArticleInstrumental(choice);
      const previewUrl = URL.createObjectURL(blob);
      const player = h('audio', { controls: true, src: previewUrl });
      const decision = await new Promise(resolve => {
        let settled = false;
        const finish = value => { if (settled) return; settled = true; preview.close(); resolve(value); };
        const preview = modal('Preview your generated music', h('div', {},
          h('p', {}, 'Day ' + choice.rotationDay + ' of 21 · ' + choice.style.replace(/-/g, ' ') + ' · ' + choice.mood + ' · ' + choice.duration + ' seconds'),
          player,
          h('p', { class: 'help' }, 'Nothing is attached or uploaded until you choose Use this music. You can generate another version if you do not like this one.'),
          h('div', { class: 'row' },
            h('button', { class: 'btn primary', type: 'button', onclick: () => finish('use') }, 'Use this music'),
            h('button', { class: 'btn', type: 'button', onclick: () => finish('again') }, 'Generate another'),
            h('button', { class: 'btn', type: 'button', onclick: () => finish('discard') }, 'Discard'))),
          { onClose: () => { if (!settled) { settled = true; resolve('discard'); } } });
      });
      URL.revokeObjectURL(previewUrl);
      if (decision === 'again') continue;
      if (decision !== 'use') return null;
      const uploaded = await api('POST', '/media/upload', blob, { raw: true, filename: 'article-music-' + choice.style + '-' + Date.now() + '.wav' });
      input.value = uploaded.data.url;
      toast('Selected music attached. Save the article to keep it.', 'ok');
      return uploaded.data.url;
    }
  }
  async function save(publishNow = false) {
    f.setErrors();
    const beforeSave = f.get();
    const targetStatus = publishNow ? 'published' : beforeSave.status;
    if (['published', 'scheduled'].includes(targetStatus) && !String(beforeSave.music_url || '').trim()) {
      try { const selectedMusic = await createAndAttachMusic(); if (!selectedMusic) { toast('Publishing cancelled because no music was selected.', 'bad'); return null; } }
      catch (e) { toast('Music generation failed: ' + (e.message || 'Unknown error'), 'bad'); return null; }
    }
    const d = f.get();
    d.tags = String(d.tags || '').split(',').map(s => s.trim()).filter(Boolean);
    d.content_md = ta.value;
    if (publishNow) d.status = 'published';
    for (const k of ['slug', 'excerpt', 'category_id', 'seo_title', 'seo_description', 'canonical_url', 'featured_image_url']) if (d[k] === '') d[k] = null;
    try {
      const isNew = !art.id;
      const r = isNew ? await api('POST', '/admin/articles', d) : await api('PUT', '/admin/articles/' + art.id, d);
      art = r.data;
      toast(publishNow ? 'Article published successfully' : (art.status === 'published' ? 'Article changes saved' : 'Draft saved'), 'ok');
      if (isNew) location.hash = '#/articles/' + art.id;
      else render();
      return art;
    } catch (e) {
      f.setErrors(e.details);
      toast(e.message || 'Could not save the article', 'bad');
      return null;
    }
  }
  function render() {
    ta.value = art.content_md || ''; f = meta();
    root.replaceChildren(h('div', { class: 'row between' }, h('h1', {}, art.id ? 'Edit article' : 'New article'), h('a', { href: '#/articles' }, '← All articles')), h('div', { class: 'editor wide' }, h('div', { class: 'panel' }, h('label', { for: 'md' }, 'Content (Markdown)'), tools, ta, prev), h('div', { class: 'panel' }, f.el)),
      h('p', { class: 'help' }, 'Drafts are private. Use Publish article to make this article visible on the public website immediately.'), 
      h('div', { class: 'row' }, h('button', { class: 'btn', onclick: async () => { try { await createAndAttachMusic(); } catch (e) { toast('Could not generate music: ' + (e.message || 'Unknown error'), 'bad'); } } }, 'Generate & attach music'), h('button', { class: 'btn', onclick: () => save(false) }, art.id ? 'Save changes' : 'Save draft'), h('button', { class: 'btn primary', onclick: () => save(true) }, art.status === 'published' ? 'Save & publish' : 'Publish article'), art.id && art.status === 'published' && h('button', { class: 'btn', onclick: async () => { await api('POST', `/admin/articles/${art.id}/unpublish`).then(r => { art = r.data; toast('Unpublished', 'ok'); render(); }, e => toast(e.message, 'bad')); } }, 'Unpublish'), art.id && art.status === 'published' && h('a', { class: 'btn', href: '/articles/' + art.slug, target: '_blank', rel: 'noopener' }, 'View live'), art.id && h('button', { class: 'btn', onclick: revs }, 'Revisions'), art.id && h('button', { class: 'btn danger', onclick: async () => { if (await confirmBox(`Permanently delete “${art.title}” and its article images, tags and revisions?`, 'Delete article')) { try { await api('DELETE', '/admin/articles/' + art.id); toast('Article deleted', 'ok'); location.hash = '#/articles'; } catch (e) { toast(e.message || 'Could not delete article', 'bad'); } } } }, 'Delete article')));
  }
  async function revs() { const r = (await api('GET', `/admin/articles/${art.id}/revisions`)).data; const b = h('div', {}, r.length ? r.map(v => h('div', { class: 'row between' }, h('span', {}, `${fmtDate(v.created_at)} — ${v.title}`), h('button', { class: 'btn sm', onclick: async () => { if (await confirmBox('Restore this revision? The current text is saved as a revision first.', 'Restore')) { art = (await api('POST', `/admin/articles/${art.id}/restore/${v.id}`)).data; m.close(); render(); toast('Restored', 'ok'); } } }, 'Restore'))) : h('p', { class: 'muted' }, 'No revisions yet — one is saved on each edit.')); const m = modal('Revision history', b); }
  (async () => { cats.push(...(await api('GET', '/admin/article_categories')).data); if (id !== 'new') art = (await api('GET', '/admin/articles/' + id)).data; render(); })().catch(e => root.replaceChildren(h('p', { class: 'err' }, e.message))); return root;
}
export const categoriesTab = () => crud('article_categories', [T('name', 'Name', { required: true }), T('slug', 'Slug'), T('description', 'Description')], [{ label: 'Name', k: 'name' }, { label: 'Slug', k: 'slug' }], { title: 'category' });

// ---------- media ----------
function mediaGrid(root, { pick, type = '' } = {}) {
  const st = { page: 1, q: '', type }; const grid = h('div', {}), file = h('input', { type: 'file', multiple: true, accept: 'image/png,image/jpeg,image/webp,image/gif,application/pdf,.docx', class: 'sr', 'aria-label': 'Upload files' });
  async function load() { const r = await api('GET', `/media?page=${st.page}&limit=24&q=${encodeURIComponent(st.q)}&type=${st.type}`); grid.replaceChildren(r.data.length ? h('div', { class: 'media-grid' }, r.data.map(f => h('button', { class: 'media-item', onclick: () => pick ? pick(f) : detail(f), 'aria-label': f.original_name }, f.mime_type.startsWith('image/') ? h('img', { src: f.url, alt: f.alt_text || '', loading: 'lazy' }) : h('div', { class: 'doc' }, '<i class="fa-solid fa-sparkles emoji-replacement-icon" aria-hidden="true"></i> ' + f.mime_type.split('/').pop().slice(0, 8)), h('small', {}, f.original_name)))) : h('p', { class: 'muted' }, 'No files yet. Upload one above.'), pager(r.meta, p => { st.page = p; load(); })); }
  async function upload(files) { for (const f of files) { try { await api('POST', '/media/upload', f, { raw: true, filename: f.name }); toast('Uploaded ' + f.name, 'ok'); } catch (e) { toast(f.name + ': ' + e.message, 'bad'); } } load(); }
  async function detail(f) { const u = (await api('GET', `/media/${f.id}/usage`)).data; const alt = h('input', { value: f.alt_text || '', 'aria-label': 'Alt text' });
    const b = h('div', {}, f.mime_type.startsWith('image/') && h('img', { src: f.url, alt: f.alt_text || '' }), h('dl', { class: 'kv' }, h('dt', {}, 'URL'), h('dd', {}, h('code', {}, f.url)), h('dt', {}, 'Type'), h('dd', {}, f.mime_type), h('dt', {}, 'Size'), h('dd', {}, bytes(f.size_bytes)), h('dt', {}, 'Dimensions'), h('dd', {}, f.width ? `${f.width}×${f.height}` : '—'), h('dt', {}, 'Used in'), h('dd', {}, u.length ? u.map(x => x.entity).join(', ') : 'Not used')), h('label', {}, 'Alt text'), alt,
      h('div', { class: 'row' }, h('button', { class: 'btn', onclick: () => navigator.clipboard?.writeText(location.origin + f.url).then(() => toast('URL copied', 'ok')) }, 'Copy URL'), h('button', { class: 'btn', onclick: async () => { await api('PATCH', '/media/' + f.id, { alt_text: alt.value }); toast('Saved', 'ok'); load(); } }, 'Save alt'), h('button', { class: 'btn danger', onclick: async () => { if (await confirmBox(u.length ? 'This file is currently referenced by website content. Delete it anyway? Existing pages may show a broken image or link.' : 'Permanently delete this file from media storage and its database record?')) { try { await api('DELETE', '/media/' + f.id + (u.length ? '?force=1' : '')); m.close(); load(); toast('File deleted', 'ok'); } catch (e) { toast(e.message, 'bad'); } } } }, 'Delete'))); const m = modal(f.original_name, b); }
  file.onchange = () => upload([...file.files]);
  root.append(h('div', { class: 'row' }, h('label', { class: 'btn primary', style: undefined }, 'Upload', file), h('input', { class: 'grow', type: 'search', placeholder: 'Search files…', 'aria-label': 'Search media', oninput: e => { clearTimeout(st.t); st.t = setTimeout(() => { st.q = e.target.value; st.page = 1; load(); }, 300); } }), h('select', { 'aria-label': 'Type', onchange: e => { st.type = e.target.value; st.page = 1; load(); } }, [['', 'All'], ['image', 'Images'], ['document', 'Documents']].map(([v, l]) => h('option', { value: v, selected: v === type }, l)))), h('p', { class: 'help' }, 'PNG, JPEG, WebP, GIF, PDF, DOCX. Files are verified by content, not extension.'), grid); load(); }
export const mediaView = () => { const r = h('div', {}); r.append(h('h1', {}, 'Media library')); mediaGrid(r); return r; };

// ---------- leads / CRM ----------
export function leadsView() {
  const root = h('div', {}), st = { page: 1, status: '', q: '' }, list = h('div', {});
  async function load() { const r = await api('GET', `/leads?page=${st.page}&limit=20&status=${st.status}&q=${encodeURIComponent(st.q)}`); list.replaceChildren(table([{ label: 'Name', render: l => h('button', { class: 'btn sm', onclick: () => open(l.id) }, l.name) }, { label: 'Status', render: l => badge(l.status) }, { label: 'Score', k: 'score' }, { label: 'Service', k: 'service' }, { label: 'Message', k: 'preview' }, { label: 'Received', render: l => fmtDate(l.created_at) }], r.data, { empty: 'No leads yet.' }), pager(r.meta, p => { st.page = p; load(); })); }
  async function open(id) {
    const l = (await api('GET', '/leads/' + id)).data; const status = h('select', { 'aria-label': 'Status' }, ['new', 'qualified', 'contacted', 'negotiating', 'converted', 'rejected', 'spam'].map(s => h('option', { value: s, selected: s === l.status }, s))); const notes = h('textarea', { 'aria-label': 'Notes' }, l.notes || ''); const note = h('input', { placeholder: 'Log a call/note…', 'aria-label': 'Activity note' });
    const waUrl = l.whatsapp_url || (l.phone ? `https://wa.me/${l.phone.replace(/\D/g, '')}` : null);
    const b = h('div', {}, h('dl', { class: 'kv' }, h('dt', {}, 'Email'), h('dd', {}, l.email || '—'), h('dt', {}, 'Phone'), h('dd', {}, l.phone || '—'), h('dt', {}, 'Service'), h('dd', {}, l.service || '—'), h('dt', {}, 'Budget'), h('dd', {}, l.budget || 'not stated'), h('dt', {}, 'Score'), h('dd', {}, `${l.score} — ${l.qualification_reason || ''}`)), h('h3', {}, 'Message'), h('p', {}, l.message), h('div', { class: 'row' }, waUrl && h('a', { class: 'btn', href: waUrl, target: '_blank', rel: 'noopener' }, 'Open WhatsApp'), l.email && h('a', { class: 'btn', href: '#/email/compose?to=' + encodeURIComponent(l.email) }, 'Reply by email')), h('label', {}, 'Status'), status, h('label', {}, 'Notes'), notes,
      h('button', { class: 'btn primary', onclick: async () => { await api('PATCH', '/leads/' + id, { status: status.value, notes: notes.value }); toast('Saved', 'ok'); m.close(); load(); } }, 'Save'),
      h('h3', {}, 'Activity'), h('div', { class: 'row' }, note, h('button', { class: 'btn', onclick: async () => { if (!note.value) return; await api('POST', `/leads/${id}/activities`, { type: 'note', note: note.value }); m.close(); open(id); } }, 'Add')), l.activities.map(a => h('div', { class: 'help' }, `${fmtDate(a.created_at)} · ${a.type}: ${a.note || ''}`)),
      h('h3', {}, 'Follow-up'), (() => { const due = h('input', { type: 'datetime-local', 'aria-label': 'Due' }); return h('div', { class: 'row' }, due, h('button', { class: 'btn', onclick: async () => { if (!due.value) return; await api('POST', `/leads/${id}/follow-ups`, { due_at: new Date(due.value).toISOString(), note: 'Follow up' }); toast('Reminder saved', 'ok'); m.close(); open(id); } }, 'Set')); })(), l.follow_ups.map(x => h('div', { class: 'help' }, `Due ${fmtDate(x.due_at)}`)),
      h('p', {}, h('button', { class: 'btn danger sm', onclick: async () => { if (await confirmBox('Delete this lead and its history?')) { await api('DELETE', '/leads/' + id); m.close(); load(); } } }, 'Delete lead'))); const m = modal(l.name, b);
  }
  root.append(h('h1', {}, 'Leads & CRM'), h('div', { class: 'row' }, h('input', { class: 'grow', type: 'search', placeholder: 'Search name, email, message…', 'aria-label': 'Search', oninput: e => { clearTimeout(st.t); st.t = setTimeout(() => { st.q = e.target.value; st.page = 1; load(); }, 300); } }), h('select', { 'aria-label': 'Status', onchange: e => { st.status = e.target.value; st.page = 1; load(); } }, ['', 'new', 'qualified', 'contacted', 'negotiating', 'converted', 'rejected', 'spam'].map(s => h('option', { value: s }, s || 'All statuses')))), list); load(); return root;
}

// ---------- email ----------
export function emailView(tab = 'compose', qs = '') {
  const tabs = { compose: 'Compose', inbox: 'Conversations', logs: 'Delivery log', subscribers: 'Subscribers', campaigns: 'Campaigns', templates: 'Templates', replies: 'Saved replies' }; const body = h('div', { class: 'panel' });
  const views = {
    compose: async () => { const q = new URLSearchParams(qs); const tpl = (await api('GET', '/admin/email_templates')).data; const sr = (await api('GET', '/admin/email_saved_replies')).data; const f = form([T('to', 'To', { type: 'email', required: true }), T('subject', 'Subject', { required: true }), T('body', 'Message', { type: 'textarea', rows: 9, required: true })], { to: q.get('to') || '' });
      const fill = o => { const ins = f.el.querySelectorAll('input,textarea'); if (o.subject) ins[1].value = o.subject; ins[2].value = o.body; };
      body.append(h('div', { class: 'row' }, h('select', { 'aria-label': 'Template', onchange: e => { const t = tpl.find(x => x.id === e.target.value); if (t) fill(t); } }, h('option', { value: '' }, 'Use template…'), tpl.map(t => h('option', { value: t.id }, t.name))), h('select', { 'aria-label': 'Saved reply', onchange: e => { const t = sr.find(x => x.id === e.target.value); if (t) fill({ body: t.body }); } }, h('option', { value: '' }, 'Saved reply…'), sr.map(t => h('option', { value: t.id }, t.title)))), f.el,
        h('div', { class: 'row' }, h('button', { class: 'btn primary', onclick: async () => { f.setErrors(); try { const r = await api('POST', '/email/send', f.get()); toast(r.data.delivered ? 'Email sent' : (r.data.note || 'Recorded (not delivered)'), r.data.delivered ? 'ok' : 'bad'); } catch (e) { f.setErrors(e.details); toast(e.message, 'bad'); } } }, 'Send'), h('button', { class: 'btn', onclick: async () => { await api('POST', '/email/test').then(r => toast(r.data.delivered ? 'Test sent to you' : r.data.note, r.data.delivered ? 'ok' : 'bad'), e => toast(e.message, 'bad')); } }, 'Send test to myself'))); },
    inbox: async () => { const q = h('input', { type: 'search', placeholder: 'Search messages…', 'aria-label': 'Search messages' }); const out = h('div', {}); const conv = (await api('GET', '/email/conversations')).data;
      const show = async c => { const msgs = (await api('GET', '/email/conversations/' + c.id)).data; const reply = h('textarea', { 'aria-label': 'Reply', placeholder: 'Write a reply…' }); const last = [...msgs].reverse().find(x => x.direction === 'in');
        const b = h('div', {}, msgs.map(x => h('div', { class: 'card' }, h('div', { class: 'help' }, `${x.direction === 'in' ? 'From ' + x.from_email : 'To ' + x.to_email} · ${fmtDate(x.created_at)}${x.ai_classification ? ' · ' + x.ai_classification : ''}`), h('div', {}, x.body))), reply, h('div', { class: 'row' }, last && h('button', { class: 'btn', onclick: async () => { const r = (await api('POST', '/email/ai-assist', { subject: c.subject || '', body: last.body })).data; reply.value = r.suggestedReply || ''; toast(`AI draft (${r.engine}) — review before sending. Category: ${r.category}`, 'ok'); } }, 'Suggest reply'), h('button', { class: 'btn primary', onclick: async () => { await api('POST', '/email/send', { to: c.contact_email, subject: 'Re: ' + (c.subject || ''), body: reply.value, conversationId: c.id }).then(r => { toast(r.data.delivered ? 'Sent' : r.data.note, r.data.delivered ? 'ok' : 'bad'); m.close(); }, e => toast(e.message, 'bad')); } }, 'Approve & send')), h('p', { class: 'help' }, 'AI drafts are never sent automatically.')); const m = modal(c.subject || c.contact_email, b); };
      const draw = rows => out.replaceChildren(table([{ label: 'From', render: c => h('button', { class: 'btn sm', onclick: () => show(c) }, c.contact_email) }, { label: 'Subject', k: 'subject' }, { label: 'Last', render: c => fmtDate(c.last_message_at) }], rows, { empty: 'No conversations yet. Contact-form leads appear under Leads; inbound email needs the webhook (see docs).' })); draw(conv);
      q.oninput = () => { clearTimeout(q.t); q.t = setTimeout(async () => { if (!q.value) return draw(conv); const r = (await api('GET', '/email/search?q=' + encodeURIComponent(q.value))).data; out.replaceChildren(table([{ label: 'From/To', render: m => m.direction === 'in' ? m.from_email : m.to_email }, { label: 'Subject', k: 'subject' }, { label: 'Preview', k: 'preview' }, { label: 'Date', render: m => fmtDate(m.created_at) }], r)); }, 300); }; body.append(q, out); },
    logs: async () => { const r = (await api('GET', '/email/logs')).data; body.append(h('p', { class: 'help' }, '“not sent log provider” means no email provider is configured; nothing was delivered.'), table([{ label: 'To', k: 'to_email' }, { label: 'Subject', k: 'subject' }, { label: 'Status', render: x => badge(x.status) }, { label: 'Error', k: 'error' }, { label: 'When', render: x => fmtDate(x.created_at) }], r, { empty: 'No emails yet.' })); },
    subscribers: async () => { const r = (await api('GET', '/email/subscribers')).data; body.append(table([{ label: 'Email', k: 'email' }, { label: 'Status', render: x => badge(x.status === 'subscribed' ? 'ok' : 'failed') }, { label: 'Since', render: x => fmtDate(x.subscribed_at) }], r, { empty: 'No subscribers yet.' })); },
    campaigns: () => body.append(crud('email_campaigns', [T('name', 'Name', { required: true }), T('subject', 'Subject', { required: true }), T('body', 'Body', { type: 'textarea', rows: 10, required: true })], [{ label: 'Name', k: 'name' }, { label: 'Status', render: c => badge(c.status) }, { label: 'Sent', render: c => `${c.sent_count}/${c.sent_count + c.failed_count}` }], { title: 'campaign', extraActions: (c, reload) => c.status !== 'sent' && h('button', { class: 'btn sm primary', onclick: async () => { if (await confirmBox('Send this campaign to all subscribed addresses?', 'Send')) await api('POST', `/email/campaigns/${c.id}/send`).then(r => { toast(r.data.delivered ? `Sent ${r.data.sent}/${r.data.recipients}` : `Recorded ${r.data.recipients} — NOT delivered (no provider)`, r.data.delivered ? 'ok' : 'bad'); reload(); }, e => toast(e.message, 'bad')); } }, 'Send') })),
    templates: () => body.append(crud('email_templates', [T('name', 'Name', { required: true }), T('subject', 'Subject', { required: true }), T('body', 'Body', { type: 'textarea', rows: 8, required: true })], [{ label: 'Name', k: 'name' }, { label: 'Subject', k: 'subject' }], { title: 'template' })),
    replies: () => body.append(crud('email_saved_replies', [T('title', 'Title', { required: true }), T('body', 'Body', { type: 'textarea', rows: 6, required: true })], [{ label: 'Title', k: 'title' }], { title: 'saved reply' })),
  };
  Promise.resolve((views[tab] || views.compose)()).catch(e => body.append(h('p', { class: 'err' }, e.message)));
  return h('div', {}, h('h1', {}, 'Email'), h('div', { class: 'tabs', role: 'tablist' }, Object.entries(tabs).map(([k, l]) => h('a', { class: 'btn', role: 'tab', 'aria-selected': String(k === tab), href: '#/email/' + k }, l))), body);
}

// ---------- ads ----------
export function adsView(tab = 'ads') {
  const tabs = { ads: 'Advertisements', performance: 'Performance', advertisers: 'Advertisers', campaigns: 'Campaigns', placements: 'Placements', networks: 'AdSense & networks' }; const body = h('div', { class: 'panel' });
  const views = {
    ads: async () => { const pl = (await api('GET', '/admin/ad_placements')).data; const ad = (await api('GET', '/admin/advertisers')).data; body.append(crud('advertisements', [T('title', 'Title', { required: true }), T('image_url', 'Banner image', { type: 'image' }), T('alt', 'Alt text'), T('destination_url', 'Destination URL (https://…)', { required: true }), T('placement_key', 'Placement', { type: 'select', options: pl.map(p => [p.key, p.label]) }), T('advertiser_id', 'Advertiser', { type: 'select', options: [['', '—'], ...ad.map(a => [a.id, a.name])] }), T('start_at', 'Starts', { type: 'datetime' }), T('end_at', 'Ends', { type: 'datetime' }), T('weight', 'Weight (1-100)', { type: 'number', def: 1 }), T('is_active', 'Active', { type: 'bool', def: true })], [{ label: 'Title', k: 'title' }, { label: 'Placement', k: 'placement_key' }, { label: 'Active', render: a => badge(a.is_active ? 'ok' : 'draft') }, { label: 'Ends', render: a => a.end_at ? fmtDate(a.end_at) : '—' }], { title: 'advertisement' })); },
    performance: async () => { const r = (await api('GET', '/advertisements/performance')).data; body.append(table([{ label: 'Ad', k: 'title' }, { label: 'Placement', k: 'placement_key' }, { label: 'Impressions', k: 'impressions' }, { label: 'Clicks', k: 'clicks' }, { label: 'CTR %', k: 'ctr' }], r, { empty: 'No ads yet.' }), h('p', { class: 'help' }, 'Counts are real, aggregated per day; bots are excluded by user-agent.')); },
    advertisers: () => body.append(crud('advertisers', [T('name', 'Name', { required: true }), T('contact_email', 'Email', { type: 'email' }), T('notes', 'Notes', { type: 'textarea' })], [{ label: 'Name', k: 'name' }, { label: 'Email', k: 'contact_email' }], { title: 'advertiser' })),
    campaigns: async () => { const ad = (await api('GET', '/admin/advertisers')).data; body.append(crud('ad_campaigns', [T('name', 'Name', { required: true }), T('advertiser_id', 'Advertiser', { type: 'select', options: [['', '—'], ...ad.map(a => [a.id, a.name])] }), T('start_at', 'Starts', { type: 'datetime' }), T('end_at', 'Ends', { type: 'datetime' }), T('is_active', 'Active', { type: 'bool', def: true }), T('notes', 'Notes', { type: 'textarea' })], [{ label: 'Name', k: 'name' }, { label: 'Active', render: c => badge(c.is_active ? 'ok' : 'draft') }], { title: 'campaign' })); },
    placements: () => body.append(crud('ad_placements', [T('key', 'Key', { required: true }), T('label', 'Label', { required: true }), T('description', 'Description'), T('is_active', 'Active', { type: 'bool', def: true })], [{ label: 'Key', k: 'key' }, { label: 'Label', k: 'label' }, { label: 'Active', render: p => badge(p.is_active ? 'ok' : 'draft') }], { title: 'placement' })),
    networks: async () => { const n = (await api('GET', '/advertisements/network')).data; const f = form([T('adsense_value', 'AdSense publisher ID', { help: 'Format ca-pub-1234567890123456. Approval by Google is not guaranteed.' }), T('adsense_enabled', 'Enable AdSense', { type: 'bool' }), T('ads_txt', 'ads.txt line(s)', { type: 'textarea', rows: 3, help: 'e.g. google.com, pub-1234567890123456, DIRECT, f08c47fec0942fa0' }), T('self_enabled', 'Enable self-managed ads', { type: 'bool', def: true })], { adsense_value: n.adsense?.value, adsense_enabled: n.adsense?.enabled, ads_txt: n.adsense_ads_txt?.value, self_enabled: n.self_managed ? n.self_managed.enabled : true });
      body.append(h('div', { class: 'notice' }, 'AdSense only loads for visitors who have granted consent (localStorage key ads_consent=granted). Add a consent banner before enabling in regions that require it.'), f.el, h('button', { class: 'btn primary', onclick: async () => { const d = f.get(); try { await api('PUT', '/advertisements/network', { adsense: { value: d.adsense_value, enabled: d.adsense_enabled }, adsense_ads_txt: { value: d.ads_txt, enabled: !!d.ads_txt }, self_managed: { value: '', enabled: d.self_enabled } }); toast('Saved', 'ok'); } catch (e) { f.setErrors({ adsense_value: e.message }); toast(e.message, 'bad'); } } }, 'Save')); },
  };
  Promise.resolve(views[tab]()).catch(e => body.append(h('p', { class: 'err' }, e.message)));
  return h('div', {}, h('h1', {}, 'Advertising'), h('div', { class: 'tabs', role: 'tablist' }, Object.entries(tabs).map(([k, l]) => h('a', { class: 'btn', role: 'tab', 'aria-selected': String(k === tab), href: '#/ads/' + k }, l))), body);
}

// ---------- analytics ----------
export function analyticsView() {
  const root = h('div', {}), out = h('div', {}); const iso = d => d.toISOString().slice(0, 10);
  const from = h('input', { type: 'date', 'aria-label': 'From' }), to = h('input', { type: 'date', 'aria-label': 'To' });
  async function load(f, t) {
    from.value = f; to.value = t;
    const [summary, visitorResult] = await Promise.all([api('GET', `/analytics/summary?from=${f}&to=${t}`), api('GET', '/analytics/visitors?limit=100')]);
    const a = summary.data, visitors = visitorResult.data || [];
    const card = (n, l) => h('div', { class: 'card' }, h('div', { class: 'n' }, n), h('div', { class: 'l' }, l));
    const panels = [
      ['Top pages', a.top_pages, [{ label: 'Page', k: 'path' }, { label: 'Views', k: 'views' }]],
      ['Top articles', a.top_articles, [{ label: 'Article', k: 'title' }, { label: 'Views', k: 'views' }]],
      ['Top projects', a.top_projects, [{ label: 'Project', k: 'slug' }, { label: 'Views', k: 'views' }]],
      ['Traffic sources', a.sources, [{ label: 'Source', k: 'source' }, { label: 'Visits', k: 'views' }]],
      ['Referring websites', a.referrers, [{ label: 'Website / app domain', k: 'source' }, { label: 'Visits', k: 'views' }]],
      ['Campaign performance (UTM)', a.campaigns, [{ label: 'Source', k: 'source' }, { label: 'Medium', k: 'medium' }, { label: 'Campaign', k: 'campaign' }, { label: 'Views', k: 'views' }]],
      ['Recent visitor activity', a.activities, [
        { label: 'Activity', k: 'type' }, { label: 'What', k: 'label' }, { label: 'Page', k: 'path' },
        { label: 'When', render: x => fmtDate(x.created_at) }
      ]]
    ];
    panels.push(['Visitor intelligence · last 30 days', visitors, [
      { label: 'IP address', k: 'ip_address' },
      { label: 'Device', render: x => [x.device_model, x.device_type].filter(Boolean).join(' · ') || 'Unknown' },
      { label: 'Operating system', k: 'operating_system' },
      { label: 'Browser', k: 'browser' },
      { label: 'Screen', k: 'screen_resolution' },
      { label: 'Source', k: 'source' },
      { label: 'Page', k: 'path' },
      { label: 'Visited', render: x => fmtDate(x.created_at) }
    ]]);
    out.replaceChildren(
      h('div', { class: 'cards' },
        card(a.visitors, 'Unique visitors (daily privacy hash)'), card(a.page_views, 'Page views'),
        card(a.contact_submissions, 'Contact submissions'), card(a.leads.qualified, 'Qualified leads'),
        card(a.leads.converted, 'Converted leads'), card(a.conversion_rate + '%', 'Visitor → inquiry'),
        card(a.ads.impressions, 'Ad impressions'), card(a.ads.clicks, 'Ad clicks'),
        card((a.activities || []).length, 'Tracked interactions')
      ),
      h('div', { class: 'panel' }, h('h2', {}, 'Traffic over time'), lineChart(a.series, [{ k: 'views', color: '#c8a96e', label: 'views' }, { k: 'visitors', color: '#60a5fa', label: 'visitors' }])),
      h('div', { class: 'grid2' }, panels.map(([title, rows, columns]) =>
        h('div', { class: 'panel' }, h('h2', {}, title), table(columns, rows || [], { empty: 'No data yet.' }))
      )),
      h('p', { class: 'help' }, 'Visitor intelligence records full IP addresses, request user-agent details and limited browser-reported screen/language metadata for up to 30 days. Device hostnames and personal identities are not available. Approximate location is not currently geolocated. Do Not Track and Global Privacy Control are respected; bots are excluded. Aggregate analytics remain separate.')
    );
  }
  const preset = d => { const t = new Date(), f = new Date(Date.now() - (d - 1) * 864e5); load(iso(f), iso(t)).catch(e => toast(e.message, 'bad')); };
  root.append(h('h1', {}, 'Analytics & visitor activity'),
    h('div', { class: 'row' }, [['Today', 1], ['7 days', 7], ['30 days', 30], ['90 days', 90]].map(([l, d]) => h('button', { class: 'btn sm', onclick: () => preset(d) }, l)),
      from, to, h('button', { class: 'btn sm primary', onclick: () => from.value && to.value && load(from.value, to.value) }, 'Apply')),
    out);
  preset(30); return root;
}

export function socialPostsView(view = 'overview') {
  const root = h('div', { class: 'social-publishing' });
  const summary = h('div', { class: 'social-overview' });
  const channels = h('div', { class: 'social-channel-grid' });
  const list = h('div', { class: 'social-queue' });
  const selectedPostIds = new Set();
  const postParams = new URLSearchParams(location.hash.split('?')[1] || '');
  const filters = { status: postParams.get('status') || '', platform: postParams.get('platform') || '', q: postParams.get('q') || '', from: postParams.get('from') || '', to: postParams.get('to') || '', page: Number(postParams.get('page') || 1) };
  const statusTabs = h('div', { class: 'tabs social-status-tabs', role: 'tablist', 'aria-label': 'Filter social posts by status' });
  const statusDefinitions = [['','All'],['draft','Draft'],['approved','Approved'],['scheduled','Scheduled'],['publishing','Publishing'],['published','Published'],['failed','Failed'],['paused','Paused']];
  statusTabs.replaceChildren(...statusDefinitions.map(([value, label]) => h('button', {
    class: 'btn sm', 'aria-pressed': String(filters.status === value),
    onclick: () => { filters.status = value; filters.page = 1; load(); },
  }, label + ' · —')));
  const postSearch = h('input', { class: 'grow', type: 'search', placeholder: 'Search captions or article titles…', 'aria-label': 'Search social posts', oninput: e => { clearTimeout(filters.timer); filters.timer = setTimeout(() => { filters.q = e.target.value; filters.page = 1; load(); }, 300); } });
  const platformFilter = h('select', { 'aria-label': 'Filter by platform', onchange: e => { filters.platform = e.target.value; filters.page = 1; load(); } }, [['','All platforms'],['facebook','Facebook'],['instagram','Instagram'],['linkedin','LinkedIn'],['x','X'],['tiktok','TikTok']].map(([value,label]) => h('option',{value},label)));
  const fromFilter = h('input', { type: 'date', 'aria-label': 'Posts from date', title: 'From date', onchange: e => { filters.from = e.target.value; filters.page = 1; load(); } });
  const toFilter = h('input', { type: 'date', 'aria-label': 'Posts to date', title: 'To date', onchange: e => { filters.to = e.target.value; filters.page = 1; load(); } });
  const pagination = h('div', { class: 'row between social-pagination' });
  postSearch.value = filters.q;
  const selectedPublishButton = h('button', { class: 'btn', disabled: true, onclick: async () => {
    const ids = [...selectedPostIds];
    if (!ids.length) return;
    if (!await confirmBox('Publish the ' + ids.length + ' selected drafts and approved posts on connected channels now? TikTok and disconnected channels will be skipped.', 'Publish selected')) return;
    selectedPublishButton.disabled = true; selectedPublishButton.textContent = 'Queuing selected…';
    try {
      const response = await api('POST', '/social/publish-selected', { ids });
      const result = response.data || {};
      const channels = Object.entries(result.queued_by_platform || {}).map(([name, count]) => name.toUpperCase() + ' ' + count).join(', ');
      const skipped = Object.entries(result.skipped_by_platform || {}).map(([name, count]) => name.toUpperCase() + ' ' + count).join(', ');
      toast((result.queued || 0) + ' selected posts queued' + (channels ? ' (' + channels + ')' : '') + (skipped ? '. Skipped: ' + skipped : ''), result.queued ? 'ok' : 'bad');
      selectedPostIds.clear(); await load();
    } catch (error) { toast(error.message || 'Could not queue selected posts', 'bad'); }
    finally { updateSelectedPublishButton(); }
  } }, 'Publish selected (0)');
  function updateSelectedPublishButton() { selectedPublishButton.disabled = selectedPostIds.size === 0; selectedPublishButton.textContent = 'Publish selected (' + selectedPostIds.size + ')'; }
  platformFilter.value = filters.platform;
  fromFilter.value = filters.from;
  toFilter.value = filters.to;
  async function load() {
    const query = new URLSearchParams({ limit: '15', page: String(filters.page) });
    for (const [key, value] of Object.entries(filters)) if (value && key !== 'page' && key !== 'timer') query.set(key, value);
    const [s, p] = await Promise.all([api('GET', '/social/summary'), view === 'posts' ? api('GET', '/social/posts?' + query.toString()) : Promise.resolve({ data: [], meta: {} })]);
    const data = s.data || {}, li = data.linkedin || {};
    const connections = data.connections || [];
    const tiktokConnection = connections.find(x => x.platform === 'tiktok');
    let tiktokCreator = null, tiktokCreatorError = '';
    const tiktokScopes = tiktokConnection?.granted_scopes || [];
    const tiktokDirectPost = tiktokScopes.includes('video.publish');
    const tiktokCanUpload = tiktokScopes.includes('video.upload');
    if (tiktokConnection?.connected && tiktokDirectPost) {
      try { const creatorResult = await api('GET', '/integrations/tiktok/creator-info'); tiktokCreator = creatorResult.data || null; }
      catch (error) { tiktokCreatorError = error.message || 'Could not load TikTok creator settings'; }
    }

    const totals = Object.fromEntries(['published', 'draft', 'approved', 'scheduled', 'publishing', 'failed', 'paused'].map(k => [k,
      (data.rows || []).filter(x => x.status === k).reduce((n, x) => n + Number(x.count || 0), 0)
    ]));
    const allPosts = (data.rows || []).reduce((n, x) => n + Number(x.count || 0), 0);
    statusTabs.replaceChildren(...[['','All',allPosts],['draft','Draft',totals.draft],['approved','Approved',totals.approved],['scheduled','Scheduled',totals.scheduled],['publishing','Publishing',totals.publishing],['published','Published',totals.published],['failed','Failed',totals.failed],['paused','Paused',totals.paused]].map(([value,label,count]) => h('button', { class: 'btn sm', 'aria-pressed': String(filters.status === value), onclick: () => { filters.status = value; filters.page = 1; load(); } }, label + ' · ' + count)));
    const meta = p.meta || {};
    pagination.replaceChildren(h('span', { class: 'help' }, meta.total ? `Showing page ${meta.page} of ${meta.pages} · ${meta.total} posts` : 'No matching posts'),
      h('div', { class: 'row' }, h('button', { class: 'btn sm', disabled: !meta.page || meta.page <= 1, onclick: () => { filters.page -= 1; load(); } }, 'Previous'),
        h('button', { class: 'btn sm', disabled: !meta.pages || meta.page >= meta.pages, onclick: () => { filters.page += 1; load(); } }, 'Next')));
    const metric = (value, label, note, key) => h('article', { class: 'social-metric', 'data-tone': key },
      h('span', { class: 'social-metric-label' }, label),
      h('strong', { class: 'social-metric-value' }, String(value)),
      h('span', { class: 'social-metric-note' }, note));
    summary.replaceChildren(
      h('div', { class: 'social-section-heading' },
        h('div', {}, h('p', { class: 'social-eyebrow' }, 'PUBLISHING OVERVIEW'), h('h2', {}, 'Your publishing activity'),
          h('p', { class: 'muted' }, 'A clear view of what has gone out, what is being prepared, and what needs attention.')),
        h('span', { class: 'social-updated' }, 'Live account and queue status')),
      h('div', { class: 'social-metrics' },
        metric(totals.published, 'Published', 'Successfully sent', 'success'),
        metric(totals.draft, 'Drafts', 'Waiting for review', 'neutral'),
        metric(totals.approved, 'Approved · not sent', 'Approval does not publish a post', 'accent'),
        metric(totals.failed, 'Failed', 'Needs attention', 'danger'))
    );

    const channelCard = (platform, title, description, state, account, actions, details, error) =>
      h('article', { class: 'social-channel-card' },
        h('div', { class: 'social-channel-top' },
          h('div', { class: 'social-channel-identity' },
            h('span', { class: 'social-platform-mark', 'data-platform': platform }, platform === 'x' ? 'X' : platform === 'tiktok' ? '♪' : title.slice(0, 1)),
            h('div', {}, h('h3', {}, title), h('p', { class: 'social-account-name' }, account || 'No account connected'))),
          h('span', { class: 'social-state', 'data-state': state.tone }, state.label)),
        h('p', { class: 'social-channel-description' }, description),
        error ? h('p', { class: 'social-inline-alert' }, 'Connection needs attention. Open connection details for the latest diagnostic.') : null,
        h('div', { class: 'social-channel-actions' }, ...actions),
        h('details', { class: 'social-details' },
          h('summary', {}, 'Connection details'),
          details));

    const channelCards = connections.map(connection => {
      const platform = connection.platform;
      if (platform === 'linkedin') {
        const state = li.last_error ? { label: 'Needs attention', tone: 'danger' } :
          li.connected ? (li.auto_post_enabled ? { label: 'Auto-publishing on', tone: 'success' } : { label: 'Connected · paused', tone: 'neutral' }) :
          li.configured ? { label: 'Ready to connect', tone: 'neutral' } : { label: 'Setup required', tone: 'warning' };
        const details = h('div', { class: 'social-detail-content' },
          h('p', {}, 'Callback URL'), h('code', {}, li.callback_url || 'https://anyaegbu-emmanuel.onrender.com/api/integrations/linkedin/callback'),
          h('p', {}, 'Required permissions'), h('code', {}, 'w_member_social, openid, profile'),
          !li.configured ? h('p', { class: 'help' }, 'Add LINKEDIN_CLIENT_ID and LINKEDIN_CLIENT_SECRET to the existing Render portfolio service.') : null,
          li.last_error ? h('p', { class: 'err' }, li.last_error) : null);
        const actions = [
          h('button', { class: 'btn primary', disabled: !li.configured, onclick: () => { if (li.configured) location.href = '/api/integrations/linkedin/connect'; } }, li.connected ? 'Reconnect' : 'Connect LinkedIn'),
          li.connected ? h('button', { class: 'btn', onclick: async () => { try { const r = await api('POST', '/integrations/linkedin/auto-post', { enabled: !li.auto_post_enabled }); toast(r.data.auto_post_enabled ? 'Automatic LinkedIn posting enabled' : 'Automatic LinkedIn posting paused', 'ok'); await load(); } catch (e) { toast(e.message, 'bad'); } } }, li.auto_post_enabled ? 'Pause auto-publishing' : 'Enable auto-publishing') : null,
          li.connected ? h('button', { class: 'btn danger', onclick: async () => { if (await confirmBox('Disconnect LinkedIn? Automatic publishing will stop.', 'Disconnect')) { try { await api('POST', '/integrations/linkedin/disconnect', {}); toast('LinkedIn disconnected', 'ok'); await load(); } catch (e) { toast(e.message, 'bad'); } } } }, 'Disconnect') : null
        ].filter(Boolean);
        return channelCard(platform, 'LinkedIn', 'Publish professional updates to your personal LinkedIn profile.', state, li.member_name || (li.connected ? 'LinkedIn member' : 'Not connected'), actions, details, Boolean(li.last_error));
      }

      if (platform === 'tiktok') {
        const state = connection.reconnect_required ? { label: 'Reconnect required', tone: 'danger' } :
          connection.last_error ? { label: 'Needs attention', tone: 'danger' } :
          connection.connected ? { label: 'Creator connected', tone: 'success' } :
          connection.configured ? { label: 'Ready to connect', tone: 'neutral' } : { label: 'Setup required', tone: 'warning' };
        const mode = tiktokDirectPost ? 'Direct Post scope available — creator review and consent are still required for every post.' :
          tiktokCanUpload ? 'Inbox handoff available — finish and publish each post inside TikTok.' :
          'Publishing scope not granted yet. Reconnect after enabling video.upload or video.publish.';
        const details = h('div', { class: 'social-detail-content' },
          h('p', {}, 'Publishing mode'), h('p', {}, mode),
          h('p', {}, 'Granted permissions'), h('code', {}, tiktokScopes.join(', ') || 'No scopes returned'),
          h('p', {}, 'Callback URL'), h('code', {}, connection.callback_url || 'https://anyaegbu-emmanuel.onrender.com/api/integrations/tiktok/callback'),
          !connection.configured ? h('p', { class: 'help' }, 'Add TIKTOK_CLIENT_KEY and TIKTOK_CLIENT_SECRET to the existing Render portfolio service.') : null,
          connection.last_error ? h('p', { class: 'err' }, connection.last_error) : null,
          tiktokCreatorError ? h('p', { class: 'err' }, tiktokCreatorError) : null);
        const actions = [
          h('button', { class: 'btn primary', disabled: !connection.configured, onclick: () => { if (connection.configured) location.href = '/api/integrations/tiktok/connect'; } }, connection.connected || connection.reconnect_required ? 'Reconnect TikTok' : 'Connect TikTok'),
          connection.connected ? h('button', { class: 'btn danger', onclick: async () => { if (await confirmBox('Disconnect TikTok? You will need to connect again before publishing.', 'Disconnect')) { try { await api('POST', '/integrations/tiktok/disconnect', {}); toast('TikTok disconnected', 'ok'); await load(); } catch (e) { toast(e.message, 'bad'); } } } }, 'Disconnect') : null
        ].filter(Boolean);
        return channelCard(platform, 'TikTok', 'Prepare content here, then review and complete publishing with the creator in TikTok.', state,
          connection.account_name || tiktokCreator?.creator_nickname || 'TikTok creator', actions, details, Boolean(connection.last_error || tiktokCreatorError));
      }

      const state = connection.last_error ? { label: 'Needs attention', tone: 'danger' } :
        connection.connected ? (connection.auto_post_enabled ? { label: 'Auto-publishing on', tone: 'success' } : { label: 'Connected · paused', tone: 'neutral' }) :
        connection.configured ? { label: 'Ready to connect', tone: 'neutral' } : { label: 'Setup required', tone: 'warning' };
      const platformName = platform === 'x' ? 'X' : platform[0].toUpperCase() + platform.slice(1);
      const details = h('div', { class: 'social-detail-content' },
        h('p', {}, 'Callback URL'), h('code', {}, connection.callback_url || 'Set provider credentials to activate the callback.'),
        h('p', {}, 'Required permissions'), h('code', {}, (connection.permissions || []).join(', ') || 'Not reported'),
        !connection.configured ? h('p', { class: 'help' }, 'Missing configuration: ' + ((connection.missing || []).join(', ') || 'Provider credentials')) : null,
        connection.last_error ? h('p', { class: 'err' }, connection.last_error) : null);
      const actions = [
        h('button', { class: 'btn primary', disabled: !connection.configured, title: connection.configured ? 'Authorize this account with the provider' : 'Add provider credentials in Render first', onclick: () => { if (connection.configured) location.href = '/api/integrations/' + platform + '/connect'; } }, connection.connected ? 'Reconnect' : 'Connect ' + platformName),
        connection.connected && ['facebook','instagram','x'].includes(platform) ? h('button', { class: 'btn', onclick: async () => { try { const enabled = !connection.auto_post_enabled; const r = await api('POST', '/integrations/' + platform + '/auto-post', { enabled }); toast(r.data.auto_post_enabled ? 'Automatic ' + platformName + ' posting enabled' : 'Automatic ' + platformName + ' posting paused', 'ok'); await load(); } catch (e) { toast(e.message, 'bad'); } } }, connection.auto_post_enabled ? 'Pause auto-publishing' : 'Enable auto-publishing') : null,
        connection.connected ? h('button', { class: 'btn danger', onclick: async () => { if (await confirmBox('Disconnect ' + platformName + '? Publishing will stop until reconnected.', 'Disconnect')) { try { await api('POST', '/integrations/' + platform + '/disconnect', {}); toast(platformName + ' disconnected', 'ok'); await load(); } catch (e) { toast(e.message, 'bad'); } } } }, 'Disconnect') : null
      ].filter(Boolean);
      return channelCard(platform, platformName, connection.note || 'Connect this channel to prepare and publish updates.', state,
        connection.account_name || (connection.connected ? 'Authorized account' : 'Not connected'), actions, details, Boolean(connection.last_error));
    });

    channels.replaceChildren(
      h('div', { class: 'social-section-heading' }, h('div', {}, h('p', { class: 'social-eyebrow' }, 'CONNECTED CHANNELS'), h('h2', {}, 'Your social accounts'),
        h('p', { class: 'muted' }, 'Manage access and publishing preferences for each platform.'))),
      h('div', { class: 'social-channel-grid-inner' }, ...channelCards),
      h('details', { class: 'social-meta-help' },
        h('summary', {}, 'Meta setup guidance'),
        h('div', { class: 'social-detail-content' },
          h('p', {}, 'Use your existing Meta Business app. Keep the App ID and App Secret only in the existing Render portfolio service environment variables. Register the callback URL shown in the matching platform’s connection details.'),
          h('p', {}, 'A Facebook Page is not required for Instagram. The Instagram Unified Login flow itself does not need a Page or ad account; Do not create or select a Facebook Page or ad account for Instagram. The Instagram Unified Login configuration does not use those assets. You can still create a separate Facebook Page and link it to your Professional account later if you choose. Since you plan to create a Page, you can link it to your Instagram Professional account in Meta Business and then reconnect. The current Meta error is a permissions issue, not proof that a Page is missing; if it persists, review the latest error shown in the connection details.'),
          h('p', {}, 'Facebook publishing is a separate, optional connection. It requires an existing Facebook Page that your profile can manage, with pages_show_list, pages_read_engagement and pages_manage_posts permissions. Your profile must have CREATE_CONTENT or MANAGE access to that Page. If you do not manage a Page, leave Facebook disconnected.'),
          h('a', { href: 'https://developers.facebook.com/apps/2324017911473395/', target: '_blank', rel: 'noopener noreferrer' }, 'Open Meta for Developers')))
    );

    const posts = p.data || [];
    const postCards = posts.length ? posts.map(post => {
      const postConnection = connections.find(connection => connection.platform === post.platform);
      const caption = h('textarea', { rows: 5, 'aria-label': post.platform + ' caption' }); caption.value = post.caption;
      const media = h('input', { type: 'url', placeholder: 'Public HTTPS image or video URL', 'aria-label': 'Public HTTPS image or video URL' }); media.value = post.media_url || post.featured_image_url || '';
      const status = h('span', { class: 'social-queue-status', 'data-status': post.scheduled_at ? 'scheduled' : post.status }, post.scheduled_at ? 'scheduled' : post.status.replace(/_/g, ' '));
      const historyPanel = h('div', { class: 'social-history-panel', hidden: true });
      const showHistory = async () => {
        try {
          const result = await api('GET', '/social/posts/' + post.id + '/history');
          const events = result.data?.events || [];
          historyPanel.replaceChildren(...(events.length ? events.map(event => {
            const details = event.details || {};
            const facts = [
              event.scheduled_at ? 'Scheduled: ' + fmtDate(event.scheduled_at) : '',
              event.published_at ? 'Published: ' + fmtDate(event.published_at) : '',
              details.error || details.message || '',
              details.provider_post_id ? 'Provider reference: ' + details.provider_post_id : '',
              details.provider_status ? 'Provider status: ' + details.provider_status : '',
              details.published_url ? 'Post URL: ' + details.published_url : '',
              details.warning ? 'Provider note: ' + details.warning : '',
              details.timezone ? 'Time zone: ' + details.timezone : '',
              details.previous_scheduled_at ? 'Previous schedule: ' + fmtDate(details.previous_scheduled_at) : '',
            ].filter(Boolean);
            return h('article', { class: 'social-history-event' },
              h('div', { class: 'row between' },
                h('strong', {}, String(event.event_type || 'event').replace(/_/g, ' ')),
                h('time', {}, fmtDate(event.occurred_at))),
              event.status ? h('span', { class: 'social-queue-status', 'data-status': event.status }, event.status) : null,
              ...facts.map(fact => h('p', { class: 'help' }, fact)));
          }) : [h('p', { class: 'help' }, 'No delivery events have been recorded for this post yet.')]));
          historyPanel.hidden = false;
        } catch (error) { toast(error.message || 'Could not load delivery history', 'bad'); }
      };
      const scheduleInput = h('input', { type: 'datetime-local', 'aria-label': 'Schedule date and time' });
      if (post.scheduled_at) {
        const scheduledDate = new Date(post.scheduled_at);
        scheduleInput.value = new Date(scheduledDate.getTime() - scheduledDate.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
      }
      const scheduleTimezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Africa/Lagos';
      const schedulePost = async () => {
        if (!postConnection?.connected) return toast('Connect ' + post.platform + ' before scheduling this post.', 'bad');
        if (!scheduleInput.value) return toast('Choose a date and time first.', 'bad');
        const scheduled = new Date(scheduleInput.value);
        if (!Number.isFinite(scheduled.getTime()) || scheduled.getTime() <= Date.now()) return toast('Choose a future date and time.', 'bad');
        try {
          await api('PATCH', '/social/posts/' + post.id, {
            caption: caption.value,
            ...(['linkedin'].includes(post.platform) ? {} : { media_url: media.value }),
            status: 'approved',
            scheduled_at: scheduled.toISOString(),
            schedule_timezone: scheduleTimezone,
          });
          toast('Post scheduled for ' + scheduled.toLocaleString() + ' (' + scheduleTimezone + ').', 'ok');
          await load();
        } catch (e) { toast(e.message || 'Could not schedule this post', 'bad'); }
      };
      const cancelSchedule = async () => {
        if (!await confirmBox('Remove this scheduled delivery? The post will remain approved as a draft ready for manual publishing.', 'Cancel schedule')) return;
        try {
          await api('PATCH', '/social/posts/' + post.id, { scheduled_at: null, status: 'approved' });
          toast('Schedule cancelled.', 'ok');
          await load();
        } catch (e) { toast(e.message || 'Could not cancel the schedule', 'bad'); }
      };
      const privacy = h('select', { 'aria-label': 'TikTok privacy setting' },
        [h('option', { value: '' }, 'Choose privacy setting'), ...(tiktokCreator?.privacy_level_options || []).map(value => h('option', { value }, ({ PUBLIC_TO_EVERYONE: 'Everyone', MUTUAL_FOLLOW_FRIENDS: 'Friends', FOLLOWER_OF_CREATOR: 'Followers', SELF_ONLY: 'Only me' })[value] || value))]);
      const mediaType = h('select', { 'aria-label': 'TikTok media type' }, h('option', { value: 'photo' }, 'Photo post'), h('option', { value: 'video' }, 'Video post'));
      const autoAddMusic = h('input', { type: 'checkbox', 'aria-label': 'Add recommended TikTok music automatically' });
      autoAddMusic.checked = true;
      const autoAddMusicLabel = h('label', { class: 'social-check' }, autoAddMusic, ' Let TikTok add recommended music automatically (photo posts)');
      const videoDuration = h('input', { type: 'number', min: 1, step: 1, 'aria-label': 'Video duration in seconds', placeholder: 'Enter video duration in seconds' });
      const videoDurationField = h('div', {}, h('label', {}, 'Video duration (seconds)'), videoDuration, h('p', { class: 'help' }, 'TikTok allows up to ' + (tiktokCreator?.max_video_post_duration_sec || 'the creator-specific limit') + ' seconds for this account.'));
      mediaType.value = /\.(mp4|mov|webm)(?:$|\?)/i.test(media.value) ? 'video' : 'photo';
      const mediaPreview = h('img', { class: 'social-tiktok-media-preview', alt: 'TikTok photo preview', loading: 'lazy' });
      const videoPreview = h('video', { class: 'social-tiktok-media-preview', controls: true, playsinline: true, preload: 'metadata', 'aria-label': 'TikTok video preview' });
      const syncMediaPreview = () => {
        const hasPublicMediaUrl = /^https:\/\//i.test(media.value);
        const showPhoto = mediaType.value === 'photo' && hasPublicMediaUrl;
        const showVideo = mediaType.value === 'video' && hasPublicMediaUrl;
        mediaPreview.hidden = !showPhoto;
        videoPreview.hidden = !showVideo;
        if (showPhoto && mediaPreview.getAttribute('src') !== media.value) mediaPreview.src = media.value;
        if (showVideo && videoPreview.getAttribute('src') !== media.value) videoPreview.src = media.value;
        if (!showVideo && videoPreview.hasAttribute('src')) {
          videoPreview.pause();
          videoPreview.removeAttribute('src');
          videoPreview.load();
        }
      };
      media.addEventListener('input', () => { syncMediaPreview(); syncTikTokControls(); });
      mediaPreview.addEventListener('error', () => { mediaPreview.hidden = true; });
      videoPreview.addEventListener('error', () => { videoPreview.hidden = true; });
      syncMediaPreview();
      const allowComments = h('input', { type: 'checkbox', 'aria-label': 'Allow comments' });
      const allowDuet = h('input', { type: 'checkbox', 'aria-label': 'Allow Duet' });
      const allowStitch = h('input', { type: 'checkbox', 'aria-label': 'Allow Stitch' });
      const allowCommentsLabel = h('label', { class: 'social-check' }, allowComments, ' Allow comments');
      const allowDuetLabel = h('label', { class: 'social-check' }, allowDuet, ' Allow Duet');
      const allowStitchLabel = h('label', { class: 'social-check' }, allowStitch, ' Allow Stitch');
      const commercialDisclosure = h('input', { type: 'checkbox', 'aria-label': 'Disclose commercial content' });
      const brandOrganic = h('input', { type: 'checkbox', 'aria-label': 'This promotes my own brand' });
      const brandContent = h('input', { type: 'checkbox', 'aria-label': 'This is branded content for another business' });
      const brandOrganicLabel = h('label', { class: 'social-check' }, brandOrganic, ' Your brand');
      const brandContentLabel = h('label', { class: 'social-check', title: 'Branded content visibility cannot be set to private.' }, brandContent, ' Branded content');
      const commercialFeedback = h('p', { class: 'help', hidden: true }, '');
      const privacyNotice = h('p', { class: 'help', hidden: true }, 'Branded content visibility must be set to Everyone or Friends.');
      const commercialFields = h('div', { class: 'social-tiktok-commercial-fields', hidden: true }, brandOrganicLabel, brandContentLabel, commercialFeedback, privacyNotice);
      const commercialDisclosureLabel = h('label', { class: 'social-check' }, commercialDisclosure, ' This content promotes a brand, product or service');
      const isAigc = h('input', { type: 'checkbox', 'aria-label': 'This content is AI-generated' });
      const isAigcLabel = h('label', { class: 'social-check' }, isAigc, ' This content is AI-generated');
      const photoTitle = h('input', { type: 'text', maxLength: 90, 'aria-label': 'TikTok photo title', placeholder: 'Add a short photo title' });
      photoTitle.value = post.article_excerpt || post.article_title || '';
      const photoTitleField = h('div', {}, h('label', {}, 'Photo title (up to 90 characters)'), photoTitle);
      const consent = h('input', { type: 'checkbox', 'aria-label': 'Agree to TikTok posting terms' });
      const consentDeclaration = h('span', {}, "By posting, you agree to TikTok's Music Usage Confirmation.");
      const consentLabel = h('label', { class: 'social-check' }, consent, ' ', consentDeclaration);
      let publishButton = null;
      const syncTikTokControls = () => {
        allowComments.disabled = Boolean(tiktokCreator?.comment_disabled);
        allowDuet.disabled = mediaType.value !== 'video' || Boolean(tiktokCreator?.duet_disabled);
        allowStitch.disabled = mediaType.value !== 'video' || Boolean(tiktokCreator?.stitch_disabled);
        allowDuetLabel.hidden = mediaType.value !== 'video';
        allowStitchLabel.hidden = mediaType.value !== 'video';
        isAigcLabel.hidden = mediaType.value === 'video' && !tiktokDirectPost;
        photoTitleField.hidden = mediaType.value !== 'photo';
        autoAddMusicLabel.hidden = mediaType.value !== 'photo' || !tiktokDirectPost;
        videoDurationField.hidden = mediaType.value !== 'video' || !tiktokDirectPost;
        commercialFields.hidden = !commercialDisclosure.checked;
        const privateVisibility = ['SELF_ONLY', 'FOLLOWER_OF_CREATOR'].includes(privacy.value);
        brandContent.disabled = privateVisibility;
        brandContentLabel.title = privateVisibility ? 'Branded content visibility must be set to Everyone or Friends.' : '';
        for (const option of Array.from(privacy.options)) {
          if (['SELF_ONLY', 'FOLLOWER_OF_CREATOR'].includes(option.value)) {
            option.disabled = brandContent.checked;
            option.title = brandContent.checked ? 'Branded content visibility must be set to Everyone or Friends.' : '';
          }
        }
        privacyNotice.hidden = !commercialDisclosure.checked || !privateVisibility;
        commercialFeedback.hidden = !commercialDisclosure.checked;
        commercialFeedback.textContent = brandContent.checked
          ? "Your photo/video will be labeled as 'Paid partnership'."
          : brandOrganic.checked
            ? "Your photo/video will be labeled as 'Promotional content'."
            : 'You need to indicate if your content promotes yourself, a third party, or both.';
        consentDeclaration.textContent = brandContent.checked
          ? "By posting, you agree to TikTok's Branded Content Policy and Music Usage Confirmation."
          : "By posting, you agree to TikTok's Music Usage Confirmation.";
        if (publishButton) {
          const maxDuration = Number(tiktokCreator?.max_video_post_duration_sec || 0);
          const enteredDuration = Number(videoDuration.value);
          const invalidVideoDuration = tiktokDirectPost && mediaType.value === 'video' && (!maxDuration || !enteredDuration || enteredDuration > maxDuration);
          const invalidDisclosure = tiktokDirectPost && commercialDisclosure.checked && !brandOrganic.checked && !brandContent.checked;
          const invalidPrivacy = tiktokDirectPost && !tiktokCreator?.privacy_level_options?.includes(privacy.value);
          const creatorCannotPost = tiktokDirectPost && tiktokCreator?.can_post === false;
          const invalidTitle = mediaType.value === 'photo' && !photoTitle.value.trim();
          const invalidMedia = !media.value || !/^https:\/\//i.test(media.value);
          publishButton.disabled = !tiktokConnection?.connected || (tiktokDirectPost && !tiktokCreator) || (!tiktokDirectPost && !tiktokCanUpload) || invalidDisclosure || invalidPrivacy || invalidTitle || invalidMedia || !consent.checked || invalidVideoDuration || creatorCannotPost;
        }
      };
      commercialDisclosure.addEventListener('change', () => {
        if (!commercialDisclosure.checked) { brandOrganic.checked = false; brandContent.checked = false; }
        syncTikTokControls();
      });
      brandOrganic.addEventListener('change', syncTikTokControls);
      brandContent.addEventListener('change', syncTikTokControls);
      privacy.addEventListener('change', syncTikTokControls);
      consent.addEventListener('change', syncTikTokControls);
      photoTitle.addEventListener('input', syncTikTokControls);
      videoDuration.addEventListener('input', syncTikTokControls);
      mediaType.addEventListener('change', () => { syncTikTokControls(); syncMediaPreview(); });
      const save = async next => {
        try {
          const updated = await api('PATCH', '/social/posts/' + post.id, { caption: caption.value, ...(['linkedin'].includes(post.platform) ? {} : { media_url: media.value }), ...(next ? { status: next } : {}) });
          status.textContent = updated.data.status;
          toast(next === 'approved' ? 'Draft marked ready' : 'Social draft saved', 'ok');
          if (next) await load();
        } catch (e) { toast(e.message || 'Could not save social draft', 'bad'); }
      };
      const publishTikTok = async () => {
        if (!tiktokConnection?.connected) return toast('Connect your TikTok account first.', 'bad');
        if (tiktokDirectPost && tiktokCreator?.can_post === false) return toast('This TikTok creator cannot publish right now. Please try again later.', 'bad');
        if (tiktokDirectPost && !tiktokCreator?.privacy_level_options?.includes(privacy.value)) return toast('Choose a privacy setting returned by TikTok.', 'bad');
        if (!tiktokDirectPost && !tiktokCanUpload) return toast('TikTok authorization is missing video.upload or video.publish. Reconnect after enabling a Content Posting API scope.', 'bad');
        if (!media.value || !/^https:\/\//i.test(media.value)) return toast('Add a public HTTPS image or video URL.', 'bad');
        if (!consent.checked) return toast('Confirm TikTok’s posting declaration before continuing.', 'bad');
        if (tiktokDirectPost && commercialDisclosure.checked && !brandOrganic.checked && !brandContent.checked) return toast('Choose whether this promotes Your brand or Branded content.', 'bad');
        if (mediaType.value === 'photo' && !photoTitle.value.trim()) return toast('Add a title for this TikTok photo post.', 'bad');
        if (tiktokDirectPost && mediaType.value === 'video') {
          const maxDuration = Number(tiktokCreator?.max_video_post_duration_sec || 0);
          const enteredDuration = Number(videoDuration.value);
          if (!maxDuration || !enteredDuration || enteredDuration > maxDuration) return toast('Enter a video duration within TikTok’s ' + (maxDuration || 'creator-specific') + ' second limit.', 'bad');
        }
        try {
          await api('PATCH', '/social/posts/' + post.id, { caption: caption.value, media_url: media.value, status: 'approved' });
          const result = await api('POST', '/social/posts/' + post.id + '/publish', { ...(tiktokDirectPost ? { privacy_level: privacy.value, brand_content: commercialDisclosure.checked && brandContent.checked, brand_organic: commercialDisclosure.checked && brandOrganic.checked } : {}), title: photoTitle.value.trim(), description: caption.value, auto_add_music: mediaType.value === 'photo' && autoAddMusic.checked, commercial_disclosure: commercialDisclosure.checked, video_duration_sec: mediaType.value === 'video' ? Number(videoDuration.value) : undefined, media_type: mediaType.value, allow_comments: allowComments.checked, allow_duet: allowDuet.checked, allow_stitch: allowStitch.checked, is_aigc: isAigc.checked, consent: true });
          toast(result.data.mode === 'inbox' ? 'Sent to TikTok inbox. Open the notification to finish publishing.' : result.data.pending ? 'TikTok accepted the post. Processing has started.' : 'TikTok post submitted.', 'ok');
          await load();
        } catch (e) { toast(e.message || 'TikTok publishing failed', 'bad'); await load(); }
      };
      publishButton = h('button', { class: 'btn primary', disabled: true, onclick: publishTikTok }, tiktokDirectPost ? 'Review & publish to TikTok' : 'Send to TikTok inbox');
      syncTikTokControls();
      return h('article', { class: 'social-queue-card' },
        h('div', { class: 'social-queue-card-head' },
          ['draft','approved'].includes(post.status) && !post.scheduled_at ? h('label', { class: 'social-post-select' }, h('input', { type: 'checkbox', checked: selectedPostIds.has(post.id), 'aria-label': 'Select ' + (post.article_title || 'post') + ' for bulk publishing', onchange: e => { if (e.target.checked) selectedPostIds.add(post.id); else selectedPostIds.delete(post.id); updateSelectedPublishButton(); } }), 'Select') : null,
          h('div', {}, h('span', { class: 'social-queue-platform' }, post.platform === 'x' ? 'X' : post.platform[0].toUpperCase() + post.platform.slice(1)),
            h('h3', {}, post.article_title || 'Untitled article'),
            h('p', { class: 'help' }, 'Added ' + fmtDate(post.created_at))),
          status),
        h('label', {}, 'Post caption'), caption,
        post.platform !== 'tiktok' && !['published','publishing'].includes(post.status) ? h('div', { class: 'social-schedule-controls' },
          h('label', {}, post.scheduled_at ? 'Scheduled delivery' : 'Schedule delivery'),
          scheduleInput,
          h('p', { class: 'help' }, 'Time zone: ' + scheduleTimezone + '. Scheduling requires an approved post and a connected platform account. This Render Free service may sleep, so delivery can be delayed until it wakes. TikTok requires creator confirmation and cannot be scheduled here.'),
          h('div', { class: 'row' },
            h('button', { class: 'btn primary', disabled: !postConnection?.connected, onclick: schedulePost }, post.scheduled_at ? 'Reschedule post' : 'Schedule post'),
            post.scheduled_at ? h('button', { class: 'btn', onclick: cancelSchedule }, 'Cancel schedule') : null)) : null,
        post.platform === 'tiktok' ? h('div', { class: 'social-tiktok-options' },
          h('p', { class: 'help' }, tiktokDirectPost ? (tiktokCreator ? 'Posting to ' + (tiktokCreator.creator_nickname || 'your TikTok account') + (tiktokCreator.creator_username ? ' (@' + tiktokCreator.creator_username + ')' : '') + (tiktokCreator.can_post === false ? '. This creator cannot publish right now; try again later.' : '') : (tiktokCreatorError || 'TikTok creator settings could not be loaded.')) : 'This app currently has video.upload access. Your content will be sent to your TikTok inbox so you can finish the post in TikTok.'),
          h('label', {}, 'Media type'), mediaType,
          h('div', { class: 'social-tiktok-media-preview-wrap' }, mediaPreview, videoPreview),
          photoTitleField,
          autoAddMusicLabel,
          h('label', {}, 'Public HTTPS media URL (photo or video)'), media,
          h('p', { class: 'help' }, "Cloudinary media is delivered through this portfolio's own domain. Verify the portfolio domain or URL prefix once in TikTok Developer → URL properties. For other media hosts, verify that exact host; TikTok does not follow redirects."),
          tiktokDirectPost ? h('div', {}, h('label', {}, 'Who can view this post?'), privacy, commercialDisclosureLabel, commercialFields) : null,
          videoDurationField,
          allowCommentsLabel, allowDuetLabel, allowStitchLabel,
          isAigcLabel,
          consentLabel,
          h('p', { class: 'help' }, 'Article photo posts use the featured image, your editable photo title, and the article text as the description. External article links are intentionally excluded from TikTok captions. ' + (tiktokDirectPost ? 'Review the preview, privacy, commercial disclosure and interaction settings, then confirm each post.' : 'TikTok will notify you in its inbox. Open the notification to review, edit and finish publishing.'))) : null,
        post.platform === 'instagram' ? h('div', {}, h('label', {}, 'Public HTTPS image or video URL (optional; article image used by default)'), media, h('p', { class: 'help' }, 'Instagram requires a Professional account and a publicly reachable image or video.')) : null,
        h('p', { class: 'social-article-link' }, 'Article link: ', h('a', { href: post.link_url, target: '_blank', rel: 'noopener noreferrer' }, post.link_url)),
        post.last_error ? h('details', { class: 'social-error-details' }, h('summary', {}, 'View publishing error'), h('p', { class: 'err' }, post.last_error)) : null,
        post.published_url ? h('p', {}, h('a', { href: post.published_url, target: '_blank', rel: 'noopener noreferrer' }, 'View published post')) : null,
        historyPanel,
        h('div', { class: 'social-queue-actions' },
          h('button', { class: 'btn', onclick: showHistory }, 'Delivery history'),
          h('button', { class: 'btn', onclick: () => save(null) }, 'Save draft'),
          post.platform === 'tiktok' && !['publishing','published'].includes(post.status) ? publishButton : null,
          post.platform !== 'linkedin' && post.platform !== 'tiktok' && ['draft','failed'].includes(post.status) ? h('button', { class: 'btn primary', onclick: async () => { if (!await confirmBox('Publish this post to ' + post.platform + '? It will be sent to the connected account now.', 'Publish post')) return; try { const r = await api('POST', '/social/posts/' + post.id + '/publish', {}); toast(r.data.pending ? 'Provider accepted the post; processing is pending.' : 'Post published successfully.', 'ok'); await load(); } catch (e) { toast(e.message || 'Publishing failed', 'bad'); await load(); } } }, 'Publish now') : null,
          post.platform !== 'linkedin' && post.platform !== 'tiktok' && post.status === 'approved' && !post.scheduled_at ? h('button', { class: 'btn primary', onclick: async () => { if (!await confirmBox('Publish this approved post to ' + post.platform + '? This sends it to the connected account.', 'Publish now')) return; try { const r = await api('POST', '/social/posts/' + post.id + '/publish', {}); toast(r.data.pending ? 'Provider accepted the post; processing is pending.' : 'Post published successfully.', 'ok'); await load(); } catch (e) { toast(e.message || 'Publishing failed', 'bad'); await load(); } } }, 'Publish now') : null,
          post.platform === 'tiktok' && post.status === 'publishing' ? h('button', { class: 'btn', onclick: async () => { try { const r = await api('GET', '/social/posts/' + post.id + '/status'); toast(r.data.message || ('TikTok status: ' + r.data.status), r.data.status === 'failed' ? 'bad' : 'ok'); await load(); } catch (e) { toast(e.message || 'Could not check TikTok status', 'bad'); } } }, 'Check TikTok status') : null,
          post.platform === 'linkedin' && ['draft','failed'].includes(post.status) ? h('button', { class: 'btn primary', onclick: async () => { if (!await confirmBox('Publish this LinkedIn post now?', 'Publish post')) return; try { await api('PATCH', '/social/posts/' + post.id, { status: 'approved', caption: caption.value }); const r = await api('POST', '/social/posts/' + post.id + '/retry', {}); toast('LinkedIn publishing status: ' + r.data.status, r.data.status === 'published' ? 'ok' : 'bad'); await load(); } catch (e) { toast(e.message || 'LinkedIn publishing failed', 'bad'); await load(); } } }, 'Publish now') : null,
          post.platform === 'linkedin' && post.status === 'approved' && !post.scheduled_at ? h('button', { class: 'btn primary', onclick: async () => { try { const r = await api('POST', '/social/posts/' + post.id + '/retry', {}); toast('LinkedIn publishing status: ' + r.data.status, r.data.status === 'published' ? 'ok' : 'bad'); await load(); } catch (e) { toast(e.message || 'LinkedIn publishing failed', 'bad'); await load(); } } }, 'Publish now') : null,
          post.platform !== 'linkedin' && post.platform !== 'tiktok' ? h('button', { class: 'btn', onclick: () => save('paused') }, 'Pause') : null));
    }) : [h('div', { class: 'social-empty-state' }, h('h3', {}, 'Your publishing queue is clear'), h('p', {}, 'Publish an article or sync your published articles to create social drafts.'))];
    replaceChildren(list, postCards);
  }

  const calendarSection = (() => {
    const root = h('section', { class: 'social-calendar-section' });
    const monthLabel = h('h2', {});
    const grid = h('div', { class: 'social-calendar-grid', role: 'grid', 'aria-label': 'Social publishing calendar' });
    const agenda = h('div', { class: 'social-calendar-agenda' });
    const queueNote = h('p', { class: 'social-calendar-queue-note' });
    const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    let selectedDate = new Date();
    selectedDate = new Date(selectedDate.getFullYear(), selectedDate.getMonth(), selectedDate.getDate());
    let activeMonth = new Date(selectedDate.getFullYear(), selectedDate.getMonth(), 1);
    let calendarEvents = [];
    const dateKey = date => [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
    const eventLabel = event => event.type === 'article' ? 'Article' : event.platform === 'x' ? 'X' : event.platform[0].toUpperCase() + event.platform.slice(1);
    const eventTime = event => new Date(event.event_at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
    const jumpToEvent = event => {
      if (event.type === 'post') {
        location.hash = '#/social/posts?platform=' + encodeURIComponent(event.platform) + '&q=' + encodeURIComponent(event.article_title || '');
      } else {
        location.hash = '#/articles';
      }
    };
    function renderCalendar(data) {
      calendarEvents = data.events || [];
      monthLabel.textContent = activeMonth.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
      const start = new Date(activeMonth.getFullYear(), activeMonth.getMonth(), 1);
      const gridStart = new Date(start.getFullYear(), start.getMonth(), 1 - start.getDay());
      const cells = [];
      for (let index = 0; index < 42; index++) {
        const day = new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + index);
        const key = dateKey(day);
        const events = calendarEvents.filter(event => dateKey(new Date(event.event_at)) === key);
        const isOutside = day.getMonth() !== activeMonth.getMonth();
        const cell = h('button', {
          class: 'social-calendar-day' + (isOutside ? ' is-outside' : '') + (key === dateKey(selectedDate) ? ' is-selected' : ''),
          type: 'button',
          role: 'gridcell',
          'aria-label': day.toLocaleDateString(undefined, { dateStyle: 'full' }) + ', ' + events.length + ' events',
          'aria-pressed': String(key === dateKey(selectedDate)),
          onclick: () => { selectedDate = day; renderAgenda(); renderCalendar({ events: calendarEvents, unscheduled_count: data.unscheduled_count }); },
        }, h('span', { class: 'social-calendar-day-number' }, String(day.getDate())));
        for (const event of events.slice(0, 2)) {
          cell.append(h('span', { class: 'social-calendar-chip', 'data-platform': event.platform, 'data-status': event.status }, eventLabel(event)));
        }
        if (events.length > 2) cell.append(h('span', { class: 'social-calendar-more' }, '+' + (events.length - 2) + ' more'));
        cells.push(cell);
      }
      grid.replaceChildren(...weekdays.map(day => h('div', { class: 'social-calendar-weekday', role: 'columnheader' }, day)), ...cells);
      queueNote.replaceChildren(
        h('span', {}, (data.unscheduled_count || 0) + ' drafts or approved posts without a calendar date. '),
        h('a', { href: '#/social/posts' }, 'Review the post library')
      );
      renderAgenda();
    }
    function renderAgenda() {
      const selected = calendarEvents.filter(event => dateKey(new Date(event.event_at)) === dateKey(selectedDate));
      const label = selectedDate.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
      const cards = selected.length ? selected.map(event => h('article', { class: 'social-calendar-event', 'data-status': event.status },
        h('div', { class: 'social-calendar-event-meta' },
          h('span', { class: 'social-calendar-platform', 'data-platform': event.platform }, eventLabel(event)),
          h('span', { class: 'social-queue-status', 'data-status': event.status }, event.status.replace(/_/g, ' '))),
        h('h3', {}, event.article_title || 'Untitled article'),
        h('p', {}, (event.type === 'article' ? 'Article publication' : event.status === 'published' ? 'Published' : event.status === 'failed' ? 'Publishing failed' : 'Publishing in progress') + ' · ' + eventTime(event)),
        h('button', { class: 'btn sm', type: 'button', onclick: () => jumpToEvent(event) }, event.type === 'article' ? 'Open Articles' : 'Open post to edit')
      )) : [h('div', { class: 'social-empty-state' }, h('h3', {}, 'Nothing on this date'), h('p', {}, 'There are no scheduled articles or recorded social publishing events for this day.'))];
      agenda.replaceChildren(h('div', { class: 'social-calendar-agenda-heading' }, h('h2', {}, label), h('span', {}, selected.length + ' events')), ...cards);
    }
    async function loadCalendar() {
      const start = new Date(activeMonth.getFullYear(), activeMonth.getMonth(), 1);
      const gridStart = new Date(start.getFullYear(), start.getMonth(), 1 - start.getDay());
      const gridEnd = new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + 42);
      const params = new URLSearchParams({ from: gridStart.toISOString(), to: gridEnd.toISOString() });
      const response = await api('GET', '/social/calendar?' + params.toString());
      renderCalendar(response.data || {});
    }
    const toolbar = h('div', { class: 'social-calendar-toolbar' },
      h('button', { class: 'btn sm', type: 'button', 'aria-label': 'Previous month', onclick: () => { activeMonth = new Date(activeMonth.getFullYear(), activeMonth.getMonth() - 1, 1); selectedDate = new Date(activeMonth); loadCalendar().catch(e => toast(e.message, 'bad')); } }, '←'),
      monthLabel,
      h('button', { class: 'btn sm', type: 'button', 'aria-label': 'Next month', onclick: () => { activeMonth = new Date(activeMonth.getFullYear(), activeMonth.getMonth() + 1, 1); selectedDate = new Date(activeMonth); loadCalendar().catch(e => toast(e.message, 'bad')); } }, '→'),
      h('button', { class: 'btn sm', type: 'button', onclick: () => { const today = new Date(); selectedDate = new Date(today.getFullYear(), today.getMonth(), today.getDate()); activeMonth = new Date(today.getFullYear(), today.getMonth(), 1); loadCalendar().catch(e => toast(e.message, 'bad')); } }, 'Today'));
    root.append(toolbar, h('div', { class: 'social-calendar-layout' },
      h('div', { class: 'social-calendar-month-panel' }, grid, queueNote),
      agenda));
    if (view === 'calendar') loadCalendar().catch(error => agenda.replaceChildren(h('p', { class: 'err' }, error.message || 'Could not load the publishing calendar.')));
    return root;
  })();

  const socialTabs = h('nav', { class: 'tabs social-workspace-tabs', 'aria-label': 'Social workspace' },
    h('a', { class: 'btn', href: '#/social', 'aria-current': String(view === 'overview') }, 'Overview'),
    h('a', { class: 'btn', href: '#/social/posts', 'aria-current': String(view === 'posts') }, 'Posts'),
    h('a', { class: 'btn', href: '#/social/calendar', 'aria-current': String(view === 'calendar') }, 'Calendar'));
  const header = h('header', { class: 'social-page-header' },
    h('div', {}, h('p', { class: 'social-eyebrow' }, 'CONTENT DISTRIBUTION'), h('h1', {}, view === 'posts' ? 'Social posts' : view === 'calendar' ? 'Publishing calendar' : 'Social overview'),
      h('p', { class: 'muted' }, view === 'posts' ? 'Approve posts individually or publish all saved drafts for connected channels in one action. Approval alone does not send a post.' : view === 'calendar' ? 'See scheduled article releases and real publishing activity across your channels.' : 'Manage connected accounts, account health and publishing activity.')),
    view === 'calendar' ? null : h('button', { class: 'btn primary', onclick: async e => { const button = e.currentTarget; button.disabled = true; button.textContent = 'Syncing…'; try { const r = await api('POST', '/social/sync'); toast(r.data.created + ' new social drafts created', 'ok'); await load(); } catch (error) { toast(error.message, 'bad'); } finally { button.disabled = false; button.textContent = 'Sync published articles'; } } }, 'Sync published articles'));
  if (view === 'posts') root.append(header, socialTabs,
    h('section', { class: 'social-queue-section' },
      h('div', { class: 'social-section-heading' }, h('div', {}, h('p', { class: 'social-eyebrow' }, 'POST LIBRARY'), h('h2', {}, 'All social posts'),
        h('p', { class: 'muted' }, 'Filter by status, channel or date. Failed posts remain visible so you can diagnose and retry supported publishing flows.'))),
      h('div', { class: 'social-bulk-publish-bar' },
        h('div', {}, h('strong', {}, 'Publish your saved drafts together'),
          h('p', { class: 'help' }, 'Queues every unscheduled draft and approved post for connected Facebook, Instagram, LinkedIn and X accounts. TikTok stays separate because it requires your confirmation inside TikTok.')),
        h('button', { class: 'btn primary', id: 'social-publish-all', onclick: async e => {
          const button = e.currentTarget;
          if (!await confirmBox('Queue all unscheduled drafts and approved posts for immediate publishing on your connected Facebook, Instagram, LinkedIn and X accounts? Future scheduled posts will not be changed. TikTok posts will remain for individual creator confirmation.', 'Publish all drafts')) return;
          button.disabled = true; button.textContent = 'Queuing posts…';
          try {
            const response = await api('POST', '/social/publish-all', {});
            const result = response.data || {};
            const channels = Object.entries(result.queued_by_platform || {}).map(([name, count]) => name.toUpperCase() + ' ' + count).join(', ');
            const skipped = Object.entries(result.skipped_by_platform || {}).map(([name, count]) => name.toUpperCase() + ' ' + count).join(', ');
            toast((result.queued || 0) + ' posts queued for publishing' + (channels ? ' (' + channels + ')' : '') + (skipped ? '. Not queued: ' + skipped : '') + (result.has_more ? '. More posts remain; run this action again.' : ''), result.queued ? 'ok' : 'bad');
            await load();
          } catch (error) {
            toast(error.message || 'Could not queue your social drafts', 'bad');
          } finally {
            button.disabled = false; button.textContent = 'Publish all drafts';
          }
        } }, 'Publish all drafts')),
      h('div', { class: 'row social-selection-toolbar' }, selectedPublishButton),
      statusTabs, h('div', { class: 'row social-post-filters' }, postSearch, platformFilter, fromFilter, toFilter),
      list, pagination));
  else if (view === 'calendar') root.append(header, socialTabs, calendarSection);
  else root.append(header, socialTabs, summary, channels);

  const params = new URLSearchParams(location.hash.split('?')[1] || '');
  if (params.get('linkedin') === 'connected') toast('LinkedIn account connected successfully', 'ok');
  if (params.get('linkedin') === 'error') toast('LinkedIn connection failed. Check app products, callback URL and credentials.', 'bad');
  if (params.get('linkedin') === 'denied') toast('LinkedIn authorization was cancelled', 'bad');
  for (const platform of ['facebook','instagram','x','tiktok']) {
    if (params.get(platform) === 'connected') toast(platform[0].toUpperCase() + platform.slice(1) + ' account connected successfully', 'ok');
    if (params.get(platform) === 'needs_setup') toast('Facebook Page connected, but no linked Instagram Professional account was found.', 'bad');
    if (params.get(platform) === 'error') {
      const detail = params.get(platform + '_error');
      toast(detail ? platform + ' connection failed: ' + detail : platform + ' connection failed. Check credentials, app review and callback URL.', 'bad');
    }
    if (params.get(platform) === 'denied') {
      const detail = params.get(platform + '_error');
      toast(detail ? platform + ' authorization was not completed: ' + detail : platform + ' authorization was cancelled', 'bad');
    }
  }
  if (params.has('linkedin') || ['facebook','instagram','x','tiktok'].some(k => params.has(k))) history.replaceState(null, '', '#/social');
  if (view !== 'calendar') load().catch(e => replaceChildren(list, h('p', { class: 'err' }, e.message)));
  return root;
}