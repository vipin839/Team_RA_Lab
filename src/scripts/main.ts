import { Molecule, type StructureData } from './molecule';

const $ = <T extends Element = HTMLElement>(s: string, r: ParentNode = document) => r.querySelector<T>(s);
const $$ = <T extends Element = HTMLElement>(s: string, r: ParentNode = document) => [...r.querySelectorAll<T>(s)];

// Menu on small screens
const menu = $<HTMLButtonElement>('.menu-btn');
const setMenu = (open: boolean) => { menu?.setAttribute('aria-expanded', String(open)); if (menu) menu.textContent = open ? 'Close' : 'Menu'; };
menu?.addEventListener('click', () => setMenu(menu.getAttribute('aria-expanded') !== 'true'));
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && menu?.getAttribute('aria-expanded') === 'true') { setMenu(false); menu.focus(); } });
$('#site-nav')?.addEventListener('click', () => setMenu(false));

// Molecules
const cache = new Map<string, Promise<StructureData>>();
const getData = (url: string) => {
  let p = cache.get(url);
  if (!p) {
    p = fetch(url).then((r) => { if (!r.ok) throw new Error(`${r.status} for ${url}`); return r.json(); });
    p.catch(() => cache.delete(url));
    cache.set(url, p);
  }
  return p;
};

for (const stage of $$('[data-stage]')) {
  const box = $('[data-viewer]', stage)!;
  const canvas = $<HTMLCanvasElement>('canvas', box)!;
  const poster = $<HTMLImageElement>('.poster', box)!;
  const act = (n: string) => $<HTMLButtonElement>(`[data-act="${n}"]`, stage);
  const base = box.dataset.src!.replace(/[^/]+$/, '');
  let mol: Molecule | undefined;
  let backbone = false;
  let ticket = 0;

  const sync = () => {
    const b = act('spin');
    if (b && mol) b.textContent = mol.spinning ? 'Pause rotation' : 'Start rotation';
    const m = act('mode');
    if (m) { m.setAttribute('aria-pressed', String(backbone)); }
  };
  const fail = () => { box.classList.remove('live'); stage.classList.add('no-3d'); };
  const show = async (url: string, colors: string) => {
    const mine = ++ticket;
    try {
      mol ??= new Molecule(canvas);
      const data = await getData(url);
      if (mine !== ticket) return;
      if (mol.lost) throw new Error('the graphics context is lost');
      mol.onchange = sync;
      mol.onlost = fail;
      mol.onrestored = () => { stage.classList.remove('no-3d'); box.classList.add('live'); };
      mol.load(data, JSON.parse(colors || '{}'), backbone ? 'backbone' : 'atoms');
      mol.draw();
      stage.classList.remove('no-3d');
      box.classList.add('live');
      sync();
    } catch (e) { console.warn('3D view unavailable, showing the still image.', e); if (mine === ticket) fail(); }
  };

  act('spin')?.addEventListener('click', () => mol?.toggle());
  act('turn')?.addEventListener('click', () => mol?.turn(30));
  act('tilt')?.addEventListener('click', () => mol?.turn(30, 1));
  act('in')?.addEventListener('click', () => mol?.setZoom(mol.zoom * 1.25));
  act('out')?.addEventListener('click', () => mol?.setZoom(mol.zoom / 1.25));
  act('mode')?.addEventListener('click', () => { backbone = !backbone; mol?.setMode(backbone ? 'backbone' : 'atoms'); sync(); });

  // Load when the viewer is about to come into view.
  const io = new IntersectionObserver((es) => {
    if (!es.some((e) => e.isIntersecting)) return;
    io.disconnect();
    if (!box.classList.contains('live') && ticket === 0) show(box.dataset.src!, box.dataset.colors!);
  }, { rootMargin: '300px' });
  io.observe(box);

  if (stage.matches('[data-explorer]')) {
    const buttons = $$<HTMLButtonElement>('[data-id]', stage);
    const pick = (id: string, remember = true) => {
      const b = buttons.find((q) => q.dataset.id === id);
      if (!b) return;
      buttons.forEach((q) => q.setAttribute('aria-pressed', String(q === b)));
      $$('[data-info]', stage).forEach((a) => { a.hidden = a.dataset.info !== id; });
      // Hide the previous still until the new one is there, so a name never sits beside another molecule.
      box.classList.add('waiting');
      poster.onload = poster.onerror = () => box.classList.remove('waiting');
      poster.src = poster.getAttribute('src')!.replace(/[^/]+$/, `${id}.webp`);
      if (poster.complete && poster.naturalWidth) box.classList.remove('waiting');
      // Bring the choice into view inside the picker only; scrollIntoView could move the page.
      const list = b.parentElement!, r = b.getBoundingClientRect(), l = list.getBoundingClientRect();
      list.scrollLeft += r.left + r.width / 2 - l.left - l.width / 2;
      if (r.top < l.top || r.bottom > l.bottom) list.scrollTop += r.top + r.height / 2 - l.top - l.height / 2;
      poster.alt = b.dataset.label!;
      box.classList.remove('live');
      show(`${base}${id}.json`, b.dataset.colors!);
      if (remember && !document.documentElement.dataset.preview) history.replaceState(null, '', `#${id}`);
    };
    buttons.forEach((b) => b.addEventListener('click', () => pick(b.dataset.id!)));
    const fromHash = () => pick(location.hash.slice(1).toLowerCase(), false);
    addEventListener('hashchange', fromHash);
    if (location.hash) fromHash();
    // In the single-file preview, links elsewhere on the page choose a structure directly.
    document.addEventListener('click', (e) => {
      const id = (e.target as Element).closest<HTMLElement>('a[data-pick]')?.dataset.pick;
      if (id) pick(id, false);
    });
  }
}

// Publication search
const pubs = $('[data-pubs]');
if (pubs) {
  const form = $<HTMLFormElement>('form', pubs)!;
  const q = $<HTMLInputElement>('[name=q]', form)!;
  const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const items = $$('li[data-topic]', pubs).map((el) => ({ el, text: fold(el.textContent!.replace(/\s+/g, ' ')) }));
  const more = $<HTMLButtonElement>('[data-more]', pubs)!;
  const STEP = 12;
  // Kept in the history entry, so a reload or Back shows as many papers as before.
  let limit = Math.max(STEP, Number(history.state?.limit) || STEP);
  const topic = () => $<HTMLInputElement>('[name=topic]:checked', form)!.value;
  const apply = () => {
    const words = fold(q.value).split(/\s+/).filter(Boolean);
    const t = topic();
    let n = 0;
    for (const { el, text } of items) {
      const ok = (!t || el.dataset.topic === t) && words.every((w) => text.includes(w));
      if (ok) n++;
      el.hidden = !ok;
      el.toggleAttribute('data-cut', ok && n > limit);
    }
    $$('[data-year]', pubs).forEach((y) => {
      y.hidden = !$('li:not([hidden])', y);
      y.toggleAttribute('data-cut', !$('li:not([hidden], [data-cut])', y));
    });
    $('[data-empty]', pubs)!.hidden = n > 0;
    more.hidden = n <= limit;
    $('[data-count]', pubs)!.textContent = n === items.length ? `${n} papers` : `${n} of ${items.length} papers`;
    if (!document.documentElement.dataset.preview) {
      const u = new URL(location.href);
      for (const [k, v] of [['q', q.value.trim()], ['topic', t]]) v ? u.searchParams.set(k, v) : u.searchParams.delete(k);
      history.replaceState({ limit }, '', u);
    }
  };
  const params = new URLSearchParams(location.search);
  q.value = params.get('q') ?? q.value;
  const wanted = $$<HTMLInputElement>('[name=topic]', form).find((r) => r.value === params.get('topic'));
  if (wanted) wanted.checked = true;
  form.addEventListener('input', () => { limit = STEP; apply(); });
  more.addEventListener('click', () => {
    const from = limit;
    limit += STEP;
    apply();
    // Keep keyboard users in place: continue from the first paper just added.
    items.filter(({ el }) => !el.hidden)[from]?.el.querySelector('a')?.focus({ preventScroll: true });
  });
  form.addEventListener('submit', (e) => { e.preventDefault(); apply(); });
  $('[data-clear]', pubs)!.addEventListener('click', () => { form.reset(); q.value = ''; limit = STEP; apply(); q.focus(); });
  apply();
  // In the single-file preview, "papers on this topic" links set the filter directly.
  document.addEventListener('click', (e) => {
    const t = (e.target as Element).closest<HTMLElement>('a[data-topic-link]')?.dataset.topicLink;
    const r = t && $$<HTMLInputElement>('[name=topic]', form).find((x) => x.value === t);
    if (r) { r.checked = true; q.value = ''; limit = STEP; apply(); }
  });
}

// Copy the email address
for (const b of $$<HTMLButtonElement>('[data-copy]')) {
  const label = b.textContent!;
  const status = $('[data-copy-status]');
  let timer = 0;
  b.addEventListener('click', async () => {
    let msg = 'Copied';
    try { await navigator.clipboard.writeText(b.dataset.copy!); } catch { msg = 'Copy failed. Select the address instead.'; }
    b.textContent = msg;
    if (status) status.textContent = msg;
    clearTimeout(timer);
    timer = window.setTimeout(() => { b.textContent = label; if (status) status.textContent = ''; }, 2500);
  });
}
