import type { IncomingMessage } from "node:http";
import type { Plugin } from "vite";

const localApi = "http://127.0.0.1:8788";
const accessHeader = "cf-access-jwt-assertion";

function isLoopback(address: string) {
	return address === "::1" || address.startsWith("127.");
}

function isVpnAddress(address: string) {
	return address.startsWith("10.13.13.");
}

function isDevelopmentRequest(request: IncomingMessage) {
	const { localAddress, localPort, remoteAddress } = request.socket;
	if (!localAddress || !localPort || !remoteAddress) return false;

	const local = localAddress.replace(/^::ffff:/, "");
	const peer = remoteAddress.replace(/^::ffff:/, "");
	const host = request.headers.host;
	const authority =
		local === "::1" ? `[::1]:${localPort}` : `${local}:${localPort}`;
	if (isLoopback(local) && isLoopback(peer)) {
		return host === authority || host === `localhost:${localPort}`;
	}
	return isVpnAddress(local) && isVpnAddress(peer) && host === authority;
}

export function developmentAccess(): Plugin {
	return {
		name: "cfla-development-access",
		apply: "serve",
		configureServer: {
			order: "pre",
			handler(server) {
				const api = process.env.PRIVATE_API_URL ?? localApi;
				if (api.replace(/\/$/, "") !== localApi) return;

				server.middlewares.use(async (request, _response, next) => {
					const destination = request.headers["sec-fetch-dest"];
					if (
						request.headers[accessHeader] !== undefined ||
						(destination &&
							destination !== "document" &&
							destination !== "empty" &&
							destination !== "iframe") ||
						!isDevelopmentRequest(request)
					) {
						return next();
					}

					try {
						const response = await fetch(`${localApi}/__dev/access`, {
							headers: { "X-Cfla-Dev-Access": "1" },
							redirect: "error",
							signal: AbortSignal.timeout(1000),
						});
						if (response.ok) {
							const assertion = await response.text();
							request.headers[accessHeader] = assertion;
							// Nitro reads the raw header pairs when constructing a Fetch request.
							request.rawHeaders.push(accessHeader, assertion);
						} else {
							await response.body?.cancel();
						}
					} catch {
						// Public pages can still render while the local API starts or restarts.
					}
					next();
				});
			},
		},
	};
}
