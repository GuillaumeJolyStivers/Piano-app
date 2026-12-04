/**
 * Catalogue de partitions libres du Mutopia Project (www.mutopiaproject.org) : pièces avec piano, domaine
 * public ou Creative Commons. Les fichiers MIDI sont copiés avec l'app (public/mutopia/, préparés par
 * tools/mutopia/) : le site de Mutopia n'autorise pas le téléchargement depuis une autre page web.
 */

export interface MutopiaPiece {
  id: number;
  /** titre, compositeur, instrumentation, style, arrangeur, opus, date, licence */
  t: string;
  c: string;
  i: string;
  s: string;
  a?: string;
  o?: string;
  d?: string;
  l: string;
  /** niveau estimé (1 débutant … 4 avancé) et durée (s) */
  lv: number;
  du: number;
}

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const LEVELS = ['', 'Débutant', 'Élémentaire', 'Intermédiaire', 'Avancé'];
const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;

let catalog: MutopiaPiece[] | null = null;

/** Mots français → équivalents des titres (souvent en anglais, allemand ou italien) */
const SYN: Record<string, string[]> = {
  menuet: ['minuet', 'menuett', 'minuetto'], valse: ['waltz', 'walzer', 'valse'], sonate: ['sonata', 'sonatina', 'sonatine'],
  sonatine: ['sonatina', 'sonatine'], etude: ['etude', 'study', 'studie', 'studio'], berceuse: ['berceuse', 'lullaby', 'wiegenlied', 'cradle'],
  marche: ['march', 'marsch', 'marcia', 'marche'], prelude: ['prelude', 'praeludium', 'preludio'], fugue: ['fugue', 'fuga'],
  nocturne: ['nocturne', 'notturno'], polonaise: ['polonaise', 'polacca'], chanson: ['song', 'lied', 'chanson', 'canzone'],
  danse: ['dance', 'tanz', 'danza', 'danse'], noel: ['christmas', 'noel', 'weihnacht', 'carol'], ecossaise: ['ecossaise', 'scottish'],
  allemande: ['allemande'], gigue: ['gigue', 'jig', 'giga'], rondo: ['rondo', 'rondeau'], invention: ['invention'],
  impromptu: ['impromptu'], fantaisie: ['fantasia', 'fantasie', 'fantaisie', 'fantasy'], variations: ['variation', 'variazioni'],
};
const alts = (w: string) => SYN[w] ?? SYN[w.replace(/s$/, '')] ?? [w];

async function load(): Promise<MutopiaPiece[]> {
  if (catalog) return catalog;
  const r = await fetch(new URL('mutopia/catalog.json', document.baseURI));
  if (!r.ok) throw new Error('Catalogue indisponible.');
  catalog = (await r.json()) as MutopiaPiece[];
  return catalog;
}

/** Crédit à garder avec le morceau importé (exigé par les licences Creative Commons) */
export function mutopiaCredit(p: MutopiaPiece): string {
  return `Mutopia · ${p.c.replace(/\s*\(.*\)$/, '')}${p.a ? ` · ${p.a}` : ''} · ${p.l}`;
}

/**
 * Ouvre le catalogue ; `onPick` reçoit le fichier MIDI de la pièce choisie (puis la fenêtre d'import
 * MIDI habituelle prend le relais).
 */
export function initMutopia(onPick: (file: File, piece: MutopiaPiece) => void, toast: (m: string) => void) {
  const dlg = $<HTMLDialogElement>('mutopia-dialog');
  const q = $<HTMLInputElement>('mutopia-q');
  const inst = $<HTMLSelectElement>('mutopia-inst');
  const style = $<HTMLSelectElement>('mutopia-style');
  const level = $<HTMLSelectElement>('mutopia-level');
  const list = $('mutopia-list');
  const count = $('mutopia-count');
  const render = () => {
    if (!catalog) return;
    const words = norm(q.value).split(/\s+/).filter(Boolean);
    const res = catalog.filter(
      (p) =>
        (!inst.value || p.i === inst.value) &&
        (!style.value || p.s === style.value) &&
        (!level.value || p.lv <= +level.value) &&
        words.every((w) => {
          const hay = norm(`${p.t} ${p.c} ${p.o ?? ''} ${p.a ?? ''}`);
          return hay.includes(w) || alts(w).some((x) => hay.includes(x));
        }),
    );
    count.textContent = `${res.length} pièce${res.length > 1 ? 's' : ''}${res.length > 150 ? ' (150 premières affichées)' : ''}`;
    list.replaceChildren(
      ...res.slice(0, 150).map((p) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'mutopia-item';
        const h = document.createElement('b');
        h.textContent = p.t;
        const sub = document.createElement('span');
        sub.textContent = [p.c, p.i, p.s, `niveau ≈ ${(LEVELS[p.lv] ?? '').toLowerCase()}`, fmt(p.du), p.l].filter(Boolean).join(' · ');
        b.append(h, sub);
        b.addEventListener('click', async () => {
          b.disabled = true;
          try {
            const r = await fetch(new URL(`mutopia/midi/${p.id}.mid`, document.baseURI));
            if (!r.ok) throw new Error();
            const file = new File([await r.arrayBuffer()], `${p.t}.mid`, { type: 'audio/midi' });
            dlg.close();
            onPick(file, p);
          } catch {
            toast('Ce fichier MIDI est indisponible.');
          } finally {
            b.disabled = false;
          }
        });
        return b;
      }),
    );
  };
  const fill = (sel: HTMLSelectElement, values: string[], all: string) => {
    sel.replaceChildren(new Option(all, ''), ...values.map((v) => new Option(v, v)));
  };
  $('open-mutopia').addEventListener('click', async () => {
    try {
      const c = await load();
      if (!inst.options.length) {
        const byCount = (key: 'i' | 's') => {
          const n = new Map<string, number>();
          for (const p of c) n.set(p[key], (n.get(p[key]) ?? 0) + 1);
          return [...n.entries()].sort((a, b) => b[1] - a[1]).map(([v]) => v);
        };
        fill(inst, byCount('i'), 'Toutes les formations');
        inst.value = 'Piano seul';
        fill(style, byCount('s'), 'Tous les styles');
        level.replaceChildren(new Option('Tous les niveaux', ''), ...[1, 2, 3].map((k) => new Option(`Jusqu’à ${LEVELS[k].toLowerCase()}`, String(k))));
      }
      render();
      dlg.showModal();
      q.focus();
    } catch (e) {
      toast((e as Error).message);
    }
  });
  for (const el of [q, inst, style, level]) el.addEventListener(el === q ? 'input' : 'change', render);
  $('mutopia-close').addEventListener('click', () => dlg.close());
}
