import { useEffect, useMemo, useRef, useState } from 'react';
import { AISLES, fmtAmounts, fmtQty, merge, parseIngredient, type ListItem } from './lib/ingredients';
import { addDays, dayKey, download, emptyList, fromKey, SAMPLE, suggest, useData, validate, weekDays, weekOf, type Data, type PlanEntry, type Recipe } from './lib/store';

type Tab = 'week' | 'recipes' | 'shop' | 'settings';
type SetData = ReturnType<typeof useData>[1];
const TABS: { id: Tab; label: string }[] = [
  { id: 'week', label: 'Week' },
  { id: 'recipes', label: 'Recipes' },
  { id: 'shop', label: 'Shopping' },
  { id: 'settings', label: 'Settings' },
];
const btn = 'h-11 rounded-lg px-4 font-medium';
const primary = `${btn} bg-accent text-paper font-semibold`;
const ghost = `${btn} border border-line hover:border-accent`;
const field = 'h-11 w-full rounded-lg border border-line bg-paper px-3';

const dayLabel = (k: string) => fromKey(k).toLocaleDateString(undefined, { weekday: 'long' });
const shortDate = (k: string) => fromKey(k).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });

export function App() {
  const [data, setData] = useData();
  const [tab, setTab] = useState<Tab>(() => (TABS.some((t) => `#${t.id}` === location.hash) ? (location.hash.slice(1) as Tab) : 'week'));
  const today = dayKey(new Date());
  const [week, setWeek] = useState(() => weekOf(today, data.settings.weekStart));
  useEffect(() => {
    history.replaceState(null, '', `#${tab}`);
  }, [tab]);
  useEffect(() => setWeek(weekOf(today, data.settings.weekStart)), [data.settings.weekStart, today]);

  return (
    <div className="mx-auto max-w-6xl px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-28 sm:px-6">
      <header className="flex flex-wrap items-end justify-between gap-3 py-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Meals</h1>
          <p className="text-muted">Plan the week, and the shopping list writes itself.</p>
        </div>
      </header>
      <nav className="fixed inset-x-0 bottom-0 z-10 border-t border-line bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur sm:static sm:mb-5 sm:border-0 sm:bg-transparent sm:pb-0">
        <ul className="mx-auto flex max-w-6xl sm:gap-1">
          {TABS.map((t) => (
            <li key={t.id} className="flex-1 sm:flex-none">
              <button
                onClick={() => setTab(t.id)}
                aria-current={tab === t.id ? 'page' : undefined}
                className={`h-14 w-full px-3 text-sm font-medium sm:h-10 sm:rounded-lg ${tab === t.id ? 'text-accent sm:bg-accent-soft' : 'text-muted hover:text-ink'}`}
              >
                {t.label}
              </button>
            </li>
          ))}
        </ul>
      </nav>
      {tab === 'week' && <Week data={data} setData={setData} week={week} setWeek={setWeek} today={today} toRecipes={() => setTab('recipes')} />}
      {tab === 'recipes' && <Recipes data={data} setData={setData} />}
      {tab === 'shop' && <Shopping data={data} setData={setData} week={week} setWeek={setWeek} />}
      {tab === 'settings' && <Settings data={data} setData={setData} />}
    </div>
  );
}

function WeekNav({ week, setWeek }: { week: string; setWeek: (w: string) => void }) {
  return (
    <div className="flex items-center gap-2">
      <button onClick={() => setWeek(addDays(week, -7))} className={`${ghost} px-3`} aria-label="Previous week">
        ←
      </button>
      <span className="min-w-36 text-center font-medium">
        {shortDate(week)} – {shortDate(addDays(week, 6))}
      </span>
      <button onClick={() => setWeek(addDays(week, 7))} className={`${ghost} px-3`} aria-label="Next week">
        →
      </button>
    </div>
  );
}

function Week({ data, setData, week, setWeek, today, toRecipes }: { data: Data; setData: SetData; week: string; setWeek: (w: string) => void; today: string; toRecipes: () => void }) {
  const days = weekDays(week);
  const [picking, setPicking] = useState<string | null>(null);
  const recipe = (id: string | null) => data.recipes.find((r) => r.id === id);
  const setDay = (day: string, fn: (e: PlanEntry[]) => PlanEntry[]) =>
    setData((d) => {
      const entries = fn(d.plan[day] ?? []);
      const used = new Set(entries.map((e) => e.recipeId));
      return { ...d, plan: { ...d.plan, [day]: entries }, recipes: d.recipes.map((r) => (used.has(r.id) && (!r.lastPlanned || r.lastPlanned < day) ? { ...r, lastPlanned: day } : r)) };
    });
  const add = (day: string, recipeId: string | null, note = '') => setDay(day, (e) => [...e, { id: crypto.randomUUID(), recipeId, note, serves: data.settings.people }]);
  const emptyDays = days.filter((d) => !(data.plan[d] ?? []).length);
  const fill = () => {
    const used = new Set(days.flatMap((d) => (data.plan[d] ?? []).map((e) => e.recipeId ?? '')));
    const picks = suggest(data.recipes, used, emptyDays.length);
    emptyDays.forEach((d, i) => picks[i] && add(d, picks[i].id));
  };
  const copyLast = () =>
    setData((d) => {
      const plan = { ...d.plan };
      for (const day of days) if (!(plan[day] ?? []).length) plan[day] = (d.plan[addDays(day, -7)] ?? []).map((e) => ({ ...e, id: crypto.randomUUID() }));
      return { ...d, plan };
    });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <WeekNav week={week} setWeek={setWeek} />
        <div className="flex flex-wrap gap-2">
          {emptyDays.length > 0 && data.recipes.length > 0 && (
            <button onClick={fill} className={ghost}>
              Fill empty days
            </button>
          )}
          {emptyDays.length > 0 && days.some((d) => (data.plan[addDays(d, -7)] ?? []).length) && (
            <button onClick={copyLast} className={ghost}>
              Same as last week
            </button>
          )}
        </div>
      </div>
      {data.recipes.length === 0 && (
        <div className="rounded-xl border border-dashed border-line p-6">
          <p>
            Add a few recipes you cook often and Meals can plan the week for you.{' '}
            <button onClick={toRecipes} className="font-medium text-accent underline">
              Go to recipes
            </button>
          </p>
        </div>
      )}
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
        {days.map((day) => {
          const entries = data.plan[day] ?? [];
          return (
            <li key={day} className={`flex min-h-36 flex-col rounded-xl border bg-card p-3 ${day === today ? 'border-accent' : 'border-line'}`}>
              <div className="mb-2 flex items-baseline justify-between">
                <span className="font-semibold">{dayLabel(day)}</span>
                <span className="text-xs text-muted">{day === today ? 'Today' : shortDate(day)}</span>
              </div>
              <ul className="flex-1 space-y-2">
                {entries.map((e) => (
                  <li key={e.id} className="rounded-lg bg-paper p-2">
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-sm font-medium">{recipe(e.recipeId)?.name ?? (e.note || 'Recipe deleted')}</span>
                      <button onClick={() => setDay(day, (x) => x.filter((y) => y.id !== e.id))} className="text-muted hover:text-late" aria-label="Remove">
                        ✕
                      </button>
                    </div>
                    {e.recipeId && (
                      <div className="mt-1 flex items-center gap-2 text-xs text-muted">
                        <button onClick={() => setDay(day, (x) => x.map((y) => (y.id === e.id ? { ...y, serves: Math.max(1, y.serves - 1) } : y)))} className="size-6 rounded border border-line" aria-label="Fewer">
                          −
                        </button>
                        <span className="whitespace-nowrap" aria-label={`${e.serves} people`}>
                          {e.serves} <span className="xl:hidden">people</span>
                        </span>
                        <button onClick={() => setDay(day, (x) => x.map((y) => (y.id === e.id ? { ...y, serves: Math.min(30, y.serves + 1) } : y)))} className="size-6 rounded border border-line" aria-label="More">
                          +
                        </button>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
              <button onClick={() => setPicking(day)} className="mt-2 h-9 rounded-lg text-sm text-muted hover:bg-accent-soft hover:text-accent">
                + Add
              </button>
            </li>
          );
        })}
      </ul>
      <Picker
        open={!!picking}
        recipes={data.recipes}
        title={picking ? `${dayLabel(picking)} ${shortDate(picking)}` : ''}
        onClose={() => setPicking(null)}
        onPick={(id, note) => {
          if (picking) add(picking, id, note);
          setPicking(null);
        }}
      />
    </div>
  );
}

function Dialog({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (open && d && !d.open) d.showModal();
    if (!open && d?.open) d.close();
  }, [open]);
  return (
    <dialog ref={ref} onClose={onClose} className={`m-auto max-h-[90dvh] rounded-2xl border border-line bg-card p-0 text-ink ${wide ? 'w-[min(44rem,calc(100vw-2rem))]' : 'w-[min(30rem,calc(100vw-2rem))]'}`}>
      <div className="sticky top-0 flex items-center justify-between border-b border-line bg-card px-5 py-3">
        <h2 className="text-lg font-semibold">{title}</h2>
        <button onClick={onClose} className="px-2 text-muted hover:text-ink" aria-label="Close">
          ✕
        </button>
      </div>
      <div className="p-5">{open && children}</div>
    </dialog>
  );
}

function Picker({ open, recipes, title, onClose, onPick }: { open: boolean; recipes: Recipe[]; title: string; onClose: () => void; onPick: (id: string | null, note: string) => void }) {
  const [q, setQ] = useState('');
  useEffect(() => setQ(''), [open]);
  const list = recipes.filter((r) => `${r.name} ${r.tags.join(' ')}`.toLowerCase().includes(q.toLowerCase())).sort((a, b) => (a.lastPlanned ?? '').localeCompare(b.lastPlanned ?? '') || a.name.localeCompare(b.name));
  return (
    <Dialog open={open} onClose={onClose} title={title}>
      <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search recipes, or type anything" className={field} />
      <ul className="mt-3 max-h-80 divide-y divide-line overflow-auto">
        {list.map((r) => (
          <li key={r.id}>
            <button onClick={() => onPick(r.id, '')} className="flex w-full items-baseline justify-between gap-3 py-3 text-left">
              <span className="font-medium">{r.name}</span>
              <span className="text-xs text-muted">{r.lastPlanned ? `last ${shortDate(r.lastPlanned)}` : 'not had yet'}</span>
            </button>
          </li>
        ))}
      </ul>
      {q.trim() && (
        <button onClick={() => onPick(null, q.trim())} className={`${ghost} mt-3 w-full`}>
          Add “{q.trim()}” without a recipe
        </button>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        {['Leftovers', 'Takeaway', 'Eating out'].map((n) => (
          <button key={n} onClick={() => onPick(null, n)} className="h-9 rounded-full border border-line px-3 text-sm">
            {n}
          </button>
        ))}
      </div>
    </Dialog>
  );
}

function Recipes({ data, setData }: { data: Data; setData: SetData }) {
  const [q, setQ] = useState('');
  const [tag, setTag] = useState<string | null>(null);
  const [editing, setEditing] = useState<Recipe | 'new' | null>(null);
  const [viewing, setViewing] = useState<Recipe | null>(null);
  const tags = [...new Set(data.recipes.flatMap((r) => r.tags))].sort();
  const list = data.recipes.filter((r) => (!tag || r.tags.includes(tag)) && `${r.name} ${r.ingredients} ${r.tags.join(' ')}`.toLowerCase().includes(q.toLowerCase())).sort((a, b) => a.name.localeCompare(b.name));
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name or ingredient" className={`${field} max-w-sm flex-1 bg-card`} />
        <button onClick={() => setEditing('new')} className={primary}>
          + New recipe
        </button>
        {data.recipes.length === 0 && (
          <button onClick={() => setData((d) => ({ ...d, recipes: SAMPLE.map((r) => ({ ...r, id: crypto.randomUUID() })) }))} className={ghost}>
            Add 5 example recipes
          </button>
        )}
      </div>
      {tags.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {tags.map((t) => (
            <button key={t} onClick={() => setTag(tag === t ? null : t)} className={`h-8 rounded-full border px-3 text-sm ${tag === t ? 'border-accent bg-accent-soft text-accent' : 'border-line'}`}>
              {t}
            </button>
          ))}
        </div>
      )}
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {list.map((r) => (
          <li key={r.id}>
            <button onClick={() => setViewing(r)} className="h-full w-full rounded-xl border border-line bg-card p-4 text-left hover:border-accent">
              <h3 className="font-semibold">{r.name}</h3>
              <p className="mt-1 text-sm text-muted">
                Serves {r.serves} · {r.ingredients.split('\n').filter((l) => l.trim()).length} ingredients
                {r.tags.length > 0 && ` · ${r.tags.join(', ')}`}
              </p>
            </button>
          </li>
        ))}
      </ul>
      {data.recipes.length > 0 && list.length === 0 && <p className="text-muted">No recipes match.</p>}
      <Dialog open={!!viewing} onClose={() => setViewing(null)} title={viewing?.name ?? ''} wide>
        {viewing && (
          <RecipeView
            r={viewing}
            people={data.settings.people}
            onEdit={() => {
              setEditing(viewing);
              setViewing(null);
            }}
          />
        )}
      </Dialog>
      <Dialog open={!!editing} onClose={() => setEditing(null)} title={editing === 'new' ? 'New recipe' : 'Edit recipe'} wide>
        {editing && (
          <RecipeForm
            r={editing === 'new' ? null : editing}
            onSave={(r) => {
              setData((d) => ({ ...d, recipes: d.recipes.some((x) => x.id === r.id) ? d.recipes.map((x) => (x.id === r.id ? r : x)) : [...d.recipes, r] }));
              setEditing(null);
            }}
            onDelete={(id) => {
              setData((d) => ({ ...d, recipes: d.recipes.filter((x) => x.id !== id) }));
              setEditing(null);
            }}
          />
        )}
      </Dialog>
    </div>
  );
}

function RecipeView({ r, people, onEdit }: { r: Recipe; people: number; onEdit: () => void }) {
  const [serves, setServes] = useState(people);
  const scale = serves / r.serves;
  return (
    <div className="grid gap-6 md:grid-cols-[1fr_1.3fr]">
      <section>
        <div className="mb-3 flex items-center gap-2 text-sm">
          <button onClick={() => setServes((s) => Math.max(1, s - 1))} className="size-8 rounded border border-line" aria-label="Fewer people">
            −
          </button>
          <span>For {serves} people</span>
          <button onClick={() => setServes((s) => s + 1)} className="size-8 rounded border border-line" aria-label="More people">
            +
          </button>
        </div>
        <ul className="space-y-1">
          {r.ingredients
            .split('\n')
            .filter((l) => l.trim())
            .map((l, i) => {
              const ing = parseIngredient(l);
              return (
                <li key={i} className="flex gap-2">
                  <span className="min-w-16 font-medium">{ing.qty !== null ? `${fmtQty(ing.qty * scale)}${ing.unit ? ' ' + ing.unit : ''}` : ''}</span>
                  <span>
                    {ing.name}
                    {ing.note && <span className="text-muted">, {ing.note}</span>}
                  </span>
                </li>
              );
            })}
        </ul>
      </section>
      <section>
        <ol className="list-decimal space-y-2 pl-5">
          {r.method
            .split('\n')
            .filter((l) => l.trim())
            .map((l, i) => (
              <li key={i}>{l}</li>
            ))}
        </ol>
        {r.link && (
          <a href={r.link} target="_blank" rel="noopener noreferrer" className="mt-3 inline-block text-accent underline">
            Original recipe
          </a>
        )}
        <div className="mt-5">
          <button onClick={onEdit} className={ghost}>
            Edit
          </button>
        </div>
      </section>
    </div>
  );
}

function RecipeForm({ r, onSave, onDelete }: { r: Recipe | null; onSave: (r: Recipe) => void; onDelete: (id: string) => void }) {
  const [f, setF] = useState({ name: r?.name ?? '', serves: r?.serves ?? 4, ingredients: r?.ingredients ?? '', method: r?.method ?? '', tags: r?.tags.join(', ') ?? '', link: r?.link ?? '' });
  const [error, setError] = useState('');
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }));
  const lines = f.ingredients.split('\n').filter((l) => l.trim());
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!f.name.trim()) return setError('Give it a name.');
        if (f.link && !/^https?:\/\//.test(f.link)) return setError('The link should start with https://');
        onSave({
          ...(r ?? { id: crypto.randomUUID() }),
          name: f.name.trim(),
          serves: Math.max(1, f.serves),
          ingredients: f.ingredients.trim(),
          method: f.method.trim(),
          tags: f.tags
            .split(',')
            .map((t) => t.trim().toLowerCase())
            .filter(Boolean),
          link: f.link.trim(),
        });
      }}
      className="space-y-4"
    >
      <div className="grid grid-cols-[1fr_6rem] gap-3">
        <label className="text-sm font-medium">
          Name
          <input autoFocus value={f.name} onChange={(e) => set({ name: e.target.value })} className={`${field} mt-1`} maxLength={80} />
        </label>
        <label className="text-sm font-medium">
          Serves
          <input type="number" min={1} max={30} value={f.serves} onChange={(e) => set({ serves: Number(e.target.value) })} className={`${field} mt-1`} />
        </label>
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        <label className="text-sm font-medium">
          Ingredients, one per line
          <textarea value={f.ingredients} onChange={(e) => set({ ingredients: e.target.value })} rows={10} placeholder={'500g beef mince\n1 onion, diced\n2 cans tomatoes'} className="mt-1 w-full rounded-lg border border-line bg-paper p-3" />
          {lines.length > 0 && <span className="text-xs font-normal text-muted">Read as: {lines.slice(0, 3).map((l) => parseIngredient(l).name).join(', ')}…</span>}
        </label>
        <label className="text-sm font-medium">
          Method, one step per line
          <textarea value={f.method} onChange={(e) => set({ method: e.target.value })} rows={10} className="mt-1 w-full rounded-lg border border-line bg-paper p-3" />
        </label>
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        <label className="text-sm font-medium">
          Tags (comma between)
          <input value={f.tags} onChange={(e) => set({ tags: e.target.value })} placeholder="quick, vegetarian" className={`${field} mt-1`} />
        </label>
        <label className="text-sm font-medium">
          Link (optional)
          <input value={f.link} onChange={(e) => set({ link: e.target.value })} placeholder="https://" className={`${field} mt-1`} />
        </label>
      </div>
      {error && (
        <p role="alert" className="text-late">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <button className={primary}>Save</button>
        {r && (
          <button type="button" onClick={() => confirm(`Delete ${r.name}?`) && onDelete(r.id)} className={`${btn} ml-auto text-late hover:bg-late-soft`}>
            Delete
          </button>
        )}
      </div>
    </form>
  );
}

function Shopping({ data, setData, week, setWeek }: { data: Data; setData: SetData; week: string; setWeek: (w: string) => void }) {
  const days = weekDays(week);
  const state = data.lists[week] ?? emptyList();
  const [extra, setExtra] = useState('');
  const [showHave, setShowHave] = useState(false);
  const [copied, setCopied] = useState(false);
  const items = useMemo(() => {
    const lines = days.flatMap((day) =>
      (data.plan[day] ?? []).flatMap((e) => {
        const r = data.recipes.find((x) => x.id === e.recipeId);
        if (!r) return [];
        return r.ingredients
          .split('\n')
          .filter((l) => l.trim())
          .map((l) => ({ ing: parseIngredient(l), scale: e.serves / r.serves, meal: r.name }));
      }),
    );
    return merge(lines);
  }, [days, data.plan, data.recipes]);
  const setList = (fn: (s: typeof state) => typeof state) => setData((d) => ({ ...d, lists: { ...d.lists, [week]: fn(d.lists[week] ?? emptyList()) } }));
  const toggle = (k: 'checked' | 'have', key: string) => setList((s) => ({ ...s, [k]: s[k].includes(key) ? s[k].filter((x) => x !== key) : [...s[k], key] }));
  const need = items.filter((i) => !state.have.includes(i.key));
  const left = need.filter((i) => !state.checked.includes(i.key)).length + state.extras.filter((x) => !x.done).length;
  const asText = () =>
    [
      ...AISLES.flatMap((a) => {
        const xs = need.filter((i) => i.aisle === a && !state.checked.includes(i.key));
        return xs.length ? [`${a}:`, ...xs.map((i) => `- ${i.name}${fmtAmounts(i) ? ` (${fmtAmounts(i)})` : ''}`)] : [];
      }),
      ...state.extras.filter((x) => !x.done).map((x) => `- ${x.text}`),
    ].join('\n');
  const share = async () => {
    const text = asText();
    if (navigator.share) {
      try {
        await navigator.share({ title: 'Shopping list', text });
        return;
      } catch {
        /* cancelled: copy instead */
      }
    }
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };
  const row = (i: ListItem) => {
    const done = state.checked.includes(i.key);
    return (
      <li key={i.key} className="flex items-center gap-3 px-4 py-2">
        <input type="checkbox" checked={done} onChange={() => toggle('checked', i.key)} className="size-5 accent-[var(--color-accent)]" aria-label={i.name} />
        <span className={`min-w-0 flex-1 ${done ? 'text-muted line-through' : ''}`}>
          <span className="first-letter:uppercase">{i.name}</span>
          {fmtAmounts(i) && <span className="ml-2 font-medium">{fmtAmounts(i)}</span>}
          <span className="block truncate text-xs text-muted">{i.for.join(', ')}</span>
        </span>
        <button onClick={() => toggle('have', i.key)} className="text-xs text-muted hover:text-accent" title="Already in the cupboard: leave it off the list">
          Have it
        </button>
      </li>
    );
  };
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <WeekNav week={week} setWeek={setWeek} />
        <div className="flex gap-2">
          <button onClick={share} disabled={!left} className={`${primary} disabled:opacity-40`}>
            {copied ? 'Copied' : 'Share list'}
          </button>
          {state.checked.length > 0 && (
            <button onClick={() => setList((s) => ({ ...s, checked: [], extras: s.extras.map((x) => ({ ...x, done: false })) }))} className={ghost}>
              Untick all
            </button>
          )}
        </div>
      </div>
      <p className="text-muted">{items.length ? `${left} to buy for ${days.filter((d) => (data.plan[d] ?? []).some((e) => e.recipeId)).length} planned days.` : 'Plan some meals for this week and their ingredients show up here.'}</p>
      <div className="grid gap-4 lg:grid-cols-2">
        {AISLES.map((a) => {
          const xs = need.filter((i) => i.aisle === a);
          if (!xs.length) return null;
          return (
            <section key={a} className="overflow-hidden rounded-xl border border-line bg-card">
              <h2 className="border-b border-line px-4 py-2 text-sm font-semibold text-muted">{a}</h2>
              <ul className="divide-y divide-line">{xs.map(row)}</ul>
            </section>
          );
        })}
        <section className="overflow-hidden rounded-xl border border-line bg-card">
          <h2 className="border-b border-line px-4 py-2 text-sm font-semibold text-muted">Also</h2>
          <ul className="divide-y divide-line">
            {state.extras.map((x) => (
              <li key={x.id} className="flex items-center gap-3 px-4 py-2">
                <input type="checkbox" checked={x.done} onChange={() => setList((s) => ({ ...s, extras: s.extras.map((y) => (y.id === x.id ? { ...y, done: !y.done } : y)) }))} className="size-5 accent-[var(--color-accent)]" aria-label={x.text} />
                <span className={`flex-1 ${x.done ? 'text-muted line-through' : ''}`}>{x.text}</span>
                <button onClick={() => setList((s) => ({ ...s, extras: s.extras.filter((y) => y.id !== x.id) }))} className="text-muted hover:text-late" aria-label="Remove">
                  ✕
                </button>
              </li>
            ))}
          </ul>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!extra.trim()) return;
              setList((s) => ({ ...s, extras: [...s.extras, { id: crypto.randomUUID(), text: extra.trim(), done: false }] }));
              setExtra('');
            }}
            className="flex gap-2 p-3"
          >
            <input value={extra} onChange={(e) => setExtra(e.target.value)} placeholder="Milk, bin bags…" className={field} />
            <button className={ghost}>Add</button>
          </form>
        </section>
      </div>
      {state.have.length > 0 && (
        <div>
          <button onClick={() => setShowHave((x) => !x)} className="text-sm text-muted underline">
            {state.have.length} already in the cupboard
          </button>
          {showHave && (
            <ul className="mt-2 flex flex-wrap gap-2">
              {items
                .filter((i) => state.have.includes(i.key))
                .map((i) => (
                  <li key={i.key}>
                    <button onClick={() => toggle('have', i.key)} className="h-8 rounded-full border border-line px-3 text-sm" title="Put back on the list">
                      {i.name} ↩
                    </button>
                  </li>
                ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

function Settings({ data, setData }: { data: Data; setData: SetData }) {
  const [msg, setMsg] = useState('');
  const set = (p: Partial<Data['settings']>) => setData((d) => ({ ...d, settings: { ...d.settings, ...p } }));
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <section className="space-y-3 rounded-xl border border-line bg-card p-5">
        <h2 className="font-semibold">Household</h2>
        <label className="block text-sm font-medium">
          Usually cooking for
          <select value={data.settings.people} onChange={(e) => set({ people: Number(e.target.value) })} className={`${field} mt-1`}>
            {Array.from({ length: 12 }, (_, i) => i + 1).map((n) => (
              <option key={n} value={n}>
                {n} {n === 1 ? 'person' : 'people'}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm font-medium">
          Week starts on
          <select value={data.settings.weekStart} onChange={(e) => set({ weekStart: Number(e.target.value) as 0 | 1 })} className={`${field} mt-1`}>
            <option value={1}>Monday</option>
            <option value={0}>Sunday</option>
          </select>
        </label>
      </section>
      <section className="space-y-3 rounded-xl border border-line bg-card p-5">
        <h2 className="font-semibold">Your data</h2>
        <p className="text-sm text-muted">Recipes and plans are saved in this browser. Back up to move them to another device or share recipes with family.</p>
        <div className="flex flex-wrap gap-2">
          <button onClick={() => download(`meals-backup-${dayKey(new Date())}.json`, JSON.stringify(data), 'application/json')} className={ghost}>
            Back up
          </button>
          <label className={`${ghost} flex cursor-pointer items-center`}>
            Restore…
            <input
              type="file"
              accept=".json,application/json"
              className="sr-only"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (!f) return;
                try {
                  const d = validate(JSON.parse(await f.text()));
                  if (confirm(`Replace everything with ${d.recipes.length} recipes from this backup?`)) {
                    setData(d);
                    setMsg('Restored.');
                  }
                } catch (err) {
                  setMsg(err instanceof SyntaxError ? "That file isn't a Meals backup." : (err as Error).message);
                }
              }}
            />
          </label>
        </div>
        {msg && <p role="status">{msg}</p>}
      </section>
    </div>
  );
}
