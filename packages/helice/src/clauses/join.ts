import { col, Column, Environment, Obj, Simplify, Table } from "../types.js";
import { DefaultSyntaxKeys, SKArrayCompareOPL, SKArrayCompareOPR, SKArrayEqualityOPL, SKArrayEqualityOPR, SKArrayLikeOPL, SKArrayLikeOPR, SKCompareOPL, SKCompareOPR, SKEqualityOPL, SKEqualityOPR, SKLikeOPL, SKLikeOPR, SyntaxKeys, SyntaxKeysConstant, VerboseSyntaxKeys } from "../syntaxkeys.js";
import { Dialect, postgresOnly, renderComparison, renderListComparison } from "../dialect.js";
import { FlatEnv, KeysOfArray, KeysOfNonArray, KeysOfNumber, KeysOfNumberArray, KeysOfString, KeysOfStringArray, KeysOfType, StrKeys, TablesWithoutType, TablesWithType, WrapKeyArrayedValue, WrapKeyNoArrayValue } from "./common.js";

/****************
		JOIN

	Env : {
		table1 : {
			a1 : string;
			b1 : number;
			c1 : number[];
		},
		table2 : {
			a2 : string;
			b2 : number;
		}
	}

	GoodType<Env, number> gives : table1.b1 | table2.b2


	AEnv : {
		table1 : {
			a1 : string;
			b1 : number;
			c1 : number[];
		}
	}


	Join<Env, AEnv>
	{
		"table2" : "b2 # table1.b1",					// Default join is left join
		"i#table2@alias1" : "b2 = table1.b1",		// prefix: i# inner, l# left, r# right, f# full
		"table2@alias2" : "b2 # table1.b1"			// Can alias the joined table
		"table1@alias3" : "a1 # table1.a1"			// MUST alias already available table otherwise name clash
		"table2@alias4" : {								// More complex joins are possible with join over multiple columns, similar to WHERE API
			"#" : inner										// Can do inner, left, right and full joins
			"b2" : "table1.b1",							// Equality join
			"<:b2" : "table1.b1",						// Comparison to another column
			"<:b2" : 4										// Comparison to values
		}
	}


	WARNING :
		- By default nothing prevents you to give same alias to 2 joined tables which will result in unexpected behaviors.
		- You can use the safe alias utility

 */


/* =========================================================================
   =  Grammar
   ========================================================================= */


	/** --------- Join String Value -------------
		"tableX" : BaseJoinValue
	*/

	type JoinStringValue<
		Env extends Environment,
		AccEnv extends Environment,
		TargetTable extends keyof Env,
	> = {[k in KeysOfType<Env[TargetTable], string | number | boolean> & string] : `${k} = ${KeysOfType<FlatEnv<AccEnv>, Env[TargetTable][k]> & string}`}[KeysOfType<Env[TargetTable], string | number | boolean> & string]




	/** --------- Join Object Value -------------
		"table2@alias3" : {							// More complex joins are possible with join over multiple columns, similar to WHERE API
			"#" : "inner"									// Can do inner, left, right and full joins
			"b2" : "table1.b1",							// Equality join
			"<:b2" : "table1.b1",						// Comparison to another column
			"<:b2" : 4										// Comparison to values
			"b2" : null										// Comparison to values
		}
	*/

	type JoinObjectValue<
		Env extends Environment,
		AccEnv extends Environment,			// Why won't start with accessible ?
		TargetTable extends string,

		SK extends SyntaxKeys = DefaultSyntaxKeys
	> =
			{ [k in SK["join"]] : "INNER" | "LEFT" | "RIGHT" | "FULL"}
		& JoinObjectAnd<Env[TargetTable], FlatEnv<AccEnv>, SK> 

		// &	{ [k in StrKeys<Env[TargetTable]> as Env[TargetTable][k] extends (string | number | boolean) ? `${'' | SKEqualityOPL<SK>}${k}${'' | SKEqualityOPR<SK>}` : never]? : SameTypeColumns<Env, AccessibleTables, TargetTable, k> | (Env[TargetTable][k] extends string ? (Env[TargetTable][k] & (string & {})) : Env[TargetTable][k]) | null }
		// &	{ [k in StrKeys<Env[TargetTable]> as Env[TargetTable][k] extends (number) ? `${SKCompareOPL<SK>}${k}${SKCompareOPR<SK>}` : never]? : SameTypeColumns<Env, AccessibleTables, TargetTable, k> | number | number[] | null }
		// &	{ [k in StrKeys<Env[TargetTable]> as Env[TargetTable][k] extends (string) ? `${SKLikeOPL<SK>}${k}${SKLikeOPR<SK>}` : never]? : SameTypeColumns<Env, AccessibleTables, TargetTable, k> | string | string[] | null}


	type JoinObjectAnd<
		T extends Table,
		A extends Table,

		SK extends SyntaxKeys
	> = 	WrapKeyArrayedValue<T, KeysOfNonArray<T>, A, '', ''>
		& 	WrapKeyArrayedValue<T, KeysOfNonArray<T>, A, SKEqualityOPL<SK>, SKEqualityOPR<SK>>						// =, !=
		& 	WrapKeyArrayedValue<T, KeysOfNumber<T>, A, SKCompareOPL<SK>, SKCompareOPR<SK>>							// >, >=, <, ≤ on non-array number
		& 	WrapKeyArrayedValue<T, KeysOfString<T>, A, SKLikeOPL<SK>, SKLikeOPR<SK>>									// LIKE operators on string
		& 	WrapKeyArrayedValue<T, KeysOfArray<T>, A, SKArrayEqualityOPL<SK>, SKArrayEqualityOPR<SK>>			// arrays operators [=],[!],[]… on arrays
		& 	WrapKeyNoArrayValue<T, KeysOfNumberArray<T>, A, SKArrayCompareOPL<SK>, SKArrayCompareOPR<SK>>		// >, >=, <, ≤ on number[]
		& 	WrapKeyNoArrayValue<T, KeysOfStringArray<T>, A, SKArrayLikeOPL<SK>, SKArrayLikeOPR<SK>>				// LIKE operators on string[]
		& 	{ [k in `${SK["andGroup"]}${string}`]? : JoinObjectAnd<T, A, SK>[]}											// nested AND



/* =========================================================================
   =  Final Type
   ========================================================================= */

	export type Join<
		Env extends Environment,
		AccEnv extends Environment,

		SK extends SyntaxKeys = DefaultSyntaxKeys
	> =
			{ [table in TablesWithType<Env, number | string | boolean> & string as `${SK["innerJoin" | "fullJoin" | "leftJoin" | "rightJoin"]}${table & string}${'' | `${SK["alias"]}${string}`}`]? : JoinStringValue<Env, AccEnv, table> }
		&	{ [table in TablesWithType<Env, number | string | boolean> & string as `${table}${'' | `${SK["alias"]}${string}`}`]? : JoinStringValue<Env, AccEnv, table> | JoinObjectValue<Env, AccEnv, table, SK> }
		&	{ [table in TablesWithoutType<Env, number | string | boolean> & string as `${table}${'' | `${SK["alias"]}${string}`}`]? : JoinObjectValue<Env, AccEnv, table, SK> }
		// &
		// { [table in StrKeys<Env> as (number | string | boolean) extends Env[table][keyof Env[table]] ?  never : `${table}${'' | `${SK["alias"]}${string}`}`]? : JoinObjectValue<Env, AccEnv, table, SK> }
//	&	{ [table in StrKeys<Env> as `${table}${'' | `${SK["alias"]}${string}`}`]? : JoinObjectValue<Env, AccEnv, table, SK> }

// Using tables with type
//		{ [table in  (TablesWithType<Env, string | boolean | number>) as table extends string ? `${'' | SK["innerJoin" | "fullJoin" | "leftJoin" | "rightJoin"]}${table}${'' | `${SK["alias"]}${string}`}` : never]? : JoinStringValue<Env, AccEnv, table> }


	/**
	 * Turns into `never` every join key, and every key of an object join condition (at any depth
	 * of AND / OR groups), that the JOIN grammar does not know. `join()` is generic, and TypeScript
	 * skips excess-property checks on generic arguments.
	 */
	export type RejectUnknownJoinKeys<
		J,
		Env extends Environment,
		AccEnv extends Environment,
		SK extends SyntaxKeys = DefaultSyntaxKeys
	> = {
		[K in keyof J]:
			K extends keyof Join<Env, AccEnv, SK>
				? (J[K] extends string ? J[K] : RejectUnknownConditionKeys<J[K], Exclude<Join<Env, AccEnv, SK>[K], string | undefined>, SK>)
				: never
	};

	type RejectUnknownConditionKeys<V, O, SK extends SyntaxKeys> =
		V extends readonly any[] ? { [I in keyof V]: RejectUnknownConditionKeys<V[I], O, SK> } :
		{
			[K in keyof V]:
				K extends keyof O
					? (K extends `${SK["andGroup"]}${string}` ? RejectUnknownConditionKeys<V[K], O, SK> : V[K])
					: never
		};


	export type EnvironmentFromJoin<
		Env extends Environment,
		AccEnv extends Environment,
		J extends Join<Env, AccEnv, SK>,

		SK extends SyntaxKeys = DefaultSyntaxKeys
	> =
		Simplify<
				AccEnv
			&	{ [k in StrKeys<J> as JoinedName<k, SK>] : Env[JoinedTable<k, SK> & keyof Env] }
		>;

	/** Join key without its join-type prefix: `'i#user@u'` → `'user@u'`. */
	type StripJoinType<K extends string, SK extends SyntaxKeys> =
		K extends `${SK["innerJoin" | "fullJoin" | "leftJoin" | "rightJoin"]}${infer Rest}` ? Rest : K;

	/** Table a join key targets: `'i#user@u'` → `'user'`. */
	type JoinedTable<K extends string, SK extends SyntaxKeys> =
		StripJoinType<K, SK> extends `${infer Table}${SK["alias"]}${string}` ? Table : StripJoinType<K, SK>;

	/** Name the joined table is reachable under: its alias, or its own name. */
	type JoinedName<K extends string, SK extends SyntaxKeys> =
		StripJoinType<K, SK> extends `${string}${SK["alias"]}${infer Alias}` ? Alias : StripJoinType<K, SK>;


/* =========================================================================
   =  Alias checker
   ========================================================================= */

/**
AliasOrigin : {
	"alias" : "original key"
}

Aliases : {
	"original key" : "alias"
}
*/
type AliasOrigin<
	Obj extends Record<string, any>,

	SK extends SyntaxKeys = DefaultSyntaxKeys
> = {
	[K in keyof Obj as K extends `${string}${SK["alias"]}${infer A}` ? A : K] : K
}

type Aliases<
	Obj extends Record<string, any>,

	SK extends SyntaxKeys = DefaultSyntaxKeys
> = {
	[K in keyof Obj] : K extends `${string}${SK["alias"]}${infer A}` ? A : K
}

type AliasAreUnique<
	Obj extends Record<string, any>,

	SK extends SyntaxKeys = DefaultSyntaxKeys
> = {
	[K in keyof Obj] : AliasOrigin<Obj, SK>[Aliases<Obj, SK>[K] & keyof AliasOrigin<Obj, SK>] extends K ? never : K
}[keyof Obj] extends never ? true : false

export type JoinHasDuplicateAliases<
	Obj extends Record<string,any>,
	ExistingAliases extends string | never = never,

	SK extends SyntaxKeys = DefaultSyntaxKeys
> = (
		( AliasAreUnique<Obj, SK> extends true ? false : never) 									// Duplicate alias inside object Alias map {alias : original key} if an alias exists 2 times then one of the entry will extends union of original key
	|	( Aliases<Obj, SK>[keyof Obj] & ExistingAliases extends never ? false : never)		// Alias already existing
) extends false ?	false : never;




/* =========================================================================
   =  UTILS
   ========================================================================= */


export class JoinParser{
	idx: number = 1;

	values: any[] = [];

	from : string = "";

	readonly SK : SyntaxKeysConstant;
	readonly dialect : Dialect;

	readonly VALUE_REGEX : RegExp;
	readonly ARRAY_REGEX : RegExp;
	readonly AND_REGEX : RegExp;
	readonly JOIN_TARGET_REGEX : RegExp;

	constructor(sk : SyntaxKeysConstant, dialect : Dialect = 'postgres'){
		this.SK      = sk;
		this.dialect = dialect;

		// Match `{sk[]}name{sk[]}` and `name` (empty alternatives allow bare equality keys)
		this.VALUE_REGEX = new RegExp(
			String.raw`^(?<opl>(?:${
				[ this.SK['likeL'], this.SK['softLikeL'], this.SK['dislikeL'], this.SK['softDislikeL'], this.SK['regexLikeL'], this.SK['softRegexLikeL'], this.SK['equalityL'], this.SK['inequalityL'], this.SK['softSuperiorL'], this.SK['softInferiorL'], this.SK['strictSuperiorL'], this.SK['strictInferiorL']]
					.flatMap(v => Array.isArray(v) ? v : [v]).map(v => v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')
			}|))(?<name>[A-Za-z0-9_.]+)(?<opr>(?:${
				[ this.SK['likeR'], this.SK['softLikeR'], this.SK['dislikeR'], this.SK['softDislikeR'], this.SK['regexLikeR'], this.SK['softRegexLikeR'], this.SK['equalityR'], this.SK['inequalityR'], this.SK['softSuperiorR'], this.SK['softInferiorR'], this.SK['strictSuperiorR'], this.SK['strictInferiorR']]
					.flatMap(v => Array.isArray(v) ? v : [v]).map(v => v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')
			}|))$`);
		this.ARRAY_REGEX = new RegExp(
			String.raw`^(?<opl>(?:${
				[ this.SK['arrayLikeL'], this.SK['arraySoftLikeL'], this.SK['arrayDislikeL'], this.SK['arraySoftDislikeL'], this.SK['arrayRegexLikeL'], this.SK['arraySoftRegexLikeL'], this.SK['arrayEqualityL'], this.SK['arrayInequalityL'], this.SK['arraySoftSuperiorL'], this.SK['arraySoftInferiorL'], this.SK['arrayStrictSuperiorL'], this.SK['arrayStrictInferiorL']]
					.flatMap(v => Array.isArray(v) ? v : [v]).map(v => v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')
			}))(?<name>[A-Za-z0-9_.]+)(?<opr>${
				[ this.SK['arrayLikeR'], this.SK['arraySoftLikeR'], this.SK['arrayDislikeR'], this.SK['arraySoftDislikeR'], this.SK['arrayRegexLikeR'], this.SK['arraySoftRegexLikeR'], this.SK['arrayEqualityR'], this.SK['arrayInequalityR'], this.SK['arraySoftSuperiorR'], this.SK['arraySoftInferiorR'], this.SK['arrayStrictSuperiorR'], this.SK['arrayStrictInferiorR']]
					.flatMap(v => Array.isArray(v) ? v : [v]).map(v => v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')
			})$`);
		this.AND_REGEX = new RegExp(
			String.raw`^(?:${
				[ this.SK['andGroup'] ].flatMap(v => Array.isArray(v) ? v : [v]).map(v => v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')
			})(?<name>[A-Za-z0-9_.]+)$`);
		this.JOIN_TARGET_REGEX = new RegExp(
			String.raw`^(?<type>(?:${
				[ this.SK['leftJoin'], this.SK['fullJoin'], this.SK['innerJoin'], this.SK['rightJoin'], '']
					.flatMap(v => Array.isArray(v) ? v : [v]).map(v => v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')
			}))(?<name>[A-Za-z0-9_.]+)(?:${
				[ this.SK['alias'] ]
					.flatMap(v => Array.isArray(v) ? v : [v]).map(v => v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')
			})?(?<alias>[A-Za-z0-9_.]+)?`
		)
	}


	pushValue(v : any) : string {
		if(Array.isArray(v) && v.some(s => s instanceof Column)) // Mixed array : ARRAY[...] keeps params and column refs interpreted (a quoted '{}' literal would not)
			return `ARRAY[${v.map(s => {
				if(s instanceof Column)
					return s.name;
				this.values.push(s);
				return `$${this.idx++}`;
			}).join(', ')}]`
		else if(v instanceof Column)
			return v.name;
		else{
			this.values.push(v);
			return `$${this.idx++}`;
		}
	}

	private matchSK(skKey : keyof SyntaxKeysConstant, key : string){
		return Array.isArray(this.SK[skKey]) ? this.SK[skKey].includes(key) : this.SK[skKey] === key;
	}


	private processArrayColumn(op : string, opType : "like" | "equality" | "inequality" | "compare", name : string, value : any){
		if(this.dialect !== 'postgres')
			return postgresOnly(`array column operator on '${name}'`);

		if(opType === "equality")
			if (!Array.isArray(value))
				return this.from += `${this.pushValue(value)} = ANY(${name})`;
			else if(value.length == 1)
				return this.from += `${this.pushValue(value[0])} = ANY(${name})`;
			else
				return this.from += `( ${value.filter(v => v !== null).map(v => `${this.pushValue(v)} = ANY(${name}`).join(' OR ')} ${value.includes(null) ? `OR ${name} IS NULL ` : ''})` ;
	
		else if(opType === 'inequality')
			if(!Array.isArray(value))
				return this.from += `${this.pushValue(value)} ${op} ALL(${name})`
			else if(value.length == 1)
				return this.from += `${this.pushValue(value[0])} ${op} ALL(${name})`
			else
				return this.from += `( ${value.filter(v => v !== null).map(v => `${this.pushValue(v)} ${op} ALL(${name})`).join(' AND ')} ${value.includes(null) ? `AND ${name} IS NOT NULL ` : ''})`

		else if(opType === 'like')
			if(!Array.isArray(value))
				return this.from += `array_to_string(${name}, ' ') ${op} ${this.pushValue(value)}`;
			else if(value.length == 1)
				return this.from += `array_to_string(${name}, ' ') ${op} ${this.pushValue(value[0])}`;
			else
				return this.from += `( ${value.filter(v => v !== null).map(v => `array_to_string(${name}, ' ') ${op} ${this.pushValue(v)}`).join(' OR ')} ${value.includes(null) ? `OR ${name} IS NULL ` : ''} )`;

		else if(opType === 'compare')
			if(!Array.isArray(value))
				return this.from += `${this.pushValue(value)} ${op} ALL(${name})`
			else
				return
	}


	/**
	* Transforms [] props
		[]:arr : [1, 2] 			=> 	arr = [1,2]
		[!]:arr :	[1, 2] 		=> 	arr <> [1,2]
		[=]:arr : [1,2]  			=>  	(1 = ANY(arr) OR 2 = ANY(arr))
		[=]:arr : 1 				=> 	1 = ANY(arr)
		[<>]:arr : [1,2] 			=> 	(1 <> ALL(arr) OR 2 <> ALL(arr))
		[<>]:arr : 1 				=> 	1 <> ALL(arr)
		[~~*]:arr : "test"		=>		"test" ~~* array_to_string(arr, ' ')
		[~~]:arr : [1, 2, null]		=>		(i is NULL OR 1 ~~ array_to_string(arr, ' ') OR 2 ~~ array_to_string(arr, ' '))
	*/
	private parseObjectJoinArrayProp(key : string, value : any){
		const match = key.match(this.ARRAY_REGEX);

		if (!match || !match.groups?.name)
			return;

		
		if ((!match.groups.opl && !match.groups.opr) || (this.matchSK('arrayEqualityL', match.groups.opl) && this.matchSK('arrayEqualityR', match.groups.opr)))
			return this.processArrayColumn("=", "equality", match.groups?.name, value);

		else if(this.matchSK('arrayInequalityL', match.groups.opl) && this.matchSK('arrayInequalityR', match.groups.opr))
			return this.processArrayColumn("<>", "inequality", match.groups?.name, value);
		
		// LIKE OPERATORS
		else if(this.matchSK('arrayLikeL', match.groups.opl) && this.matchSK('arrayLikeR', match.groups.opr))
			return this.processArrayColumn("~~", "like", match.groups?.name, value);
		else if(this.matchSK('arraySoftLikeL', match.groups.opl) && this.matchSK('arraySoftLikeR', match.groups.opr))
			return this.processArrayColumn("~~*", "like", match.groups?.name, value);
		else if(this.matchSK('arrayDislikeL', match.groups.opl) && this.matchSK('arrayDislikeR', match.groups.opr))
			return this.processArrayColumn("!~~", "like", match.groups?.name, value);
		else if(this.matchSK('arraySoftDislikeL', match.groups.opl) && this.matchSK('arraySoftDislikeR', match.groups.opr))
			return this.processArrayColumn("!~~*", "like", match.groups?.name, value);
		else if(this.matchSK('arrayRegexLikeL', match.groups.opl) && this.matchSK('arrayRegexLikeR', match.groups.opr))
			return this.processArrayColumn("~", "like", match.groups?.name, value);
		else if(this.matchSK('arraySoftRegexLikeL', match.groups.opl) && this.matchSK('arraySoftRegexLikeR', match.groups.opr))
			return this.processArrayColumn("~*", "like", match.groups?.name, value);

		// COMPARE OP
		else if(this.matchSK('arraySoftSuperiorL', match.groups.opl) && this.matchSK('arraySoftSuperiorR', match.groups.opr))
			return this.processArrayColumn(">=", "compare", match.groups?.name, value);
		else if(this.matchSK('arraySoftInferiorL', match.groups.opl) && this.matchSK('arraySoftInferiorR', match.groups.opr))
			return this.processArrayColumn("<=", "compare", match.groups?.name, value);
		else if(this.matchSK('arrayStrictSuperiorL', match.groups.opl) && this.matchSK('arrayStrictSuperiorR', match.groups.opr))
			return this.processArrayColumn(">", "compare", match.groups?.name, value);
		else if(this.matchSK('arrayStrictInferiorL', match.groups.opl) && this.matchSK('arrayStrictInferiorR', match.groups.opr))
			return this.processArrayColumn("<", "compare", match.groups?.name, value);
	}


	/**
	 * Helper to handle case targeted column is not an array
	 * @param skKey 
	 * @param op 
	 * @param arrMethod Defines the method in front of array
	 * @param nullOP Defines the behavior if encounter null
	 * @param name 
	 * @param value 
	 * @returns 
	 */
	private processValueColumn(op : string, arrMethod : "ANY" | "ALL", nullOP : "IS" | "IS NOT", name : string, value : any) : string {
		const push = (v : any) => this.pushValue(v);

		// Null case
		if(value === null)
			return this.from += `${name} ${nullOP} NULL`;
		else if (!Array.isArray(value))
			return this.from += renderComparison(this.dialect, name, op, value, push);
		// Single value also
		else if (value.length == 1)
			return this.processValueColumn(op, arrMethod, nullOP, name, value[0]);
		// Array containing null : null combines as OR with ANY, as AND with ALL
		else if (value.includes(null)){
			const values = value.filter((v : any) => v !== null);
			if(values.length === 0)
				return this.from += `${name} ${nullOP} NULL`;
			return this.from += `( ${name} ${nullOP} NULL ${arrMethod === 'ANY' ? 'OR' : 'AND'} ${renderListComparison(this.dialect, name, op, arrMethod, values, push)} )`;
		}
		// Array case
		else
			return this.from += renderListComparison(this.dialect, name, op, arrMethod, value, push);
	}


   /**
	 * Transforms sign:prop and prop
		=:i : 1 				=> 		i = 1
		<>:i : null 		=> 		i is not NULL
		i : 2					=> 		i = 2
		<:i : 2				=> 		i = 2
		i : [1,2]			=> 		i = ANY([1,2])
		i : [1, null]		=>			(i is NULL OR i = ANY([1]))
		<>:i : [1, null]	=>			(i is not NULL AND i <> ALL([1]))
		~~*:i : "test"		=>			i ~~* "test"
		~~:i : [1, null]	=>			(i is NULL OR i ~~ array_to_string([1], ' '))
	 */
	private parseObjectJoinValueProp(key : string, value : any) {
		const match = key.match(this.VALUE_REGEX);

		if (!match || !match.groups?.name)
			return;

		if ((!match.groups.opl && !match.groups.opr) || (this.matchSK('equalityL', match.groups.opl) && this.matchSK('equalityR', match.groups.opr)))
			return this.processValueColumn("=", "ANY", "IS", match.groups?.name, value);

		else if(this.matchSK('inequalityL', match.groups.opl) && this.matchSK('inequalityR', match.groups.opr))
			return this.processValueColumn("<>", "ALL", "IS NOT", match.groups?.name, value);
		
		// LIKE OPERATORS
		else if(this.matchSK('likeL', match.groups.opl) && this.matchSK('likeR', match.groups.opr))
			return this.processValueColumn("~~", "ANY", "IS NOT", match.groups?.name, value);
		else if(this.matchSK('softLikeL', match.groups.opl) && this.matchSK('softLikeR', match.groups.opr))
			return this.processValueColumn("~~*", "ANY", "IS NOT", match.groups?.name, value);
		else if(this.matchSK('dislikeL', match.groups.opl) && this.matchSK('dislikeR', match.groups.opr))
			return this.processValueColumn("!~~", "ANY", "IS NOT", match.groups?.name, value);
		else if(this.matchSK('softDislikeL', match.groups.opl) && this.matchSK('softDislikeR', match.groups.opr))
			return this.processValueColumn("!~~*", "ANY", "IS NOT", match.groups?.name, value);
		else if(this.matchSK('regexLikeL', match.groups.opl) && this.matchSK('regexLikeR', match.groups.opr))
			return this.processValueColumn("~", "ANY", "IS NOT", match.groups?.name, value);
		else if(this.matchSK('softRegexLikeL', match.groups.opl) && this.matchSK('softRegexLikeR', match.groups.opr))
			return this.processValueColumn("~*", "ANY", "IS NOT", match.groups?.name, value);

		// COMPARE OP
		else if(this.matchSK('softSuperiorL', match.groups.opl) && this.matchSK('softSuperiorR', match.groups.opr))
			return this.processValueColumn(">=", "ALL", "IS NOT", match.groups?.name, value);
		else if(this.matchSK('softInferiorL', match.groups.opl) && this.matchSK('softInferiorR', match.groups.opr))
			return this.processValueColumn("<=", "ALL", "IS NOT", match.groups?.name, value);
		else if(this.matchSK('strictSuperiorL', match.groups.opl) && this.matchSK('strictSuperiorR', match.groups.opr))
			return this.processValueColumn(">", "ALL", "IS NOT", match.groups?.name, value);
		else if(this.matchSK('strictInferiorL', match.groups.opl) && this.matchSK('strictInferiorR', match.groups.opr))
			return this.processValueColumn("<", "ALL", "IS NOT", match.groups?.name, value);
	}


	private parseObjectJoinANDProp(key : string, value : any){
		const match = key.match(this.AND_REGEX);

		if (!match || !match.groups?.name)
			return;

		this.parseJoinConditions(value);
	}

	/**
	 * Parses join ON conditions : an object is an AND of its props,
	 * an array is an OR of its (AND-combined) elements — same semantics as WHERE.
	 */
	private parseJoinConditions(cond : Obj | Obj[]){
		if(Array.isArray(cond)){
			if(cond.length === 0) return;
			this.from += '( ';
			for(let i = 0; i < cond.length; i++){
				if(i > 0) this.from += ' OR ';
				this.from += '( ';
				this.parseJoinConditions(cond[i]);
				this.from += ' )';
			}
			this.from += ' )';
			return;
		}

		let emitted = false;
		for(const prop in cond){
			if(cond[prop] === undefined) continue;

			// Parse the prop into an isolated fragment so we only add a separator
			// when something was actually emitted, and can detect unknown keys.
			const mark = this.from;
			this.from = '';
			this.parseObjectJoinANDProp(prop, cond[prop]);
			this.parseObjectJoinArrayProp(prop, cond[prop]);
			this.parseObjectJoinValueProp(prop, cond[prop]);
			const frag = this.from;
			this.from = mark;

			if(!frag){
				// An AND group can legitimately emit nothing (empty array) — skip it
				if(this.AND_REGEX.test(prop)) continue;
				throw new Error(`Helice : unrecognized JOIN condition key '${prop}'`);
			}

			this.from += (emitted ? ' AND ' : '') + frag;
			emitted = true;
		}
	}

	private parseStringJoin(key : string, value : any){
		if(typeof value !== "string")
			return;
		
		const match = key.match(this.JOIN_TARGET_REGEX);

		if (!match || !match.groups?.name)
			return;

		const fromtemp = `JOIN ${match.groups?.name}${match.groups?.alias ? ' AS ' + match.groups?.alias : ''}\n\tON ${match.groups?.alias ?? match.groups?.name}.${value}`;

		if(!match.groups.type || match.groups.type === "" || match.groups.type === this.SK['leftJoin'])
			return this.from += `LEFT ${fromtemp}`;
		if(match.groups.type === this.SK['fullJoin'])
			return this.from += `FULL ${fromtemp}`;
		if(match.groups.type === this.SK['rightJoin'])
			return this.from += `RIGHT ${fromtemp}`;
		if(match.groups.type === this.SK['innerJoin'])
			return this.from += `INNER ${fromtemp}`;
	}


	private parseObjectJoin(key : string, value : any){
		if(typeof value !== "object" || value === null || Array.isArray(value) || !value[this.SK["join"]])
			return;
		
		const match = key.match(this.JOIN_TARGET_REGEX);

		if (!match || !match.groups?.name)
			return;
		
		this.from += `${value[this.SK["join"]]} JOIN ${match.groups?.name}${match.groups?.alias ? ' AS ' + match.groups?.alias : ''}\n\tON `;
		const { [this.SK["join"]]: _, ...rest } = value;

		const beforeConditions = this.from.length;
		this.parseJoinConditions(rest);
		if(this.from.length === beforeConditions)
			throw new Error(`Helice : JOIN '${key}' has no ON condition`);
	}


	parse(join : Obj, idx : number = 1){
		this.idx    = idx;
		this.values = [];
		this.from   = '';

		const parts : string[] = [];
		for(const prop in join){
			if(join[prop] === undefined) continue;

			this.from = '';
			this.parseStringJoin(prop, join[prop]);
			this.parseObjectJoin(prop, join[prop]);

			if(!this.from)
				throw new Error(`Helice : unrecognized JOIN entry '${prop}'`);
			parts.push(this.from);
		}
		this.from = parts.join('\n');
	}
}
