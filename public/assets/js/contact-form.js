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
    function validateForm(d) {
      if (!d.name) { showMsg('Please enter your full name.', 'error'); return false; }
      if (!d.message) { showMsg('Please enter a message.', 'error'); return false; }
      if (!d.email && !d.phone) { showMsg('Please add an email or phone/WhatsApp number so I can reply.', 'error'); return false; }
      if (d.message.length < 10) { showMsg('Please add a little more detail to your message.', 'error'); return false; }
      return true;
    }
    function showMsg(message, type) {
      let msg = form.querySelector('.form-msg');
      if (!msg) { msg = document.createElement('p'); msg.className = 'form-msg'; form.appendChild(msg); }
      msg.textContent = message;
      msg.style.cssText = `font-family:var(--font-mono);font-size:0.8rem;padding:0.75rem 1rem;border-radius:8px;margin-top:1rem;text-align:center;color:${type==='success'?'var(--color-gold)':'#f87171'};background:${type==='success'?'rgba(200,169,110,0.08)':'rgba(248,113,113,0.08)'};border:1px solid ${type==='success'?'rgba(200,169,110,0.2)':'rgba(248,113,113,0.2)'};`;
    }
    function invalidateSavedSubmission() {
      if (!savedContact) return;
      savedContact = null; waBtn.disabled = true; emailBtn.disabled = true;
      showMsg('Your details changed. Submit the updated message to save it before continuing to WhatsApp or email.', 'error');
    }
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
        const first = err.details && Object.values(err.details)[0];
        showMsg(first ? String(first) : (err.message || 'Your message could not be saved. Please try again.'), 'error');
      } finally {
        submitBtn.disabled = false;
        submitBtn.innerHTML = '<i class="fa-solid fa-paper-plane" aria-hidden="true"></i> Submit Message';
      }
    });

    waBtn.addEventListener('click', () => {
      if (!savedContact || !savedContact.whatsappUrl) { showMsg('Submit your message first so a secure WhatsApp link can be created.', 'error'); return; }
      window.open(savedContact.whatsappUrl, '_blank', 'noopener,noreferrer');
    });
    emailBtn.addEventListener('click', () => {
      if (!savedContact || !savedContact.emailUrl) { showMsg('Submit your message first so a secure email link can be created.', 'error'); return; }
      window.location.href = savedContact.emailUrl;
    });
