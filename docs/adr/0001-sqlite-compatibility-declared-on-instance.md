# SQLite Compatibility is declared on the instance, and result types follow the Output Dialect

Hélice queries can be rendered for SQLite as well as PostgreSQL. We chose to make this an opt-in **Compatibility** declared once on the Hélice instance (`.compatibleWith('sqlite')`), not a property inferred per query. Once declared, PostgreSQL-only features disappear from the types, so a non-portable query cannot be written at all. Without it, Hélice behaves exactly as before: PostgreSQL only, every operator available. The Output Dialect is a runtime setting given with the declaration (`.compatibleWith('sqlite', { dialect })`), so the same code can target either database through configuration.

Result types follow the Output Dialect instead of pretending both drivers return the same rows. Under Compatibility, a `boolean` column is typed `boolean | 0 | 1` and an object or array column `T | string`, narrowed to `0 | 1` / `string` when the dialect is a compile-time literal `'sqlite'`. Hélice still only produces `{ query, args }` and never transforms driver output on its own.

## Considered Options

- **Per-query inferred compatibility** (each query's type narrowed to `'postgres'` as soon as it used a PostgreSQL-only feature, with an error when building for SQLite). Rejected: it still offers PG-only operators in autocompletion to developers who already know they need SQLite, and it makes every builder signature carry an extra phantom type for a guarantee most projects want globally.
- **A separate SQLite entry point / class** (`helice/sqlite`). Rejected: the goal is one query codebase that works on both databases, not a parallel builder.
- **Faking PostgreSQL result shapes in SQLite** (guessing booleans or JSON in the rows). Rejected: column types are erased at runtime, so any guess corrupts values (`views: 1` vs `active: 1`, a text column that happens to look like JSON).

## Consequences

- An operator is portable only when its SQLite translation gives the same results on the same data. ILIKE → `LIKE ... ESCAPE '\'` (case folding is ASCII-only in SQLite), case-sensitive LIKE → `GLOB` with pattern conversion, `= ANY(array)` → expanded `IN (...)`, `json_agg` / `json_build_object` → `json_group_array` / `json_object`. Regex, tsquery, JSONB operators, array-column operators and `array_agg` are PostgreSQL-only features.
- SQLite rendering normalises arguments that SQLite drivers refuse to bind: booleans become `1`/`0`, objects and arrays become JSON text, and `Date` values become ISO 8601 strings.
- A CTE or subquery built by a non-compatible instance cannot be given to a compatible one.
- PostgreSQL-only keys are refused through the same check as any unknown key: `where()` and `join()` turn every key their grammar does not know (at any depth) into `never`, since TypeScript skips excess-property checks on their generic arguments.
- SQLite has no `DELETE … USING`: it is rendered as `DELETE … WHERE rowid IN (SELECT … FROM target, using… WHERE …)`, so `WITHOUT ROWID` tables are not supported there.
- The minimum supported SQLite version is 3.39 (`RETURNING`, `RIGHT`/`FULL JOIN`).
