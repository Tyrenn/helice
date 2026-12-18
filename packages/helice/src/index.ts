import { DeleteQuery } from "./delete.js";
import { InsertQuery } from "./insert.js";
import { SelectQuery } from "./select.js";
import { UpdateQuery } from "./update.js";
import { DefaultSyntaxKeys, SyntaxKeys, SyntaxKeysConstant } from "./syntaxkeys.js";
import { Environment, Table } from "./types.js";
import { COMPILE, Compiled, CompatibleSyntaxKeys, Dialect, EmbeddableIn } from "./dialect.js";

export { SelectQuery } from "./select.js";
export { InsertQuery } from "./insert.js";
export { UpdateQuery } from "./update.js";
export { DeleteQuery } from "./delete.js";
export { col, Column } from "./types.js";
export type { Environment, Table, AllowedColumnTypes } from "./types.js";
export { DefaultSyntaxKeys, VerboseSyntaxKeys } from "./syntaxkeys.js";
export type { SyntaxKeys, SyntaxKeysConstant, ToSyntaxKey } from "./syntaxkeys.js";
export type { Field } from "./clauses/field.js";
export type { Where, WhereRestrictionSpec } from "./clauses/where.js";
export type { Join } from "./clauses/join.js";
export type { Dialect, OutputRow, OutputValue, IsCompatible } from "./dialect.js";
export type { OrderBy } from "./clauses/orderby.js";


type CTEEntry = { alias: string; compile: Compiled };

export class Helice<Env extends Environment, SK extends SyntaxKeys = DefaultSyntaxKeys> {

	#sk      : SyntaxKeysConstant;
	#ctes    : CTEEntry[] = [];
	#dialect : Dialect    = 'postgres';

	constructor(sk : SyntaxKeysConstant = DefaultSyntaxKeys) {
		this.#sk = sk;
	}

	/**
	 * Declares Compatibility: every query built from the returned instance can be rendered
	 * in SQLite as well as PostgreSQL. PostgreSQL-only features (regex match, full-text search,
	 * JSONB and array-column operators, `array_agg`) disappear from the types.
	 *
	 * @param options.dialect - Output Dialect, chosen at runtime (e.g. from configuration).
	 *                          Defaults to `'postgres'`. Result types follow it: a `'sqlite'`
	 *                          literal gives SQLite shapes, a union gives both.
	 *
	 * Call it before `.with()`: a CTE registered earlier was never checked against compatibility.
	 *
	 * @example
	 * const db = new Helice<MyDB>().compatibleWith('sqlite', { dialect: 'sqlite' });
	 */
	compatibleWith<const D extends Dialect = 'postgres'>(
		target   : 'sqlite',
		options? : { dialect?: D }
	): Helice<Env, CompatibleSyntaxKeys<SK, D>> {
		if(target !== 'sqlite')
			throw new Error(`Helice : unknown compatibility target '${target}'`);
		const dialect = options?.dialect ?? 'postgres';
		if(dialect !== 'postgres' && dialect !== 'sqlite')
			throw new Error(`Helice : unknown dialect '${dialect}'`);
		// A CTE registered earlier could hold PostgreSQL-only features the types never refused
		if(this.#ctes.length > 0)
			throw new Error('Helice : declare compatibility before registering CTEs with .with()');

		const next = new Helice<Env, CompatibleSyntaxKeys<SK, D>>(this.#sk);
		next.#dialect = dialect;
		return next;
	}

	/**
	 * Registers a CTE at the instance level. Returns a new Helice whose environment
	 * is extended with the CTE table, so every subsequent query can join/reference it.
	 *
	 * @example
	 * const scoped = db.with('active_user', db.select('user').where({ active: true }))
	 * scoped.select('post').join({ active_user: 'id = post.author_id' }).prepare()()
	 *
	 * → WITH active_user AS (...) SELECT * FROM post LEFT JOIN active_user …
	 */
	with<
		Alias    extends string,
		CTETable extends Table,
		CTEAccEnv     extends Environment                     = any,
		CTEFieldScope extends Environment                     = any,
		CTEFrom       extends keyof CTEAccEnv | undefined     = any,
		CTESK         extends SyntaxKeys                      = DefaultSyntaxKeys,
	>(
		alias   : Alias,
		cte     : Pick<SelectQuery<any, CTEAccEnv, CTETable, CTEFrom, CTESK, CTEFieldScope, any>, 'prepare' | 'cteInfer'> & EmbeddableIn<SK>,
	): Helice<Env & { [K in Alias]: CTETable }, SK> {
		const next = new Helice<Env & { [K in Alias]: CTETable }, SK>(this.#sk);
		next.#ctes    = [...this.#ctes, { alias, compile: (cte as any)[COMPILE]() }];
		next.#dialect = this.#dialect;
		return next;
	}

	/** Starts a SELECT query on `tablename`. Pre-registered CTEs are automatically included. */
	select<T extends keyof Env & string>(tablename : T) : SelectQuery<Env, Pick<Env, T>, Env[T], T, SK> {
		return new SelectQuery<Env, Pick<Env, T>, Env[T], T, SK>(tablename, this.#sk, this.#ctes, this.#dialect);
	}

	/** Starts an INSERT query on `tablename`. */
	insert<T extends keyof Env & string>(tablename : T) : InsertQuery<Env, T, SK> {
		return new InsertQuery<Env, T, SK>(tablename, this.#sk, this.#dialect);
	}

	/** Starts an UPDATE query on `tablename`. Pre-registered CTEs are automatically included. */
	update<T extends keyof Env & string>(tablename : T) : UpdateQuery<Env, Pick<Env, T>, T, SK> {
		return new UpdateQuery<Env, Pick<Env, T>, T, SK>(tablename, this.#sk, this.#ctes, this.#dialect);
	}

	/** Starts a DELETE query on `tablename`. Pre-registered CTEs are automatically included. */
	delete<T extends keyof Env & string>(tablename : T) : DeleteQuery<Env, Pick<Env, T>, T, SK> {
		return new DeleteQuery<Env, Pick<Env, T>, T, SK>(tablename, this.#sk, this.#ctes, this.#dialect);
	}
}
