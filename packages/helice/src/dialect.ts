import { Column } from "./types.js";
import { SyntaxKeys } from "./syntaxkeys.js";


/* =========================================================================
   =  Dialect
   ========================================================================= */

/**
 * The flavour of SQL Hélice writes out.
 * PostgreSQL is the default; SQLite is available once Compatibility is declared
 * on the instance (`.compatibleWith('sqlite', …)`).
 */
export type Dialect = 'postgres' | 'sqlite';


/**
 * A query compiled down to PostgreSQL-style `$n` placeholders, rendered with the
 * dialect-specific SQL constructs. Placeholders and arguments are converted to the
 * Output Dialect only once, on the outermost query (see `finalize`), so nested
 * CTEs and subqueries can be shifted with `shiftParams` beforehand.
 */
export type Compiled = (args: any, dialect: Dialect) => { query: string; args: any[] };

/** Key of the internal compile method every query exposes to the queries embedding it. */
export const COMPILE = Symbol('helice.compile');



/* =========================================================================
   =  Compatibility — type level
   ========================================================================= */

/** Brand carried by the SyntaxKeys of a Hélice instance that declared Compatibility. */
export type CompatibilityBrand<Out extends Dialect = Dialect> = {
	readonly __heliceCompatibility: { readonly out: Out };
};

/** `true` when SK belongs to an instance that declared Compatibility. */
export type IsCompatible<SK> = SK extends CompatibilityBrand<any> ? true : false;

/** Output Dialect(s) an SK can render to. */
export type OutputDialectOf<SK> = SK extends CompatibilityBrand<infer Out> ? Out : 'postgres';

/**
 * SyntaxKeys entries that only exist in PostgreSQL. Once Compatibility is declared,
 * they become `never`, which removes every key built from them from the types.
 */
export type PostgresOnlySyntaxKeys =
	| 'regexLikeL' | 'regexLikeR' | 'softRegexLikeL' | 'softRegexLikeR'
	| 'tsqueryL' | 'tsqueryR'
	| 'arrayLikeL' | 'arrayLikeR' | 'arraySoftLikeL' | 'arraySoftLikeR'
	| 'arrayDislikeL' | 'arrayDislikeR' | 'arraySoftDislikeL' | 'arraySoftDislikeR'
	| 'arrayRegexLikeL' | 'arrayRegexLikeR' | 'arraySoftRegexLikeL' | 'arraySoftRegexLikeR'
	| 'arrayEqualityL' | 'arrayEqualityR' | 'arrayInequalityL' | 'arrayInequalityR'
	| 'arraySoftSuperiorL' | 'arraySoftSuperiorR' | 'arraySoftInferiorL' | 'arraySoftInferiorR'
	| 'arrayStrictSuperiorL' | 'arrayStrictSuperiorR' | 'arrayStrictInferiorL' | 'arrayStrictInferiorR'
	| 'jsonbContainsL' | 'jsonbContainsR' | 'jsonbContainedByL' | 'jsonbContainedByR'
	| 'jsonbHasKeyL' | 'jsonbHasKeyR' | 'jsonbHasAnyKeyL' | 'jsonbHasAnyKeyR'
	| 'jsonbHasAllKeysL' | 'jsonbHasAllKeysR';

/** SyntaxKeys of an instance that declared Compatibility, rendering to `Out`. */
export type CompatibleSyntaxKeys<SK extends SyntaxKeys, Out extends Dialect> =
	{ [K in Exclude<keyof SK, keyof CompatibilityBrand>]: K extends PostgresOnlySyntaxKeys ? never : SK[K] }
	& CompatibilityBrand<Out>;


/** Field aggregation functions available for a given SK. */
export type AggregationFn<SK> = IsCompatible<SK> extends true ? 'json_agg' : 'json_agg' | 'array_agg';


/**
 * What a value of declared type V looks like once read back from SQLite:
 * booleans come back as 0/1, objects/arrays (JSON, dates…) as text.
 */
type SQLiteValue<V> =
	V extends boolean ? 0 | 1 :
	V extends null | undefined ? V :
	V extends object ? string :
	V;

/** Value of declared type V as returned by the given Output Dialect(s). */
export type OutputValue<V, Out extends Dialect> = Out extends 'sqlite' ? SQLiteValue<V> : V;

/** Result row shape as returned by the Output Dialect(s) of SK. */
export type OutputRow<Row, SK> =
	IsCompatible<SK> extends true
		? { [K in keyof Row]: OutputValue<Row[K], OutputDialectOf<SK>> }
		: Row;


/**
 * Constraint on a query embedded in another one (CTE, IN / EXISTS subquery):
 * an instance that declared Compatibility only accepts queries from a compatible instance.
 */
export type EmbeddableIn<SK> = IsCompatible<SK> extends true ? { readonly heliceCompatible: true } : {};



/* =========================================================================
   =  Rendering helpers
   ========================================================================= */

/** Throws the error raised when a PostgreSQL-only feature reaches the SQLite renderer. */
export function postgresOnly(feature: string): never {
	throw new Error(`Helice : '${feature}' is a PostgreSQL-only feature and cannot be rendered in SQLite`);
}


const GLOB_SPECIAL: Record<string, string> = { '*': '[*]', '?': '[?]', '[': '[[]' };

/**
 * Converts a PostgreSQL LIKE pattern (`%`, `_`, `\` escape) into an equivalent SQLite GLOB pattern.
 * GLOB is case-sensitive, like PostgreSQL's LIKE (`~~`), whereas SQLite's LIKE is not.
 */
export function likeToGlob(pattern: string): string {
	let out = '';
	for(let i = 0; i < pattern.length; i++){
		const c = pattern[i];
		if(c === '\\' && i + 1 < pattern.length){
			const next = pattern[++i];
			out += GLOB_SPECIAL[next] ?? next;
		}
		else if(c === '%') out += '*';
		else if(c === '_') out += '?';
		else out += GLOB_SPECIAL[c] ?? c;
	}
	return out;
}

/**
 * SQL expression converting a LIKE pattern held by a column into a GLOB pattern.
 * Backslash escapes are not handled here (documented limitation).
 */
export function likeToGlobSQL(expr: string): string {
	return `replace(replace(replace(replace(replace(${expr}, '[', '[[]'), '*', '[*]'), '?', '[?]'), '%', '*'), '_', '?')`;
}


/**
 * Renders `name <op> value` in the given dialect, `op` being Hélice's PostgreSQL operator.
 * `push` registers a value as a parameter (or returns a column name) and gives back its SQL.
 */
export function renderComparison(dialect: Dialect, name: string, op: string, value: any, push: (v: any) => string): string {
	if(dialect === 'postgres')
		return `${name} ${op} ${push(value)}`;

	switch(op){
		case '~~'  : return `${name} GLOB ${globOperand(value, push)}`;
		case '!~~' : return `${name} NOT GLOB ${globOperand(value, push)}`;
		case '~~*' : return `${name} LIKE ${push(value)} ESCAPE '\\'`;
		case '!~~*': return `${name} NOT LIKE ${push(value)} ESCAPE '\\'`;
		case '~'   :
		case '~*'  : return postgresOnly(`${op} (regex match)`);
		default    : return `${name} ${op} ${push(value)}`;
	}
}

function globOperand(value: any, push: (v: any) => string): string {
	if(value instanceof Column) return likeToGlobSQL(value.name);
	return push(typeof value === 'string' ? likeToGlob(value) : value);
}


/**
 * Renders `name <op> ANY|ALL(values)` for a list of (non-null) values.
 * PostgreSQL binds the list as one array parameter; SQLite has no arrays, so the list
 * is expanded: `IN (…)` / `NOT IN (…)` for equality, an OR / AND chain otherwise.
 */
export function renderListComparison(
	dialect   : Dialect,
	name      : string,
	op        : string,
	arrMethod : 'ANY' | 'ALL',
	values    : any[],
	push      : (v: any) => string
): string {
	if(dialect === 'postgres')
		return `${name} ${op} ${arrMethod}(${push(values)})`;

	// Same truth value as PostgreSQL on an empty array: ANY is false, ALL is true
	if(values.length === 0) return arrMethod === 'ANY' ? 'FALSE' : 'TRUE';
	if(op === '=')  return `${name} IN (${values.map(push).join(', ')})`;
	if(op === '<>') return `${name} NOT IN (${values.map(push).join(', ')})`;
	const joiner = arrMethod === 'ANY' ? ' OR ' : ' AND ';
	return `(${values.map(v => renderComparison(dialect, name, op, v, push)).join(joiner)})`;
}



/* =========================================================================
   =  Placeholders
   ========================================================================= */

/**
 * Rewrites every `$n` placeholder of a SQL text, leaving single-quoted string literals untouched
 * (a field literal such as `'costs $5'` is not a placeholder).
 */
export function replacePlaceholders(sql: string, replace: (n: number) => string): string {
	return sql.replace(/'(?:[^']|'')*'|\$(\d+)/g, (match, n) => n === undefined ? match : replace(parseInt(n)));
}



/* =========================================================================
   =  Finalisation
   ========================================================================= */

/**
 * Converts a compiled query into the Output Dialect:
 * - SQLite: `$n` placeholders become `?n`, and arguments SQLite drivers refuse to bind are
 *   normalised (booleans → 1/0, Date → ISO 8601 text, objects/arrays → JSON text).
 * - PostgreSQL: unchanged.
 */
export function finalize(compiled: { query: string; args: any[] }, dialect: Dialect): { query: string; args: any[] } {
	if(dialect === 'postgres') return compiled;
	return {
		query : replacePlaceholders(compiled.query, n => `?${n}`),
		args  : compiled.args.map(toSQLiteArg),
	};
}

function toSQLiteArg(v: any): any {
	if(typeof v === 'boolean') return v ? 1 : 0;
	if(v instanceof Date) return v.toISOString();
	if(v === null || typeof v !== 'object') return v;
	if(ArrayBuffer.isView(v) || v instanceof ArrayBuffer) return v;
	return JSON.stringify(v);
}
