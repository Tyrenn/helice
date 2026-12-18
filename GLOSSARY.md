# Hélice

A typesafe query builder that turns fluent TypeScript calls into SQL text plus its arguments, for the database flavours it supports.

## Language

**Environment**:
The TypeScript description of a database: table names mapped to the shape of a row.
_Avoid_: Schema, DB type

**SyntaxKeys**:
The vocabulary a developer writes *into* the builder (operator and key tokens such as `>=:` or `views >=`). Independent of the SQL produced.
_Avoid_: Syntax, operators set

**Dialect**:
The flavour of SQL the builder writes *out* (PostgreSQL or SQLite). Independent of the SyntaxKeys used to write the query.
_Avoid_: Target, cible, driver, database

**Compatibility**:
An opt-in promise, declared on a Hélice instance, that every query it builds can be rendered in another Dialect than PostgreSQL. Without it, queries are PostgreSQL-only.
_Avoid_: Portability mode, SQLite mode

**PostgreSQL-only feature**:
A SyntaxKey or field function with no faithful equivalent outside PostgreSQL (same results on the same data). Unavailable once Compatibility is declared.
_Avoid_: Unsupported operator, PG extension

**Output Dialect**:
The Dialect a Hélice instance actually renders at runtime. Restricted to PostgreSQL unless Compatibility is declared.
_Avoid_: Target, current dialect
