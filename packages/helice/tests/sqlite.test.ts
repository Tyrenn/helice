import { describe, expect, it } from 'vitest';
import { col } from '../src/types.js';
import { Helice } from '../src/index.js';
import { type BlogEnv, type Case, portableHelice, sqliteHelice } from './env.js';

const cases: Case[] = [

	{
		label    : 'placeholders become ?n and booleans 1/0',
		fn       : () => sqliteHelice.select('user').where({ active: true, '<>:id': 3 }).build(),
		expected : {
			query : 'SELECT *\nFROM user\nWHERE (\n\tactive = ?1\n\tAND id <> ?2\n)',
			args  : [1, 3],
		},
	},

	{
		label    : 'value lists expand into IN / NOT IN',
		fn       : () => sqliteHelice.select('user').where({ id: [1, 2, null], '<>:id': [3, 4] }).build(),
		expected : {
			query : 'SELECT *\nFROM user\nWHERE (\n\t( id IS NULL OR id IN (?1, ?2) )\n\tAND id NOT IN (?3, ?4)\n)',
			args  : [1, 2, 3, 4],
		},
	},

	{
		label    : 'comparison lists expand into an AND chain',
		fn       : () => sqliteHelice.select('post').where({ '>=:views': [10, 20] }).build(),
		expected : {
			query : 'SELECT *\nFROM post\nWHERE (\n\t(views >= ?1 AND views >= ?2)\n)',
			args  : [10, 20],
		},
	},

	{
		label    : '~~ becomes GLOB with a converted pattern',
		fn       : () => sqliteHelice.select('post').where({ '~~:title': '100\\%_a*b?[c]%' }).build(),
		expected : {
			query : 'SELECT *\nFROM post\nWHERE (\n\ttitle GLOB ?1\n)',
			args  : ['100%?a[*]b[?][[]c]*'],
		},
	},

	{
		label    : '!~~ against a column converts the pattern in SQL',
		fn       : () => sqliteHelice.select('post').where({ '!~~:title': col('content') }).build(),
		expected : {
			query : "SELECT *\nFROM post\nWHERE (\n\ttitle NOT GLOB replace(replace(replace(replace(replace(content, '[', '[[]'), '*', '[*]'), '?', '[?]'), '%', '*'), '_', '?')\n)",
			args  : [],
		},
	},

	{
		label    : '~~* / !~~* become LIKE with the PostgreSQL escape character',
		fn       : () => sqliteHelice.select('post').where({ '~~*:content': 'x%', '!~~*:title': ['a%', 'b%'] }).build(),
		expected : {
			query : "SELECT *\nFROM post\nWHERE (\n\tcontent LIKE ?1 ESCAPE '\\'\n\tAND (title NOT LIKE ?2 ESCAPE '\\' OR title NOT LIKE ?3 ESCAPE '\\')\n)",
			args  : ['x%', 'a%', 'b%'],
		},
	},

	{
		label    : 'json_agg / json_build_object become json_group_array / json_object',
		fn       : () => sqliteHelice.select('post')
			.field({
				id     : 'id',
				titles : { fn: 'json_agg', group: 'id', value: { t: 'title', v: 'views' } },
				o      : { fn: 'json_build_object', value: { a: 'id' } },
			})
			.build(),
		expected : {
			query : "SELECT id AS id, json_group_array(json_object('t', title, 'v', views)) AS titles, json_object('a', id) AS o\nFROM post\nGROUP BY id",
			args  : [],
		},
	},

	{
		label    : 'CTE + IN subquery share one ?n sequence',
		fn       : () => sqliteHelice.select('post')
			.with('active_user', sqliteHelice.select('user').field(['id', 'name']).where({ active: true }))
			.join({ 'i#active_user': 'id = post.author_id' })
			.in('post.id', sqliteHelice.select('comment').field(['post_id']).where({ id: [7, 8] }))
			.where({ 'post.published': false })
			.build(),
		expected : {
			query : 'WITH active_user AS (\nSELECT id, name\nFROM user\nWHERE (\n\tactive = ?1\n)\n)\nSELECT *\nFROM post\nINNER JOIN active_user\n\tON active_user.id = post.author_id\nWHERE (\n\tpost.id IN (SELECT post_id\n\tFROM comment\n\tWHERE (\n\t\tid IN (?2, ?3)\n\t))\n\tAND post.published = ?4\n)',
			args  : [1, 7, 8, 0],
		},
	},

	{
		label    : 'INSERT normalises booleans, arrays, objects and dates',
		fn       : () => sqliteHelice.insert('post')
			.values({ id: 1, title: 't', published: true, tags: ['a'], meta: { d: new Date(0) } })
			.returning(['id'])
			.build(),
		expected : {
			query : 'INSERT INTO post\n(id, title, published, tags, meta)\nVALUES (?1, ?2, ?3, ?4, ?5)\nRETURNING id',
			args  : [1, 't', 1, '["a"]', '{"d":"1970-01-01T00:00:00.000Z"}'],
		},
	},

	{
		label    : 'UPDATE with a value list',
		fn       : () => sqliteHelice.update('post').set({ published: false, meta: { x: 1 } }).where({ id: [1, 2] }).returning('id').build(),
		expected : {
			query : 'UPDATE post\nSET published = ?1,\n\tmeta = ?2\nWHERE (\n\tid IN (?3, ?4)\n)\nRETURNING id',
			args  : [0, '{"x":1}', 1, 2],
		},
	},

	{
		label    : 'DELETE … USING becomes a rowid subquery',
		fn       : () => sqliteHelice.delete('post')
			.using(['user'])
			.where({ 'user.active': false, author_id: col('user.id') })
			.returning('id')
			.build(),
		expected : {
			query : 'DELETE FROM post\nWHERE rowid IN (\n\tSELECT post.rowid\n\tFROM post, user\n\tWHERE (\n\t\tuser.active = ?1\n\t\tAND author_id = user.id\n\t)\n)\nRETURNING id',
			args  : [0],
		},
	},

	{
		label    : 'empty lists keep PostgreSQL truth values (ANY false, ALL true)',
		fn       : () => sqliteHelice.select('post').where({ '>=:views': [], '~~*:title': [] }).build(),
		expected : {
			query : 'SELECT *\nFROM post\nWHERE (\n\tTRUE\n\tAND FALSE\n)',
			args  : [],
		},
	},

	{
		label    : 'a $n inside a string literal is not a placeholder',
		fn       : () => sqliteHelice.select('post').field({ price: "'costs $5'", id: 'id' }).where({ id: 1 }).build(),
		expected : {
			query : "SELECT 'costs $5' AS price, id AS id\nFROM post\nWHERE (\n\tid = ?1\n)",
			args  : [1],
		},
	},

	{
		label    : 'Compatibility rendering PostgreSQL keeps PostgreSQL output',
		fn       : () => portableHelice.select('user').where({ active: true, id: [1, 2] }).build(),
		expected : {
			query : 'SELECT *\nFROM user\nWHERE (\n\tactive = $1\n\tAND id = ANY($2)\n)',
			args  : [true, [1, 2]],
		},
	},
];


// PostgreSQL-only features forced past the types still fail loudly at render time.
const postgresOnly: Array<{ label: string; fn: () => unknown; message: RegExp }> = [
	{ label: 'regex match',          fn: () => (sqliteHelice.select('post') as any).where({ '~:title': 'a' }).build(),                                     message: /regex/ },
	{ label: 'full-text search',     fn: () => (sqliteHelice.select('post') as any).where({ '@@:tags': { value: 'a', language: 'english' } }).build(),    message: /full-text search/ },
	{ label: 'JSONB operator',       fn: () => (sqliteHelice.select('post') as any).where({ '@>:meta': {} }).build(),                                     message: /JSONB/ },
	{ label: 'array column operator', fn: () => (sqliteHelice.select('post') as any).where({ '[=]:tags': 'a' }).build(),                                   message: /array column/ },
	{ label: 'array_agg',            fn: () => (sqliteHelice.select('post') as any).field({ x: { fn: 'array_agg', value: 'id' } }).build(),               message: /array_agg/ },
];


if (!process.env.VITEST) {
	for (const { label, fn } of cases) {
		console.log(`\n── ${label}`);
		console.log(fn());
	}
}

describe('SQLite', () => {
	for (const { label, fn, expected } of cases) {
		it(label, () => expect(fn()).toEqual(expected));
	}

	it('refuses to declare compatibility after a CTE was registered', () => {
		const withCTE = new Helice<BlogEnv>().with('active_user', new Helice<BlogEnv>().select('user').field(['id', 'name']));
		expect(() => withCTE.compatibleWith('sqlite')).toThrow(/before registering CTEs/);
	});

	describe('PostgreSQL-only features throw', () => {
		for (const { label, fn, message } of postgresOnly) {
			it(label, () => expect(fn).toThrow(message));
		}
	});
});
