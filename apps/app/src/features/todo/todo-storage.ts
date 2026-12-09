import { useEffect, useState } from "react";

export type Todo = {
	id: string;
	title: string;
	createdAt: string;
	completedAt: string | null;
	archivedAt: string | null;
	todayOn: string | null;
};

const storageKey = "cfla.todo.v1";

function isTimestamp(value: unknown): value is string {
	return typeof value === "string" && Number.isFinite(Date.parse(value));
}

function isTodo(value: unknown): value is Todo {
	if (!value || typeof value !== "object") return false;
	const todo = value as Partial<Todo>;
	return (
		typeof todo.id === "string" &&
		typeof todo.title === "string" &&
		isTimestamp(todo.createdAt) &&
		(todo.completedAt === null || isTimestamp(todo.completedAt)) &&
		(todo.archivedAt === null || isTimestamp(todo.archivedAt)) &&
		(todo.todayOn === null || typeof todo.todayOn === "string")
	);
}

function readTodos(): Todo[] {
	const stored = localStorage.getItem(storageKey);
	if (stored === null) return [];
	const todos: unknown = JSON.parse(stored);
	if (!Array.isArray(todos) || !todos.every(isTodo)) {
		throw new Error("Invalid stored todos");
	}
	return todos;
}

export function useTodos() {
	const [todos, setTodos] = useState<Todo[] | null>(null);
	const [error, setError] = useState("");

	useEffect(() => {
		function load() {
			try {
				setTodos(readTodos());
				setError("");
			} catch {
				setTodos(null);
				setError("やることを読み込めませんでした。");
			}
		}

		function sync(event: StorageEvent) {
			if (event.key === storageKey || event.key === null) load();
		}

		window.addEventListener("storage", sync);
		load();
		return () => window.removeEventListener("storage", sync);
	}, []);

	async function save(update: (todos: Todo[]) => Todo[]) {
		function write() {
			const next = update(readTodos());
			localStorage.setItem(storageKey, JSON.stringify(next));
			setTodos(next);
			setError("");
		}

		try {
			if (navigator.locks) {
				await navigator.locks.request(storageKey, write);
			} else {
				write();
			}
			return true;
		} catch {
			setError("変更を保存できませんでした。");
			return false;
		}
	}

	return { todos, error, save };
}
