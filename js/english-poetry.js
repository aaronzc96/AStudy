// A small, filtered PoetryDB cache for the English edition. PoetryDB's curated
// data is CC BY 4.0; the visible credit and LICENSING.md accompany its use.
const EnglishPoetry = {
  authors: [
    'Emily Dickinson', 'William Blake', 'Christina Rossetti',
    'Robert Louis Stevenson', 'William Wordsworth', 'John Keats',
    'Henry Wadsworth Longfellow'
  ],
  sourceUrl: 'https://poetrydb.org/',

  normalize(record) {
    if (!record || typeof record.title !== 'string' ||
        typeof record.author !== 'string' || !Array.isArray(record.lines)) return null;
    const title = record.title.trim();
    const author = record.author.trim();
    const lines = record.lines.filter(line => typeof line === 'string')
      .map(line => line.trim());
    const nonempty = lines.filter(Boolean);
    if (!title || !author || title.length > 120 || author.length > 80 ||
        nonempty.length < 4 || nonempty.length > 20 ||
        lines.some(line => line.length > 110)) return null;
    const full = lines.join('\n').trim();
    if (full.length > 1800) return null;
    const excerpt = nonempty.find(line => line.length >= 20 && line.length <= 90);
    if (!excerpt) return null;
    return {
      title, author, excerpt, full,
      source: 'PoetryDB', sourceUrl: this.sourceUrl
    };
  },

  quoteFrom(poem) {
    const line = poem.full.split('\n').find(text =>
      text.length >= 20 && text.length <= 72 &&
      /\b(sun|sky|light|love|hope|wind|rain|sea|moon|flower|spring|summer|day|night|heart|dream|star|peace|garden|morning)\b/i.test(text)
    );
    if (!line) return null;
    const text = line.replace(/[\p{P}\p{S}\s]+$/gu, '').trim();
    return text.length >= 12 ? {
      text, title: poem.title, author: poem.author, source: 'PoetryDB'
    } : null;
  },

  async refresh() {
    if (!navigator.onLine) return;
    const now = Date.now();
    const date = new Date(now);
    const today = `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
    let lastFetch = '', lastAttempt = 0;
    try {
      lastFetch = localStorage.getItem('en_poetry_last_fetch') || '';
      lastAttempt = Number(localStorage.getItem('en_poetry_last_attempt')) || 0;
    } catch (e) { /* Keep the current session working without storage. */ }
    if (lastFetch === today || now - lastAttempt < 3600000) return;
    try { localStorage.setItem('en_poetry_last_attempt', String(now)); } catch (e) { /* Ignore. */ }

    const author = this.authors[Math.floor(Math.random() * this.authors.length)];
    const url = `${this.sourceUrl}author,linecount,random/${encodeURIComponent(author)};4-20;5`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    try {
      const response = await fetch(url, {
        signal: controller.signal, credentials: 'omit', cache: 'no-store'
      });
      if (!response.ok) return;
      const records = await response.json();
      if (!Array.isArray(records)) return;
      const fresh = records.map(record => this.normalize(record)).filter(Boolean);
      if (!fresh.length) return;
      const cached = await Storage.get('online_poems_en');
      const seen = new Set();
      const poems = [...fresh, ...(Array.isArray(cached) ? cached : [])]
        .filter(poem => {
          const id = `${poem.title}\u0000${poem.author}`;
          if (seen.has(id)) return false;
          seen.add(id);
          return true;
        }).slice(0, 30);
      if (!(await Storage.set('online_poems_en', poems))) return;
      const quotes = fresh.map(poem => this.quoteFrom(poem)).filter(Boolean);
      if (quotes.length) {
        let previous = [];
        try { previous = JSON.parse(localStorage.getItem('en_quote_pool') || '[]'); } catch (e) { /* Ignore. */ }
        const unique = new Set();
        const merged = [...quotes, ...(Array.isArray(previous) ? previous : [])]
          .filter(quote => {
            if (!quote || unique.has(quote.text)) return false;
            unique.add(quote.text);
            return true;
          }).slice(0, 20);
        try { localStorage.setItem('en_quote_pool', JSON.stringify(merged)); } catch (e) { /* Ignore. */ }
      }
      try { localStorage.setItem('en_poetry_last_fetch', today); } catch (e) { /* Ignore. */ }
    } catch (e) {
      // The bundled English poems and phrases remain available offline.
    } finally {
      clearTimeout(timer);
    }
  }
};
