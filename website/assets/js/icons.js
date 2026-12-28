/**
 * Streamochi Icons (/icons/) lightweight UI interactions:
 *  - Hub style filter pills + live search
 *  - Icon sample wall live search + wallpaper theme backdrop switcher
 */
(() => {
  // 1. Hub page filtering & search
  const grid = document.getElementById('icons-grid');
  const filterBtns = document.querySelectorAll('[data-icon-filter]');
  const hubSearch = document.getElementById('icon-hub-search');
  const emptyEl = document.getElementById('icons-empty-filter');
  let activeStyle = 'all';

  const applyHubFilters = () => {
    if (!grid) return;
    const q = (hubSearch?.value || '').trim().toLowerCase();
    let visible = 0;
    grid.querySelectorAll('[data-icon-styles]').forEach((card) => {
      const styles = (card.getAttribute('data-icon-styles') || '').split(/\s+/);
      const hay = card.getAttribute('data-icon-search') || '';
      const ok = (activeStyle === 'all' || styles.includes(activeStyle)) && (!q || hay.includes(q));
      card.hidden = !ok;
      if (ok) visible += 1;
    });
    if (emptyEl) emptyEl.hidden = visible > 0;
  };

  filterBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      activeStyle = btn.getAttribute('data-icon-filter') || 'all';
      filterBtns.forEach((b) => b.setAttribute('aria-selected', b === btn ? 'true' : 'false'));
      applyHubFilters();
    });
  });
  if (hubSearch) hubSearch.addEventListener('input', applyHubFilters);

  // 2. Pack page sample icon wall search & wallpaper backdrop toggle
  const wall = document.getElementById('icon-sample-wall');
  const sampleSearch = document.getElementById('icon-sample-search');
  const wpBtns = document.querySelectorAll('[data-wp]');

  wpBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const wp = btn.getAttribute('data-wp') || 'light';
      if (wall) wall.className = `icon-wall wp-${wp}`;
      wpBtns.forEach((b) => b.classList.toggle('active', b === btn));
    });
  });

  if (sampleSearch && wall) {
    sampleSearch.addEventListener('input', () => {
      const q = sampleSearch.value.trim().toLowerCase();
      wall.querySelectorAll('.icon-sample-tile').forEach((tile) => {
        const name = tile.getAttribute('data-icon-name') || '';
        tile.hidden = Boolean(q && !name.includes(q));
      });
    });
  }

  // 3. Single Icons directory (/icons/browse/) category + search filtering
  const singleCatBtns = document.querySelectorAll('[data-single-cat]');
  const singleSearch = document.getElementById('single-icons-search');
  const singleEmpty = document.getElementById('single-empty');
  let activeCat = 'all';

  const applySingleFilters = () => {
    if (!wall || (!singleCatBtns.length && !singleSearch)) return;
    const q = (singleSearch?.value || '').trim().toLowerCase();
    let visible = 0;
    wall.querySelectorAll('[data-single-tile]').forEach((tile) => {
      const cat = tile.getAttribute('data-cat') || '';
      const name = tile.getAttribute('data-icon-name') || '';
      const ok = (activeCat === 'all' || cat === activeCat) && (!q || name.includes(q));
      tile.hidden = !ok;
      if (ok) visible += 1;
    });
    if (singleEmpty) singleEmpty.hidden = visible > 0;
  };

  singleCatBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      activeCat = btn.getAttribute('data-single-cat') || 'all';
      singleCatBtns.forEach((b) => b.setAttribute('aria-selected', b === btn ? 'true' : 'false'));
      applySingleFilters();
    });
  });
  if (singleSearch) singleSearch.addEventListener('input', applySingleFilters);
})();
