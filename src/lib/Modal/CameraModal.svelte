<script lang="ts">
	import Modal from '$lib/Modal/Index.svelte';
	import { states } from '$lib/Stores';
	import { getName } from '$lib/Utils';
	import Camera from '$lib/Main/Camera.svelte';

	let { sel, isOpen }: { sel: any; isOpen: boolean } = $props();

	// $: supported_features = attributes?.supported_features;
	// $: supports = getSupport(supported_features, {
	// 	ON_OFF: 1,
	// 	STREAM: 2
	// });
</script>

{#if isOpen}
	<Modal size="large">
		{#snippet title()}<h1>{getName(sel, $states?.[sel?.entity_id])}</h1>{/snippet}

		<div class="camera-modal-player">
			<Camera {sel} responsive={true} muted={false} controls={true} />
		</div>
	</Modal>
{/if}

<style>
	.camera-modal-player {
		position: relative;
		display: block;
		width: 100%;
		aspect-ratio: 16 / 9;
		height: auto;
		min-height: 16rem;
		max-height: 65vh;
		margin-top: 1rem;
		overflow: hidden;
		border-radius: 0.6rem;
	}

	.camera-modal-player :global(button) {
		display: block;
		width: 100% !important;
		height: 100% !important;
		min-height: 0;
	}
</style>
