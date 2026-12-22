<script lang="ts">
	import { editMode, itemHeight, states, connected } from '$lib/Stores';
	import { openModal } from '$lib/Modals';
	import Loader from '$lib/Components/Loader.svelte';
	import { writable } from 'svelte/store';
	import type { CameraItem } from '$lib/Types';
	import { getAccessToken } from '$lib/Socket';

	let {
		sel,
		demo = undefined,
		responsive,
		muted,
		controls,
		allowEditStream = false
	}: {
		sel: CameraItem;
		demo?: string | undefined;
		responsive: boolean;
		muted: boolean;
		controls: boolean;
		allowEditStream?: boolean;
	} = $props();

	const debug = false;

	let loaderVisible = $state(true);
	let stream_url = $state<string | undefined>();
	let attachVideo = $state<boolean>(false);

	let entity = $derived(
		(demo && $states?.[demo]) || (sel?.entity_id ? $states?.[sel?.entity_id] : undefined)
	);
	let frontend_stream_type = $derived(entity?.attributes?.frontend_stream_type);
	// Older Home Assistant camera entities may omit frontend_stream_type even
	// though camera/stream can provide HLS. An explicitly enabled live card
	// should try that API before falling back to a still image.
	let effective_stream_type = $derived(frontend_stream_type || (sel?.stream ? 'hls' : undefined));
	let size = $derived(sel?.size === 'contain' ? 'contain' : 'cover');
	let useGo2rtc = $derived((sel as any)?.camera_source === 'go2rtc');
	let go2rtcStreamName = $derived(String((sel as any)?.stream_name || '').trim());
	let go2rtcPlayerUrl = $derived(
		go2rtcStreamName
			? `/go2rtc/stream.html?src=${encodeURIComponent(go2rtcStreamName)}&mode=webrtc`
			: undefined
	);
	let go2rtcAuthorized = $state(false);
	let go2rtcAuthError = $state('');

	// go2rtc stream.html runs on the same origin through the existing /go2rtc
	// NPM custom location. Its video-stream element exposes the native video
	// element as `player.video`; mute it once when the iframe has initialized.
	// The native controls stay enabled, allowing manual unmute/mute.
	function muteGo2rtcFrame(frame: HTMLIFrameElement | undefined) {
		try {
			const doc = frame?.contentDocument;
			if (!doc) return;

			doc.querySelectorAll<HTMLElement>('video-stream').forEach((player) => {
				const video = (player as HTMLElement & { video?: HTMLVideoElement }).video;
				if (video) {
					video.defaultMuted = true;
					video.muted = true;
				}
			});
		} catch (error) {
			// A cross-origin frame cannot be controlled. This should not happen
			// with the current same-origin /go2rtc reverse-proxy path.
			console.warn('Unable to apply default mute to go2rtc player:', error);
		}
	}

	let go2rtcFrame: HTMLIFrameElement | undefined;

	// Obtain a short-lived HttpOnly ticket from HA-Fusion. The backend validates
	// the current HA access token before allowing stream.html or /api/ws.
	$effect(() => {
		const hassConnected = $connected;
		if (!useGo2rtc || !go2rtcStreamName || !hassConnected) {
			go2rtcAuthorized = false;
			go2rtcAuthError = useGo2rtc && go2rtcStreamName ? 'Waiting for Home Assistant login…' : '';
			return;
		}

		let active = true;
		let timer: ReturnType<typeof setInterval> | undefined;
		const requestTicket = async () => {
			try {
				const token = getAccessToken();
				if (!token) throw new Error('Home Assistant login is not ready');
				const response = await fetch('/api/camera/ticket', {
					method: 'POST',
					credentials: 'same-origin',
					headers: { Authorization: `Bearer ${token}` }
				});
				const result = await response.json().catch(() => ({}));
				if (!response.ok) {
					throw new Error(result?.error || `Camera authorization failed (${response.status})`);
				}
				if (active) {
					go2rtcAuthorized = true;
					go2rtcAuthError = '';
				}
			} catch (error) {
				if (active) {
					go2rtcAuthorized = false;
					go2rtcAuthError = error instanceof Error ? error.message : 'Camera authorization failed';
				}
			}
		};

		void requestTicket();
		timer = setInterval(requestTicket, 5 * 60 * 1000);
		return () => {
			active = false;
			if (timer) clearInterval(timer);
		};
	});

	let cameraProps = $derived({
		entity,
		sel,
		size,
		responsive,
		muted,
		effective_stream_type,
		allowEditStream
	});

	/**
	 * tame reactivity
	 */
	// svelte-ignore state_referenced_locally
	const entity_id = writable<string | undefined>(sel?.entity_id);
	// svelte-ignore state_referenced_locally
	const stream = writable<boolean | undefined>(sel?.stream);

	$effect(() => {
		if (sel?.entity_id) $entity_id = sel?.entity_id;
	});
	$effect(() => {
		if (!sel?.stream || sel?.stream) $stream = sel?.stream;
	});

	$effect(() => {
		if ((!muted || $stream === true) && $entity_id && (!$editMode || allowEditStream)) {
			attachVideo = true;
		} else if ($stream === false || $stream === undefined || $entity_id) {
			attachVideo = false;
		}
	});

	entity_id.subscribe((value) => {
		$entity_id = value;
		attachVideo = false;
	});

	/**
	 * Handle camera click
	 */
	function handleClick() {
		if (responsive) return;

		if ($editMode) {
			openModal(() => import('$lib/Modal/CameraConfig.svelte'), { sel });
		} else {
			openModal(() => import('$lib/Modal/CameraModal.svelte'), { sel });
		}
	}
</script>

<button
	style:background-size={size}
	style:cursor={$editMode || responsive ? 'unset' : 'pointer'}
	style:height={responsive ? '100%' : `calc(${$itemHeight}px * 4 + 0.4rem * 3)`}
	style:width={responsive ? '100%' : 'calc(14.5rem * 2 + 0.4rem)'}
	onclick={handleClick}
>
	{#if loaderVisible && !$editMode}
		<!-- loader -->
		<div class="loader">
			<div>
				<Loader />
			</div>
		</div>
	{/if}

	{#if useGo2rtc}
		{#if go2rtcPlayerUrl && go2rtcAuthorized}
			<iframe
				title={`go2rtc stream: ${go2rtcStreamName}`}
				src={go2rtcPlayerUrl}
				allow="autoplay; fullscreen; picture-in-picture"
				allowfullscreen
				bind:this={go2rtcFrame}
				onload={() => {
					loaderVisible = false;
					muteGo2rtcFrame(go2rtcFrame);
				}}
			></iframe>
		{:else if !go2rtcStreamName}
			<div class="go2rtc-error">Set a go2rtc stream name in this camera's settings.</div>
		{:else}
			<div class="go2rtc-error">{go2rtcAuthError || 'Authorizing camera access with Home Assistant…'}</div>
		{/if}
	{:else if effective_stream_type === 'hls'}
		<!-- hls -->
		{#await import('$lib/Main/Camera/HLS.svelte') then HLS}
			<HLS.default
				bind:stream_url
				bind:loaderVisible
				{...cameraProps}
				{attachVideo}
				{controls}
				{debug}
			/>
		{/await}
	{:else if effective_stream_type === 'web_rtc'}
		<!-- web_rtc -->
		{#await import('$lib/Main/Camera/WebRTC.svelte') then WebRTC}
			<WebRTC.default
				bind:stream_url
				bind:loaderVisible
				{...cameraProps}
				{attachVideo}
				{controls}
				{debug}
			/>
		{/await}
	{/if}

	{#if !useGo2rtc}
		<!-- camera_proxy -->
		{#await import('$lib/Main/Camera/Proxy.svelte') then Proxy}
			<Proxy.default bind:loaderVisible {...cameraProps} {stream_url} />
		{/await}
	{/if}

	<!-- info -->
	{#if muted && !responsive && sel?.hide_overlay !== true}
		{#await import('$lib/Main/Camera/Info.svelte') then Info}
			<Info.default {sel} {entity} />
		{/await}
	{/if}
</button>

<style>
	.loader {
		aspect-ratio: 16/9;
	}

	.loader > div {
		position: absolute;
		top: 50%;
		left: 50%;
		transform: scale(0.5);
		z-index: 1;
		pointer-events: none;
	}

	iframe {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		border: 0;
		z-index: 1;
		background: #000;
	}

	.go2rtc-error {
		position: absolute;
		inset: 0;
		display: grid;
		place-items: center;
		padding: 1rem;
		text-align: center;
		background: #111;
		color: white;
		z-index: 2;
	}

	button {
		all: unset;
		background-color: rgba(0, 0, 0, 0.2);
		border-radius: 0.6rem;
		height: 100%;
		position: relative;
		color: white;
		overflow: hidden;
		display: grid;
		box-sizing: border-box;
		--container-padding: 0.8rem;
	}
</style>
