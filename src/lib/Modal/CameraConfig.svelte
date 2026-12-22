<script lang="ts">
	import { states, dashboard, lang, ripple, entityList } from '$lib/Stores';
	import Select from '$lib/Components/Select.svelte';
	import ConfigModal from '$lib/Modal/ConfigModal.svelte';
	import Ripple from '$lib/Actions/ripple';
	import Camera from '$lib/Main/Camera.svelte';

	let {
		isOpen,
		sel = $bindable(),
		demo = undefined
	}: {
		isOpen: boolean;
		sel: any;
		demo?: string;
	} = $props();

	let entity = $derived($states?.[sel?.entity_id]);

	let options = $derived($entityList('camera'));
</script>

<ConfigModal {isOpen} bind:sel title={$lang('camera')} {demo}>
	{#snippet children(set)}
		<h2>{$lang('preview')}</h2>

		<Camera {sel} responsive={true} muted={true} controls={false} />

		{#if options}
			<h2>{$lang('entity')}</h2>

			<Select
				computeIcons={true}
				{options}
				placeholder={$lang('camera')}
				value={entity?.entity_id}
				onchange={(event) => {
					set('entity_id', event);
				}}
			/>
		{/if}

		<h2>Camera source</h2>
		<div class="button-container">
			<button
				class:selected={sel?.camera_source !== 'go2rtc'}
				onclick={() => set('camera_source', 'homeassistant')}
				use:Ripple={$ripple}
			>
				Home Assistant
			</button>
			<button
				class:selected={sel?.camera_source === 'go2rtc'}
				onclick={() => set('camera_source', 'go2rtc')}
				use:Ripple={$ripple}
			>
				go2rtc
			</button>
		</div>

		{#if sel?.camera_source === 'go2rtc'}
			<h2>go2rtc stream name</h2>
			<input
				type="text"
				value={sel?.stream_name || ''}
				placeholder="e.g. driveway"
				oninput={(event) => set('stream_name', event.currentTarget.value)}
			/>
			<p class="help-text">
				The server URL is read from Home Assistant helper input_text.go2rtc_url.
				Set it to the LAN address reachable by HA-Fusion, e.g. http://192.168.1.250:1984.
			</p>
		{:else}
			<h2>{$lang('live')}</h2>

		<div class="button-container">
			<button class:selected={!sel?.stream} onclick={() => set('stream')} use:Ripple={$ripple}>
				{$lang('no')}
			</button>

			<button
				class:selected={sel?.stream === true}
				onclick={() => set('stream', true)}
				use:Ripple={$ripple}
			>
				{$lang('yes')}
			</button>
		</div>
		{/if}

		<h2>{$lang('size')}</h2>

		<div class="button-container">
			<button class:selected={!sel?.size} onclick={() => set('size')} use:Ripple={$ripple}>
				{$lang('fill')}
			</button>

			<button
				class:selected={sel?.size === 'contain'}
				onclick={() => set('size', 'contain')}
				use:Ripple={$ripple}
			>
				{$lang('aspect_ratio')}
			</button>
		</div>

		<h2>{$lang('overlay')}</h2>

		<div class="button-container">
			<button
				class:selected={sel?.hide_overlay !== true}
				onclick={() => set('hide_overlay')}
				use:Ripple={$ripple}
			>
				{$lang('visible')}
			</button>

			<button
				class:selected={sel?.hide_overlay === true}
				onclick={() => set('hide_overlay', true)}
				use:Ripple={$ripple}
			>
				{$lang('hidden')}
			</button>
		</div>

		<!-- only show if it's a sidebar item -->
		{#if $dashboard?.sidebar?.find((item) => item?.id === sel?.id)}
			<h2>{$lang('mobile')}</h2>

			<div class="button-container">
				<button
					class:selected={sel?.hide_mobile !== true}
					onclick={() => set('hide_mobile')}
					use:Ripple={$ripple}
				>
					{$lang('visible')}
				</button>

				<button
					class:selected={sel?.hide_mobile === true}
					onclick={() => set('hide_mobile', true)}
					use:Ripple={$ripple}
				>
					{$lang('hidden')}
				</button>
			</div>
		{/if}
	{/snippet}
</ConfigModal>

<style>
	.help-text {
		font-size: 0.85rem;
		opacity: 0.75;
		margin: 0.5rem 0 1rem;
	}

	input {
		box-sizing: border-box;
		width: 100%;
		padding: 0.7rem;
		border: 1px solid var(--theme-border, rgba(127, 127, 127, 0.4));
		border-radius: 0.5rem;
		background: var(--theme-card-background, transparent);
		color: inherit;
		font: inherit;
	}

	h2:first-letter {
		text-transform: uppercase;
	}
</style>
