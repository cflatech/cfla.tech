import { createFileRoute } from "@tanstack/react-router";
import { TodoPage } from "../features/todo/todo";

export const Route = createFileRoute("/_app/todo")({
	head: () => ({ meta: [{ title: "TODO | app.cfla.tech" }] }),
	headers: () => ({ "Cache-Control": "no-store" }),
	component: TodoPage,
});
