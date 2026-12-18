import { Field, FieldHasDuplicateAliases, FieldParser, TableFromField } from "./clauses/field.js";
import { shiftParams, FlatEnv, FlatEnvKeys } from "./clauses/common.js";
import { In, buildInClauses } from "./clauses/in.js";
import { mergeWHEREAsAND, RejectUnknownWhereKeys, Where, WhereObject, WhereParser, EnvFromWhereRestrictionSpec, WhereRestrictionSpec } from "./clauses/where.js";
import { ValuesParser } from "./clauses/values.js";
import { COMPILE, Compiled, Dialect, EmbeddableIn, finalize, IsCompatible, OutputRow } from "./dialect.js";
import { DefaultSyntaxKeys, SyntaxKeys, SyntaxKeysConstant } from "./syntaxkeys.js";
import { SelectPrepareArgs, SelectPrepareOptions, SelectQuery } from "./select.js";
import { Environment, MethodResultType, Obj, Simplify, Table } from "./types.js";


type SetClause<T extends Table> = { [K in keyof T]?: T[K] | null }

type UpdatePrepareOptions<AccEnv extends Environment, T extends keyof AccEnv & string> = {
	set?  : boolean;
	where?: boolean | WhereRestrictionSpec<AccEnv>;
}

type UpdatePrepareArgs<
	Env    extends Environment,
	AccEnv extends Environment,
	T      extends keyof Env & string,
	SK     extends SyntaxKeys,
	Opts
> = Simplify<
	(Opts extends { set: true }
		? { set?: SetClause<Env[T]> }
		: {})
	& (Opts extends { where: true }
		? { where?: Where<AccEnv, SK, T> }
		: Opts extends { where: infer W extends WhereRestrictionSpec<AccEnv> }
			? { where?: Where<EnvFromWhereRestrictionSpec<AccEnv, W>, SK, T> }
			: {})
>


/**
 * Fluent builder for an UPDATE query.
 *
 * @typeParam Env        - Full database environment: all tables potentially reachable.
 * @typeParam AccEnv     - Accessible environment: tables available to WHERE and SET.
 *                         Starts as `{ [T]: Table }`, grows with each `.using()` call.
 * @typeParam T          - Target table name (`keyof Env`).
 * @typeParam SK         - Syntax-key configuration.
 * @typeParam ReturnType - Shape of a single RETURNING row, refined by `.returning()`.
 *                         Defaults to `{}` (no RETURNING clause).
 * @typeParam CTEArgs    - Accumulated runtime-argument types for registered CTEs, keyed by alias.
 *                         Grows with each `.with(alias, cte, options)` call.
 */
export class UpdateQuery<
	Env        extends Environment,
	AccEnv     extends Environment,
	T          extends keyof Env & string,
	SK         extends SyntaxKeys,
	ReturnType extends Table                = {},
	CTEArgs    extends Record<string, any>  = {}
> {

	/** Phantom: exposes ReturnType for external `typeof query.inferTableType` inference. */
	declare readonly inferTableType : OutputRow<ReturnType, SK>;

	/** Phantom: whether this query comes from an instance that declared Compatibility. */
	declare readonly heliceCompatible : IsCompatible<SK>;

	#dialect : Dialect;

	#table     : string;
	#sk        : SyntaxKeysConstant;
	#set       : Obj | undefined;
	#where     : Obj | undefined;
	#using     : string[] = [];
	#returning : Field<Pick<Env, T>, T, SK> | undefined;
	#in : In[] = [];
	#ctes      : Array<{ alias: string, compile: Compiled }> = [];

	constructor(table : T, sk : SyntaxKeysConstant = DefaultSyntaxKeys, preCTEs?: Array<{ alias: string, compile: Compiled }>, dialect : Dialect = 'postgres') {
		this.#dialect = dialect;
		this.#table = table;
		this.#sk    = sk;
		if(preCTEs?.length) this.#ctes = [...preCTEs];
	}

	/**
	 * Registers a CTE (WITH clause). The CTE is a SELECT query whose result is
	 * available as `alias` in subsequent `.using()` calls.
	 *
	 * @example `.with('recent', db.select('post').where({ published: true }))`
	 *          → `WITH recent AS (SELECT * FROM post WHERE published = $1)`
	 */
	with<
		Alias         extends string,
		CTETable      extends Table,
		CTEAccEnv     extends Environment                     = any,
		CTEFieldScope extends Environment                     = any,
		CTEFrom       extends keyof CTEAccEnv | undefined     = any,
		CTESK         extends SyntaxKeys                      = DefaultSyntaxKeys,
		CTEOpts       extends SelectPrepareOptions<CTEAccEnv> = {}
	>(
		alias   : Alias,
		cte     : Pick<SelectQuery<any, CTEAccEnv, CTETable, CTEFrom, CTESK, CTEFieldScope, any>, 'prepare' | 'cteInfer'> & EmbeddableIn<SK>,
		options?: CTEOpts
	) {
		this.#ctes.push({ alias, compile: (cte as any)[COMPILE](options) });
		return (this as unknown) as MethodResultType<
			UpdateQuery<
				Env & { [K in Alias]: CTETable },
				AccEnv, T, SK, ReturnType,
				CTEArgs & ([keyof SelectPrepareArgs<CTEAccEnv, CTEFieldScope, CTESK, CTEOpts, CTEFrom>] extends [never]
					? {}
					: { [K in Alias]?: SelectPrepareArgs<CTEAccEnv, CTEFieldScope, CTESK, CTEOpts, CTEFrom> })
			>,
			typeof this, never
		>;
	}

	/**
	 * Adds additional tables to the query's FROM clause (PostgreSQL UPDATE FROM syntax).
	 * These tables can be referenced in `.where()`. Join conditions must be expressed in `.where()`.
	 *
	 * @example `.using(['user', 'address'])` → `FROM user, address`
	 */
	using<const Tables extends ReadonlyArray<keyof Env & string>>(tables : Tables) {
		this.#using = [...tables] as string[];
		return (this as unknown) as MethodResultType<
			UpdateQuery<Env, Simplify<AccEnv & { [K in Tables[number]]: Env[K] }>, T, SK, ReturnType, CTEArgs>,
			typeof this, "using"
		>;
	}

	/**
	 * Specifies the static SET clause: which columns to update and their new values.
	 * All values are parameterized ($1, $2, ...).
	 */
	set(v : SetClause<Env[T]>) {
		this.#set = v as Obj;
		return (this as unknown) as MethodResultType<
			UpdateQuery<Env, AccEnv, T, SK, ReturnType, CTEArgs>,
			typeof this, "set"
		>;
	}

	/**
	 * Adds a static WHERE condition to filter which rows are updated.
	 * Bare column names refer to the target table; qualified names (`table.col`) reference
	 * additional tables added via `.using()`.
	 */
	where<W extends Where<AccEnv, SK, T, Env>>(where : W & RejectUnknownWhereKeys<W, WhereObject<AccEnv, SK, T, Env>, SK>) {
		this.#where = where as Obj;
		return (this as unknown) as MethodResultType<
			UpdateQuery<Env, AccEnv, T, SK, ReturnType, CTEArgs>,
			typeof this, "where"
		>;
	}

	in<Col extends FlatEnvKeys<AccEnv, T> & string>(
		column   : Col,
		subquery : Pick<SelectQuery<any, any, Record<string, FlatEnv<AccEnv, T>[Col & keyof FlatEnv<AccEnv, T>]>, any, any>, 'prepare'> & EmbeddableIn<SK>
	) {
		this.#in.push({ column, not: false, fn: (subquery as any)[COMPILE]() });
		return (this as unknown) as MethodResultType<
			UpdateQuery<Env, AccEnv, T, SK, ReturnType, CTEArgs>,
			typeof this, "using" | "with"
		>;
	}

	notIn<Col extends FlatEnvKeys<AccEnv, T> & string>(
		column   : Col,
		subquery : Pick<SelectQuery<any, any, Record<string, FlatEnv<AccEnv, T>[Col & keyof FlatEnv<AccEnv, T>]>, any, any>, 'prepare'> & EmbeddableIn<SK>
	) {
		this.#in.push({ column, not: true, fn: (subquery as any)[COMPILE]() });
		return (this as unknown) as MethodResultType<
			UpdateQuery<Env, AccEnv, T, SK, ReturnType, CTEArgs>,
			typeof this, "using" | "with"
		>;
	}

	exists(subquery : Pick<SelectQuery<any, any, any, any, any>, 'prepare'> & EmbeddableIn<SK>) {
		this.#in.push({ not: false, fn: (subquery as any)[COMPILE]() });
		return (this as unknown) as MethodResultType<
			UpdateQuery<Env, AccEnv, T, SK, ReturnType, CTEArgs>,
			typeof this, "using" | "with"
		>;
	}

	notExists(subquery : Pick<SelectQuery<any, any, any, any, any>, 'prepare'> & EmbeddableIn<SK>) {
		this.#in.push({ not: true, fn: (subquery as any)[COMPILE]() });
		return (this as unknown) as MethodResultType<
			UpdateQuery<Env, AccEnv, T, SK, ReturnType, CTEArgs>,
			typeof this, "using" | "with"
		>;
	}

	/**
	 * Adds a RETURNING clause. Accepts the same syntax as SELECT's `.field()`.
	 */
	returning<const F extends Field<Pick<Env, T>, T, SK>>(
		field : [FieldHasDuplicateAliases<F, SK>] extends [false] ? F : "[WARNING] : Duplicated Column Alias"
	) {
		this.#returning = field as any;
		return (this as unknown) as MethodResultType<
			UpdateQuery<Env, AccEnv, T, SK, TableFromField<Pick<Env, T>, F, T, SK>, CTEArgs>,
			typeof this, "returning"
		>;
	}

	/**
	 * Returns a reusable function that generates `{ query, args }` on each call.
	 *
	 * @param options.set   - Enable runtime SET values at call time.
	 * @param options.where - Enable runtime WHERE merged AND with the static WHERE.
	 *                        Pass a restriction spec to limit which columns are allowed.
	 * @param executor      - When provided, the prepared function calls it and returns its result.
	 */
	prepare<const Opts extends UpdatePrepareOptions<AccEnv, T>>(options?: Opts): (args?: UpdatePrepareArgs<Env, AccEnv, T, SK, Opts> & CTEArgs) => { query: string; args: any[] }
	prepare<const Opts extends UpdatePrepareOptions<AccEnv, T>, Result>(options: Opts | undefined, executor: (query: string, args: any[]) => Result): (args?: UpdatePrepareArgs<Env, AccEnv, T, SK, Opts> & CTEArgs) => Result
	prepare<const Opts extends UpdatePrepareOptions<AccEnv, T>, Result>(
		options?  : Opts,
		executor? : (query: string, args: any[]) => Result
	): (args?: UpdatePrepareArgs<Env, AccEnv, T, SK, Opts> & CTEArgs) => { query: string; args: any[] } | Result
	{
		const compile = this[COMPILE](options);
		return (args? : any) => {
			const result = finalize(compile(args, this.#dialect), this.#dialect);
			return executor ? executor(result.query, result.args) : result;
		};
	}

	/** @internal Compiles the query with `$n` placeholders, for the given dialect. Used by embedding queries. */
	[COMPILE](options? : any) : Compiled {
		return (args : any, dialect : Dialect) => {
			const castedArgs = args;
			const pretty     = true;

			// ── CTEs ─────────────────────────────────────────────────────────────
			const cteParts  : string[] = [];
			const cteArgs   : any[]    = [];
			let   paramOffset          = 0;

			for(const { alias, compile } of this.#ctes){
				const result     = compile(castedArgs?.[alias], dialect);
				const shiftedSQL = shiftParams(result.query, paramOffset);
				cteParts.push(`${alias} AS (\n${shiftedSQL}\n)`);
				cteArgs.push(...result.args);
				paramOffset += result.args.length;
			}

			// ── SET ──────────────────────────────────────────────────────────────
			const effectiveSet = (options?.set && castedArgs?.set)
				? castedArgs.set as Obj
				: this.#set;

			const vp = new ValuesParser(pretty);
			if(effectiveSet) vp.parse(effectiveSet, 1);
			if(!vp.setSQL)
				throw new Error(`Helice : UPDATE '${this.#table}' requires a SET clause (none provided statically or at runtime)`);

			// ── IN subqueries ────────────────────────────────────────────────────
			const { sql: inSQL, args: inArgsList, nextIdx: inNextIdx } =
				buildInClauses(this.#in, vp.idx, pretty, dialect);

			// ── WHERE (static) ───────────────────────────────────────────────────
			const whereParser = new WhereParser(this.#sk, pretty, dialect);
			if(this.#where) whereParser.parse(this.#where, inNextIdx);
			else            whereParser.idx = inNextIdx;

			// ── WHERE (runtime) ──────────────────────────────────────────────────
			let runtimeWhereSQL    = '';
			let runtimeWhereValues : any[] = [];
			let runtimeWhereFrom   = '';
			if(options?.where && castedArgs?.where){
				const runtimeParser = new WhereParser(this.#sk, pretty, dialect);
				runtimeParser.parse(castedArgs.where as Obj, whereParser.idx);
				runtimeWhereSQL    = runtimeParser.where;
				runtimeWhereValues = runtimeParser.values;
				runtimeWhereFrom   = runtimeParser.from;
			}

			const whereSQL = mergeWHEREAsAND(pretty, inSQL, whereParser.where, runtimeWhereSQL);

			// TSQuery (@@:) FROM additions — joined with the USING tables in the FROM clause.
			const tsqueryFrom = [whereParser.from, runtimeWhereFrom].join(' ').trimEnd().replace(/,\s*$/, '').trim();
			const fromParts   = tsqueryFrom ? [...this.#using, tsqueryFrom] : this.#using;

			// ── RETURNING ────────────────────────────────────────────────────────
			const fp = new FieldParser(this.#sk, dialect);
			if(this.#returning) fp.parse(this.#returning as any);

			const lines : string[] = [
				`UPDATE ${this.#table}`,
				vp.setSQL                ? `SET ${vp.setSQL}`               : '',
				fromParts.length > 0     ? `FROM ${fromParts.join(', ')}`   : '',
				whereSQL                 ? `WHERE ${whereSQL}`              : '',
				fp.select                ? `RETURNING ${fp.select}`         : '',
			];

			const mainSQL        = lines.filter(l => l.trim()).join('\n');
			const shiftedMainSQL = shiftParams(mainSQL, paramOffset);

			const fullSQL = cteParts.length > 0
				? `WITH ${cteParts.join(',\n')}\n${shiftedMainSQL}`
				: shiftedMainSQL;

			const result = {
				query : fullSQL,
				args  : [...cteArgs, ...vp.values, ...inArgsList, ...whereParser.values, ...runtimeWhereValues],
			};
			return result;
		};
	}

	/** Returns `{ query, args }` immediately. Shorthand for `.prepare()()`. */
	build(): { query: string; args: any[] } {
		return this.prepare()();
	}

	/**
	 * Builds and immediately calls `executor(query, args)`, returning its result.
	 * Shorthand for `.prepare(undefined, executor)()`.
	 */
	execute<Result>(executor: (query: string, args: any[]) => Result): Result {
		return this.prepare(undefined as any, executor)();
	}
}
