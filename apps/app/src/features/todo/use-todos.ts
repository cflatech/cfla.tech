import type { components } from "@cfla/api-client/private";
import { useCallback, useEffect, useRef, useState } from "react";
import type { TodoResult } from "./todo.server";
import { readTodos } from "./todo-functions";

export function useTodos() {
	const [list, setList] = useState<components["schemas"]["TodoList"] | null>(
		null,
	);
	const [error, setError] = useState("");
	const [pending, setPending] = useState(false);
	const inFlight = useRef(false);

	const run = useCallback(
		async (request: () => Promise<TodoResult>, failureMessage: string) => {
			if (inFlight.current) return false;
			inFlight.current = true;
			setPending(true);

			try {
				const result = await request();
				if ("list" in result) setList(result.list);

				switch (result.state) {
					case "ok":
						setError("");
						return true;
					case "conflict":
						setError(
							"リストが更新されたため、最新の内容を表示しています。もう一度操作してください。",
						);
						break;
					case "unauthenticated":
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
			} catch {
				setError(failureMessage);
			} finally {
				inFlight.current = false;
				setPending(false);
			}
			return false;
		},
		[],
	);

	const refresh = useCallback(
		() => run(readTodos, "やることを読み込めませんでした。"),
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
		save: (request: () => Promise<TodoResult>) =>
			run(request, "変更を保存できませんでした。"),
	};
}
