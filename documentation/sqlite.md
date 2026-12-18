# SQLite compatibility

Hélice writes PostgreSQL by default. Declare **SQLite compatibility** on an instance and every query it builds can also be rendered for SQLite, from the same code. Pick the database at runtime, from configuration.

```typescript
import { Helice } from 'helice';

const db = new Helice<MyDB>().compatibleWith('sqlite', {
  dialect: process.env.DB === 'sqlite' ? 'sqlite' : 'postgres',
});

const { query, args } = db.select('post')
  .where({ published: true, id: [1, 2] })
  .build();
```

```sql
-- dialect: 'postgres'                    -- dialect: 'sqlite'
SELECT *                                  SELECT *
FROM post                                 FROM post
WHERE (                                   WHERE (
  published = $1                            published = ?1
  AND id = ANY($2)                          AND id IN (?2, ?3)
)                                         )
-- args: [true, [1, 2]]                   -- args: [1, 1, 2]
```

`query` and `args` go straight to your SQLite driver, for example `db.prepare(query).all(...args)` with `node:sqlite`. Placeholders are numbered (`?1`, `?2`…), so any driver binding positional arguments works.

Requires **SQLite 3.39** or later (`RETURNING`, `RIGHT` / `FULL JOIN`).

---

## Declaring compatibility

`compatibleWith('sqlite', { dialect })` returns a new instance:

- **Without it**, nothing changes: every operator is available and the output is PostgreSQL.
- **With it**, PostgreSQL-only features disappear from the types and from autocompletion. Writing one anyway is a compile error, so a query that compiles renders in both databases.
- `dialect` is the **Output Dialect**: `'postgres'` (the default) or `'sqlite'`. The same instance always renders the same dialect.
- A CTE or a subquery (`.with()`, `.in()`, `.exists()`…) must come from a compatible instance too.
- Declare compatibility **before** registering instance-level CTEs: `new Helice<MyDB>().with(…).compatibleWith('sqlite')` throws, since that CTE was never checked.

---

## What is portable

An operator is portable when its SQLite translation gives the **same results on the same data**.

| You write | PostgreSQL | SQLite |
|---|---|---|
| `=`, `<>`, `<`, `>`, `<=`, `>=`, `between:`, `null` | as is | as is |
| `id: [1, 2, null]` | `(id IS NULL OR id = ANY($1))` | `(id IS NULL OR id IN (?1, ?2))` |
| `'<>:id': [1, 2]` | `id <> ALL($1)` | `id NOT IN (?1, ?2)` |
| `'>=:views': [1, 2]` | `views >= ALL($1)` | `(views >= ?1 AND views >= ?2)` |
| `'~~*:title'` (ILIKE) | `title ~~* $1` | `title LIKE ?1 ESCAPE '\'` |
| `'~~:title'` (case-sensitive LIKE) | `title ~~ $1` | `title GLOB ?1` (pattern converted) |
| `{ fn: 'json_agg' }` | `json_agg(…)` | `json_group_array(…)` |
| `{ fn: 'json_build_object' }` | `json_build_object(…)` | `json_object(…)` |
| JOINs, CTEs, `IN` / `EXISTS`, `LIMIT`, `RETURNING` | as is | as is |
| `UPDATE … .using([...])` | `UPDATE … FROM …` | `UPDATE … FROM …` |
| `DELETE … .using([...])` | `DELETE … USING …` | `DELETE … WHERE rowid IN (SELECT … FROM …)` |

### PostgreSQL-only features

They are removed from the types once compatibility is declared:

- regex match: `~:`, `~*:`
- full-text search: `@@:`
- JSONB operators: `@>:`, `<@:`, `?:`, `?|:`, `?&:`
- array-column operators: `[=]:`, `[<>]:`, `[~~]:`, `[>=]:`…
- `array_agg` in `.field()`

If one is forced past the types (`as any`), rendering it in SQLite throws.

---

## Arguments

SQLite drivers only bind numbers, strings, bigints, buffers and `null`. In SQLite, Hélice converts the other values in `args`:

| Value | Bound as |
|---|---|
| `true` / `false` | `1` / `0` |
| `Date` | ISO 8601 text (`'2026-12-18T10:00:00.000Z'`) |
| object, array | JSON text |

---

## Result types

SQLite has no boolean or JSON type: a boolean column comes back as `0` / `1`, and an object or array column (including `json_agg` / `json_build_object` fields) as JSON text. Hélice does not touch the rows your driver returns. Instead, the result types say what each dialect really returns:

| Declared in the Environment | `dialect: 'postgres'` | `dialect: 'sqlite'` | dialect known at runtime only |
|---|---|---|---|
| `boolean` | `boolean` | `0 \| 1` | `boolean \| 0 \| 1` |
| object / array | `T` | `string` | `T \| string` |

So `post.tags.map(…)` does not compile until the `string` case is handled, for example with `JSON.parse`.

---

## Known differences

- **Case folding is ASCII-only in SQLite.** `'~~*:name': 'é%'` matches `'É…'` in PostgreSQL but not in SQLite.
- **`~~` against a column** (`'~~:title': col('pattern')`) converts the pattern in SQL, without handling `\` escapes.
- **JSON nested in `json_object` / `json_group_array`**: a JSON column placed inside an aggregate comes back as a nested string in SQLite, not as an object.
- **`DELETE … USING`** relies on `rowid`, so the target table cannot be a `WITHOUT ROWID` table.
- **JSON equality** (`meta: {…}`) compares JSON text in SQLite: key order and spacing matter.
