/**
 * Streamochi v2.0 storefront helpers:
 *  - Preserves incoming UTM parameters (pinterest, dribbble, etsy_pdf, etc.) in sessionStorage
 *    and propagates them cleanly across internal links & checkout CTAs.
 *  - Powers homepage category filter pills (instant client-side filtering + category page link).
 *  - Powers hero cover image <-> promo MP4 video toggle when promo_video exists.
 *  - Powers native <dialog closedby="any"> Lightbox & Checkout modals (with Safari fallback).
 *  - Powers accessible manual install tabs on /p/<slug>/setup/.
 */
(() => {
  const TRACKED = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content'];

  function readAndStoreUtms() {
    const params = new URLSearchParams(window.location.search);
    const saved = {};
    try {
      const existing = JSON.parse(sessionStorage.getItem('sm_utms') || '{}');
      Object.assign(saved, existing);
    } catch {}

    let changed = false;
    for (const key of TRACKED) {
      const val = params.get(key);
      if (val && val.length <= 80) {
        saved[key] = val;
        changed = true;
      }
    }
    if (changed) {
      try {
        sessionStorage.setItem('sm_utms', JSON.stringify(saved));
      } catch {}
    }
    return saved;
  }

  function applyUtmsToLinks(utms) {
    const entries = Object.entries(utms);
    if (entries.length === 0) return;

    document.querySelectorAll('a[data-track-utm="true"]').forEach((anchor) => {
      const rawHref = anchor.getAttribute('href');
      if (!rawHref || rawHref.startsWith('#') || rawHref.startsWith('mailto:')) return;
      try {
        const u = new URL(rawHref, window.location.href);
        if (u.protocol !== 'http:' && u.protocol !== 'https:') return;
        for (const [k, v] of entries) {
          if (!u.searchParams.has(k)) u.searchParams.set(k, v);
        }
        anchor.setAttribute('href', u.toString());
      } catch {}
    });
  }

  function enableLightDismissFallback(dialog) {
    if (!dialog || 'closedBy' in HTMLDialogElement.prototype) return;
    const isOutside = (event) => {
      const rect = dialog.getBoundingClientRect();
      return (
        event.clientX < rect.left ||
        event.clientX > rect.right ||
        event.clientY < rect.top ||
        event.clientY > rect.bottom
      );
    };
    let pressedOutside = false;
    dialog.addEventListener('pointerdown', (event) => {
      pressedOutside = isOutside(event);
    });
    dialog.addEventListener('pointerup', (event) => {
      if (pressedOutside && isOutside(event)) dialog.close();
      pressedOutside = false;
    });
  }

  const utms = readAndStoreUtms();
  applyUtmsToLinks(utms);

  // Homepage category filter pills
  const filterBtns = document.querySelectorAll('[data-filter-cat]');
  const productCards = document.querySelectorAll('#catalog-grid [data-product-cat]');
  const statusEl = document.getElementById('catalog-status');
  const catPageLink = document.getElementById('category-page-link');

  if (filterBtns.length > 0 && productCards.length > 0) {
    filterBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const cat = btn.getAttribute('data-filter-cat') || 'all';
        let visible = 0;
        filterBtns.forEach((b) => b.setAttribute('aria-selected', b === btn ? 'true' : 'false'));
        productCards.forEach((card) => {
          const match = cat === 'all' || card.getAttribute('data-product-cat') === cat;
          card.hidden = !match;
          if (match) visible += 1;
        });
        if (statusEl) {
          statusEl.textContent =
            cat === 'all'
              ? `Showing all ${visible} products across Streamochi categories.`
              : `Showing ${visible} ${visible === 1 ? 'product' : 'products'} in ${btn.childNodes[0].textContent.trim()}.`;
        }
        if (catPageLink) {
          if (cat === 'all') {
            catPageLink.hidden = true;
          } else {
            catPageLink.hidden = false;
            const u = new URL(`/${cat}/`, window.location.href);
            for (const [k, v] of Object.entries(utms)) u.searchParams.set(k, v);
            catPageLink.setAttribute('href', u.toString());
            catPageLink.textContent = `Open ${btn.childNodes[0].textContent.trim()} Page`;
          }
        }
      });
    });
  }

  // Lightbox & Add-on Quick View modals (declared before carousels so auto-advance checks dialog state safely)
  const lbDialog = document.getElementById('lightbox-dialog');
  const lbImg = document.getElementById('lightbox-img');
  const lbCap = document.getElementById('lightbox-cap');
  const qvDialog = document.getElementById('addon-quickview-dialog');
  enableLightDismissFallback(lbDialog);
  enableLightDismissFallback(qvDialog);

  // Accessible Auto-Forwarding Scroll-Snap Carousels (Hero Carousel)
  // - Image slides auto-advance every 4.5s
  // - Video slides (pos 2 & pos 5) hold until video 'ended' (or real video.duration, defaulting to 15s!)
  const reducedMotion = () =>
    Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  function initCarousel(root) {
    const track = root.querySelector('.carousel-track');
    const prevBtn = root.querySelector('[data-direction="previous"]');
    const nextBtn = root.querySelector('[data-direction="next"]');
    const pauseBtn = root.querySelector('[data-carousel-pause]');
    const counter = root.querySelector('[data-carousel-counter]');
    const status = root.querySelector('[data-carousel-status]');
    const progressFill = root.querySelector('[data-carousel-progress]');
    const markers = [...root.querySelectorAll('[data-slide-to]')];
    if (!track) return;
    const slides = [...track.children];
    const total = slides.length;
    if (total === 0) return;

    const wantsAuto = root.getAttribute('data-autoplay') === 'true' && total > 1;
    let currentIdx = 0;
    let settledIdx = 0;
    let pendingIdx = null;
    let rafId = 0;
    let settleTimer = 0;
    let autoTimer = 0;
    let userPaused = false;
    let hoverPaused = false;
    let videoEndHandler = null;
    let activeVideo = null;

    const getSlideDuration = (slide) => {
      const kind = slide.getAttribute('data-slide-kind') || 'image';
      const fallback = Number(slide.getAttribute('data-duration-ms') || (kind === 'image' ? 4500 : 15000));
      if (kind === 'video') {
        const vid = slide.querySelector('video');
        if (vid && Number.isFinite(vid.duration) && vid.duration > 1) {
          return Math.round(vid.duration * 1000);
        }
        return Math.max(15000, fallback);
      }
      return fallback;
    };

    const clearAuto = () => {
      clearTimeout(autoTimer);
      autoTimer = 0;
      if (activeVideo && videoEndHandler) {
        activeVideo.removeEventListener('ended', videoEndHandler);
        videoEndHandler = null;
        activeVideo = null;
      }
      if (progressFill) {
        progressFill.style.transition = 'none';
        progressFill.style.width = '0%';
      }
    };

    const startProgress = (ms) => {
      if (!progressFill || reducedMotion()) return;
      progressFill.style.transition = 'none';
      progressFill.style.width = '0%';
      void progressFill.offsetWidth;
      progressFill.style.transition = `width ${ms}ms linear`;
      progressFill.style.width = '100%';
    };

    const scheduleAuto = () => {
      clearAuto();
      if (!wantsAuto || userPaused || hoverPaused || document.hidden || reducedMotion()) {
        return;
      }
      if ((lbDialog && lbDialog.open) || (qvDialog && qvDialog.open)) return;

      const slide = slides[currentIdx];
      if (!slide) return;
      const kind = slide.getAttribute('data-slide-kind') || 'image';
      const vid = kind === 'video' ? slide.querySelector('video') : null;

      if (vid) {
        vid.currentTime = 0;
        vid.play().catch(() => {});
        const runWithDuration = () => {
          const waitMs = getSlideDuration(slide);
          startProgress(waitMs);
          videoEndHandler = () => {
            clearAuto();
            goTo(currentIdx + 1);
          };
          activeVideo = vid;
          vid.addEventListener('ended', videoEndHandler, { once: true });
          // Safety cap if video cannot autoplay or hangs: advance after duration (15s default)
          autoTimer = setTimeout(() => {
            clearAuto();
            goTo(currentIdx + 1);
          }, waitMs + 350);
        };
        if (vid.readyState >= 1) {
          runWithDuration();
        } else {
          vid.addEventListener('loadedmetadata', runWithDuration, { once: true });
          autoTimer = setTimeout(runWithDuration, 400);
        }
        return;
      }

      const waitMs = getSlideDuration(slide);
      startProgress(waitMs);
      autoTimer = setTimeout(() => goTo(currentIdx + 1), waitMs);
    };

    const getNearestIndex = () => {
      const targetLeft = track.scrollLeft;
      let best = 0;
      let bestDist = Infinity;
      for (let i = 0; i < slides.length; i += 1) {
        const dist = Math.abs(slides[i].offsetLeft - track.offsetLeft - targetLeft);
        if (dist < bestDist) {
          bestDist = dist;
          best = i;
        }
      }
      return best;
    };

    const syncUi = (idx, announce = false) => {
      if (counter) counter.textContent = `${idx + 1} / ${total}`;
      markers.forEach((m, i) => m.setAttribute('aria-current', i === idx ? 'true' : 'false'));
      slides.forEach((s, i) => {
        if (i !== idx) s.querySelectorAll('video').forEach((v) => v.pause());
      });
      if (announce && status && idx !== settledIdx) {
        settledIdx = idx;
        status.textContent = `Slide ${idx + 1} of ${total}`;
      }
      currentIdx = idx;
    };

    const goTo = (rawIdx) => {
      clearAuto();
      const idx = ((rawIdx % total) + total) % total;
      pendingIdx = idx;
      syncUi(idx, false);
      const slide = slides[idx];
      const left = slide.offsetLeft - track.offsetLeft;
      track.scrollTo({ left, behavior: reducedMotion() ? 'auto' : 'smooth' });
      const activeThumb = markers[idx];
      if (
        activeThumb &&
        activeThumb.parentElement &&
        activeThumb.parentElement.scrollWidth > activeThumb.parentElement.clientWidth
      ) {
        const p = activeThumb.parentElement;
        const target = activeThumb.offsetLeft - p.clientWidth / 2 + activeThumb.clientWidth / 2;
        p.scrollTo({ left: Math.max(0, target), behavior: reducedMotion() ? 'auto' : 'smooth' });
      }
      // Guarantee timer restarts even if browser skips scrollend (e.g. reduced motion)
      if (!('onscrollend' in window) || reducedMotion()) {
        clearTimeout(settleTimer);
        settleTimer = setTimeout(handleSettle, 180);
      }
    };

    const handleSettle = () => {
      const idx = pendingIdx != null ? pendingIdx : getNearestIndex();
      pendingIdx = null;
      syncUi(idx, true);
      scheduleAuto();
    };

    if (prevBtn) prevBtn.addEventListener('click', () => goTo((pendingIdx ?? currentIdx) - 1));
    if (nextBtn) nextBtn.addEventListener('click', () => goTo((pendingIdx ?? currentIdx) + 1));
    markers.forEach((m) => {
      m.addEventListener('click', () => goTo(Number(m.getAttribute('data-slide-to') || 0)));
    });

    if (pauseBtn) {
      pauseBtn.addEventListener('click', () => {
        userPaused = !userPaused;
        pauseBtn.setAttribute('aria-pressed', userPaused ? 'true' : 'false');
        pauseBtn.setAttribute('aria-label', userPaused ? 'Resume auto-advance' : 'Pause auto-advance');
        if (pauseBtn.classList.contains('carousel-pause-inline')) {
          pauseBtn.textContent = userPaused ? '▶ Play' : '❚❚ Pause';
        } else {
          pauseBtn.textContent = userPaused ? '▶' : '❚❚';
        }
        if (userPaused) clearAuto();
        else scheduleAuto();
      });
    }

    root.addEventListener('mouseenter', () => {
      hoverPaused = true;
      clearAuto();
    });
    root.addEventListener('mouseleave', () => {
      hoverPaused = false;
      scheduleAuto();
    });
    root.addEventListener('focusin', () => {
      hoverPaused = true;
      clearAuto();
    });
    root.addEventListener('focusout', (e) => {
      if (!root.contains(e.relatedTarget)) {
        hoverPaused = false;
        scheduleAuto();
      }
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) clearAuto();
      else scheduleAuto();
    });

    track.addEventListener(
      'scroll',
      () => {
        if (pendingIdx != null) return;
        if (rafId) return;
        rafId = requestAnimationFrame(() => {
          rafId = 0;
          const nearest = getNearestIndex();
          if (nearest !== currentIdx) syncUi(nearest, false);
        });
        if (!('onscrollend' in window)) {
          clearTimeout(settleTimer);
          settleTimer = setTimeout(handleSettle, 160);
        }
      },
      { passive: true },
    );

    if ('onscrollend' in window) {
      track.addEventListener('scrollend', handleSettle, { passive: true });
    }

    syncUi(0, false);
    scheduleAuto();
  }

  document.querySelectorAll('[data-carousel]').forEach(initCarousel);

  // Slide Lightbox modal handlers
  document.querySelectorAll('[data-lightbox-src]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (!lbDialog || !lbImg || !lbCap) return;
      lbImg.setAttribute('src', btn.getAttribute('data-lightbox-src') || '');
      lbImg.setAttribute('alt', btn.getAttribute('data-lightbox-alt') || '');
      lbCap.textContent = btn.getAttribute('data-lightbox-cap') || '';
      lbDialog.showModal();
    });
  });

  // Close buttons
  document.querySelectorAll('[data-close-dialog]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const dlg = btn.closest('dialog');
      if (dlg) dlg.close();
    });
  });

  // Setup manual code tab switcher
  document.querySelectorAll('[data-tab-group]').forEach((group) => {
    const buttons = group.querySelectorAll('[role="tab"]');
    const panels = group.querySelectorAll('[role="tabpanel"]');
    buttons.forEach((b) => {
      b.addEventListener('click', () => {
        const target = b.getAttribute('data-target');
        buttons.forEach((x) => x.setAttribute('aria-selected', x === b ? 'true' : 'false'));
        panels.forEach((p) => {
          p.hidden = p.id !== target;
        });
      });
    });
  });

  // Add-ons interactive bundle calculator
  const builder = document.querySelector('[data-bundle-builder]');
  if (builder) {
    const basePrice = Number(builder.getAttribute('data-base-price') || 0);
    const inrRate = Number(builder.getAttribute('data-inr-rate') || 47);
    const t1 = Number(builder.getAttribute('data-tier-1') || 10);
    const t2 = Number(builder.getAttribute('data-tier-2') || 15);
    const t3 = Number(builder.getAttribute('data-tier-3') || 20);
    const checkboxes = [...builder.querySelectorAll('.addon-checkbox')];
    const selectAllBtn = builder.querySelector('[data-select-all-addons]');
    const countEl = builder.querySelector('[data-bundle-count]');
    const tierBadge = builder.querySelector('[data-bundle-tier-badge]');
    const regularEl = builder.querySelector('[data-bundle-regular]');
    const savingsRow = builder.querySelector('[data-bundle-savings-row]');
    const savingsEl = builder.querySelector('[data-bundle-savings]');
    const totalEl = builder.querySelector('[data-bundle-total]');
    const inrEl = builder.querySelector('[data-bundle-inr]');
    const noteEl = builder.querySelector('[data-bundle-note]');
    const linksBox = builder.querySelector('#bundle-selected-links');
    const ctaBtn = builder.querySelector('[data-bundle-cta]');

    const updateBundle = () => {
      const selected = checkboxes.filter((cb) => cb.checked);
      checkboxes.forEach((cb) => {
        const row = cb.closest('.addon-row');
        if (row) row.classList.toggle('is-selected', cb.checked);
      });

      const addonRegular = selected.reduce((sum, cb) => sum + Number(cb.getAttribute('data-addon-price') || 0), 0);
      const addonDiscounted = selected.reduce(
        (sum, cb) => sum + Number(cb.getAttribute('data-addon-discounted') || cb.getAttribute('data-addon-price') || 0),
        0,
      );
      const regularTotal = basePrice + addonRegular;
      const itemSavings = Math.max(0, addonRegular - addonDiscounted);
      const tierPct = selected.length >= 3 ? t3 : selected.length === 2 ? t2 : selected.length === 1 ? t1 : 0;
      const tierTotal = basePrice + addonRegular * (1 - tierPct / 100);
      const finalTotal = selected.length > 0 ? Math.min(basePrice + addonDiscounted, tierTotal) : basePrice;
      const totalSavings = Math.max(0, regularTotal - finalTotal);

      if (countEl) countEl.textContent = `${selected.length + 1} ${selected.length === 0 ? 'item' : 'items'} selected`;
      if (regularEl) regularEl.textContent = `$${regularTotal.toFixed(2)} USD`;
      if (totalEl) totalEl.textContent = `$${finalTotal.toFixed(2)} USD`;
      if (inrEl) inrEl.textContent = `≈ ₹${Math.round(finalTotal * inrRate)} INR for India UPI`;
      if (savingsRow && savingsEl) {
        savingsRow.hidden = totalSavings < 0.01;
        savingsEl.textContent = `−$${totalSavings.toFixed(2)} USD`;
      }
      if (tierBadge) {
        tierBadge.textContent =
          selected.length > 0 && totalSavings > 0
            ? `Saving $${totalSavings.toFixed(2)} (${Math.max(tierPct, Math.round((itemSavings / Math.max(0.01, addonRegular)) * 100))}% off add-ons)`
            : `Add 1+ to save ${t1}%–${t3}%`;
      }
      if (noteEl) {
        noteEl.textContent =
          selected.length === 0
            ? 'Select any add-ons on the left to calculate your matching setup discount instantly.'
            : 'Use the links below to open each selected item directly in checkout.';
      }
      if (linksBox) {
        linksBox.replaceChildren();
        if (selected.length === 0) {
          linksBox.hidden = true;
        } else {
          linksBox.hidden = false;
          selected.forEach((cb) => {
            const a = document.createElement('a');
            const buy = cb.getAttribute('data-addon-buy') || '#';
            a.setAttribute('href', buy);
            if (/^https?:\/\//i.test(buy)) {
              a.setAttribute('target', '_blank');
              a.setAttribute('rel', 'noopener noreferrer');
            }
            const t = document.createElement('span');
            t.textContent = cb.getAttribute('data-addon-title') || 'Add-on';
            const p = document.createElement('span');
            p.textContent = `$${Number(cb.getAttribute('data-addon-discounted') || 0).toFixed(2)} →`;
            a.appendChild(t);
            a.appendChild(p);
            linksBox.appendChild(a);
          });
        }
      }
      if (ctaBtn) {
        ctaBtn.textContent =
          selected.length === 0 ? `Buy Main Item — $${basePrice.toFixed(2)}` : `Checkout Main + ${selected.length} Add-on${selected.length > 1 ? 's' : ''}`;
      }
      if (selectAllBtn) {
        selectAllBtn.textContent =
          selected.length === checkboxes.length ? 'Clear Add-ons' : 'Select All Recommended';
      }
    };

    checkboxes.forEach((cb) => cb.addEventListener('change', updateBundle));
    if (selectAllBtn) {
      selectAllBtn.addEventListener('click', () => {
        const allChecked = checkboxes.every((cb) => cb.checked);
        checkboxes.forEach((cb) => {
          cb.checked = !allChecked;
        });
        updateBundle();
      });
    }
    updateBundle();
  }

  // Add-on Quick View popup (opens details right on page without navigation; works on desktop & mobile)
  if (qvDialog) {
    const qvCat = document.getElementById('qv-category');
    const qvBadge = document.getElementById('qv-discount-badge');
    const qvTitle = document.getElementById('quickview-title');
    const qvSub = document.getElementById('qv-subtitle');
    const qvImg = document.getElementById('qv-img');
    const qvPrev = document.getElementById('qv-prev');
    const qvNext = document.getElementById('qv-next');
    const qvCounter = document.getElementById('qv-counter');
    const qvThumbs = document.getElementById('qv-thumbs');
    const qvPriceNow = document.getElementById('qv-price-now');
    const qvPriceWas = document.getElementById('qv-price-was');
    const qvPriceInr = document.getElementById('qv-price-inr');
    const qvReason = document.getElementById('qv-reason');
    const qvDesc = document.getElementById('qv-desc');
    const qvStatus = document.getElementById('qv-status');
    const qvHighlights = document.getElementById('qv-highlights');
    const qvBullets = document.getElementById('qv-bullets');
    const qvCompat = document.getElementById('qv-compat');
    const qvToggleBtn = document.getElementById('qv-toggle-bundle');
    const qvFullLink = document.getElementById('qv-full-link');

    const productCache = new Map();
    let qvSeq = 0;
    let qvSlides = [];
    let qvSlideIdx = 0;
    let qvActiveCheckbox = null;
    let qvActivePrice = 0;

    const safeClientHref = (raw) => {
      if (!raw) return '';
      const t = String(raw).trim();
      if (t.startsWith('/') || t.startsWith('#')) return t;
      try {
        const u = new URL(t, window.location.href);
        return u.protocol === 'http:' || u.protocol === 'https:' ? u.toString() : '';
      } catch {
        return '';
      }
    };

    const syncQvBundleBtn = () => {
      if (!qvToggleBtn) return;
      if (!qvActiveCheckbox) {
        qvToggleBtn.hidden = true;
        return;
      }
      qvToggleBtn.hidden = false;
      const checked = qvActiveCheckbox.checked;
      qvToggleBtn.classList.toggle('btn-strawberry', !checked);
      qvToggleBtn.classList.toggle('btn-dark', checked);
      qvToggleBtn.textContent = checked
        ? '✓ Added to Bundle (Remove)'
        : `Add to Bundle — $${qvActivePrice.toFixed(2)}`;
    };

    const renderQvSlide = (idx) => {
      if (!qvImg || qvSlides.length === 0) return;
      qvSlideIdx = ((idx % qvSlides.length) + qvSlides.length) % qvSlides.length;
      const s = qvSlides[qvSlideIdx];
      qvImg.setAttribute('src', s.url || '');
      qvImg.setAttribute('alt', s.alt || qvTitle?.textContent || '');
      const multi = qvSlides.length > 1;
      if (qvPrev) qvPrev.hidden = !multi;
      if (qvNext) qvNext.hidden = !multi;
      if (qvCounter) {
        qvCounter.hidden = !multi;
        qvCounter.textContent = `${qvSlideIdx + 1} / ${qvSlides.length}`;
      }
      if (qvThumbs) {
        qvThumbs.querySelectorAll('button').forEach((b, i) => {
          b.setAttribute('aria-current', i === qvSlideIdx ? 'true' : 'false');
        });
      }
    };

    const renderQvThumbs = () => {
      if (!qvThumbs) return;
      qvThumbs.replaceChildren();
      if (qvSlides.length <= 1) {
        qvThumbs.hidden = true;
        return;
      }
      qvThumbs.hidden = false;
      qvSlides.forEach((s, i) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'qv-thumb-btn';
        b.setAttribute('aria-label', `View image ${i + 1}`);
        b.setAttribute('aria-current', i === qvSlideIdx ? 'true' : 'false');
        const im = document.createElement('img');
        im.src = s.url || '';
        im.alt = '';
        im.loading = 'lazy';
        b.appendChild(im);
        b.addEventListener('click', () => renderQvSlide(i));
        qvThumbs.appendChild(b);
      });
    };

    if (qvPrev) qvPrev.addEventListener('click', () => renderQvSlide(qvSlideIdx - 1));
    if (qvNext) qvNext.addEventListener('click', () => renderQvSlide(qvSlideIdx + 1));

    if (qvToggleBtn) {
      qvToggleBtn.addEventListener('click', () => {
        if (!qvActiveCheckbox) return;
        qvActiveCheckbox.checked = !qvActiveCheckbox.checked;
        qvActiveCheckbox.dispatchEvent(new Event('change', { bubbles: true }));
        syncQvBundleBtn();
      });
    }

    qvDialog.addEventListener('close', () => {
      qvDialog.returnValue = '';
      qvSeq += 1;
    });

    const applyHydratedDetails = (data) => {
      if (qvSub) {
        const sub = data.subtitle || '';
        qvSub.textContent = sub;
        qvSub.hidden = !sub;
      }
      if (qvPriceInr) {
        if (data.price_inr != null && Number(data.price_usd) > 0 && qvActivePrice > 0) {
          const estInr = Math.round(qvActivePrice * (Number(data.price_inr) / Number(data.price_usd)));
          qvPriceInr.textContent = `≈ ₹${estInr} INR`;
          qvPriceInr.hidden = false;
        } else {
          qvPriceInr.hidden = true;
        }
      }
      if (qvDesc) {
        qvDesc.textContent = data.seo?.meta_description || data.subtitle || '';
      }
      if (qvHighlights) {
        qvHighlights.replaceChildren();
        const hs = Array.isArray(data.seo?.highlights) ? data.seo.highlights.slice(0, 6) : [];
        if (hs.length > 0) {
          hs.forEach((h) => {
            const box = document.createElement('div');
            box.className = 'qv-spec';
            const lbl = document.createElement('span');
            lbl.textContent = h.label || '';
            const val = document.createElement('strong');
            val.textContent = h.value || '';
            box.appendChild(lbl);
            box.appendChild(val);
            qvHighlights.appendChild(box);
          });
          qvHighlights.hidden = false;
        } else {
          qvHighlights.hidden = true;
        }
      }
      if (qvBullets) {
        qvBullets.replaceChildren();
        const bs = Array.isArray(data.seo?.summary_bullets) ? data.seo.summary_bullets.slice(0, 6) : [];
        if (bs.length > 0) {
          bs.forEach((txt) => {
            const li = document.createElement('li');
            li.textContent = txt;
            qvBullets.appendChild(li);
          });
          qvBullets.hidden = false;
        } else {
          qvBullets.hidden = true;
        }
      }
      if (qvCompat) {
        qvCompat.replaceChildren();
        const cs = Array.isArray(data.compatibility) ? data.compatibility : [];
        if (cs.length > 0) {
          cs.forEach((c) => {
            const pill = document.createElement('span');
            pill.className = 'compat-tag';
            pill.textContent = c;
            qvCompat.appendChild(pill);
          });
          qvCompat.hidden = false;
        } else {
          qvCompat.hidden = true;
        }
      }
      const apiSlides = Array.isArray(data.slides)
        ? data.slides
            .filter((s) => s && s.url && safeClientHref(s.url))
            .map((s) => ({ url: safeClientHref(s.url), alt: s.alt_text || s.pin_title || data.name || '' }))
        : [];
      if (apiSlides.length > 0) {
        qvSlides = apiSlides;
        renderQvThumbs();
        renderQvSlide(0);
      }
    };

    document.querySelectorAll('[data-addon-quickview]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const reqId = (qvSeq += 1);
        const id = btn.getAttribute('data-addon-id') || '';
        const slug = btn.getAttribute('data-addon-slug') || '';
        const title = btn.getAttribute('data-addon-title') || 'Add-on Item';
        const cat = btn.getAttribute('data-addon-cat') || 'Add-on';
        const badge = btn.getAttribute('data-addon-badge') || '';
        const reason = btn.getAttribute('data-addon-reason') || '';
        const regular = Number(btn.getAttribute('data-addon-price') || 0);
        const discounted = Number(btn.getAttribute('data-addon-discounted') || regular);
        const imgUrl = safeClientHref(btn.getAttribute('data-addon-img') || '');
        const fullUrl = safeClientHref(btn.getAttribute('data-addon-url') || (slug ? `/p/${slug}/` : ''));

        qvActiveCheckbox = id ? document.getElementById(`addon-${id}`) : null;
        qvActivePrice = discounted;

        if (qvCat) qvCat.textContent = cat;
        if (qvBadge) {
          qvBadge.textContent = badge;
          qvBadge.hidden = !badge;
        }
        if (qvTitle) qvTitle.textContent = title;
        if (qvSub) {
          qvSub.textContent = '';
          qvSub.hidden = true;
        }
        if (qvPriceNow) qvPriceNow.textContent = `$${discounted.toFixed(2)} USD`;
        if (qvPriceWas) {
          const hasDisc = discounted < regular - 0.005;
          qvPriceWas.textContent = `$${regular.toFixed(2)}`;
          qvPriceWas.hidden = !hasDisc;
        }
        if (qvPriceInr) qvPriceInr.hidden = true;
        if (qvReason) {
          qvReason.textContent = reason;
          qvReason.hidden = !reason;
        }
        if (qvDesc) qvDesc.textContent = '';
        if (qvHighlights) {
          qvHighlights.replaceChildren();
          qvHighlights.hidden = true;
        }
        if (qvBullets) {
          qvBullets.replaceChildren();
          qvBullets.hidden = true;
        }
        if (qvCompat) {
          qvCompat.replaceChildren();
          qvCompat.hidden = true;
        }
        if (qvFullLink) {
          if (fullUrl) {
            const u = new URL(fullUrl, window.location.href);
            for (const [k, v] of Object.entries(utms)) {
              if (!u.searchParams.has(k)) u.searchParams.set(k, v);
            }
            qvFullLink.setAttribute('href', u.toString());
            qvFullLink.hidden = false;
          } else {
            qvFullLink.hidden = true;
          }
        }
        qvSlides = imgUrl ? [{ url: imgUrl, alt: title }] : [];
        renderQvThumbs();
        renderQvSlide(0);
        syncQvBundleBtn();

        if (!qvDialog.open) qvDialog.showModal();

        if (!slug) {
          if (qvStatus) qvStatus.hidden = true;
          return;
        }
        if (productCache.has(slug)) {
          if (qvStatus) qvStatus.hidden = true;
          applyHydratedDetails(productCache.get(slug));
          return;
        }
        if (qvStatus) {
          qvStatus.textContent = 'Loading full details…';
          qvStatus.hidden = false;
        }
        fetch(`/api/products/${encodeURIComponent(slug)}`)
          .then((res) => (res.ok ? res.json() : Promise.reject(new Error(`HTTP ${res.status}`))))
          .then((data) => {
            productCache.set(slug, data);
            if (reqId !== qvSeq) return;
            if (qvStatus) qvStatus.hidden = true;
            applyHydratedDetails(data);
          })
          .catch(() => {
            if (reqId !== qvSeq) return;
            if (qvStatus) qvStatus.hidden = true;
          });
      });
    });
  }

  // Sticky bottom purchase bar (shows once hero scrolls out of view)
  const stickyBar = document.getElementById('sticky-buy-bar');
  const heroSection = document.querySelector('.product-hero');
  if (stickyBar && heroSection && 'IntersectionObserver' in window) {
    let dismissed = false;
    const dismissBtn = stickyBar.querySelector('[data-dismiss-sticky]');
    if (dismissBtn) {
      dismissBtn.addEventListener('click', () => {
        dismissed = true;
        stickyBar.hidden = true;
      });
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (dismissed) return;
        const entry = entries[0];
        stickyBar.hidden = entry.isIntersecting;
      },
      { threshold: 0 },
    );
    io.observe(heroSection);
  }

  // Lazy-on-hover Listing Card Carousel (loads ZERO extra images/videos until sustained hover/tap!)
  const hoverCards = document.querySelectorAll('[data-hover-preview]');
  if (hoverCards.length > 0) {
    const CONTROLS_REVEAL_DELAY_MS = 120; // ignore casual cursor sweeps across cards
    const FIRST_SLIDE_LOAD_DELAY_MS = 1800; // wait 1.8s before loading Slide 2
    const FIRST_SLIDE_ADVANCE_MS = 1000; // gentle transition lead-in once Slide 2 starts loading
    const SLIDE_DURATION_MS = 2600; // per-slide dwell time for Slide 2+
    const PREFETCH_LEAD_MS = 1000; // load next adjacent image only 1s before switching

    const canHoverFine = () =>
      Boolean(window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches);
    const saveDataEnabled = () =>
      Boolean(navigator.connection && (navigator.connection.saveData || navigator.connection.effectiveType === 'slow-2g'));

    const loadedImages = new Set();
    const inflightImages = new Map();

    const loadImage = (url) => {
      if (!url) return Promise.resolve(false);
      if (loadedImages.has(url)) return Promise.resolve(true);
      if (inflightImages.has(url)) return inflightImages.get(url);
      const promise = new Promise((resolve) => {
        const im = new Image();
        im.decoding = 'async';
        im.onload = () => {
          loadedImages.add(url);
          inflightImages.delete(url);
          resolve(true);
        };
        im.onerror = () => {
          inflightImages.delete(url);
          resolve(false);
        };
        im.src = url;
      });
      inflightImages.set(url, promise);
      return promise;
    };

    const initCardPreview = (wrap) => {
      let items;
      try {
        items = JSON.parse(wrap.getAttribute('data-hover-preview') || '[]');
      } catch {
        return;
      }
      if (!Array.isArray(items) || items.length < 2) return;

      const total = items.length;
      let built = false;
      let active = false;
      let idx = 0;
      let userPaused = false;
      let hoverDelayTimer = 0;
      let prefetchTimer = 0;
      let autoTimer = 0;
      let transitionToken = 0;
      let activeVideo = null;
      let videoEndHandler = null;
      let videoMetaHandler = null;
      let currentImgUrl = '';

      let layer, stageImg, stageVideo, controls, counterEl, pauseBtn, progressFill, dots;

      const buildDom = () => {
        if (built) return;
        built = true;

        layer = document.createElement('div');
        layer.className = 'card-preview-layer';

        stageImg = document.createElement('img');
        stageImg.alt = '';
        stageImg.decoding = 'async';

        stageVideo = document.createElement('video');
        stageVideo.muted = true;
        stageVideo.playsInline = true;
        stageVideo.preload = 'none';
        stageVideo.hidden = true;

        layer.append(stageImg, stageVideo);

        controls = document.createElement('div');
        controls.className = 'card-pv-controls';

        const prev = document.createElement('button');
        prev.type = 'button';
        prev.className = 'card-pv-arrow card-pv-prev';
        prev.setAttribute('aria-label', 'Previous preview slide');
        prev.textContent = '‹';
        prev.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          showSlide(idx - 1, true);
        });

        const next = document.createElement('button');
        next.type = 'button';
        next.className = 'card-pv-arrow card-pv-next';
        next.setAttribute('aria-label', 'Next preview slide');
        next.textContent = '›';
        next.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          showSlide(idx + 1, true);
        });

        const top = document.createElement('div');
        top.className = 'card-pv-top';

        pauseBtn = document.createElement('button');
        pauseBtn.type = 'button';
        pauseBtn.className = 'card-pv-pause';
        pauseBtn.setAttribute('aria-label', 'Pause preview auto-advance');
        pauseBtn.setAttribute('aria-pressed', 'false');
        pauseBtn.textContent = '❚❚';
        pauseBtn.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          userPaused = !userPaused;
          pauseBtn.setAttribute('aria-pressed', userPaused ? 'true' : 'false');
          pauseBtn.setAttribute('aria-label', userPaused ? 'Resume preview auto-advance' : 'Pause preview auto-advance');
          pauseBtn.textContent = userPaused ? '▶' : '❚❚';
          if (userPaused) clearTimers();
          else scheduleNext();
        });

        counterEl = document.createElement('span');
        counterEl.className = 'card-pv-counter';
        counterEl.textContent = `1 / ${total}`;
        top.append(pauseBtn, counterEl);

        const dotBar = document.createElement('div');
        dotBar.className = 'card-pv-dots';
        dots = items.map((entry, i) => {
          const d = document.createElement('button');
          d.type = 'button';
          d.className = 'card-pv-dot' + (entry.k === 'v' ? ' is-video' : '');
          d.setAttribute('aria-label', `Preview ${entry.k === 'v' ? 'video' : 'slide'} ${i + 1}`);
          d.setAttribute('aria-current', i === 0 ? 'true' : 'false');
          d.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            showSlide(i, true);
          });
          dotBar.appendChild(d);
          return d;
        });

        const prog = document.createElement('div');
        prog.className = 'card-pv-progress';
        progressFill = document.createElement('span');
        prog.appendChild(progressFill);

        controls.append(prev, next, top, dotBar, prog);
        wrap.append(layer, controls);
      };

      const resetProgress = () => {
        if (progressFill) {
          progressFill.style.transition = 'none';
          progressFill.style.width = '0%';
        }
      };

      const clearTimers = () => {
        clearTimeout(prefetchTimer);
        prefetchTimer = 0;
        clearTimeout(autoTimer);
        autoTimer = 0;
        if (activeVideo) {
          if (videoEndHandler) activeVideo.removeEventListener('ended', videoEndHandler);
          if (videoMetaHandler) activeVideo.removeEventListener('loadedmetadata', videoMetaHandler);
          videoEndHandler = null;
          videoMetaHandler = null;
          activeVideo = null;
        }
        wrap.classList.remove('is-slide-loading');
        resetProgress();
      };

      const stopVideo = () => {
        if (stageVideo) {
          stageVideo.pause();
          if (stageVideo.getAttribute('src')) {
            stageVideo.removeAttribute('src');
            stageVideo.load();
          }
          stageVideo.hidden = true;
        }
      };

      const startProgress = (ms) => {
        if (!progressFill || reducedMotion()) return;
        progressFill.style.transition = 'none';
        progressFill.style.width = '0%';
        void progressFill.offsetWidth;
        progressFill.style.transition = `width ${ms}ms linear`;
        progressFill.style.width = '100%';
      };

      const syncUiMeta = (slideIdx) => {
        if (counterEl) counterEl.textContent = `${slideIdx + 1} / ${total}`;
        if (dots) dots.forEach((d, i) => d.setAttribute('aria-current', i === slideIdx ? 'true' : 'false'));
      };

      // Advance only after the target image is ready so we never flash a blank/dark frame
      const advanceToNextAfterReady = (expectedToken, nextIdx) => {
        const nextEntry = items[nextIdx];
        if (!nextEntry) return;
        if (nextEntry.k === 'i' && !loadedImages.has(nextEntry.u)) {
          loadImage(nextEntry.u).then(() => {
            if (!active || userPaused || document.hidden || expectedToken !== transitionToken) return;
            showSlide(nextIdx, false);
          });
          return;
        }
        showSlide(nextIdx, false);
      };

      const scheduleImagePrefetch = (delayMs, nextIdx, expectedToken) => {
        const nextEntry = items[nextIdx];
        if (!nextEntry || nextEntry.k !== 'i' || loadedImages.has(nextEntry.u)) return;
        prefetchTimer = setTimeout(() => {
          prefetchTimer = 0;
          if (!active || userPaused || document.hidden || expectedToken !== transitionToken) return;
          loadImage(nextEntry.u);
        }, Math.max(0, delayMs));
      };

      const scheduleNext = () => {
        clearTimers();
        if (!active || userPaused || document.hidden || reducedMotion() || saveDataEnabled()) return;
        const token = transitionToken;
        const entry = items[idx];
        const nextIdx = (idx + 1) % total;

        if (entry.k === 'v' && stageVideo && !stageVideo.hidden) {
          const armVideoTimers = () => {
            if (!active || userPaused || document.hidden || token !== transitionToken) return;
            const ms =
              Number.isFinite(stageVideo.duration) && stageVideo.duration > 1
                ? Math.round(stageVideo.duration * 1000)
                : Number(entry.d || 15000);
            startProgress(ms);
            // Gradually prefetch the following image only near the end of the video
            scheduleImagePrefetch(Math.max(FIRST_SLIDE_LOAD_DELAY_MS, ms - PREFETCH_LEAD_MS), nextIdx, token);
            activeVideo = stageVideo;
            videoEndHandler = () => {
              if (!active || userPaused || token !== transitionToken) return;
              advanceToNextAfterReady(token, nextIdx);
            };
            stageVideo.addEventListener('ended', videoEndHandler, { once: true });
            autoTimer = setTimeout(() => {
              autoTimer = 0;
              if (!active || userPaused || token !== transitionToken) return;
              advanceToNextAfterReady(token, nextIdx);
            }, ms + 350);
          };
          if (stageVideo.readyState >= 1) armVideoTimers();
          else {
            activeVideo = stageVideo;
            videoMetaHandler = armVideoTimers;
            stageVideo.addEventListener('loadedmetadata', videoMetaHandler, { once: true });
            autoTimer = setTimeout(armVideoTimers, 450);
          }
          return;
        }

        // Slide 1 initial hover: stay completely idle for 1.8s (0 network requests, 0 progress bar)
        if (idx === 0) {
          prefetchTimer = setTimeout(() => {
            prefetchTimer = 0;
            if (!active || userPaused || document.hidden || token !== transitionToken) return;
            const nextEntry = items[nextIdx];
            if (nextEntry && nextEntry.k === 'i') loadImage(nextEntry.u);
            startProgress(FIRST_SLIDE_ADVANCE_MS);
            autoTimer = setTimeout(() => {
              autoTimer = 0;
              if (!active || userPaused || token !== transitionToken) return;
              advanceToNextAfterReady(token, nextIdx);
            }, FIRST_SLIDE_ADVANCE_MS);
          }, FIRST_SLIDE_LOAD_DELAY_MS);
          return;
        }

        // Slide 2+: dwell calmly, and only load Slide N+1 in the final 1.0s before advancing
        const ms = SLIDE_DURATION_MS;
        startProgress(ms);
        scheduleImagePrefetch(ms - PREFETCH_LEAD_MS, nextIdx, token);
        autoTimer = setTimeout(() => {
          autoTimer = 0;
          if (!active || userPaused || token !== transitionToken) return;
          advanceToNextAfterReady(token, nextIdx);
        }, ms);
      };

      const commitImageSlide = (targetIdx, entry, isManual) => {
        stopVideo();
        stageImg.hidden = false;
        if (currentImgUrl !== entry.u) {
          currentImgUrl = entry.u;
          stageImg.src = entry.u;
        }
        stageImg.alt = entry.a || '';
        idx = targetIdx;
        syncUiMeta(idx);
        wrap.classList.remove('is-slide-loading');
        layer.classList.toggle('is-visible', idx !== 0);
        if (active && (!isManual || !userPaused)) scheduleNext();
      };

      const showSlide = (rawIdx, isManual) => {
        if (!built) buildDom();
        clearTimers();
        const token = ++transitionToken;
        const targetIdx = ((rawIdx % total) + total) % total;
        const entry = items[targetIdx];

        if (entry.k === 'v') {
          idx = targetIdx;
          syncUiMeta(idx);
          stageImg.hidden = true;
          stageVideo.hidden = false;
          if (entry.p) stageVideo.poster = entry.p;
          if (stageVideo.getAttribute('src') !== entry.u) {
            stageVideo.setAttribute('src', entry.u);
          }
          stageVideo.currentTime = 0;
          stageVideo.play().catch(() => {});
          layer.classList.add('is-visible');
          if (active && (!isManual || !userPaused)) scheduleNext();
          return;
        }

        // Returning to Slide 1 requires zero extra fetches (hero cover is already rendered underneath)
        if (targetIdx === 0) {
          stopVideo();
          idx = 0;
          syncUiMeta(0);
          layer.classList.remove('is-visible');
          if (active && (!isManual || !userPaused)) scheduleNext();
          return;
        }

        // Keep the previous slide crisp while fetching an uncached slide (prevents dark/blank flash)
        if (!loadedImages.has(entry.u)) {
          syncUiMeta(targetIdx);
          wrap.classList.add('is-slide-loading');
          loadImage(entry.u).then(() => {
            if (!active || token !== transitionToken) return;
            commitImageSlide(targetIdx, entry, isManual);
          });
          return;
        }

        commitImageSlide(targetIdx, entry, isManual);
      };

      const activate = (startOnSlide = 0) => {
        if (active) return;
        active = true;
        buildDom();
        wrap.classList.add('is-preview-active');
        // Do NOT prefetch Slide 2 on initial hover — wait 1.8s in scheduleNext()!
        showSlide(startOnSlide, false);
      };

      const deactivate = () => {
        clearTimeout(hoverDelayTimer);
        hoverDelayTimer = 0;
        transitionToken++;
        if (!active) return;
        active = false;
        clearTimers();
        stopVideo();
        userPaused = false;
        if (pauseBtn) {
          pauseBtn.setAttribute('aria-pressed', 'false');
          pauseBtn.setAttribute('aria-label', 'Pause preview auto-advance');
          pauseBtn.textContent = '❚❚';
        }
        wrap.classList.remove('is-preview-active');
        if (layer) layer.classList.remove('is-visible');
        idx = 0;
        syncUiMeta(0);
      };

      // Add a discreet touch-only preview trigger on non-hover devices
      const touchBtn = document.createElement('button');
      touchBtn.type = 'button';
      touchBtn.className = 'card-pv-touch-btn';
      touchBtn.setAttribute('aria-label', `Preview all ${total} slides`);
      touchBtn.textContent = `Slides (${total})`;
      touchBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        activate(1);
      });
      wrap.appendChild(touchBtn);

      wrap.addEventListener('pointerenter', (e) => {
        if (e.pointerType !== 'mouse' && !canHoverFine()) return;
        clearTimeout(hoverDelayTimer);
        hoverDelayTimer = setTimeout(() => activate(0), CONTROLS_REVEAL_DELAY_MS);
      });

      wrap.addEventListener('pointerleave', deactivate);

      wrap.addEventListener('focusin', (e) => {
        if (e.target && e.target.closest('.card-pv-controls')) return;
      });
      wrap.addEventListener('focusout', (e) => {
        if (!wrap.contains(e.relatedTarget)) deactivate();
      });
    };

    hoverCards.forEach(initCardPreview);
  }

  // Gated Setup Hub delivery unlock (/p/<slug>/setup/) — never exposes paid URLs in public HTML
  const setupPanel = document.getElementById('setup-delivery-panel');
  if (setupPanel && window.fetch) {
    const slug = setupPanel.getAttribute('data-setup-slug') || '';
    const itemName = setupPanel.getAttribute('data-setup-name') || slug;
    const msgEl = document.getElementById('setup-delivery-msg');
    const actsEl = document.getElementById('setup-delivery-actions');
    const safeUrl = (raw) => {
      if (!raw) return '';
      const t = String(raw).trim();
      if (t.startsWith('/') || t.startsWith('#')) return t;
      try {
        const u = new URL(t, window.location.href);
        return u.protocol === 'http:' || u.protocol === 'https:' ? u.toString() : '';
      } catch {
        return '';
      }
    };
    const mkLink = (href, label, cls, external = false) => {
      const a = document.createElement('a');
      a.href = href;
      a.className = cls;
      a.textContent = label;
      if (external) {
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
      }
      return a;
    };

    if (slug && msgEl && actsEl) {
      fetch(`/api/billing/downloads/${encodeURIComponent(slug)}`, { credentials: 'same-origin' })
        .then(async (res) => {
          if (res.status === 401) return; // keep default Sign In prompt
          const data = await res.json().catch(() => ({}));
          if (res.status === 403) {
            msgEl.textContent = `We didn't find ${itemName} on this signed-in account yet. Check your Orders & Library, or use the direct 1-click link from your Etsy Download PDF.`;
            actsEl.replaceChildren(
              mkLink('/profile/?tab=library', 'View My Orders', 'btn btn-dark btn-lg'),
              mkLink('#manual-install', 'Manual Setup Steps', 'btn btn-outline btn-lg'),
            );
            return;
          }
          if (!res.ok) return;
          const seUrl = safeUrl(data.streamelements_share_url);
          const dlUrl = data.has_private_zip ? safeUrl(data.download_url) : '';
          const driveUrl = safeUrl(data.drive_zip_url);
          const buttons = [];
          if (seUrl) {
            buttons.push(mkLink(seUrl, '1-Click StreamElements Install', 'btn btn-dark btn-lg', true));
          }
          if (dlUrl) {
            buttons.push(mkLink(dlUrl, 'Download Files (.ZIP)', 'btn btn-strawberry btn-lg', false));
          }
          if (driveUrl) {
            buttons.push(mkLink(driveUrl, dlUrl ? 'Backup .ZIP Mirror' : 'Download Files (.ZIP)', 'btn btn-outline btn-lg', true));
          }
          buttons.push(mkLink('/profile/?tab=library', 'All My Orders', 'btn btn-soft btn-lg', false));
          setupPanel.classList.add('is-unlocked');
          msgEl.textContent = seUrl || dlUrl || driveUrl
            ? `Verified purchase — your install links and files for ${itemName} are unlocked below!`
            : `Verified purchase! Your files for ${itemName} are being attached — use the manual steps below or email hello@streamochi.com for quick help.`;
          actsEl.replaceChildren(...buttons);
        })
        .catch(() => {});
    }
  }

  // Silently sync header Account link when connected to MongoDB auth backend
  const navAcct = document.getElementById('nav-account-link');
  if (navAcct && window.fetch) {
    fetch('/api/auth/me', { credentials: 'same-origin' })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!data || !data.authenticated || !data.user) return;
        const u = data.user;
        const isAdmin = Array.isArray(u.roles) && (u.roles.includes('admin') || u.roles.includes('superadmin'));
        navAcct.href = isAdmin ? '/admin/' : '/profile/';
        navAcct.textContent = isAdmin ? 'Admin' : (u.display_name || 'Profile').split(' ')[0].slice(0, 14);
      })
      .catch(() => {});
  }
})();
