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

export async function mountCatalogue(doc, fetchData) {
  const get = id => doc.getElementById('catalogue-' + id);
  const [search, category, status, items, detail, content] =
    ['search', 'category', 'status', 'items', 'detail', 'detail-content'].map(get);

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
          content.replaceChildren(heading, photo(item), el('p', item.unit), el('strong', price(item)),
            ...description, el('p', 'Price valid until ' + expiry.format(new Date(item.valid_until)) + ' (SAST).'));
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
  } catch {
    status.textContent = 'The catalogue isn’t available yet. Please check back later.';
  }
}

if (typeof document !== 'undefined') mountCatalogue(document, path => fetch(path));
