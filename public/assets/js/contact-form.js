// Database-first contact workflow. External channels are enabled only after the API confirms storage.
const form = document.getElementById('contactForm');
const submitBtn = document.getElementById('submitBtn');
const waBtn = document.getElementById('waBtn');
const emailBtn = document.getElementById('emailBtn');
let savedContact = null;
let turnstileToken = '';
let turnstileWidget = null;

function getFormData() {
  return {
    name: form.querySelector('[name="name"]')?.value.trim() || '',
    email: form.querySelector('[name="email"]')?.value.trim() || '',
    phone: form.querySelector('[name="phone"]')?.value.trim() || '',
    service: form.querySelector('[name="service"]')?.value || '',
    budget: form.querySelector('[name="budget"]')?.value || '',
    message: form.querySelector('[name="message"]')?.value.trim() || ''
  };
}
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_RE = /^[+\d][\d\s().-]{5,29}$/; // mirrors the server-side rule in /api/contacts
const fieldErrors = {};
['name', 'email', 'phone', 'message'].forEach(function (key) {
  const input = form.querySelector('[name="' + key + '"]');
  if (!input) return;
  const p = document.createElement('p');
  p.className = 'form-error'; p.id = key + '-error'; p.hidden = true;
  input.insertAdjacentElement('afterend', p);
  fieldErrors[key] = { input: input, el: p };
});
function setFieldError(key, message) {
  const f = fieldErrors[key]; if (!f) return;
  f.el.textContent = message || ''; f.el.hidden = !message;
  if (message) { f.input.setAttribute('aria-invalid', 'true'); f.input.setAttribute('aria-describedby', f.el.id); }
  else { f.input.removeAttribute('aria-invalid'); f.input.removeAttribute('aria-describedby'); }
}
function validateForm(d) {
  const errors = {};
  if (!d.name) errors.name = 'Please enter your full name.';
  if (d.email && !EMAIL_RE.test(d.email)) errors.email = 'Please enter a valid email address, for example name@example.com.';
  if (d.phone && !PHONE_RE.test(d.phone)) errors.phone = 'Use digits, spaces and + only, for example +234 800 000 0000.';
  if (!d.email && !d.phone) errors.email = 'Add an email or a phone/WhatsApp number so I can reply.';
  if (!d.message) errors.message = 'Please enter a message.';
  else if (d.message.length < 10) errors.message = 'Please add a little more detail (at least 10 characters).';
  Object.keys(fieldErrors).forEach(function (k) { setFieldError(k, errors[k]); });
  const keys = Object.keys(errors);
  if (!keys.length) return true;
  showMsg('Please fix ' + (keys.length === 1 ? 'the highlighted field' : 'the ' + keys.length + ' highlighted fields') + ' and try again.', 'error');
  const firstInvalid = ['name', 'email', 'phone', 'message'].find(function (k) { return errors[k]; });
  if (firstInvalid) fieldErrors[firstInvalid].input.focus();
  return false;
}
function showMsg(message, type) {
  let msg = form.querySelector('.form-msg');
  if (!msg) { msg = document.createElement('p'); msg.className = 'form-msg'; form.appendChild(msg); }
  msg.textContent = message;
  msg.className = 'form-msg form-msg--' + (type === 'success' ? 'success' : 'error');
  msg.setAttribute('role', type === 'success' ? 'status' : 'alert');
}
function navigateOutboundLink(value, newTab) {
  try {
    const url = new URL(String(value || ''), window.location.origin);
    const validToken = /^\/api\/links\/[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(url.pathname);
    if (url.origin !== window.location.origin || !validToken || url.search || url.hash) return false;
    if (newTab) window.open(url.href, '_blank', 'noopener,noreferrer');
    else window.location.assign(url.href);
    return true;
  } catch (_) {
    return false;
  }
}
function invalidateSavedSubmission() {
  if (!savedContact) return;
  savedContact = null; waBtn.disabled = true; emailBtn.disabled = true;
  showMsg('Your details changed. Submit the updated message to save it before continuing to WhatsApp or email.', 'error');
}
form.addEventListener('input', function (e) { const k = e.target && e.target.name; if (fieldErrors[k]) setFieldError(k, ''); });
form.addEventListener('input', invalidateSavedSubmission);
form.addEventListener('change', invalidateSavedSubmission);

// Optional Cloudflare Turnstile.
fetch('/api/security/config', { headers: { Accept: 'application/json' } }).then(r => r.json()).then(cfg => {
  const t = cfg && cfg.data && cfg.data.turnstile;
  if (!t || !t.enabled || !t.siteKey) return;
  const script = document.createElement('script');
  script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
  script.async = true; script.defer = true;
  script.onload = () => {
    const host = document.getElementById('turnstile-container');
    if (host && window.turnstile) turnstileWidget = window.turnstile.render(host, {
      sitekey: t.siteKey, action: 'contact', theme: 'auto',
      callback: token => { turnstileToken = token; },
      'expired-callback': () => { turnstileToken = ''; },
      'error-callback': () => { turnstileToken = ''; }
    });
  };
  document.head.appendChild(script);
}).catch(() => {});

form.addEventListener('submit', async e => {
  e.preventDefault();
  if (submitBtn.disabled) return;
  const d = getFormData();
  if (!validateForm(d)) return;
  const hp = form.querySelector('[name="website"]');
  const payload = { ...d, website: hp ? hp.value : '', turnstileToken };
  Object.keys(payload).forEach(k => { if (payload[k] === '' || payload[k] === undefined) delete payload[k]; });
  submitBtn.disabled = true;
  submitBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin" aria-hidden="true"></i> Saving Message...';
  try {
    const response = await window.PortfolioAPI.submitContact(payload);
    if (!response || !response.data || !response.data.received || !response.data.id) throw new Error('The server did not confirm that your message was saved. Please try again.');
    savedContact = { ...d, whatsappUrl: response.data.whatsapp_url || '', emailUrl: response.data.email_url || '' };
    waBtn.disabled = false; emailBtn.disabled = false;
    showMsg('Your message has been saved successfully and is now available in the admin dashboard. You can optionally continue through WhatsApp or email.', 'success');
    turnstileToken = '';
    if (turnstileWidget !== null && window.turnstile) window.turnstile.reset(turnstileWidget);
  } catch (err) {
    const details = err.details || {};
    Object.keys(details).forEach(function (k) { setFieldError(k, String(details[k])); });
    const first = Object.values(details)[0];
    showMsg(first ? String(first) : (err.message || 'Your message could not be saved. Please try again.'), 'error');
  } finally {
    submitBtn.disabled = false;
    submitBtn.innerHTML = '<i class="fa-solid fa-paper-plane" aria-hidden="true"></i> Submit Message';
  }
});

waBtn.addEventListener('click', () => {
  if (!savedContact || !navigateOutboundLink(savedContact.whatsappUrl, true)) { showMsg('Submit your message first so a secure WhatsApp link can be created.', 'error'); return; }
});
emailBtn.addEventListener('click', () => {
  if (!savedContact || !navigateOutboundLink(savedContact.emailUrl, false)) { showMsg('Submit your message first so a secure email link can be created.', 'error'); return; }
});
