import { Helice } from 'helice';

type User = { id: number; name: string; active: boolean };
type Post = { id: number; author_id: number; title: string; published: boolean; tags: string[] };

// Compatibility removes PostgreSQL-only features from the types:
// try '~:title' (regex) or '[=]:tags' below.
// Switch between PostgreSQL and SQLite above to compare the generated SQL.
const db = new Helice<{ user: User; post: Post }>().compatibleWith('sqlite', { dialect: 'sqlite' });

export const search = db.select('post')
	.field({ id: 'id', title: 'title' })
	.where({ id: [1, 2, 3], published: true, '~~*:title': '%helice%' })
	.build();

export const authors = db.select('user')
	.join({ 'i#post': 'author_id = user.id' })
	.field({
		name  : 'user.name',
		posts : { fn: 'json_agg', group: 'user.name', value: { title: 'post.title' } }
	})
	.build();
