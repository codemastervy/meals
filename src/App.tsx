import { useEffect, useMemo, useRef, useState } from 'react';
import { AISLES, fmtAmounts, fmtQty, merge, parseIngredient, type Aisle, type ListItem } from './lib/ingredients';
import { addDays, bought, dayKey, deleteRecipe, download, emptyList, fromKey, lastPlanned, moveEntry, pasteRecipe, recipeText, SAMPLE, setWeekStart, stepMinutes, suggest, tick, useData, validate, weekDays, weekOf, type Data, type PlanEntry, type Recipe } from './lib/store';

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

/** Share with the phone's share sheet, or copy where there isn't one. Says what happened, or null if you changed your mind. */
async function shareText(title: string, text: string): Promise<string | null> {
  if (navigator.share) {
    try {
      await navigator.share({ title, text });
      return null;
    } catch (e) {
      if ((e as Error).name === 'AbortError') return null;
    }
  }
  try {
    await navigator.clipboard.writeText(text);
    return 'Copied';
  } catch {
    return "Couldn't copy";
  }
}

/** Today, moving on at midnight while the page stays open. */
function useToday() {
  const [t, setT] = useState(() => dayKey(new Date()));
  useEffect(() => {
    const on = () => setT(dayKey(new Date()));
    const id = setInterval(on, 60_000);
    document.addEventListener('visibilitychange', on);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', on);
    };
  }, []);
  return t;
}

export function App() {
  const [data, setData] = useData();
  const [tab, setTab] = useState<Tab>(() => (TABS.some((t) => `#${t.id}` === location.hash) ? (location.hash.slice(1) as Tab) : 'week'));
  const today = useToday();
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
                className={`h-14 w-full px-3 text-sm font-medium sm:h-11 sm:rounded-lg ${tab === t.id ? 'text-accent sm:bg-accent-soft' : 'text-muted hover:text-ink'}`}
              >
                {t.label}
              </button>
            </li>
          ))}
        </ul>
      </nav>
      {tab === 'week' && <Week data={data} setData={setData} week={week} setWeek={setWeek} today={today} toRecipes={() => setTab('recipes')} />}
      {tab === 'recipes' && <Recipes data={data} setData={setData} />}
      {tab === 'shop' && <Shopping key={week} data={data} setData={setData} week={week} setWeek={setWeek} />}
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
    setData((d) => ({ ...d, plan: { ...d.plan, [day]: fn(d.plan[day] ?? []) } }));
  const [moving, setMoving] = useState<{ e: PlanEntry; from: string } | null>(null);
  const last = lastPlanned(data.plan);
  const inWeek = () => new Set(days.flatMap((d) => (data.plan[d] ?? []).map((e) => e.recipeId ?? '')));
  const add = (day: string, recipeId: string | null, note = '') => setDay(day, (e) => [...e, { id: crypto.randomUUID(), recipeId, note, serves: data.settings.people }]);
  const emptyDays = days.filter((d) => !(data.plan[d] ?? []).length);
  const fill = () => {
    const picks = suggest(data.recipes, inWeek(), emptyDays.length, last);
    emptyDays.forEach((d, i) => picks[i] && add(d, picks[i].id));
  };
  const swap = (day: string, e: PlanEntry) => {
    const [r] = suggest(data.recipes, inWeek(), 1, last);
    if (r) setDay(day, (x) => x.map((y) => (y.id === e.id ? { ...y, recipeId: r.id, note: '' } : y)));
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
                      <button onClick={() => setMoving({ e, from: day })} className="min-h-11 min-w-0 flex-1 text-left text-sm font-medium break-words hover:text-accent" title="Cook, move or swap">
                        {recipe(e.recipeId)?.name ?? (e.note || 'Recipe deleted')}
                      </button>
                      <button onClick={() => setDay(day, (x) => x.filter((y) => y.id !== e.id))} className="-mt-1 -mr-2 size-11 shrink-0 text-muted hover:text-late" aria-label={`Remove ${recipe(e.recipeId)?.name ?? e.note}`}>
                        ✕
                      </button>
                    </div>
                    {e.recipeId && (
                      <div className="mt-1 flex items-center gap-2 text-xs text-muted">
                        <button onClick={() => setDay(day, (x) => x.map((y) => (y.id === e.id ? { ...y, serves: Math.max(1, y.serves - 1) } : y)))} className="size-11 rounded border border-line xl:size-8" aria-label="Fewer">
                          −
                        </button>
                        <span className="whitespace-nowrap" >
                          {e.serves} <span className="xl:hidden">people</span>
                        </span>
                        <button onClick={() => setDay(day, (x) => x.map((y) => (y.id === e.id ? { ...y, serves: Math.min(30, y.serves + 1) } : y)))} className="size-11 rounded border border-line xl:size-8" aria-label="More">
                          +
                        </button>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
              <button onClick={() => setPicking(day)} className="mt-2 h-11 rounded-lg text-sm text-muted hover:bg-accent-soft hover:text-accent">
                + Add
              </button>
            </li>
          );
        })}
      </ul>
      <Dialog open={!!moving} onClose={() => setMoving(null)} title={moving ? (recipe(moving.e.recipeId)?.name ?? moving.e.note) : ''} wide={!!recipe(moving?.e.recipeId ?? null)}>
        {moving && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-end gap-2">
              <label className="text-sm font-medium">
                Move to
                <select
                  value={moving.from}
                  onChange={(ev) => {
                    const to = ev.target.value;
                    setData((d) => ({ ...d, plan: moveEntry(d.plan, moving.e.id, moving.from, to) }));
                    setMoving(null);
                  }}
                  className={`${field} mt-1`}
                >
                  {[...days, ...weekDays(addDays(week, 7))].map((d) => (
                    <option key={d} value={d}>
                      {dayLabel(d)} {shortDate(d)}
                    </option>
                  ))}
                </select>
              </label>
              {data.recipes.length > inWeek().size && (
                <button
                  onClick={() => {
                    swap(moving.from, moving.e);
                    setMoving(null);
                  }}
                  className={ghost}
                >
                  Swap for something else
                </button>
              )}
            </div>
            {recipe(moving.e.recipeId) && <RecipeView r={recipe(moving.e.recipeId)!} people={moving.e.serves} />}
          </div>
        )}
      </Dialog>
      <Picker
        open={!!picking}
        last={last}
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
      <div className="sticky top-0 z-10 flex items-center justify-between border-b border-line bg-card px-5 py-3">
        <h2 className="text-lg font-semibold">{title}</h2>
        <button onClick={onClose} className="-mr-3 size-11 shrink-0 text-muted hover:text-ink" aria-label="Close">
          ✕
        </button>
      </div>
      <div className="p-5">{open && children}</div>
    </dialog>
  );
}

function Picker({ open, recipes, last, title, onClose, onPick }: { open: boolean; recipes: Recipe[]; last: Map<string, string>; title: string; onClose: () => void; onPick: (id: string | null, note: string) => void }) {
  const [q, setQ] = useState('');
  useEffect(() => setQ(''), [open]);
  const list = recipes.filter((r) => `${r.name} ${r.tags.join(' ')}`.toLowerCase().includes(q.toLowerCase())).sort((a, b) => (last.get(a.id) ?? '').localeCompare(last.get(b.id) ?? '') || a.name.localeCompare(b.name));
  return (
    <Dialog open={open} onClose={onClose} title={title}>
      <input autoFocus aria-label="Search recipes" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search recipes, or type anything" className={field} />
      <ul className="mt-3 max-h-80 divide-y divide-line overflow-auto">
        {list.map((r) => (
          <li key={r.id}>
            <button onClick={() => onPick(r.id, '')} className="flex w-full items-baseline justify-between gap-3 py-3 text-left">
              <span className="font-medium">{r.name}</span>
              <span className="text-xs text-muted">{last.has(r.id) ? shortDate(last.get(r.id)!) : 'not had yet'}</span>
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
          <button key={n} onClick={() => onPick(null, n)} className="h-11 rounded-full border border-line px-4 text-sm">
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
  const shown = data.recipes.find((r) => r.id === viewing?.id);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <input type="search" aria-label="Search recipes" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name or ingredient" className={`${field} max-w-sm flex-1 bg-card`} />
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
            <button key={t} onClick={() => setTag(tag === t ? null : t)} className={`h-11 rounded-full border px-3 text-sm ${tag === t ? 'border-accent bg-accent-soft text-accent' : 'border-line'}`}>
              {t}
            </button>
          ))}
        </div>
      )}
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {list.map((r) => (
          <li key={r.id}>
            <button onClick={() => setViewing(r)} className="h-full w-full rounded-xl border border-line bg-card p-4 text-left hover:border-accent">
              <h3 className="font-semibold">
                {r.name}
                {r.favourite && <span className="ml-2 text-xs font-medium text-accent">Favourite</span>}
              </h3>
              <p className="mt-1 text-sm text-muted">
                Serves {r.serves} · {r.ingredients.split('\n').filter((l) => l.trim()).length} ingredients
                {r.tags.length > 0 && ` · ${r.tags.join(', ')}`}
              </p>
            </button>
          </li>
        ))}
      </ul>
      {data.recipes.length > 0 && list.length === 0 && <p className="text-muted">No recipes match.</p>}
      <Dialog open={!!shown} onClose={() => setViewing(null)} title={shown?.name ?? ''} wide>
        {shown && (
          <RecipeView
            r={shown}
            people={data.settings.people}
            onFavourite={() => setData((d) => ({ ...d, recipes: d.recipes.map((r) => (r.id === shown.id ? { ...r, favourite: !r.favourite || undefined } : r)) }))}
            onEdit={() => {
              setEditing(shown);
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
              setData((d) => deleteRecipe(d, id));
              setEditing(null);
            }}
          />
        )}
      </Dialog>
    </div>
  );
}

/** Keeps the screen on while cooking, where the browser can. */
function useAwake() {
  useEffect(() => {
    if (!('wakeLock' in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let over = false;
    const take = () => {
      if (document.visibilityState === 'visible')
        navigator.wakeLock.request('screen').then(
          (l) => (over ? void l.release() : (lock = l)),
          () => undefined,
        );
    };
    take();
    document.addEventListener('visibilitychange', take);
    return () => {
      over = true;
      document.removeEventListener('visibilitychange', take);
      void lock?.release();
    };
  }, []);
}

/** Running timers, so closing a recipe and opening it again doesn't stop them. */
const timers = new Map<string, number>();

function Timer({ id, minutes }: { id: string; minutes: number }) {
  const [end, setEnd] = useState<number | null>(timers.get(id) ?? null);
  const [now, setNow] = useState(() => Date.now());
  const left = end === null ? null : Math.max(0, Math.ceil((end - now) / 1000));
  const over = left === 0;
  useEffect(() => {
    if (end === null || over) return;
    const id = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(id);
  }, [end, over]);
  useEffect(() => {
    if (over) navigator.vibrate?.([400, 200, 400]);
  }, [over]);
  return (
    <button
      onClick={() => {
        setNow(Date.now());
        const next = end === null ? Date.now() + minutes * 60_000 : null;
        if (next) timers.set(id, next);
        else timers.delete(id);
        setEnd(next);
      }}
      className={`ml-2 h-11 rounded-lg px-3 text-sm font-medium ${over ? 'bg-late text-paper' : left !== null ? 'bg-accent text-paper' : 'border border-line text-accent'}`}
    >
      {over ? <span role="alert">Time's up</span> : left !== null ? `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}` : `Timer ${minutes} min`}
    </button>
  );
}

function RecipeView({ r, people, onEdit, onFavourite }: { r: Recipe; people: number; onEdit?: () => void; onFavourite?: () => void }) {
  const [serves, setServes] = useState(people);
  const [done, setDone] = useState<string[]>([]);
  const [shared, setShared] = useState('');
  const flip = (k: string) => setDone((d) => (d.includes(k) ? d.filter((x) => x !== k) : [...d, k]));
  useAwake();
  const scale = serves / r.serves;
  return (
    <div className="grid gap-6 md:grid-cols-[1fr_1.3fr]">
      <section>
        <div className="mb-3 flex items-center gap-2 text-sm">
          <button onClick={() => setServes((s) => Math.max(1, s - 1))} className="size-11 rounded border border-line" aria-label="Fewer people">
            −
          </button>
          <span>For {serves === 1 ? '1 person' : `${serves} people`}</span>
          <button onClick={() => setServes((s) => Math.min(100, s + 1))} className="size-11 rounded border border-line" aria-label="More people">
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
                <li key={i}>
                  <button onClick={() => flip(`i${i}`)} aria-pressed={done.includes(`i${i}`)} className={`flex min-h-9 w-full items-baseline gap-2 text-left ${done.includes(`i${i}`) ? 'text-muted line-through' : ''}`}>
                    <span className="min-w-16 font-medium">{ing.qty !== null ? `${fmtQty(ing.qty * scale)}${ing.unit ? ' ' + ing.unit : ''}` : (ing.unit ?? '')}</span>
                    <span>
                      {ing.name}
                      {ing.note && <span className="text-muted">, {ing.note}</span>}
                    </span>
                  </button>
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
              <li key={i} className={done.includes(`m${i}`) ? 'text-muted' : ''}>
                <button onClick={() => flip(`m${i}`)} aria-pressed={done.includes(`m${i}`)} className={`py-1 text-left align-top ${done.includes(`m${i}`) ? 'line-through' : ''}`}>
                  {l}
                </button>
                {stepMinutes(l) !== null && <Timer id={`${r.id} ${i}`} minutes={stepMinutes(l)!} />}
              </li>
            ))}
        </ol>
        {r.link && (
          <a href={r.link} target="_blank" rel="noopener noreferrer" className="mt-3 inline-block text-accent underline">
            Original recipe
          </a>
        )}
        <p className="mt-3 text-sm text-muted">Tap ingredients and steps as you go.</p>
        <div className="mt-5 flex flex-wrap gap-2">
          {onEdit && (
            <button onClick={onEdit} className={ghost}>
              Edit
            </button>
          )}
          {onFavourite && (
            <button onClick={onFavourite} aria-pressed={!!r.favourite} className={ghost}>
              {r.favourite ? 'Not a favourite' : 'Make a favourite'}
            </button>
          )}
          <button onClick={async () => setShared((await shareText(r.name, recipeText(r))) ?? '')} className={ghost}>
            {shared || 'Share'}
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
  const [pasting, setPasting] = useState(false);
  const [pasted, setPasted] = useState('');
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
          serves: Math.min(100, Math.max(1, Math.round(f.serves) || 1)),
          ingredients: f.ingredients.trim(),
          method: f.method.trim(),
          tags: [...new Set(f.tags.split(',').map((t) => t.trim().toLowerCase()).filter(Boolean))],
          link: f.link.trim(),
        });
      }}
      className="space-y-4"
    >
      {!r && (
        <div>
          <button type="button" onClick={() => setPasting(!pasting)} aria-expanded={pasting} className="h-11 text-sm font-medium text-accent">
            Paste a whole recipe
          </button>
          {pasting && (
            <div className="space-y-2">
              <textarea aria-label="Recipe text" value={pasted} onChange={(e) => setPasted(e.target.value)} rows={6} placeholder="Copy a recipe from a website or message and paste it here" className="w-full rounded-lg border border-line bg-paper p-3" />
              <button
                type="button"
                disabled={!pasted.trim()}
                onClick={() => {
                  const { serves, ...x } = pasteRecipe(pasted);
                  set({ ...x, ...(serves ? { serves } : {}) });
                  setPasting(false);
                }}
                className={`${ghost} disabled:opacity-40`}
              >
                Sort it into the boxes
              </button>
            </div>
          )}
        </div>
      )}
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
  const [copied, setCopied] = useState('');
  const [asking, setAsking] = useState<ListItem | null>(null);
  const { always = [], usuals = '', aisles } = data.settings;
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
    return merge(lines, aisles);
  }, [week, data.plan, data.recipes, aisles]);
  const setList = (fn: (s: typeof state) => typeof state) => setData((d) => ({ ...d, lists: { ...d.lists, [week]: fn(d.lists[week] ?? emptyList()) } }));
  const set = (p: Partial<Data['settings']>) => setData((d) => ({ ...d, settings: { ...d.settings, ...p } }));
  const toggleHave = (key: string) => setList((s) => ({ ...s, have: s.have.includes(key) ? s.have.filter((x) => x !== key) : [...s.have, key] }));
  const need = items.filter((i) => !state.have.includes(i.key) && !always.includes(i.key));
  const missing = usuals.split('\n').map((x) => x.trim()).filter((x) => x && !state.extras.some((e) => e.text.toLowerCase() === x.toLowerCase()));
  const left = need.filter((i) => !bought(state, i)).length + state.extras.filter((x) => !x.done).length;
  const asText = () =>
    [
      ...AISLES.flatMap((a) => {
        const xs = need.filter((i) => i.aisle === a && !bought(state, i));
        return xs.length ? [`${a}:`, ...xs.map((i) => `- ${i.name}${fmtAmounts(i) ? ` (${fmtAmounts(i)})` : ''}`)] : [];
      }),
      ...state.extras.filter((x) => !x.done).map((x) => `- ${x.text}`),
    ].join('\n');
  const share = async () => {
    setCopied((await shareText('Shopping list', asText())) ?? '');
    setTimeout(() => setCopied(''), 2000);
  };
  const row = (i: ListItem) => {
    const done = bought(state, i);
    const more = !done && state.checked.includes(i.key) && state.got?.[i.key];
    return (
      <li key={i.key} className="flex items-center gap-3 px-4 py-1">
        <input type="checkbox" checked={done} onChange={() => setList((s) => tick(s, i))} className="size-6 accent-[var(--color-accent)]" aria-label={i.name} />
        <span className={`min-w-0 flex-1 ${done ? 'text-muted line-through' : ''}`}>
          <span className="inline-block first-letter:uppercase">{i.name}</span>
          {fmtAmounts(i) && <span className="ml-2 font-medium">{fmtAmounts(i)}</span>}
          {more && <span className="block text-xs text-late">You ticked off {more}; the plan has changed since</span>}
          <span className="block truncate text-xs text-muted">{i.for.join(', ')}</span>
        </span>
        <button onClick={() => toggleHave(i.key)} className="h-11 text-xs text-muted hover:text-accent" title="Already in the cupboard: leave it off the list">
          Have it
        </button>
        <button onClick={() => setAsking(i)} className="-mr-2 size-11 text-muted hover:text-accent" aria-label={`More for ${i.name}`}>
          ⋯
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
            {copied || 'Share list'}
          </button>
          {(state.checked.length > 0 || state.extras.some((x) => x.done)) && (
            <button onClick={() => setList((s) => ({ ...s, checked: [], got: {}, extras: s.extras.map((x) => ({ ...x, done: false })) }))} className={ghost}>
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
                <button onClick={() => setList((s) => ({ ...s, extras: s.extras.filter((y) => y.id !== x.id) }))} className="-mr-2 size-11 text-muted hover:text-late" aria-label={`Remove ${x.text}`}>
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
            <input aria-label="Add something else" value={extra} onChange={(e) => setExtra(e.target.value)} placeholder="Milk, bin bags…" className={field} />
            <button className={ghost}>Add</button>
          </form>
          {missing.length > 0 && (
            <button onClick={() => setList((s) => ({ ...s, extras: [...s.extras, ...missing.map((text) => ({ id: crypto.randomUUID(), text, done: false }))] }))} className="mx-3 mb-3 h-11 rounded-lg px-1 text-sm font-medium text-accent">
              Add the usuals ({missing.length})
            </button>
          )}
        </section>
      </div>
      <Dialog open={!!asking} onClose={() => setAsking(null)} title={asking?.name ?? ''}>
        {asking && (
          <div className="space-y-4">
            <label className="block text-sm font-medium">
              Aisle
              <select
                value={asking.aisle}
                onChange={(e) => {
                  set({ aisles: { ...aisles, [asking.key]: e.target.value as Aisle } });
                  setAsking(null);
                }}
                className={`${field} mt-1`}
              >
                {AISLES.map((a) => (
                  <option key={a}>{a}</option>
                ))}
              </select>
            </label>
            <button
              onClick={() => {
                set({ always: [...always, asking.key] });
                setAsking(null);
              }}
              className={`${ghost} w-full`}
            >
              We always have this: never list it
            </button>
          </div>
        )}
      </Dialog>
      {state.have.length > 0 && (
        <div>
          <button onClick={() => setShowHave((x) => !x)} className="h-11 text-sm text-muted underline">
            {state.have.length} already in the cupboard
          </button>
          {showHave && (
            <ul className="mt-2 flex flex-wrap gap-2">
              {items
                .filter((i) => state.have.includes(i.key))
                .map((i) => (
                  <li key={i.key}>
                    <button onClick={() => toggleHave(i.key)} className="h-11 rounded-full border border-line px-3 text-sm" title="Put back on the list">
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
          <select value={data.settings.weekStart} onChange={(e) => setData((d) => setWeekStart(d, Number(e.target.value) as 0 | 1))} className={`${field} mt-1`}>
            <option value={1}>Monday</option>
            <option value={0}>Sunday</option>
          </select>
        </label>
      </section>
      <section className="space-y-3 rounded-xl border border-line bg-card p-5">
        <h2 className="font-semibold">Shopping</h2>
        <label className="block text-sm font-medium">
          The usuals, one per line
          <textarea value={data.settings.usuals ?? ''} onChange={(e) => set({ usuals: e.target.value })} rows={4} placeholder={'Milk\nBread\nCat food'} className="mt-1 w-full rounded-lg border border-line bg-paper p-3" />
        </label>
        <p className="text-sm text-muted">Add them to any week's list with one tap.</p>
        {(data.settings.always ?? []).length > 0 && (
          <div>
            <h3 className="text-sm font-medium">Always in the cupboard</h3>
            <ul className="mt-2 flex flex-wrap gap-2">
              {data.settings.always!.map((k) => (
                <li key={k}>
                  <button onClick={() => set({ always: data.settings.always!.filter((x) => x !== k) })} className="h-11 rounded-full border border-line px-4 text-sm" aria-label={`Put ${k} back on shopping lists`}>
                    {k} ✕
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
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
