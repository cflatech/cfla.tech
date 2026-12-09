import type { components } from "@cfla/api-client/private";
import { createServerFn } from "@tanstack/react-start";
import { requestTodos } from "./todo.server";

export const readTodos = createServerFn({ method: "GET" }).handler(() =>
	requestTodos((client, signal) => client.GET("/api/v1/todos", { signal })),
);

// The private API validates both mutation bodies against its OpenAPI schemas.
export const createTodo = createServerFn({ method: "POST" })
	.validator((body: components["schemas"]["CreateTodo"]) => body)
	.handler(({ data }) =>
		requestTodos((client, signal) =>
			client.POST("/api/v1/todos", { signal, body: data }),
		),
	);

export const updateTodo = createServerFn({ method: "POST" })
	.validator((body: components["schemas"]["UpdateTodo"]) => body)
	.handler(({ data }) =>
		requestTodos((client, signal) =>
			client.PATCH("/api/v1/todos", { signal, body: data }),
		),
	);
