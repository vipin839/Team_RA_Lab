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
    p = fetch(url, { signal: AbortSignal.timeout(30000) }).then((r) => { if (!r.ok) throw new Error(`${r.status} for ${url}`); return r.json(); });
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
  let current: [string, string] = [box.dataset.src!, box.dataset.colors!];
  const note = $('[data-note]', stage), retry = $<HTMLButtonElement>('[data-retry]', stage);
  const say = (text: string, again = false) => { if (note) note.textContent = text; if (retry) retry.hidden = !again; };
  const ready = (on: boolean) => $$<HTMLButtonElement>('[data-act]', stage).forEach((b) => { b.disabled = !on; });
  ready(false);

  const sync = () => {
    const b = act('spin');
    if (b && mol) b.textContent = mol.spinning ? 'Pause rotation' : 'Start rotation';
    const m = act('mode');
    if (m) { m.setAttribute('aria-pressed', String(backbone)); }
  };
  const fail = () => {
    box.classList.remove('live');
    stage.classList.add('no-3d');
    ready(false);
    say(mol ? 'The 3D view could not load. This is a still image.' : 'This browser cannot show the 3D view. This is a still image.', !!mol);
  };
  const show = async (url: string, colors: string) => {
    const mine = ++ticket;
    current = [url, colors];
    ready(false);
    say('');
    // Only worth saying when the wait is long enough to notice.
    const slow = window.setTimeout(() => { if (mine === ticket) say('Loading 3D view'); }, 500);
    try {
      mol ??= new Molecule(canvas);
      const data = await getData(url);
      if (mine !== ticket) return;
      if (mol.lost) throw new Error('the graphics context is lost');
      mol.onchange = sync;
      mol.onlost = fail;
      mol.onrestored = () => { stage.classList.remove('no-3d'); box.classList.add('live'); ready(true); say(''); };
      mol.load(data, JSON.parse(colors || '{}'), backbone ? 'backbone' : 'atoms');
      mol.draw();
      stage.classList.remove('no-3d');
      box.classList.add('live');
      ready(true);
      say('');
      sync();
    } catch (e) { console.warn('3D view unavailable, showing the still image.', e); if (mine === ticket) fail(); } finally { clearTimeout(slow); }
  };

  retry?.addEventListener('click', async () => {
    await show(...current);
    // The button is gone after a success, so hand the keyboard focus on.
    if (document.activeElement === document.body) (retry.hidden ? $<HTMLButtonElement>('[data-act]:not(:disabled)', stage) : retry)?.focus();
  });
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

// Lists that move by themselves on phones and tablets
for (const bar of $$('[data-slide-bar]')) {
  const list = bar.previousElementSibling as HTMLElement;
  const cards = [...list.children] as HTMLElement[];
  const segments = [...bar.querySelectorAll('i')];
  const pause = $('[data-slide="pause"]', bar)!;
  let paused = false, held = false, seen = false, at = 0;
  // Where the list rests for each card. The last ones may share the end position.
  const stop = (i: number) => Math.min(cards[i].offsetLeft - cards[0].offsetLeft, list.scrollWidth - list.clientWidth);
  const paint = () => {
    segments.forEach((s, i) => { s.hidden = i > 0 && stop(i) === stop(i - 1); s.classList.toggle('done', i < at); s.classList.toggle('now', i === at); });
    bar.classList.toggle('running', seen && !paused && !held);
  };
  const go = (i: number) => {
    const to = (i + cards.length) % cards.length;
    at = cards.findIndex((_, j) => stop(j) === stop(to));
    list.scrollTo({ left: stop(at), behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    paint();
  };
  // On wider screens the last cards show together, so the list starts again from there.
  const next = () => go(at + 1 < cards.length && stop(at + 1) > stop(at) ? at + 1 : 0);
  bar.addEventListener('animationend', next);
  $('[data-slide="prev"]', bar)!.addEventListener('click', () => go(at - 1));
  $('[data-slide="next"]', bar)!.addEventListener('click', next);
  pause.addEventListener('click', () => { paused = !paused; pause.setAttribute('aria-label', paused ? 'Play' : 'Pause'); bar.classList.toggle('paused', paused); paint(); });
  // Wait while someone touches, points at or tabs through the cards.
  const hold = (on: boolean) => { held = on; paint(); };
  list.addEventListener('touchstart', () => hold(true), { passive: true });
  for (const end of ['touchend', 'touchcancel']) list.addEventListener(end, () => hold(false));
  list.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') hold(true); });
  list.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') hold(false); });
  list.addEventListener('focusin', (e) => { if ((e.target as Element).matches(':focus-visible')) { hold(true); go(cards.findIndex((c) => c.contains(e.target as Node))); } });
  list.addEventListener('focusout', () => hold(false));
  // After a swipe, continue from the card that is showing.
  let settle = 0;
  list.addEventListener('scroll', () => {
    clearTimeout(settle);
    settle = window.setTimeout(() => {
      if (Math.abs(stop(at) - list.scrollLeft) < 8) return;
      at = cards.reduce((best, _, i) => Math.abs(stop(i) - list.scrollLeft) < Math.abs(stop(best) - list.scrollLeft) ? i : best, 0);
      paint();
    }, 150);
  }, { passive: true });
  new IntersectionObserver(([e]) => { seen = e.isIntersecting; paint(); }, { threshold: 0.5 }).observe(list);
  new ResizeObserver(() => { at = cards.findIndex((_, j) => stop(j) === stop(at)); paint(); }).observe(list);
  paint();
}

// Research figures at full size
for (const b of $$('[data-zoom]')) {
  b.addEventListener('click', () => {
    const d = document.createElement('dialog');
    d.className = 'zoom';
    d.setAttribute('aria-label', 'Larger figure');
    const close = document.createElement('button'), pan = document.createElement('div');
    close.className = 'btn';
    close.textContent = 'Close';
    close.addEventListener('click', () => d.close());
    pan.tabIndex = 0;
    pan.setAttribute('role', 'group');
    pan.setAttribute('aria-label', 'Figure, scroll to see all of it');
    pan.append($('img', b.parentElement!)!.cloneNode());
    d.append(close, pan);
    d.addEventListener('close', () => { d.remove(); b.focus(); });
    document.body.append(d);
    d.showModal();
  });
}

// Publication search
const pubs = $('[data-pubs]');
if (pubs) {
  const form = $<HTMLFormElement>('form', pubs)!;
  const q = $<HTMLInputElement>('[name=q]', form)!;
  const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/γ/g, 'gamma');
  // Punctuation never decides a match: cryoEM finds cryo-EM, and "Anand, R." finds Anand R.
  const tidy = (s: string) => fold(s).replace(/[-\u2010-\u2013.’']/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ');
  const items = $$('li[data-topic]', pubs).map((el) => ({ el, by: ` ${tidy($('.paper-authors', el)!.textContent!)} `, text: tidy(`${el.textContent} ${el.dataset.extra}`) + ' ' + fold(el.textContent!).replace(/[^\p{L}\p{N}]+/gu, ' ') }));
  const list = $('.years', pubs)!;
  const more = $<HTMLButtonElement>('[data-more]', pubs)!;
  const STEP = 12;
  // Kept in the history entry, so a reload or Back shows as many papers as before.
  let limit = Math.max(STEP, Number(history.state?.limit) || STEP);
  const topic = () => $<HTMLInputElement>('[name=topic]:checked', form)!.value;
  const apply = () => {
    // "Singh J" is one author, not the word Singh and any letter j.
    const authors: string[] = [];
    const words = tidy(q.value).replace(/(\p{L}{2,}) \p{L}(?= |$)/gu, (m) => (items.some(({ by }) => by.includes(` ${m}`)) ? (authors.push(` ${m}`), '') : m)).split(' ').filter((w) => w && !/^(dr|prof)$/.test(w));
    const t = topic();
    let n = 0;
    for (const { el, by, text } of items) {
      const ok = (!t || el.dataset.topic === t) && words.every((w) => text.includes(w)) && authors.every((a) => by.includes(a));
      if (ok) n++;
      el.hidden = !ok;
      el.toggleAttribute('data-cut', ok && n > limit);
    }
    $$('[data-year]', pubs).forEach((y) => {
      y.hidden = !$('li:not([hidden])', y);
      y.toggleAttribute('data-cut', !$('li:not([hidden], [data-cut])', y));
      const first = $('li:not([hidden])', y);
      $$('li', y).forEach((li) => li.classList.toggle('first', li === first));
    });
    $('[data-empty]', pubs)!.hidden = n > 0;
    more.hidden = n <= limit;
    more.textContent = `Show ${Math.min(STEP, n - limit)} more`;
    $('[data-count]', pubs)!.textContent = n > limit ? `Showing ${limit} of ${n} papers` : `${n} ${n === 1 ? 'paper' : 'papers'}`;
    if (!document.documentElement.dataset.preview) {
      const u = new URL(location.href);
      for (const [k, v] of [['q', q.value.trim()], ['topic', t]]) v ? u.searchParams.set(k, v) : u.searchParams.delete(k);
      history.replaceState({ limit }, '', u);
    }
  };
  // On phones the topics are one sideways row: bring the chosen one into view.
  const showChip = () => {
    const chip = $('[name=topic]:checked', form)!.closest('label')!, row = chip.parentElement!;
    row.scrollLeft += chip.getBoundingClientRect().left - row.getBoundingClientRect().left - 60;
  };
  const params = new URLSearchParams(location.search);
  q.value = params.get('q') ?? q.value;
  const wanted = $$<HTMLInputElement>('[name=topic]', form).find((r) => r.value === params.get('topic'));
  if (wanted) wanted.checked = true;
  form.addEventListener('input', (e) => {
    limit = STEP;
    apply();
    // Results always start in view, even when the topic was changed far down the list.
    if (list.getBoundingClientRect().top < 0) list.scrollIntoView();
    if ((e.target as Element).matches('[name=topic]')) showChip();
  });
  more.addEventListener('click', () => {
    const from = limit;
    limit += STEP;
    apply();
    // Keep keyboard users in place: continue from the first paper just added.
    items.filter(({ el }) => !el.hidden)[from]?.el.querySelector('a')?.focus({ preventScroll: true });
  });
  form.addEventListener('submit', (e) => { e.preventDefault(); apply(); });
  $('[data-clear]', pubs)!.addEventListener('click', () => { form.reset(); q.value = ''; limit = STEP; apply(); showChip(); q.focus(); });
  apply();
  showChip();
  // In the single-file preview, "papers on this topic" links set the filter directly.
  document.addEventListener('click', (e) => {
    const t = (e.target as Element).closest<HTMLElement>('a[data-topic-link]')?.dataset.topicLink;
    const r = t && $$<HTMLInputElement>('[name=topic]', form).find((x) => x.value === t);
    if (r) { r.checked = true; q.value = ''; limit = STEP; apply(); requestAnimationFrame(showChip); }
  });
}

// Copy the email address
for (const b of $$<HTMLButtonElement>('[data-copy]')) {
  const label = b.textContent!;
  const status = $('[data-copy-status]');
  let timer = 0;
  b.addEventListener('click', async () => {
    let msg = 'Email copied';
    try { await navigator.clipboard.writeText(b.dataset.copy!); } catch { msg = 'Copy failed. Select the email address instead.'; }
    b.textContent = msg;
    if (status) status.textContent = msg;
    clearTimeout(timer);
    timer = window.setTimeout(() => { b.textContent = label; if (status) status.textContent = ''; }, 2500);
  });
}
