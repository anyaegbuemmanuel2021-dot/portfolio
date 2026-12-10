/* Public CMS binding. Keeps the original site markup/styles as the fallback when the API is offline. */
(function () {
  'use strict';
  var base = (window.PORTFOLIO_API_BASE || '').replace(/\/$/, '');
  var $ = function (s, root) { return (root || document).querySelector(s); };
  var $$ = function (s, root) { return Array.prototype.slice.call((root || document).querySelectorAll(s)); };
  var text = function (el, value) { if (el && value != null && value !== '') el.textContent = String(value); };
  var safeCopy = function (value) { return String(value == null ? '' : value); };
  var safeUrl = function (value) { try { var u = new URL(String(value || ''), location.href); return /^(https?:|mailto:|tel:)$/.test(u.protocol) ? u.href : '#'; } catch (_) { return '#'; } };
  var esc = function (value) { return String(value || '').replace(/[&<>"']/g, function (c) { return ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]); }); };
  var list = function (v) { if (Array.isArray(v)) return v; return String(v || '').split(/[,|]/).map(function (x) { return x.trim(); }).filter(Boolean); };
  // Pull short problem/contribution facts from structured project descriptions without rendering raw HTML.
  function projectHighlights(src) {
    var out = {}, key = null, buf = [];
    function flush() { if (key && !out[key]) { var value = buf.join(' ').replace(/[*_\`>#\[\]]/g, '').replace(/\s+/g, ' ').trim(); if (value) out[key] = value.length > 150 ? value.slice(0, 147).replace(/\s+\S*$/, '') + '…' : value; } }
    String(src || '').replace(/\r\n?/g, '\n').split('\n').forEach(function (line) {
      var match = line.match(/^#{1,3}\s+(.+?)\s*#*\s*$/);
      if (match) {
        var heading = match[1].trim();
        var next = /^(?:the\s+)?(?:problem(?:\s+it\s+solves)?|challenge)$/i.test(heading) ? 'problem' : /^(?:my\s+)?(?:contribution|role)$/i.test(heading) ? 'contribution' : /^(?:results?|outcomes?|impact)$/i.test(heading) ? 'results' : null;
        if (next) { flush(); key = next; buf = []; }
        return;
      }
      if (key && line.trim() && buf.join(' ').length < 400) buf.push(line.trim());
    });
    flush();
    return out;
  }
  function descriptionOverview(src) {
    var lines = [];
    String(src || '').replace(/\r\n?/g, '\n').split('\n').some(function (line) {
      if (/^#{1,3}\s+(?:the\s+|my\s+)?(?:problem|challenge|contribution|role|results?|outcomes?|impact)\b/i.test(line)) return true;
      lines.push(line); return false;
    });
    return lines.join(' ').replace(/[*_\`>#]/g, '').replace(/\s+/g, ' ').trim();
  }
  // Normalize free-text CMS categories and project metadata to the five filters on projects.html.
  var CATEGORY_VALUES = {
    'full-stack': 'fullstack', 'full stack': 'fullstack', fullstack: 'fullstack',
    ai: 'ai', 'ai-powered': 'ai', 'ai powered': 'ai',
    business: 'business', 'business-platform': 'business', 'business platform': 'business', management: 'business',
    website: 'web', websites: 'web', web: 'web', portfolio: 'web',
    experimental: 'experimental', ui: 'experimental'
  };
  function projectCategory(p) {
    var raw = String(p.category || '').trim().toLowerCase();
    if (CATEGORY_VALUES[raw]) return CATEGORY_VALUES[raw];
    var hay = [p.category, p.tags, p.title].map(function (v) { return Array.isArray(v) ? v.join(' ') : String(v || ''); }).join(' ').toLowerCase();
    if (/\bai\b|artificial intelligence|assistant|machine learning|\bllm\b|voice/.test(hay)) return 'ai';
    if (/management|enterprise|\bcbt\b|operations|broadcast|business platform|dashboard|\bcrm\b|\berp\b/.test(hay)) return 'business';
    if (/full[\s-]?stack|social platform|learning platform|\bsaas\b|application|next\.js|vue|node/.test(hay)) return 'fullstack';
    if (/demo|template|experiment|calculator|prototype|small build/.test(hay)) return 'experimental';
    return 'web';
  }
  function makeProject(p, i, detailed) {
    var card = document.createElement('article'); card.className = 'project-card'; card.setAttribute('data-reveal', 'fade-up'); card.classList.add('revealed');
    card.dataset.category = projectCategory(p);
    var thumb = document.createElement('div'); thumb.className = 'project-card__thumb';
    if (p.cover_url) { var img = document.createElement('img'); img.src = safeUrl(p.cover_url); img.alt = p.title || 'Project preview'; img.loading = 'lazy'; img.decoding = 'async'; img.style.cssText = 'width:100%;height:100%;object-fit:cover'; thumb.appendChild(img); }
    else { var face = document.createElement('div'); face.className = 'project-card__thumb-inner project-card__thumb-inner--' + (i % 6 + 1); face.textContent = p.title || 'PROJECT'; thumb.appendChild(face); }
    var icon = document.createElement('span'); icon.className = 'project-card__link-icon'; var iconGlyph = document.createElement('i'); iconGlyph.className = 'fa-solid fa-arrow-up-right-from-square'; iconGlyph.setAttribute('aria-hidden', 'true'); icon.appendChild(iconGlyph); thumb.appendChild(icon);
    var body = document.createElement('div'); body.className = 'project-card__body';
    var tags = document.createElement('div'); tags.className = 'project-card__tags'; list(p.tags).forEach(function (tag) { var t = document.createElement('span'); t.className = 'tag'; t.textContent = tag; tags.appendChild(t); });
    var h = document.createElement('h3'); h.className = 'project-card__title'; h.textContent = safeCopy(p.title || 'Project');
    var d = document.createElement('p'); d.className = 'project-card__desc'; var demoProject = /^(restaurant|agency|blog|shop|event|calculator)$/.test(String(p.slug || '')); d.textContent = String(p.summary || descriptionOverview(p.description) || '') + (demoProject ? ' Portfolio demonstration: sample brand and content are illustrative.' : '');
    var actions = document.createElement('div'); actions.style.cssText = 'display:flex;gap:var(--space-3);margin-top:var(--space-4);flex-wrap:wrap';
    if (p.slug) { var details = document.createElement('a'); details.className = 'btn btn--ghost btn--sm'; details.href = '/projects/' + encodeURIComponent(p.slug); details.textContent = 'Project details'; actions.appendChild(details); }
    var live = document.createElement('a'); live.className = 'btn btn--primary btn--sm'; live.href = p.url ? safeUrl(p.url) : '#'; live.appendChild(document.createTextNode('View Live ')); var liveIcon = document.createElement('i'); liveIcon.className = 'fa-solid fa-arrow-up-right-from-square'; liveIcon.setAttribute('aria-hidden', 'true'); live.appendChild(liveIcon);
    if (!p.url || live.href === '#') live.hidden = true; else { live.target = '_blank'; live.rel = 'noopener'; }
    actions.appendChild(live);
    if (p.repo_url) { var repo = document.createElement('a'); repo.className = 'btn btn--ghost btn--sm'; repo.href = p.slug && /^(restaurant|agency|blog|shop|event|calculator)$/.test(String(p.slug)) ? 'https://github.com/anyaegbuemmanuel2021-dot/portfolio/tree/main/public/projects/' + encodeURIComponent(p.slug) : safeUrl(p.repo_url); repo.target = '_blank'; repo.rel = 'noopener'; repo.textContent = 'GitHub'; actions.appendChild(repo); }
    var facts = null, highlights = detailed ? projectHighlights(p.description) : {};
    if (highlights.problem || highlights.contribution) {
      facts = document.createElement('dl'); facts.className = 'project-card__facts';
      [['Problem', highlights.problem], ['Contribution', highlights.contribution]].forEach(function (pair) {
        if (!pair[1]) return;
        var row = document.createElement('div'), dt = document.createElement('dt'), dd = document.createElement('dd');
        dt.textContent = pair[0]; dd.textContent = pair[1]; row.append(dt, dd); facts.appendChild(row);
      });
    }
    if (facts) body.append(tags, h, d, facts, actions); else body.append(tags, h, d, actions);
    card.append(thumb, body); return card;
  }
  function renderServices(rows) {
    var root = $('.services-list'); if (!root || !Array.isArray(rows)) return;
    var visible = rows.filter(function (s) { return !/^(responsive web design|ui\/?ux design)$/i.test(String(s.title || '').trim()); });
    root.replaceChildren();
    visible.forEach(function (s, i) {
      var card = document.createElement('article'); card.className = 'services-offer';
      if (i === 0) card.classList.add('services-offer--featured');
      var index = document.createElement('span'); index.className = 'services-offer__index'; index.textContent = String(i + 1).padStart(2, '0');
      var icon = document.createElement('span'); icon.className = 'services-offer__icon';
      if (s.icon && /^fa-[a-z0-9-]+(?:\s+fa-[a-z0-9-]+)*$/i.test(s.icon)) { var glyph = document.createElement('i'); glyph.className = s.icon; glyph.setAttribute('aria-hidden', 'true'); icon.appendChild(glyph); }
      var type = document.createElement('p'); type.className = 'services-offer__type'; type.textContent = s.price_note || (i === 0 ? 'CORE SERVICE · WEB DEVELOPMENT' : 'DIGITAL SERVICE');
      var heading = document.createElement('h3'); heading.textContent = safeCopy(s.title);
      var description = document.createElement('p'); description.textContent = safeCopy(s.description || s.summary || '');
      card.append(index, icon, type, heading, description);
      var tags = list(s.tags);
      if (tags.length) { var features = document.createElement('ul'); tags.forEach(function (tag) { var li = document.createElement('li'); li.textContent = tag; features.appendChild(li); }); card.appendChild(features); }
      var link = document.createElement('a'); link.href = 'contact.html'; link.className = 'services-offer__link'; link.textContent = 'Discuss this service ';
      var arrow = document.createElement('i'); arrow.className = 'fa-solid fa-arrow-up-right-from-square'; arrow.setAttribute('aria-hidden', 'true'); link.appendChild(arrow); card.appendChild(link);
      root.appendChild(card);
    });
  }
  function renderHomeServices(rows) {
    var root = $('.services-grid--complete'); if (!root || !Array.isArray(rows)) return;
    var visible = rows.filter(function (s) { return !/^(responsive web design|ui\/?ux design)$/i.test(String(s.title || '').trim()); });
    root.replaceChildren();
    visible.forEach(function (s, i) {
      var card = document.createElement('article'); card.className = 'service-card'; card.setAttribute('data-reveal', 'fade-up');
      var iconWrap = document.createElement('div'); iconWrap.className = 'service-card__icon';
      if (s.icon && /^fa-[a-z0-9-]+(?:\s+fa-[a-z0-9-]+)*$/i.test(s.icon)) { var glyph = document.createElement('i'); glyph.className = s.icon; glyph.setAttribute('aria-hidden', 'true'); iconWrap.appendChild(glyph); }
      var heading = document.createElement('h3'); heading.className = 'service-card__title'; heading.textContent = safeCopy(s.title);
      var desc = document.createElement('p'); desc.className = 'service-card__desc'; desc.textContent = safeCopy(s.summary || s.description || '');
      var number = document.createElement('span'); number.className = 'service-card__number'; number.textContent = String(i + 1).padStart(2, '0');
      card.append(iconWrap, heading, desc, number); root.appendChild(card);
    });
  }
  function renderServiceOptions(rows) {
    var select = $('#service'); if (!select || !Array.isArray(rows)) return;
    var current = select.value;
    var placeholder = select.querySelector('option[value=""]');
    select.replaceChildren();
    if (placeholder) select.appendChild(placeholder); else { var empty = document.createElement('option'); empty.value = ''; empty.textContent = 'Select a service...'; select.appendChild(empty); }
    rows.filter(function (s) { return !/^(responsive web design|ui\/?ux design)$/i.test(String(s.title || '').trim()); }).forEach(function (s) {
      var option = document.createElement('option'); option.value = s.title; option.textContent = s.title; select.appendChild(option);
    });
    var other = document.createElement('option'); other.value = 'Other'; other.textContent = 'Other / Just saying hello'; select.appendChild(other);
    if (current && Array.prototype.some.call(select.options, function (o) { return o.value === current; })) select.value = current;
  }
  function renderSkills(rows) {
    var root = $('.skills-grid'); if (!root || !Array.isArray(rows)) return;
    var allowed = /^(html5?|css3?|javascript(?: fundamentals)?|responsive design|responsive layouts|flexbox|css grid|css animations|figma|canva|vs code|git|github|ai tools|ai video creation|prompt engineering)$/i;
    var groups = {};
    rows.filter(function (s) { return allowed.test(String(s.name || '').trim()); }).forEach(function (s) { var key = s.category || 'Skills'; (groups[key] ||= []).push(s); });
    if (!Object.keys(groups).length) { root.replaceChildren(); return; }
    root.replaceChildren();
    Object.keys(groups).forEach(function (key) {
      var group = document.createElement('div');
      var heading = document.createElement('p'); heading.className = 'skill-group__heading'; heading.textContent = key;
      var items = document.createElement('div'); items.className = 'skill-items';
      groups[key].forEach(function (s) { var item = document.createElement('span'); item.className = 'tag'; item.textContent = s.name; items.appendChild(item); });
      group.append(heading, items); root.appendChild(group);
    });
  }
  function renderExperience(rows) {
    var root = $('.timeline'); if (!root || !Array.isArray(rows)) return; rows = rows.filter(function (x) { return !/freelance|full[\s-]?stack|certification/i.test(String(x.role || '')); }); root.replaceChildren(); if (!rows.length) return; rows.forEach(function (x) { var item = document.createElement('div'); item.className = 'timeline-item'; var dot = document.createElement('div'); dot.className = 'timeline-item__dot'; dot.textContent = '•'; var body = document.createElement('div');
      var date = document.createElement('p'); date.className = 'timeline-item__date'; date.textContent = [x.start_date, x.end_date].filter(Boolean).join(' — ');
      var title = document.createElement('h3'); title.className = 'timeline-item__title'; title.textContent = x.role || '';
      var org = document.createElement('p'); org.className = 'timeline-item__org'; org.textContent = [x.organization, x.location].filter(Boolean).join(' · ');
      var desc = document.createElement('p'); desc.className = 'timeline-item__desc'; desc.textContent = x.description || ''; body.append(date, title, org, desc); item.append(dot, body); root.appendChild(item); });
  }
  function renderSocial(rows, settings) {
    if (!Array.isArray(rows) || !rows.length) return;
    var normalized = rows.map(function (s) {
      var platform = String(s.platform || '').trim().toLowerCase();
      return { platform: platform, label: String(s.platform || 'Social link').trim(), url: safeUrl(s.url), icon: s.icon || 'fas fa-link' };
    }).filter(function (s) { return s.url !== '#'; });
    function platformFor(value) {
      value = String(value || '').toLowerCase();
      if (/instagram/.test(value)) return 'instagram';
      if (/linkedin/.test(value)) return 'linkedin';
      if (/github/.test(value)) return 'github';
      if (/tiktok/.test(value)) return 'tiktok';
      if (/facebook/.test(value)) return 'facebook';
      if (/twitter|x\.com/.test(value)) return 'x';
      if (/youtube/.test(value)) return 'youtube';
      if (/whatsapp|wa\.me/.test(value)) return 'whatsapp';
      return '';
    }
    function displayHandle(url, platform) {
      try {
        var u = new URL(url);
        var value = (u.pathname.replace(/^\/+|\/+$/g, '') || u.hostname).replace(/^@/, '');
        if (platform === 'instagram' || platform === 'tiktok' || platform === 'x') value = '@' + value.replace(/^@/, '');
        return value;
      } catch (_) { return url; }
    }
    normalized.forEach(function (s) {
      var key = platformFor(s.platform) || platformFor(s.url);
      if (!key) return;
      // Keep every existing matching link in sync, including contact-page profile cards.
      $$('a[href]').forEach(function (a) {
        var current = platformFor((a.getAttribute('aria-label') || '') + ' ' + a.href);
        if (current === key) a.href = s.url;
      });
      $$('.contact-method').forEach(function (card) {
        var label = $('.contact-method__label', card);
        if (label && platformFor(label.textContent) === key) {
          var link = $('a', card);
          if (link) link.href = s.url;
          var value = $('.contact-method__value', card);
          if (value) value.textContent = displayHandle(s.url, key);
        }
      });
    });
    $$('.footer__socials').forEach(function (root) {
      var contact = $$('a[href^="mailto:"], a[href*="wa.me/"]', root).map(function (a) { return a.cloneNode(true); });
      root.replaceChildren();
      normalized.forEach(function (s) {
        var a = document.createElement('a'); a.className = 'footer__social'; a.href = s.url;
        a.target = '_blank'; a.rel = 'noopener'; a.setAttribute('aria-label', s.label);
        var i = document.createElement('i'); i.className = s.icon; i.setAttribute('aria-hidden', 'true');
        a.appendChild(i); root.appendChild(a);
      });
      contact.forEach(function (a) {
        if (a.href.indexOf('mailto:') === 0 && settings && settings.contact_email) a.href = 'mailto:' + settings.contact_email;
        if (a.href.indexOf('https://wa.me/') === 0 && settings && settings.whatsapp_number) a.href = 'https://wa.me/' + String(settings.whatsapp_number).replace(/\D/g, '');
        root.appendChild(a);
      });
    });
  }
  function renderNavigation(rows) {
    var header = rows.filter(function (x) { return x.location === 'header'; }); var footer = rows.filter(function (x) { return x.location === 'footer'; });
    if (header.length) { ['.nav__links', '.nav__mobile'].forEach(function (sel) { var root = $(sel); if (!root) return; var extras = $$('.theme-toggle, .nav__cv, .nav__hamburger', root); var keep = extras.map(function (e) { return e.closest('li') || e; }); $$('.nav__link, .nav__mobile-link', root).forEach(function (e) { e.closest('li') ? e.closest('li').remove() : e.remove(); }); header.forEach(function (n) { var a = document.createElement('a'); a.href = safeUrl(n.url); a.textContent = n.label; a.className = sel === '.nav__links' ? 'nav__link' : 'nav__mobile-link'; if (location.pathname.split('/').pop() === n.url.split('/').pop()) a.classList.add('active'); if (sel === '.nav__links') { var li = document.createElement('li'); li.appendChild(a); var before = root.querySelector('.theme-toggle')?.closest('li'); root.insertBefore(li, before || null); } else { var cv = root.querySelector('a.btn--cv'); root.insertBefore(a, cv || null); } }); }); }
    if (footer.length) $$('.footer__links').forEach(function (root) { root.replaceChildren(); footer.forEach(function (n) { var a = document.createElement('a'); a.className = 'footer__nav-link'; a.href = safeUrl(n.url); a.textContent = n.label; root.appendChild(a); }); });
  }
  function parseArray(value) { try { var parsed = JSON.parse(value || '[]'); return Array.isArray(parsed) ? parsed : []; } catch (_) { return []; } }
  function renderCards(root, rows, kind) {
    if (!root || !rows.length) return;
    root.replaceChildren(); rows.forEach(function (item, i) {
      var card = document.createElement('article'); card.className = 'service-card'; card.setAttribute('data-reveal', 'fade-up');
      if (item.popular) { card.style.borderColor = 'var(--color-gold)'; var badge = document.createElement('span'); badge.textContent = 'Most Popular'; badge.style.cssText = 'display:inline-block;margin-bottom:var(--space-3);color:var(--color-gold);font-size:var(--text-xs);font-weight:700'; card.appendChild(badge); }
      var icon = document.createElement('div'); icon.className = 'service-card__icon'; if (item.icon && /^fa-[a-z0-9-]+(?:\s+fa-[a-z0-9-]+)*$/i.test(item.icon)) { var cardIcon = document.createElement('i'); cardIcon.className = item.icon; cardIcon.setAttribute('aria-hidden', 'true'); icon.appendChild(cardIcon); } else { var fallbackIcon = document.createElement('i'); fallbackIcon.className = kind === 'pricing' ? 'fa-solid fa-tag' : 'fa-solid fa-circle'; fallbackIcon.setAttribute('aria-hidden', 'true'); icon.appendChild(fallbackIcon); }
      var title = document.createElement('h3'); title.className = 'service-card__title'; title.textContent = item.title || (kind === 'pricing' ? 'Package' : 'Step ' + (i + 1));
      card.append(icon, title);
      if (kind === 'pricing' && item.price) { var price = document.createElement('p'); price.textContent = item.price; price.style.cssText = 'font-size:var(--text-2xl);font-weight:700;color:var(--color-gold);margin:var(--space-4) 0'; card.appendChild(price); }
      var desc = document.createElement('p'); desc.className = 'service-card__desc'; desc.textContent = item.description || ''; card.appendChild(desc);
      if (kind === 'pricing' && Array.isArray(item.features) && item.features.length) { var ul = document.createElement('ul'); ul.style.cssText = 'margin-top:var(--space-4);color:var(--color-text-secondary);font-size:var(--text-sm);display:flex;flex-direction:column;gap:var(--space-2)'; item.features.forEach(function (f) { var li = document.createElement('li'); var check = document.createElement('i'); check.className = 'fa-solid fa-check'; check.setAttribute('aria-hidden', 'true'); check.style.marginRight = '.5rem'; li.append(check, document.createTextNode(String(f))); ul.appendChild(li); }); card.appendChild(ul); }
      var number = document.createElement('span'); number.className = 'service-card__number'; number.textContent = String(i + 1).padStart(2, '0'); card.appendChild(number); root.appendChild(card);
    });
  }
  function renderTestimonials(rows) {
    /* Keep testimonials hidden until every quote and attribution has been verified and approved. */
    return;
    root.replaceChildren(); rows.forEach(function (item) { var card = document.createElement('article'); card.className = 'service-card'; var quote = document.createElement('p'); quote.className = 'service-card__desc'; quote.textContent = '“' + (item.quote || '') + '”'; var name = document.createElement('h3'); name.className = 'service-card__title'; name.textContent = item.author_name || 'Client'; var role = document.createElement('p'); role.className = 'muted'; role.textContent = item.author_role || ''; var rating = document.createElement('p'); rating.textContent = '★'.repeat(Math.max(0, Math.min(5, Number(item.rating) || 0))); rating.setAttribute('aria-label', (Number(item.rating) || 0) + ' out of 5 stars'); card.append(quote, name, role, rating); root.appendChild(card); }); section.hidden = false;
  }
  function normalizeHttpUrl(value) {
    var raw = String(value || '').trim();
    if (!raw) return '';
    if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(raw)) raw = 'https://' + raw;
    try {
      var parsed = new URL(raw, location.href);
      return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.href : '';
    } catch (_) { return ''; }
  }
  function applySettings(settings) {
    settings = settings || {};
    Object.keys(settings).forEach(function (key) {
      var selector = '[data-cms-setting="' + key.replace(/[^a-z0-9_-]/gi, '') + '"]';
      $$(selector).forEach(function (el) {
        if (settings[key] == null || settings[key] === '') return;
        if (key === 'project_count' && !/^\\d{1,4}$/.test(String(settings[key]))) return;
        text(el, key === 'project_count' ? String(Number(settings[key])) + '+' : safeCopy(settings[key]));
        if (el.tagName === 'A') {
          if (key === 'contact_email') el.href = 'mailto:' + String(settings[key]).trim();
          else if (key === 'contact_phone') el.href = 'tel:' + String(settings[key]).replace(/[^+\d]/g, '');
          else if (key === 'portfolio_url') {
            var target = normalizeHttpUrl(settings[key]);
            if (target) { el.href = target; el.target = '_blank'; el.rel = 'noopener'; }
          }
        }
      });
    });
    if (settings.contact_email) {
      var email = String(settings.contact_email).trim();
      $$('a[href^="mailto:"]').forEach(function (a) { a.href = 'mailto:' + email; });
    }
    if (settings.contact_phone) {
      var phone = String(settings.contact_phone).trim();
      $$('a[href^="tel:"]').forEach(function (a) { a.href = 'tel:' + phone.replace(/[^+\d]/g, ''); });
    }
    if (settings.whatsapp_number) {
      var number = String(settings.whatsapp_number).replace(/\D/g, '');
      $$('a[href*="wa.me/"]').forEach(function (a) {
        var oldUrl;
        try { oldUrl = new URL(a.href); } catch (_) { oldUrl = new URL('https://wa.me/' + number); }
        a.href = 'https://wa.me/' + number + oldUrl.search;
      });
    }
    if (settings.portfolio_url) {
      var portfolioHref = normalizeHttpUrl(settings.portfolio_url);
      if (portfolioHref) {
        var portfolioParsed = new URL(portfolioHref);
        var portfolioLabel = portfolioParsed.hostname.replace(/^www\./i, '') + (portfolioParsed.pathname !== '/' ? portfolioParsed.pathname.replace(/\/$/, '') : '');
        $$('a[data-cms-portfolio-link], a[data-cms-setting="portfolio_url"], a[href*="anyaegbuemmanuel.dev"]').forEach(function (a) {
          a.href = portfolioHref; a.target = '_blank'; a.rel = 'noopener';
        });
        $$('[data-cms-portfolio-label]').forEach(function (el) { text(el, portfolioLabel); });
      }
    }
    if (settings.site_title) {
      var pageTitle = document.title || '';
      if (!pageTitle || pageTitle.indexOf('Anyaegbu Emmanuel') >= 0) document.title = safeCopy(settings.site_title);
    }
    if (settings.seo_default_description) {
      $$('meta[name="description"]').forEach(function (meta) { meta.setAttribute('content', safeCopy(settings.seo_default_description)); });
    }
    if (settings.canonical_base) {
      var canonicalBase = normalizeHttpUrl(settings.canonical_base);
      if (canonicalBase) {
        var canonical = $('link[rel="canonical"]');
        if (!canonical) { canonical = document.createElement('link'); canonical.rel = 'canonical'; document.head.appendChild(canonical); }
        canonical.href = canonicalBase.replace(/\/$/, '') + location.pathname;
        $$('meta[property="og:url"]').forEach(function (meta) { meta.setAttribute('content', canonical.href); });
      }
    }
    if (settings.footer_tagline) $$('.footer__tagline').forEach(function (el) { text(el, safeCopy(settings.footer_tagline)); });
    if (settings.footer_text) $$('.footer__copy, .footer__copyright, .footer__bottom p').forEach(function (el) { text(el, settings.footer_text); });
    if (settings.pricing_json) renderCards($('[data-cms-pricing]'), parseArray(settings.pricing_json), 'pricing');
    if (settings.process_json) renderCards($('[data-cms-process]'), parseArray(settings.process_json), 'process');
  }

  function apply(data) {
    var bio = data.biography || {}; if (bio.headline) { var role = $('[data-typing]'); if (role) role.textContent = safeCopy(bio.headline); var sub = $('.page-hero__sub'); if (sub && location.pathname.endsWith('/about.html')) sub.textContent = safeCopy(bio.headline); }
    if (bio.body) { text($('.hero__desc'), safeCopy(bio.body)); text($('.about-preview__text'), safeCopy(bio.body)); var story = $('.about-content'); if (story) { var first = $('p', story); if (first) first.textContent = safeCopy(bio.body); } }
    if (bio.photo_url) { var photo = safeUrl(bio.photo_url); if (photo !== '#') { var wrap = $('.profile-photo'); if (wrap) { wrap.style.backgroundImage = 'url("' + photo.replace(/"/g, '') + '")'; wrap.style.backgroundSize = 'cover'; wrap.style.backgroundPosition = 'center'; } document.querySelectorAll('[data-profile-photo], .profile-photo img, .about-preview__photo img, .about-avatar img').forEach(function (img) { img.src = photo; img.removeAttribute('srcset'); img.hidden = false; }); } }
    if (bio.cv_url) { var cv = '#'; try { var parsedCv = new URL(String(bio.cv_url), location.origin + '/'); if (/^(https?:)$/.test(parsedCv.protocol)) cv = parsedCv.href; } catch (_) {} if (cv !== '#') $$('a[href$="resume.html"], a[data-cms-cv]').forEach(function (link) { link.href = cv; link.removeAttribute('download'); }); }
    var projects = data.projects || []; var featured = projects.filter(function (p) { return p.is_featured; }); if (!featured.length) featured = projects.slice(0, 3);
    var homeGrid = $('.featured-projects__grid'); if (homeGrid) { homeGrid.replaceChildren(); featured.slice(0, 4).forEach(function (p, i) { homeGrid.appendChild(makeProject(p, i, true)); }); }
    var projectGrid = $('.projects-full-grid'); if (projectGrid) { projectGrid.replaceChildren(); projects.forEach(function (p, i) { projectGrid.appendChild(makeProject(p, i)); }); }
    document.dispatchEvent(new CustomEvent('projects:updated'));
    renderServices(data.services || []); renderHomeServices(data.services || []); renderServiceOptions(data.services || []); renderSkills(data.skills || []); renderExperience(data.experience || []); renderSocial(data.social_links || [], data.settings || {}); renderNavigation(data.navigation || []);
    (data.homepage_sections || []).forEach(function (section) { var root = $('[data-cms-section="' + String(section.key).replace(/[^a-z0-9_-]/gi, '') + '"]'); if (!root) return; var heading = $('[data-cms-title]', root); var body = $('[data-cms-body]', root); text(heading, safeCopy(section.title)); text(body, safeCopy(section.body)); });
    var settings = data.settings || {}; if (settings.site_title) document.title = safeCopy(settings.site_title); applySettings(settings); renderTestimonials(data.testimonials || []);
    // Page-specific blocks are database-managed and only replace explicitly marked sections.
    var pagePath = location.pathname.replace(/\/+$/, '');
    var pageKey = (document.body && document.body.getAttribute('data-page')) || pagePath.split('/').pop().replace(/\.html$/i, '') || 'home';
    if (pageKey === 'index') pageKey = 'home';
    (data.page_content || []).filter(function (block) { return block.page_key === pageKey; }).forEach(function (block) {
      var key = String(block.section_key || '').replace(/[^a-z0-9_-]/gi, '');
      if (!key) return;
      var root = $('[data-cms-page-section="' + key + '"]');
      if (!root) return;
      var heading = root.matches('[data-cms-title]') ? root : $('[data-cms-title]', root);
      text(heading, block.title);
      var body = root.matches('[data-cms-body]') ? root : $('[data-cms-body]', root);
      if (body && block.body != null) { if (block.body_html) body.innerHTML = block.body_html; else { body.textContent = String(block.body); body.style.whiteSpace = 'pre-line'; } }
      var extra = {};
      try { extra = block.data ? JSON.parse(block.data) : {}; } catch (_) { extra = {}; }
      if (!extra || typeof extra !== 'object' || Array.isArray(extra)) extra = {};
      var button = $('[data-cms-button]', root);
      var buttonText = block.button_text || extra.button_text;
      var buttonUrl = block.button_url || extra.button_url;
      if (button && buttonText) {
        button.textContent = String(buttonText);
        var buttonLink = button.closest('a');
        if (buttonUrl && buttonLink) { var buttonHref = safeUrl(buttonUrl); if (buttonHref !== '#') buttonLink.href = buttonHref; }
      }
      var secondaryButton = $('[data-cms-secondary-button]', root);
      var secondaryText = block.secondary_button_text || extra.secondary_button_text;
      var secondaryUrl = block.secondary_button_url || extra.secondary_button_url;
      if (secondaryButton && secondaryText) {
        secondaryButton.textContent = String(secondaryText);
        var secondaryLink = secondaryButton.closest('a');
        if (secondaryUrl && secondaryLink) { var secondaryHref = safeUrl(secondaryUrl); if (secondaryHref !== '#') secondaryLink.href = secondaryHref; }
      }
      var image = $('[data-cms-image]', root);
      var imageUrl = block.image_url || extra.image_url;
      var imageAlt = block.image_alt || extra.image_alt;
      if (image && imageUrl) { var src = safeUrl(imageUrl); if (src !== '#') { image.src = src; if (imageAlt) image.alt = String(imageAlt); } }
      if (block.seo_title) {
        document.title = String(block.seo_title);
        $$('meta[property="og:title"], meta[name="twitter:title"]').forEach(function (meta) { meta.setAttribute('content', String(block.seo_title)); });
      }
      if (block.seo_description) {
        $$('meta[name="description"], meta[property="og:description"], meta[name="twitter:description"]').forEach(function (meta) { meta.setAttribute('content', String(block.seo_description)); });
      }
      if (block.canonical_url) {
        var canonicalUrl = normalizeHttpUrl(block.canonical_url);
        if (canonicalUrl) {
          var canonicalLink = $('link[rel="canonical"]');
          if (!canonicalLink) { canonicalLink = document.createElement('link'); canonicalLink.rel = 'canonical'; document.head.appendChild(canonicalLink); }
          canonicalLink.href = canonicalUrl;
          $$('meta[property="og:url"]').forEach(function (meta) { meta.setAttribute('content', canonicalUrl); });
        }
      }
    });

    // Biography is the canonical source for the homepage About Me and the About page story.
    // Apply it after homepage_sections and page_content so older section records cannot overwrite it.
    if (bio.body) {
      var biographyText = safeCopy(bio.body);
      text($('.hero__desc'), biographyText);
      text($('.about-preview__text'), biographyText);
      var biographyStory = $('.about-content');
      if (biographyStory) {
        var biographyParagraph = $('p', biographyStory);
        if (biographyParagraph) biographyParagraph.textContent = biographyText;
      }
    }

  }
  async function init() {
    // Render Free may briefly restart or wake while a visitor is opening the site.
    // Retry transient API failures instead of silently leaving the static fallback forever.
    var endpoint = base + '/api/content';
    var lastError;
    for (var attempt = 0; attempt < 3; attempt++) {
      try {
        var response = await fetch(endpoint, {
          headers: { Accept: 'application/json' },
          cache: 'no-store',
          credentials: 'same-origin'
        });
        if (!response.ok) throw new Error('Portfolio content request failed (' + response.status + ')');
        var payload = await response.json();
        if (!payload || !payload.data) throw new Error('Portfolio content response was incomplete');
        apply(payload.data);
        return;
      } catch (error) {
        lastError = error;
        if (attempt < 2) await new Promise(function (resolve) { setTimeout(resolve, 700 * (attempt + 1)); });
      }
    }
    console.error('Portfolio content could not be refreshed. The visible page may contain outdated content.', lastError);
    var notice = document.createElement('div');
    notice.setAttribute('role', 'alert');
    notice.className = 'cms-load-error';
    notice.textContent = 'Live website content could not be loaded. Some information on this page may be out of date. Please refresh shortly.';
    var main = $('main') || $('[role="main"]') || document.body;
    if (main && main.parentNode) main.parentNode.insertBefore(notice, main);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
