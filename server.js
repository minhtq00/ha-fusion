import { handler } from './build/handler.js';
import express from 'express';
import { createProxyMiddleware } from 'http-proxy-middleware';
import dotenv from 'dotenv';
import { randomBytes } from 'node:crypto';

const app = express();

// environment
dotenv.config();
const ADDON = process.env.ADDON === 'true';
const { PORT, HASS_PORT, EXPOSED_PORT } = process.env;
const CAMERA_SESSION_COOKIE = 'hf_camera_session';
const CAMERA_SESSION_TTL_MS = 10 * 60 * 1000;
const cameraSessions = new Map();

/** Resolve the Home Assistant URL using the same rules as the existing HA proxy. */
function resolveHassTarget(req) {
	let target = process.env.HASS_URL;

	if (ADDON) {
		const {
			'x-hass-source': source,
			'x-forwarded-proto': forwardedProto,
			'x-forwarded-host': forwardedHost,
			host
		} = req.headers;

		if (source && forwardedProto && forwardedHost) {
			target = `${forwardedProto}://${forwardedHost}`;
		} else if (host && EXPOSED_PORT && HASS_PORT) {
			const proto = req.headers['x-forwarded-proto'] || (req.secure ? 'https' : 'http');
			target = `${proto}://${host.replace(EXPOSED_PORT, HASS_PORT)}`;
		}
	}

	if (!target) throw new Error('Home Assistant URL could not be determined');
	return target.replace(/\/$/, '');
}

async function validateHaToken(token, hassUrl) {
	const response = await fetch(`${hassUrl}/api/`, {
		method: 'GET',
		headers: { Authorization: `Bearer ${token}` }
	});
	return response.ok;
}

async function getGo2rtcUrl(token, hassUrl) {
	const response = await fetch(`${hassUrl}/api/states/input_text.go2rtc_url`, {
		headers: { Authorization: `Bearer ${token}` }
	});
	if (!response.ok) throw new Error('Cannot read input_text.go2rtc_url from Home Assistant');

	const entity = await response.json();
	const value = String(entity?.state || '').trim();
	if (!value || value === 'unknown' || value === 'unavailable') {
		throw new Error('Home Assistant helper input_text.go2rtc_url is empty');
	}

	const url = new URL(value);
	if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
		throw new Error('input_text.go2rtc_url must be an http:// or https:// URL without credentials');
	}
	return url.origin;
}

function readCookie(req, name) {
	const cookieHeader = req.headers.cookie || '';
	for (const item of cookieHeader.split(';')) {
		const [key, ...value] = item.trim().split('=');
		if (key === name) return decodeURIComponent(value.join('='));
	}
	return undefined;
}

async function authorizeCameraRequest(req, res, next) {
	try {
		const id = readCookie(req, CAMERA_SESSION_COOKIE);
		const session = id && cameraSessions.get(id);
		if (!session || session.expiresAt <= Date.now()) {
			if (id) cameraSessions.delete(id);
			return res.status(401).send('Home Assistant camera authentication required');
		}

		// Revalidate against HA, so a revoked/expired HA login cannot keep using
		// an old camera cookie until its nominal expiry.
		if (!(await validateHaToken(session.token, session.hassUrl))) {
			cameraSessions.delete(id);
			return res.status(401).send('Home Assistant session is no longer valid');
		}

		req.go2rtcUrl = session.go2rtcUrl;
		next();
	} catch (error) {
		console.error('Camera authorization failed:', error?.message || error);
		return res.status(401).send('Camera authorization failed');
	}
}

/**
 * Issue a short-lived, HttpOnly camera cookie only after HA accepts the
 * caller's bearer token. The go2rtc URL is read from the HA helper, not from
 * an untrusted browser-supplied URL.
 */
app.post('/api/camera/ticket', async (req, res) => {
	try {
		const authorization = req.headers.authorization || '';
		const token = authorization.startsWith('Bearer ') ? authorization.slice(7).trim() : '';
		if (!token) return res.status(401).json({ error: 'Home Assistant access token is required' });

		const hassUrl = resolveHassTarget(req);
		if (!(await validateHaToken(token, hassUrl))) {
			return res.status(401).json({ error: 'Home Assistant rejected this login' });
		}

		const go2rtcUrl = await getGo2rtcUrl(token, hassUrl);
		const id = randomBytes(32).toString('hex');
		const expiresAt = Date.now() + CAMERA_SESSION_TTL_MS;
		cameraSessions.set(id, { token, hassUrl, go2rtcUrl, expiresAt });

		for (const [sessionId, session] of cameraSessions) {
			if (session.expiresAt <= Date.now()) cameraSessions.delete(sessionId);
		}

		const secure = process.env.NODE_ENV === 'production' || req.headers['x-forwarded-proto'] === 'https';
		res.setHeader('Cache-Control', 'no-store');
		res.setHeader(
			'Set-Cookie',
			`${CAMERA_SESSION_COOKIE}=${id}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${Math.floor(CAMERA_SESSION_TTL_MS / 1000)}${secure ? '; Secure' : ''}`
		);
		return res.status(200).json({ expires_in: Math.floor(CAMERA_SESSION_TTL_MS / 1000) });
	} catch (error) {
		console.error('Unable to issue camera ticket:', error?.message || error);
		return res.status(502).json({ error: error?.message || 'Unable to authorize camera access' });
	}
});

// All go2rtc HTTP resources used by stream.html are proxied through HA-Fusion.
// stream.html is opened at /go2rtc/stream.html; its player script is requested
// at /video-stream.js and its signaling socket at /api/ws.
const go2rtcProxy = createProxyMiddleware({
	target: 'http://127.0.0.1', // replaced per authenticated request by router below
	router: (req) => req.go2rtcUrl,
	changeOrigin: true,
	logLevel: 'warn'
});

app.use('/go2rtc', authorizeCameraRequest, (req, _res, next) => {
	req.url = req.originalUrl.replace(/^\/go2rtc/, '') || '/';
	next();
}, go2rtcProxy);

app.use('/video-stream.js', authorizeCameraRequest, (req, _res, next) => {
	req.url = `/video-stream.js${req.url === '/' ? '' : req.url.replace(/^\//, '')}`;
	next();
}, go2rtcProxy);

app.use('/api/ws', authorizeCameraRequest, (req, _res, next) => {
	req.url = `/api/ws${req.url === '/' ? '' : req.url.replace(/^\//, '')}`;
	next();
}, go2rtcProxy);

// Existing Home Assistant proxy. Keep its behavior for /local/ and /api/.
const entryMiddleware = (req, res, next) => {
	try {
		const target = resolveHassTarget(req);
		req.headers['X-Proxy-Target'] = target;
		req.target = target;
		next();
	} catch (error) {
		next(error);
	}
};

const proxy = createProxyMiddleware({
	pathFilter: ['/local/', '/api/'],
	router: (req) => req.target,
	changeOrigin: true
});

app.use(entryMiddleware, proxy);

// SvelteKit handles everything else, including pages and static assets.
app.use(handler);

const server = app.listen(PORT, () => {
	if (ADDON) {
		console.log('ADDON:', ADDON);
		console.log('INGRESS_PORT:', PORT);
		console.log('EXPOSED_PORT:', EXPOSED_PORT);
		console.log('HASS_PORT:', HASS_PORT);
	} else {
		console.log('HASS_URL:', process.env.HASS_URL);
		console.log('PORT:', PORT);
		console.log('ADDON:', ADDON);
	}
});

// WebSocket upgrades bypass Express middleware, so authenticate the cookie
// explicitly before handing the signaling socket to go2rtc.
server.on('upgrade', async (req, socket, head) => {
	const requestUrl = new URL(req.url, 'http://localhost');
	const pathname = requestUrl.pathname;

	// stream.html is served below /go2rtc/, so go2rtc builds its signaling
	// URL as /go2rtc/api/ws. WebSocket upgrades bypass Express middleware;
	// accept both the prefixed and legacy unprefixed endpoint, authenticate
	// the camera session, then strip /go2rtc before proxying upstream.
	const isGo2rtcWebSocket = pathname === '/go2rtc/api/ws' || pathname === '/api/ws';
	if (!isGo2rtcWebSocket) return;

	try {
		const id = readCookie(req, CAMERA_SESSION_COOKIE);
		const session = id && cameraSessions.get(id);
		if (!session || session.expiresAt <= Date.now()) throw new Error('Missing or expired camera session');
		if (!(await validateHaToken(session.token, session.hassUrl))) throw new Error('Home Assistant login expired');

		if (pathname === '/go2rtc/api/ws') {
			req.url = `/api/ws${requestUrl.search}`;
		}

		req.go2rtcUrl = session.go2rtcUrl;
		go2rtcProxy.upgrade(req, socket, head);
	} catch {
		socket.write('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n');
		socket.destroy();
	}
});
