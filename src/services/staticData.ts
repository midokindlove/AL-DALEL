// Read-only fallback for static hosting (GitHub Pages), where /api does not exist.
// It serves the public snapshot shipped in ./data.

async function load(name: string): Promise<any> {
  const resp = await fetch(`./data/${name}.json`, { cache: 'no-cache' });
  if (!resp.ok) throw new Error(`Static data missing: ${name}`);
  return resp.json();
}

export async function staticPortal() {
  const db = await load('al-dalel-db');
  const sections = [...db.sections]
    .filter((s) => s.isVisible)
    .sort((a, b) => a.sortOrder - b.sortOrder);
  const visible = new Set(sections.map((s) => s.id));
  return {
    sections,
    siteContent: db.siteContent,
    items: db.items.filter((i: any) => i.isPublished && visible.has(i.category)),
    pages: db.pages.filter((p: any) => p.isPublished),
    settings: db.settings,
  };
}

export async function staticBlog() {
  const db = await load('al-dalel-blog');
  return {
    version: 0,
    settings: db.settings,
    categories: [...db.categories].sort((a, b) => a.sortOrder - b.sortOrder),
    posts: db.posts
      .filter((p: any) => p.isPublished)
      .sort(
        (a: any, b: any) =>
          Number(b.isPinned) - Number(a.isPinned) ||
          (b.publishedAtMs || b.updatedAtMs) - (a.publishedAtMs || a.updatedAtMs),
      ),
  };
}

let catalogPromise: Promise<any> | null = null;

export async function staticObjects(params: {
  category?: string;
  q?: string;
  page?: number;
  limit?: number;
}) {
  catalogPromise ??= load('objects-catalog').catch((err) => {
    catalogPromise = null;
    throw err;
  });
  const catalog = await catalogPromise;
  const category = params.category || 'all';
  const terms = (params.q || '').trim().toLowerCase().split(/\s+/).filter(Boolean);
  const labels = new Map<string, any>(catalog.categories.map((c: any) => [c.id, c]));
  const matches = catalog.models.filter((m: any) => {
    if (category !== 'all' && m.category !== category) return false;
    if (!terms.length) return true;
    const cat = labels.get(m.category);
    const text = [m.id, m.name, m.txd, cat?.labelAr, cat?.labelEn, ...(m.tags || [])]
      .join(' ')
      .toLowerCase();
    return terms.every((t) => text.includes(t));
  });
  const limit = Math.max(1, Math.min(120, params.limit || 48));
  const totalPages = Math.max(1, Math.ceil(matches.length / limit));
  const page = Math.min(Math.max(1, params.page || 1), totalPages);
  const items = matches.slice((page - 1) * limit, page * limit).map((m: any) => {
    const name = m.name || `Object ${m.id}`;
    const cat = labels.get(m.category);
    return {
      id: `obj-${m.id}`,
      category: 'objects',
      subType: 'building',
      titleAr: name,
      titleEn: name,
      summaryAr: '',
      summaryEn: '',
      contentText: '',
      commandSyntax: '',
      shortcuts: [cat?.labelAr, cat?.labelEn, m.name].filter(Boolean),
      codeSnippet: '',
      itemCodeId: String(m.id),
      externalUrl: `${catalog.sourceBase}${m.id}`,
      previewImageUrl: `${catalog.thumbnailBase}/${m.id}.png?v=${catalog.version}`,
      tags: m.tags || [],
      searchPriority: 70,
      isPublished: true,
      viewsCount: 0,
      downloadsCount: 0,
      authorName: 'gtastuff.com',
      authorDiscordId: 'system',
      createdAtMs: 0,
      updatedAtMs: 0,
    };
  });
  return {
    items,
    total: catalog.models.length,
    filteredTotal: matches.length,
    page,
    limit,
    totalPages,
    categories: catalog.categories,
  };
}

/** Use the snapshot only when the API route does not exist at all. */
export function orStatic<T>(request: Promise<T>, fallback: () => Promise<unknown>): Promise<T> {
  return request.catch((err: unknown) => {
    if (err instanceof Error && err.message.includes('(404)')) return fallback() as Promise<T>;
    throw err;
  });
}
