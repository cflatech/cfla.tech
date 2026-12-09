import "@tanstack/react-start/server-only";
import { createPrivateApiClient } from "@cfla/api-client/private";
import {
	getRequestHeader,
	setResponseHeader,
} from "@tanstack/react-start/server";

export function getPrivateApiClient() {
	setResponseHeader("Cache-Control", "no-store");
	const assertion = getRequestHeader("Cf-Access-Jwt-Assertion");
	if (!assertion) return null;

	const baseUrl = process.env.PRIVATE_API_URL ?? "http://127.0.0.1:8788";
	return createPrivateApiClient(baseUrl, assertion);
}
