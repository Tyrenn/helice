import { describe, it } from 'vitest';
import { col } from '../src/index.js';
import { helice, verboseHelice } from './env.js';

// Type-level checks: these bodies are type-checked by `tsc -p tests` and never need to run.
// Every `@ts-expect-error` below fails the type check if the line it guards becomes valid.

describe('WHERE keys — types', () => {

	it('refuses unknown keys', () => {
		const check = () => {
			// @ts-expect-error misspelt column
			helice.select('post').where({ titel: 'x' });
			// @ts-expect-error misspelt column next to a valid one
			helice.select('post').where({ published: true, titel: 'x' });
			// @ts-expect-error misspelt column inside an OR group
			helice.select('post').where({ '&&:g': [{ published: true }, { titel: 'x' }] });
			// @ts-expect-error misspelt column in a top-level OR array
			helice.select('post').where([{ published: true }, { titel: 'x' }]);
			// @ts-expect-error column of a table the query cannot reach
			helice.select('post').where({ 'user.active': true });
			// @ts-expect-error unknown operator
			helice.select('post').where({ '=~:title': 'x' });
			// @ts-expect-error misspelt column with the verbose syntax
			verboseHelice.select('post').where({ 'titel =': 'x' });
			// @ts-expect-error misspelt column in UPDATE
			helice.update('post').set({ views: 0 }).where({ titel: 'x' });
			// @ts-expect-error misspelt column in DELETE
			helice.delete('post').where({ titel: 'x' });
			// @ts-expect-error col() pointing at a column that does not exist
			helice.select('post').where({ author_id: col('user.idd') });
		};
		void check;
	});

	it('accepts every way of naming a reachable column', () => {
		const check = () => {
			// bare and prefixed names of the main table
			helice.select('post').where({ title: 'x', 'post.published': true });
			// joined tables, with or without a join-type prefix or an alias
			helice.select('post').join({ 'i#user': 'id = post.author_id' }).where({ 'user.active': true });
			helice.select('post').join({ 'user@u': 'id = post.author_id' }).where({ 'u.active': true });
			// tables added by using(), CTEs included
			helice.update('post').using(['user']).set({ views: 0 }).where({ 'post.author_id': col('user.id'), 'user.active': false });
			helice.delete('post')
				.with('stale', helice.select('user').where({ active: false }))
				.using(['stale'])
				.where({ 'post.author_id': col('stale.id') });
			// correlated subquery: col() may point at the outer query
			helice.select('user').exists(helice.select('post').where({ 'post.author_id': col('user.id') }));
			// operators, groups, verbose syntax
			helice.select('post').where({ '>=:views': 10, '&&:g': [{ '~~:title': 'a%' }, { 'between:views': [1, 2] }] });
			verboseHelice.select('post').where({ 'title =': 'x', 'views >=': 10 });
		};
		void check;
	});

	it('refuses unknown JOIN tables and condition keys', () => {
		const check = () => {
			// @ts-expect-error unknown table
			helice.select('post').join({ usr: 'id = post.author_id' });
			// @ts-expect-error misspelt column in an object condition
			helice.select('post').join({ user: { '#': 'INNER', idd: col('post.author_id') } });
			// @ts-expect-error misspelt column inside an OR group of a condition
			helice.select('post').join({ user: { '#': 'INNER', id: col('post.author_id'), '&&:g': [{ active: true }, { actve: true }] } });

			helice.select('post').join({ 'i#user@u': 'id = post.author_id', comment: { '#': 'LEFT', post_id: col('post.id') } });
		};
		void check;
	});
});
