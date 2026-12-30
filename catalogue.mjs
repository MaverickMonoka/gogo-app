const rand = new Intl.NumberFormat('en-ZA', { style: 'currency', currency: 'ZAR' });
const expiry = new Intl.DateTimeFormat('en-ZA', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Johannesburg' });
const normalized = value => String(value ?? '').normalize('NFKC').trim().toLowerCase();

export function filterProducts(products, query, category) {
  const terms = normalized(query).split(/\s+/).filter(Boolean);
  return products.filter(item => {
    if (category && item.category !== category) return false;
    const searchable = normalized([item.name, item.unit, item.description].join(' '));
    return terms.every(term => searchable.includes(term));
  });
}

const listKey = 'gogo-moratiwa-shopping-list-v1';

export function currentBasket(products, saved, now = Date.now()) {
  const rows = [];
  let total = 0;
  const seen = new Set();
  for (const product of products) {
    const id = String(product.id);
    if (!/^\d+$/.test(id) || seen.has(id)) continue;
    const quantity = Object.hasOwn(saved, id) ? saved[id] : 0;
    const validUntil = Date.parse(product.valid_until);
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 25 ||
      !Number.isFinite(validUntil) || validUntil <= now ||
      !Number.isSafeInteger(product.price_cents) || product.price_cents < 0) continue;
    const subtotal = quantity * product.price_cents;
    if (!Number.isSafeInteger(total + subtotal)) continue;
    seen.add(id);
    total += subtotal;
    rows.push({ product, quantity, subtotal });
  }
  return { rows, total };
}

export async function mountCatalogue(doc, fetchData, storage = null) {
  const get = id => doc.getElementById('catalogue-' + id);
  const [search, category, status, items, detail, content] =
    ['search', 'category', 'status', 'items', 'detail', 'detail-content'].map(get);

  let saved = Object.create(null);
  try {
    const parsed = JSON.parse(storage?.getItem(listKey) || '{}');
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) saved = parsed;
  } catch {}

  const el = (tag, label) => {
    const node = doc.createElement(tag);
    node.textContent = label ?? '';
    return node;
  };
  const price = item => rand.format(item.price_cents / 100);
  const photo = item => {
    const img = el('img');
    img.alt = item.name;
    img.loading = 'lazy';
    img.referrerPolicy = 'no-referrer';
    img.addEventListener('error', () => img.replaceWith(el('p', 'Product photo unavailable')));
    img.src = item.image_url;
    return img;
  };

  try {
    const response = await fetchData('/api/catalogue');
    if (!response.ok) throw new Error('Catalogue unavailable');
    const { products } = await response.json();
    if (!Array.isArray(products)) throw new Error('Catalogue data missing');
    if (!products.length) {
      status.textContent = 'No approved products yet. Prices and photos will appear after verification.';
      return;
    }
    for (const name of [...new Set(products.map(item => item.category))].sort()) {
      const option = el('option', name);
      option.value = name;
      category.append(option);
    }
    const basket = get('basket');
    const lines = get('basket-lines');
    const totalText = get('basket-total');
    const check = get('check-estimate');
    const estimate = get('estimate');
    let revision = 0;
    check?.addEventListener('click', async () => {
      const { rows, total } = currentBasket(products, saved);
      const selected = rows.map(({ product, quantity }) => ({ id: Number(product.id), quantity }));
      if (!selected.length) return;
      const attempt = ++revision;
      check.disabled = true;
      estimate.textContent = 'Checking current catalogue prices…';
      try {
        const response = await fetchData('/api/estimate', {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ items: selected })
        });
        const result = await response.json();
        if (attempt !== revision) return;
        if (!response.ok || !Number.isSafeInteger(result.total_cents) || result.preview !== true)
          throw new Error('Estimate not available');
        const changed = result.total_cents !== total || !Array.isArray(result.items) ||
          rows.some(({ product, quantity }) => !result.items.some(item =>
            item.id === Number(product.id) && item.quantity === quantity && item.price_cents === product.price_cents));
        estimate.textContent = 'Current collection estimate: ' + rand.format(result.total_cents / 100) +
          (changed ? '. Prices changed; reload the catalogue before continuing.' : '.') +
          ' Stock must be confirmed. No order or payment created.';
      } catch {
        if (attempt === revision) estimate.textContent = 'Unable to confirm prices. Refresh the catalogue and review your list.';
      } finally {
        if (attempt === revision) check.disabled = false;
      }
    });
    const change = (product, delta) => {
      const key = String(product.id);
      const current = currentBasket([product], saved).rows[0]?.quantity ?? 0;
      const next = Math.min(25, Math.max(0, current + delta));
      if (next) saved[key] = next;
      else delete saved[key];
      try { storage?.setItem(listKey, JSON.stringify(saved)); } catch {}
      renderBasket();
    };
    const renderBasket = () => {
      const { rows, total } = currentBasket(products, saved);
      revision++;
      if (estimate) estimate.textContent = '';
      if (check) check.disabled = !rows.length || rows.length > 25;
      basket.hidden = false;
      lines.replaceChildren(...rows.map(({product, quantity, subtotal}) => {
        const li = el('li');
        const control = (label, action, disabled) => {
          const button = el('button', label);
          button.type = 'button';
          button.disabled = disabled;
          button.setAttribute('aria-label', (action > 0 ? 'Add ' : 'Remove ') + product.name);
          button.addEventListener('click', () => change(product, action));
          return button;
        };
        li.append(el('span', product.name + ' · ' + product.unit + ' × ' + quantity),
          el('strong', rand.format(subtotal / 100)), control('−', -1, false), control('+', 1, quantity >= 25));
        return li;
      }));
      const unavailable = Object.keys(saved).filter(id => !rows.some(row => String(row.product.id) === id));
      totalText.textContent = rows.length
        ? 'Estimated total: ' + rand.format(total / 100) + '. Prices subject to change.'
        : 'Your list is empty. Open a product to add it.';
      if (unavailable.length) totalText.textContent += ' Some saved items are no longer listed; review the available items.';
    };
    // Refresh expiry without contacting the store or reusing stale prices.
    doc.addEventListener('visibilitychange', () => { if (!doc.hidden) renderBasket(); });
    const render = () => {
      const matches = filterProducts(products, search.value, category.value);
      items.replaceChildren(...matches.map(item => {
        const button = el('button');
        button.type = 'button';
        button.className = 'catalogue-item';
        button.append(photo(item), el('b', item.name), el('span', item.unit), el('strong', price(item)));
        button.addEventListener('click', () => {
          const heading = el('h2', item.name);
          heading.id = 'catalogue-detail-title';
          const description = item.description ? [el('p', item.description)] : [];
          const add = el('button', 'Add to my list');
          add.type = 'button';
          add.className = 'primary';
          add.addEventListener('click', () => { change(item, 1); detail.close(); basket.scrollIntoView?.({block:'nearest'}); });
          content.replaceChildren(heading, photo(item), el('p', item.unit), el('strong', price(item)),
            ...description, el('p', 'Price valid until ' + expiry.format(new Date(item.valid_until)) + ' (SAST).'), add);
          detail.showModal();
        });
        return button;
      }));
      status.textContent = matches.length ? matches.length + (matches.length === 1 ? ' product found.' : ' products found.')
        : 'No products match those filters.';
    };
    search.disabled = category.disabled = false;
    search.addEventListener('input', render);
    category.addEventListener('change', render);
    render();
    renderBasket();
  } catch {
    status.textContent = 'The catalogue isn’t available yet. Please check back later.';
  }
}

if (typeof document !== 'undefined') {
  let storage;
  try { storage = globalThis.localStorage; } catch {}
  mountCatalogue(document, (path, options) => fetch(path, { ...options, cache: 'no-store' }), storage);
}
