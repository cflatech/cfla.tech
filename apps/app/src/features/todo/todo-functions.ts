import type { components, operations } from "@cfla/api-client/private";
import { createServerFn } from "@tanstack/react-start";
import { requestTodos } from "./todo.server";

export type TodoPages = NonNullable<
	operations["listTodos"]["parameters"]["query"]
>;

type TodoMutation<Body> = { body: Body; pages: TodoPages };

export const readTodos = createServerFn({ method: "GET" })
	.validator((pages: TodoPages) => pages)
	.handler(({ data }) =>
		requestTodos((client, signal) =>
			client.GET("/api/v1/todos", { signal, params: { query: data } }),
		),
	);

// The private API validates both mutation bodies against its OpenAPI schemas.
export const createTodo = createServerFn({ method: "POST" })
	.validator((data: TodoMutation<components["schemas"]["CreateTodo"]>) => data)
	.handler(({ data: { body, pages } }) =>
		requestTodos((client, signal) =>
			client.POST("/api/v1/todos", { signal, body, params: { query: pages } }),
		),
	);

export const updateTodo = createServerFn({ method: "POST" })
	.validator((data: TodoMutation<components["schemas"]["UpdateTodo"]>) => data)
	.handler(({ data: { body, pages } }) =>
		requestTodos((client, signal) =>
			client.PATCH("/api/v1/todos", { signal, body, params: { query: pages } }),
		),
	);
