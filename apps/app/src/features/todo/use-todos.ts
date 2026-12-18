import type { components } from "@cfla/api-client/private";
import { useCallback, useEffect, useRef, useState } from "react";
import type { TodoResult } from "./todo.server";
import { readTodos, type TodoPages } from "./todo-functions";

type RequestTodos = (pages: TodoPages) => Promise<TodoResult>;
const readError = "やることを読み込めませんでした。";

export function useTodos() {
	const [list, setList] = useState<components["schemas"]["TodoList"] | null>(
		null,
	);
	const [error, setError] = useState("");
	const [pending, setPending] = useState(false);
	const inFlight = useRef(false);
	const pages = useRef<TodoPages>({});

	const run = useCallback(
		async (request: RequestTodos, failureMessage: string) => {
			if (inFlight.current) return;
			inFlight.current = true;
			setPending(true);

			try {
				const result = await request(pages.current);
				if ("list" in result) {
					const { backlog, selected, archive } = result.list;
					pages.current = {
						backlog: backlog.page,
						selected: selected.page,
						archive: archive.page,
					};
					setList(result.list);
				}

				switch (result.state) {
					case "ok":
						setError("");
						break;
					case "conflict":
						setError(
							"リストが更新されたため、最新の内容を表示しています。もう一度操作してください。",
						);
						break;
					case "notFound":
						setError("対象のTODOは見つかりませんでした。");
						break;
					case "unauthenticated":
						pages.current = {};
						setList(null);
						setError(
							"TODOを利用するにはCloudflare Accessでログインしてください。",
						);
						break;
					case "invalid":
						setError("入力内容を確認してください。");
						break;
					case "unavailable":
						setError(failureMessage);
						break;
				}
				return result.state;
			} catch {
				setError(failureMessage);
			} finally {
				inFlight.current = false;
				setPending(false);
			}
		},
		[],
	);

	const refresh = useCallback(
		() => run((pages) => readTodos({ data: pages }), readError),
		[run],
	);

	useEffect(() => {
		function refreshWhenVisible() {
			if (document.visibilityState === "visible") void refresh();
		}
		void refresh();
		window.addEventListener("focus", refreshWhenVisible);
		document.addEventListener("visibilitychange", refreshWhenVisible);
		return () => {
			window.removeEventListener("focus", refreshWhenVisible);
			document.removeEventListener("visibilitychange", refreshWhenVisible);
		};
	}, [refresh]);

	useEffect(() => {
		if (!list) return;
		let timer = window.setTimeout(atMidnight, list.rolloverInMs);
		function atMidnight() {
			if (inFlight.current) {
				timer = window.setTimeout(atMidnight, 1000);
			} else {
				void refresh();
			}
		}
		return () => window.clearTimeout(timer);
	}, [list, refresh]);

	return {
		list,
		error,
		pending,
		refresh,
		changePage: (group: keyof TodoPages, page: number) =>
			run(
				(pages) => readTodos({ data: { ...pages, [group]: page } }),
				readError,
			),
		save: (request: RequestTodos) =>
			run(request, "変更を保存できませんでした。"),
	};
}
