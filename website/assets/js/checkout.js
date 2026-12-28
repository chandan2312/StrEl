/**
 * StreamMochi On-Site Dodo Payments Overlay Checkout Controller.
 * Keeps shoppers inside StreamMochi via a sleek <dialog> modal + server-verified cart.
 */
(() => {
  const dlg = document.getElementById('checkout-dialog');
  if (!dlg) return;

  const formView = document.getElementById('checkout-form-view');
  const frameView = document.getElementById('checkout-frame-view');
  const summaryBox = document.getElementById('checkout-summary');
  const emailInput = document.getElementById('checkout-email');
  const nameInput = document.getElementById('checkout-name');
  const msgBox = document.getElementById('checkout-msg');
  const submitBtn = document.getElementById('checkout-submit');
  const fallbackBox = document.getElementById('checkout-fallbacks');
  const frame = document.getElementById('checkout-iframe');
  const extLink = document.getElementById('checkout-ext-link');
  const backBtn = document.getElementById('checkout-back-btn');

  let billingCfg = null;
  let activeSlug = '';
  let activeAddonSlugs = [];
  let activeMode = 'product';
  let activeEtsy = '';
  let activeGumroad = '';

  const showMsg = (txt, isErr = false) => {
    if (!msgBox) return;
    msgBox.textContent = txt;
    msgBox.className = 'checkout-alert' + (isErr ? ' err' : '');
    msgBox.hidden = !txt;
  };

  const resetViews = () => {
    if (formView) formView.hidden = false;
    if (frameView) frameView.hidden = true;
    if (frame) frame.src = 'about:blank';
    showMsg('');
  };

  const openModal = () => {
    resetViews();
    if (typeof dlg.showModal === 'function') dlg.showModal();
    else dlg.setAttribute('open', '');
  };

  const closeModal = () => {
    resetViews();
    if (typeof dlg.close === 'function') dlg.close();
    else dlg.removeAttribute('open');
  };

  dlg.querySelectorAll('[data-close-dialog]').forEach((btn) => {
    btn.addEventListener('click', closeModal);
  });
  dlg.addEventListener('close', resetViews);
  if (backBtn) backBtn.addEventListener('click', resetViews);

  const loadConfig = async () => {
    try {
      const r = await fetch('/api/billing/config');
      if (r.ok) billingCfg = await r.json();
    } catch {
      billingCfg = null;
    }
    try {
      const me = await fetch('/api/auth/me');
      if (me.ok) {
        const d = await me.json();
        if (d.user) {
          if (emailInput && !emailInput.value) emailInput.value = d.user.email || '';
          if (nameInput && !nameInput.value) nameInput.value = d.user.display_name || '';
        }
      }
    } catch {
      // Guest checkout stays available
    }
  };
  loadConfig();

  const gatherSelectedAddons = () => {
    const out = [];
    document.querySelectorAll('.addon-checkbox:checked').forEach((cb) => {
      const slug = cb.getAttribute('data-addon-slug') || '';
      if (slug) out.push(slug);
    });
    return out;
  };

  const renderSummary = (lines = [], total = 0, discount = 0) => {
    if (!summaryBox) return;
    summaryBox.replaceChildren();
    lines.forEach((l) => {
      const row = document.createElement('div');
      row.className = 'checkout-line';
      const title = document.createElement('span');
      title.textContent = l.is_addon ? `+ ${l.name} (Add-on)` : l.name;
      const price = document.createElement('strong');
      price.textContent = `$${Number(l.price).toFixed(2)}`;
      row.append(title, price);
      summaryBox.appendChild(row);
    });
    if (discount > 0.009) {
      const disc = document.createElement('div');
      disc.className = 'checkout-line disc';
      const lbl = document.createElement('span');
      lbl.textContent = 'Bundle add-on savings';
      const amt = document.createElement('strong');
      amt.textContent = `−$${Number(discount).toFixed(2)}`;
      disc.append(lbl, amt);
      summaryBox.appendChild(disc);
    }
    const tot = document.createElement('div');
    tot.className = 'checkout-line total';
    const tl = document.createElement('span');
    tl.textContent = 'Estimated total';
    const ta = document.createElement('strong');
    ta.textContent = `$${Number(total).toFixed(2)} USD`;
    tot.append(tl, ta);
    summaryBox.appendChild(tot);
  };

  const renderFallbacks = () => {
    if (!fallbackBox) return;
    fallbackBox.replaceChildren();
    if (activeEtsy) {
      const a = document.createElement('a');
      a.className = 'btn btn-outline btn-sm';
      a.href = activeEtsy;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.textContent = 'Buy with PayPal on Etsy';
      fallbackBox.appendChild(a);
    }
    if (activeGumroad && activeGumroad !== activeEtsy) {
      const g = document.createElement('a');
      g.className = 'btn btn-soft btn-sm';
      g.href = activeGumroad;
      g.target = '_blank';
      g.rel = 'noopener noreferrer';
      g.textContent = 'Open Direct Backup Link';
      fallbackBox.appendChild(g);
    }
  };

  const bindCheckoutTrigger = (el) => {
    el.addEventListener('click', (e) => {
      e.preventDefault();
      activeMode = el.getAttribute('data-dodo-mode') || 'product';
      activeSlug = el.getAttribute('data-dodo-buy') || '';
      activeEtsy = el.getAttribute('data-etsy-fallback') || '';
      activeGumroad = el.getAttribute('data-gumroad-fallback') || '';
      const baseName = el.getAttribute('data-dodo-name') || activeSlug || 'Streamochi Pack';
      const basePrice = Number(el.getAttribute('data-dodo-price') || 0);

      if (activeMode === 'subscription') {
        activeAddonSlugs = [];
        renderSummary([{ name: 'Streamochi Club (Monthly)', price: billingCfg?.club_price_usd || 9 }], billingCfg?.club_price_usd || 9, 0);
      } else {
        const useBundle = el.hasAttribute('data-bundle-cta');
        activeAddonSlugs = useBundle ? gatherSelectedAddons() : [];
        const lines = [{ name: baseName, price: basePrice, is_addon: false }];
        let regSum = basePrice;
        let discSum = basePrice;
        if (useBundle) {
          document.querySelectorAll('.addon-checkbox:checked').forEach((cb) => {
            const reg = Number(cb.getAttribute('data-addon-price') || 0);
            const disc = Number(cb.getAttribute('data-addon-discounted') || reg);
            regSum += reg;
            discSum += disc;
            lines.push({ name: cb.getAttribute('data-addon-title') || 'Add-on', price: disc, is_addon: true });
          });
        }
        renderSummary(lines, discSum, Math.max(0, regSum - discSum));
      }

      renderFallbacks();
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = 'Continue to Secure Payment';
      }
      openModal();
      if (billingCfg && !billingCfg.configured) {
        showMsg('Direct Visa, Mastercard & India UPI checkout via Dodo Payments is being finalized. You can purchase instantly via Etsy (PayPal & cards) below or contact hello@streamochi.com.', false);
      }
    });
  };

  document.querySelectorAll('[data-dodo-buy], [data-dodo-mode="subscription"]').forEach(bindCheckoutTrigger);

  const form = document.getElementById('checkout-form');
  if (form) {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const email = emailInput ? emailInput.value.trim() : '';
      const name = nameInput ? nameInput.value.trim() : '';
      if (!email) {
        showMsg('Please enter your email so we can deliver your files and receipt.', true);
        return;
      }
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = 'Preparing secure checkout...';
      }
      showMsg('');

      try {
        const res = await fetch('/api/checkout', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            mode: activeMode,
            slug: activeSlug,
            addon_slugs: activeAddonSlugs,
            email,
            name,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          showMsg(data.error || 'Could not start checkout.', true);
          if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.textContent = 'Continue to Secure Payment';
          }
          return;
        }
        if (data.summary?.lines) {
          renderSummary(
            data.summary.lines.map((l) => ({ name: l.name, price: l.charged_price_usd, is_addon: l.is_addon })),
            data.summary.total_usd,
            data.summary.discount_usd,
          );
        }
        if (data.checkout_url) {
          if (formView) formView.hidden = true;
          if (frameView) frameView.hidden = false;
          if (extLink) extLink.href = data.checkout_url;
          if (frame) frame.src = data.checkout_url;
        } else {
          showMsg('Checkout session created without a payment URL.', true);
        }
      } catch {
        showMsg('Network error reaching checkout API. Please try again.', true);
      } finally {
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.textContent = 'Continue to Secure Payment';
        }
      }
    });
  }
})();
