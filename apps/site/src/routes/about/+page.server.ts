import { highlight } from '#lib/server/content.ts';

// The monorepo commands of the README
const explore = `pnpm test:watch    # re-run the tests on file changes
pnpm --filter helice test:file tests/select.test.ts    # print the generated SQL
pnpm site          # run this site locally`;

// The contributing steps of the README
const setup = `git clone https://github.com/<you>/helice
cd helice && pnpm install
git checkout -b my-change`;

const check = 'pnpm build && pnpm check-types && pnpm test';

const changeset = 'pnpm changeset';

export function load(){
	return {
		explore : highlight(explore, 'sh'),
		contributing : {
			setup : highlight(setup, 'sh'),
			check : highlight(check, 'sh'),
			changeset : highlight(changeset, 'sh')
		}
	};
}
