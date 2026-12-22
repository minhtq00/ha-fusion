
<script lang="ts">
	import Modal from '$lib/Modal/Index.svelte';
	import { states } from '$lib/Stores';
	import { getName } from '$lib/Utils';
	import Camera from '$lib/Main/Camera.svelte';

	let { sel, isOpen }: { sel: any; isOpen: boolean } = $props();
</script>

{#if isOpen}
	<Modal size="large">
		{#snippet title()}<h1>{getName(sel, $states?.[sel?.entity_id])}</h1>{/snippet}

		<div>
			<Camera {sel} responsive={true} muted={false} controls={true} />
		</div>
	</Modal>
{/if}

<style>
	div {
		position: relative;
		margin-top: 1rem;
	}
</style>
