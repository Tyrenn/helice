<script lang="ts">
	import '@fontsource-variable/inter';
	import '@fontsource-variable/jetbrains-mono';
	import '@fontsource-variable/newsreader';
	import '../app.css';
	import { resolve } from '$app/paths';
	import Logo from '#lib/Logo.svelte';
	import { docHref, playgroundHref } from '#lib/links.ts';

	let {children} = $props();
</script>

<header>
	<nav class="page" aria-label="Main">
		<a class="brand" href={resolve('/')} aria-label="Hélice, home">
			<Logo size={32} />
			<span>hélice</span>
		</a>
		<div class="links">
			<a class="start" href={docHref('getting-started')}>Getting started</a>
			<a href={`${resolve('/docs')}/`}>Docs</a>
			<a href={playgroundHref()}>Playground</a>
			<a class="about" href={`${resolve('/about')}/`}>About</a>
			<a class="github" href="https://github.com/Tyrenn/helice">GitHub</a>
			<a class="npm" href="https://www.npmjs.com/package/helice">npm</a>
		</div>
	</nav>
</header>

{@render children()}

<a class="sponsor" href="https://github.com/sponsors/Tyrenn" aria-label="Sponsor Hélice on GitHub">
	<span class="heart" aria-hidden="true">♥</span>
	<span class="sponsor-label">Sponsor</span>
</a>

<footer>
	<div class="page">
		<span>MIT licensed. In French, <em>hélice</em> (<em>ay-lees</em>) is a propeller, which looks a bit like a q and a b stacked on top of each other.</span>
		<span class="footer-links">
			<a href={`${resolve('/about')}/`}>About</a>
			<a href="https://github.com/Tyrenn/helice">GitHub</a>
			<a href="https://www.npmjs.com/package/helice">npm</a>
			<a href="https://github.com/Tyrenn/helice/issues">Report an issue</a>
		</span>
	</div>
</footer>

<style>
	header{
		position : sticky;
		top : 0;
		z-index : 10;
		background : var(--ink);
		border-bottom : 1px solid var(--ink-line);
	}

	nav{
		display : flex;
		align-items : center;
		justify-content : space-between;
		gap : 16px;
		height : 60px;
	}

	.brand{
		display : flex;
		align-items : center;
		gap : 8px;
		color : var(--on-ink);
		font : 500 1.5rem var(--font-display);
		text-decoration : none;
	}

	.links{
		display : flex;
		align-items : center;
		gap : clamp(14px, 3vw, 28px);
	}

	.links a{
		color : var(--on-ink-muted);
		font-size : 0.92rem;
		text-decoration : none;
	}

	.links a:hover{
		color : var(--on-ink);
	}

	/* The way in : same color as the main button of the home page */
	.links .start{
		padding : 4px 12px;
		border-radius : 999px;
		background : var(--blade-light);
		color : var(--ink);
		font-weight : 600;
		white-space : nowrap;
	}

	.links .start:hover{
		background : #fff;
		color : var(--ink);
	}

	/* Always one click away, above the content */
	.sponsor{
		position : fixed;
		right : 16px;
		bottom : 16px;
		z-index : 20;
		display : flex;
		align-items : center;
		gap : 6px;
		padding : 8px 14px;
		border : 1px solid var(--ink-line);
		border-radius : 999px;
		background : var(--ink);
		box-shadow : 0 4px 16px rgb(34 8 8 / 0.25);
		color : var(--on-ink);
		font-size : 0.88rem;
		font-weight : 600;
		text-decoration : none;
		transition : transform 0.15s;
	}

	.sponsor:hover{
		transform : translateY(-2px);
	}

	.heart{
		color : #ea4aaa;
		font-size : 1.05rem;
		line-height : 1;
	}

	/* The bottom padding keeps the footer links clear of the sponsor badge */
	footer{
		padding-block : 28px 76px;
		border-top : 1px solid var(--line);
		color : var(--text-muted);
		font-size : 0.875rem;
	}

	footer .page{
		display : flex;
		flex-wrap : wrap;
		justify-content : space-between;
		gap : 8px 24px;
	}

	.footer-links{
		display : flex;
		gap : 16px;
	}

	/* The whole menu on a phone : About and npm stay in the footer, the logo alone leads home */
	@media (max-width: 560px){
		.brand span, .about, .npm{
			display : none;
		}

		.links{
			gap : 12px;
		}

		.links .start{
			padding-inline : 10px;
		}

		/* The heart alone, to cover as little text as possible */
		.sponsor{
			padding : 10px;
		}

		.sponsor-label{
			display : none;
		}
	}

	/* Smallest phones : GitHub stays in the footer */
	@media (max-width: 400px){
		.github{
			display : none;
		}
	}
</style>
