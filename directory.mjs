function normalized(value) {
  return String(value ?? '').normalize('NFKC').trim().toLowerCase();
}

export function directoryEntries(data) {
  if (!Array.isArray(data?.food) || !Array.isArray(data?.groceries)) throw new Error('Directory data is missing');
  const entries = [];
  for (const [category, records] of [['food', data.food], ['grocery', data.groceries]]) {
    for (const row of records) {
      if (!row || typeof row.name !== 'string' || !row.name.trim() ||
          typeof row.area !== 'string' || !row.area.trim()) continue;
      entries.push({ name: row.name.trim(), area: row.area.trim(), category,
        address: typeof row.address === 'string' ? row.address.trim() : '' });
    }
  }
  return entries.sort((a, b) => a.name.localeCompare(b.name, 'en-ZA') || a.area.localeCompare(b.area, 'en-ZA'));
}

export function filterDirectory(entries, { query = '', category = '', area = '' } = {}) {
  const terms = normalized(query).split(/\s+/).filter(Boolean);
  return entries.filter(entry => {
    if (category && category !== entry.category) return false;
    if (area && normalized(area) !== normalized(entry.area)) return false;
    const search = normalized([entry.name, entry.area, entry.address].join(' '));
    return terms.every(term => search.includes(term));
  });
}

function localText(doc, tag, value) {
  const node = doc.createElement(tag);
  node.textContent = value;
  return node;
}

export async function mountDirectory(doc, fetchData) {
  const get = id => doc.getElementById(id);
  const [search, category, area, status, results] =
    ['search', 'category', 'area', 'status', 'results'].map(key => get('directory-' + key));

  try {
    const response = await fetchData('/data/local-merchant-prospects.json');
    if (!response.ok) throw new Error('Listing fetch failed');
    const entries = directoryEntries(await response.json());
    const names = [...new Set(entries.map(entry => entry.area))].sort((a, b) => a.localeCompare(b, 'en-ZA'));
    for (const name of names) {
      const option = localText(doc, 'option', name);
      option.value = name;
      area.append(option);
    }

    const render = () => {
      const matches = filterDirectory(entries, { query: search.value, category: category.value, area: area.value });
      const cards = matches.map(entry => {
        const card = doc.createElement('li');
        card.append(localText(doc, 'small', entry.category === 'food' ? 'Food' : 'Groceries'),
          localText(doc, 'h2', entry.name), localText(doc, 'p', entry.area));
        if (entry.address) card.append(localText(doc, 'p', entry.address));
        return card;
      });
      results.replaceChildren(...cards);
      status.textContent = matches.length
        ? matches.length + (matches.length === 1 ? ' business found.' : ' businesses found.')
        : 'No businesses match. Try another search or clear a filter.';
    };
    for (const control of [search, category, area]) control.disabled = false;
    search.addEventListener('input', render);
    category.addEventListener('change', render);
    area.addEventListener('change', render);
    render();
  } catch {
    status.textContent = 'The directory couldn’t load. Refresh to try again.';
  }
}

if (typeof document !== 'undefined') mountDirectory(document, globalThis.fetch);
