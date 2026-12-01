import test from 'node:test';
import assert from 'node:assert/strict';
import { socialService } from '../server/services/social.js';

function publishingDb() {
  const posts = new Map();
  const article = { id:'article-1', title:'A new article', slug:'a-new-article', excerpt:'A useful article excerpt', content_html:'<p>A useful article excerpt</p>', featured_image_url:'https://cdn.example.com/article.jpg', canonical_url:null, status:'published' };
  return { posts, async query(sql, params=[]) {
    if (sql.startsWith('SELECT id,title,slug,excerpt,content_html,COALESCE(featured_image_url')) return { rows:[article] };
    if (sql.startsWith('SELECT t.name FROM article_tags')) return { rows:[] };
    if (sql.startsWith('INSERT INTO social_posts')) { const [,articleId,platform,caption,linkUrl,mediaUrl,mediaKind]=params; if(posts.has(platform)) return {rowCount:0,rows:[]}; posts.set(platform,{id:platform+'-post',article_id:articleId,platform,caption,link_url:linkUrl,media_url:mediaUrl,media_kind:mediaKind,status:'draft'}); return {rowCount:1,rows:[]}; }
    if (sql.startsWith('INSERT INTO social_post_events')) return {rowCount:1,rows:[]};
    if (sql.startsWith('SELECT s.id,s.caption,s.status,s.scheduled_at,s.link_url,s.media_url,a.featured_image_url')) { const post=posts.get(params[1]); return {rows:post?[{...post,featured_image_url:article.featured_image_url}]:[]}; }
    if (sql.startsWith("UPDATE social_posts SET status='publishing'")) { const post=[...posts.values()].find(item=>item.id===params[1]); if(!post||!['draft','failed'].includes(post.status)) return {rowCount:0,rows:[]}; post.status='publishing'; return {rowCount:1,rows:[{id:post.id}]}; }
    if (sql.startsWith("UPDATE social_posts SET status='published'")) { const post=[...posts.values()].find(item=>item.id===params[3]); if(post){post.status='published';post.published_url=params[1];} return {rowCount:post?1:0,rows:[]}; }
    if (sql.startsWith("UPDATE social_posts SET status='draft'")) { const post=[...posts.values()].find(item=>item.id===params[2]); if(post){post.status='draft';post.last_error=params[0];} return {rowCount:post?1:0,rows:[]}; }
    if (sql.startsWith("UPDATE social_posts SET status='failed'")) { const post=[...posts.values()].find(item=>item.id===params[2]); if(post){post.status='failed';post.last_error=params[0];} return {rowCount:post?1:0,rows:[]}; }
    throw new Error('Unexpected SQL: '+sql);
  }};
}

test('new published articles auto-post to connected enabled Facebook, Instagram and X accounts, but not TikTok', async () => {
  const db=publishingDb(), sent=[];
  const oauth={status:async()=>({connected:true,auto_post_enabled:true}),publish:async(platform,payload)=>{sent.push({platform,payload});return{id:platform+'-receipt',url:'https://social.example/'+platform};}};
  const linkedin={status:async()=>({connected:false,auto_post_enabled:false})};
  const social=socialService(db,{linkedin,oauth});
  const result=await social.publishArticle('article-1');
  assert.deepEqual(sent.map(item=>item.platform),['facebook','instagram','x']);
  for(const p of ['facebook','instagram','x']) assert.equal(db.posts.get(p).status,'published');
  const xCaption = db.posts.get('x').caption;
  assert.ok(xCaption.includes('/articles/a-new-article'), 'X caption must retain the full article link');
  const xWeightedLength = xCaption.replace(/https?:\/\/[^\s<>()]+/gi, 'x'.repeat(23)).split('').reduce((total, char) => total + (char.codePointAt(0) > 0x7f ? 2 : 1), 0);
  assert.ok(xWeightedLength <= 280, 'X article caption must fit within the 280 weighted-character limit');
  assert.equal(result.tiktok.skipped,true);
  assert.equal(sent.some(item=>item.platform==='tiktok'),false);
  assert.equal(db.posts.get('tiktok').media_url, 'https://cdn.example.com/article.jpg');
  assert.equal(db.posts.get('tiktok').media_kind, 'photo');
});


test('TikTok article photo captions include the article title and excerpt without external links or promotional calls to action', async () => {
  const db = publishingDb();
  const social = socialService(db);
  await social.enqueueArticle('article-1');
  const post = db.posts.get('tiktok');
  assert.equal(post.caption, 'A new article\n\nA useful article excerpt');
  assert.equal(post.caption.includes('http'), false);
  assert.doesNotMatch(post.caption, /read the full article/i);
});


test('X publisher trims an overlong stored caption while preserving the full article URL', async () => {
  const db = publishingDb();
  const sent = [];
  const oauth = {
    status: async () => ({ connected: true, auto_post_enabled: true }),
    publish: async (platform, payload) => {
      sent.push({ platform, ...payload });
      return { id: 'x-receipt', url: 'https://x.com/i/web/status/123' };
    },
  };
  const social = socialService(db, { oauth, linkedin: { status: async () => ({ connected: false }) } });
  await social.enqueueArticle('article-1');
  const post = db.posts.get('x');
  post.caption = 'A long headline and excerpt '.repeat(40) + ' Read the full article: ' + post.link_url;
  await social.publishArticle('article-1');
  const x = sent.find(item => item.platform === 'x');
  assert.ok(x);
  assert.ok(x.caption.includes(post.link_url), 'full article URL must survive truncation');
  const weightedLength = x.caption.replace(/https?:\/\/[^\\s<>()]+/gi, 'x'.repeat(23)).split('').reduce((total, char) => total + (char.codePointAt(0) > 0x7f ? 2 : 1), 0);\n  assert.ok(weightedLength <= 280, 'X caption must fit the provider weighted-character cap');
  assert.ok(x.caption.startsWith('A long headline'));
});

test('X auto-publish stores actionable provider diagnostics when X rejects a post', async () => {
  const db = publishingDb();
  const providerError = Object.assign(new Error('X rejected the request'), {
    providerHttpStatus: 403,
    providerCode: 'client-not-enrolled',
  });
  const oauth = {
    status: async () => ({ connected: true, auto_post_enabled: true }),
    publish: async platform => {
      if (platform === 'x') throw providerError;
      return { id: platform + '-receipt', url: 'https://social.example/' + platform };
    },
  };
  const social = socialService(db, { oauth, linkedin: { status: async () => ({ connected: false }) } });
  const result = await social.publishArticle('article-1');
  assert.equal(result.x.status, 'draft');
  assert.match(result.x.error, /HTTP 403/);
  assert.match(result.x.error, /client-not-enrolled/);
  assert.equal(db.posts.get('x').status, 'draft');
  assert.match(db.posts.get('x').last_error, /client-not-enrolled/);
});
