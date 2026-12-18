import { describe, expectTypeOf, it } from 'vitest';
import { Helice, col } from '../src/index.js';
import { VerboseSyntaxKeys } from '../src/syntaxkeys.js';
import { type BlogEnv, helice, portableHelice, sqliteHelice } from './env.js';

// Type-level checks: these bodies are type-checked by `tsc -p tests` and never need to run.
// Every `@ts-expect-error` below fails the type check if the line it guards becomes valid.

describe('SQLite Compatibility — types', () => {

	it('removes PostgreSQL-only WHERE keys once Compatibility is declared', () => {
		const check = () => {
			// @ts-expect-error regex match is PostgreSQL-only
			sqliteHelice.select('post').where({ '~:title': 'a' });
			// @ts-expect-error case-insensitive regex match is PostgreSQL-only
			sqliteHelice.select('post').where({ '~*:title': 'a' });
			// @ts-expect-error full-text search is PostgreSQL-only
			sqliteHelice.select('post').where({ '@@:tags': { value: 'a', language: 'english' } });
			// @ts-expect-error JSONB operators are PostgreSQL-only
			sqliteHelice.select('post').where({ '@>:meta': { a: 1 } });
			// @ts-expect-error JSONB operators are PostgreSQL-only
			sqliteHelice.select('post').where({ '?:meta': 'a' });
			// @ts-expect-error array-column operators are PostgreSQL-only
			sqliteHelice.select('post').where({ '[=]:tags': 'a' });
			// @ts-expect-error PostgreSQL-only keys are refused inside OR groups too
			sqliteHelice.select('post').where({ '&&:g': [{ id: 1 }, { '~:title': 'a' }] });
			// @ts-expect-error PostgreSQL-only keys are refused in JOIN conditions
			sqliteHelice.select('post').join({ 'post@p': { '#': 'INNER', id: col('post.id'), '[=]:tags': 'a' } });

			// Portable operators stay available
			sqliteHelice.select('post').where({
				id          : [1, 2, null],
				'<>:id'     : [3],
				'>=:views'  : 10,
				'~~:title'  : 'a%',
				'~~*:title' : 'a%',
				'!~~:title' : 'a%',
				'!~~*:title': 'a%',
				'between:views': [1, 2],
			});
		};
		void check;
	});

	it('keeps PostgreSQL-only keys without Compatibility', () => {
		const check = () => {
			helice.select('post').where({ '~:title': 'a', '[=]:tags': 'a', '@>:meta': { a: 1 } });
		};
		void check;
	});

	it('removes array_agg from fields once Compatibility is declared', () => {
		const check = () => {
			// @ts-expect-error array_agg is PostgreSQL-only
			sqliteHelice.select('post').field({ ids: { fn: 'array_agg', value: 'id' } });
			sqliteHelice.select('post').field({ ids: { fn: 'json_agg', value: 'id' } });
			helice.select('post').field({ ids: { fn: 'array_agg', value: 'id' } });
		};
		void check;
	});

	it('works with a custom SyntaxKeys set', () => {
		const verbose = new Helice<BlogEnv, VerboseSyntaxKeys>(VerboseSyntaxKeys).compatibleWith('sqlite', { dialect: 'sqlite' });
		const check = () => {
			// @ts-expect-error regex match is PostgreSQL-only
			verbose.select('post').where({ 'title ~': 'a' });
			verbose.select('post').where({ 'title ~~*': 'a%' });
		};
		void check;
	});

	it('refuses CTEs and subqueries from an instance without Compatibility', () => {
		const check = () => {
			// @ts-expect-error a non-compatible query cannot be embedded in a compatible one
			sqliteHelice.select('post').with('active_user', helice.select('user').field(['id', 'name']));
			// @ts-expect-error a non-compatible query cannot be embedded in a compatible one
			sqliteHelice.select('post').in('author_id', helice.select('user').field(['id']));
			// @ts-expect-error a non-compatible query cannot be embedded in a compatible one
			sqliteHelice.with('active_user', helice.select('user').field(['id', 'name']));

			sqliteHelice.select('post').in('author_id', sqliteHelice.select('user').field(['id']));
			helice.select('post').in('author_id', sqliteHelice.select('user').field(['id']));
		};
		void check;
	});

	it('only accepts a known Output Dialect', () => {
		const check = () => {
			// @ts-expect-error unknown dialect
			new Helice<BlogEnv>().compatibleWith('sqlite', { dialect: 'mysql' });
		};
		void check;
	});

	it('types result rows as the Output Dialect returns them', () => {
		const sqliteRow   = sqliteHelice.select('post').field(['id', 'published', 'tags', 'meta']);
		const pgRow       = portableHelice.select('post').field(['id', 'published', 'tags', 'meta']);
		const runtimeDialect = process.env.DB === 'sqlite' ? 'sqlite' : 'postgres';
		const either      = new Helice<BlogEnv>().compatibleWith('sqlite', { dialect: runtimeDialect });
		const eitherRow   = either.select('post').field(['id', 'published', 'tags', 'meta']);

		expectTypeOf<typeof sqliteRow.inferTableType>().toEqualTypeOf<{ id: number; published: 0 | 1; tags: string; meta: string }>();
		expectTypeOf<typeof pgRow.inferTableType>().toEqualTypeOf<{ id: number; published: boolean; tags: string[]; meta: Record<string, any> }>();
		expectTypeOf<typeof eitherRow.inferTableType>().toEqualTypeOf<{ id: number; published: boolean | 0 | 1; tags: string[] | string; meta: Record<string, any> | string }>();

		const agg = sqliteHelice.select('post').field({ titles: { fn: 'json_agg', value: 'title' } });
		expectTypeOf<typeof agg.inferTableType>().toEqualTypeOf<{ readonly titles: string }>();

		const returning = sqliteHelice.insert('post').values({ id: 1 }).returning(['id', 'published']);
		expectTypeOf<typeof returning.inferTableType>().toEqualTypeOf<{ id: number; published: 0 | 1 }>();
	});
});
