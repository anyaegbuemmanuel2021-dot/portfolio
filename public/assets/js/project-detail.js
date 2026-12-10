/* Safe client-side renderer used only when the server has no project record to render. */
(function () {
  'use strict';
  var root = document.getElementById('projectDetail');
  if (!root) return;
  function el(tag, cls, value) { var n=document.createElement(tag); if(cls)n.className=cls; if(value!==undefined)n.textContent=value; return n; }
  function external(value) { try { var u=new URL(String(value||'')); return /^https?:$/.test(u.protocol)?u.href:null; } catch (_) { return null; } }
  function link(parent, value, label, secondary) { var href=external(value); if(!href)return; var a=el('a',secondary?'btn btn--outline':'btn',label); a.href=href; a.target='_blank'; a.rel='noopener noreferrer'; parent.appendChild(a); }
  function splitDescription(source) {
    var sections = [], overview = [], current = null;
    var headings = [
      { title: 'The problem', match: /^(?:the\s+)?(?:problem(?:\s+it\s+solves)?|challenge)$/i },
      { title: 'My contribution', match: /^(?:my\s+)?(?:contribution|role)$/i },
      { title: 'Results', match: /^(?:results?|outcomes?|impact)$/i }
    ];
    String(source || '').replace(/\r\n?/g, '\n').split('\n').forEach(function (line) {
      var heading = line.match(/^#{1,3}\s+(.+?)\s*#*\s*$/);
      var known = heading && headings.find(function (item) { return item.match.test(heading[1].trim()); });
      if (known) { current = { title: known.title, body: [] }; sections.push(current); return; }
      (current ? current.body : overview).push(line);
    });
    return { overview: overview.join('\n').trim(), sections: sections.map(function (item) { return { title: item.title, body: item.body.join('\n').trim() }; }).filter(function (item) { return item.body; }) };
  }
  function appendParagraphs(parent, source) {
    String(source || '').split(/\n{2,}/).forEach(function (part) {
      var value = part.trim(); if (value) parent.appendChild(el('p', '', value.replace(/^#{1,3}\s+/, '')));
    });
  }
  function render(p) {
    var title=String(p.title||'Project'), description=String(p.description||p.summary||'');
    document.title=title+' — Anyaegbu Emmanuel'; root.replaceChildren();
    var back=el('a','project-detail__back','← Back to projects'); back.href='/projects'; root.appendChild(back);
    root.appendChild(el('p','project-detail__eyebrow',p.category||'Project case study'));
    root.appendChild(el('h1','',title));
    if(p.summary)root.appendChild(el('p','project-detail__lead',String(p.summary)));
    var actions=el('div','project-detail__actions'); link(actions,p.url,'View live project',false); link(actions,p.repo_url,'View source code',true); if(actions.childNodes.length)root.appendChild(actions);
    var cover=external(p.cover_url||p.image_url); if(cover){var fig=el('figure','project-detail__cover'),img=el('img');img.src=cover;img.alt=title+' preview';img.loading='eager';img.decoding='async';fig.appendChild(img);root.appendChild(fig);}
    var grid=el('div','project-detail__grid'), main=el('div','project-detail__main');
    var detail = splitDescription(description);
    if(detail.overview){var overview=el('section');overview.appendChild(el('h2','','Overview'));appendParagraphs(overview,detail.overview);main.appendChild(overview);}
    detail.sections.forEach(function(item){var section=el('section');section.appendChild(el('h2','',item.title));appendParagraphs(section,item.body);main.appendChild(section);});
    if(main.childNodes.length)grid.appendChild(main);
    var tags=Array.isArray(p.tags)?p.tags:String(p.tags||'').split(/[,|]/).map(function(t){return t.trim();}).filter(Boolean);
    if(tags.length){var aside=el('aside','project-detail__aside'),list=el('ul','project-detail__tags');aside.appendChild(el('h2','','Technology & tools'));tags.forEach(function(t){list.appendChild(el('li','',String(t)));});aside.appendChild(list);grid.appendChild(aside);}
    if(grid.childNodes.length)root.appendChild(grid);
    var cta=el('section','project-detail__cta'),copy=el('div');copy.appendChild(el('h2','','Have a project in mind?'));copy.appendChild(el('p','','Let’s discuss the problem, scope and the right way to build it.'));cta.appendChild(copy);var contact=el('a','btn','Discuss a project');contact.href='/contact';cta.appendChild(contact);root.appendChild(cta);
  }
  function fail(){root.replaceChildren();root.appendChild(el('a','project-detail__back','← Back to projects')).href='/projects';root.appendChild(el('h1','','Project not found'));root.appendChild(el('p','project-detail__lead','This project is not currently available. Browse the published projects for the latest work.'));var a=el('a','btn','Browse all projects');a.href='/projects';root.appendChild(a);document.title='Project not found — Anyaegbu Emmanuel';}
  var match=location.pathname.match(/^\/projects\/([^/]+)\/?$/); if(!match)return fail();
  var slug;try{slug=decodeURIComponent(match[1]);}catch(_){return fail();}if(!slug||slug.length>180)return fail();
  var req=window.PortfolioAPI&&window.PortfolioAPI.get?window.PortfolioAPI.get('/api/projects/'+encodeURIComponent(slug)):fetch('/api/projects/'+encodeURIComponent(slug),{headers:{Accept:'application/json'}}).then(function(r){return r.json().then(function(j){if(!r.ok||j.ok===false)throw Error('Not found');return j;});});
  Promise.resolve(req).then(function(j){var p=j&&Object.prototype.hasOwnProperty.call(j,'data')?j.data:j;if(!p||typeof p!=='object')throw Error('Not found');render(p);}).catch(fail);
  var year=document.getElementById('currentYear');if(year)year.textContent=String(new Date().getFullYear());
}());
