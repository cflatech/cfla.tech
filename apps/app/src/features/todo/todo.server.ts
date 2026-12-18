import "@tanstack/react-start/server-only";
import type { components } from "@cfla/api-client/private";
import { getPrivateApiClient } from "../../lib/private-api.server";

type TodoList = components["schemas"]["TodoList"];

export type TodoResult =
	| { state: "ok" | "conflict" | "notFound"; list: TodoList }
	| { state: "unauthenticated" | "invalid" | "unavailable" };

type TodoResponse = {
	data?: TodoList;
	error?: { code: string } | (TodoList & { code: string });
	response: Response;
};

export async function requestTodos(
	send: (
		client: NonNullable<ReturnType<typeof getPrivateApiClient>>,
		signal: AbortSignal,
	) => Promise<TodoResponse>,
): Promise<TodoResult> {
	try {
		const client = getPrivateApiClient();
		if (!client) return { state: "unauthenticated" };

		const { data, error, response } = await send(
			client,
			AbortSignal.timeout(6000),
		);
		if (data) return { state: "ok", list: data };
		if (response.status === 401) return { state: "unauthenticated" };
		if (response.status === 400) return { state: "invalid" };
		if (
			(response.status === 404 || response.status === 409) &&
			error &&
			typeof error === "object" &&
			"backlog" in error
		) {
			return {
				state: response.status === 404 ? "notFound" : "conflict",
				list: error,
			};
		}
	} catch {
		// Fetch and decoding errors use the same retryable state.
	}

	return { state: "unavailable" };
}
