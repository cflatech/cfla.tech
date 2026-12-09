import { type FormEvent, useEffect, useState } from "react";
import * as styles from "./todo.css";
import { type Todo, useTodos } from "./todo-storage";

const dateTimeFormat = new Intl.DateTimeFormat("ja-JP", {
	dateStyle: "medium",
	timeStyle: "short",
});
const dayFormat = new Intl.DateTimeFormat("ja-JP", {
	month: "long",
	day: "numeric",
	weekday: "short",
});

function dateKey(date: Date) {
	return [date.getFullYear(), date.getMonth() + 1, date.getDate()].join("-");
}

function useToday() {
	const [today, setToday] = useState<Date | null>(null);

	useEffect(() => {
		let timer: number;
		function refresh() {
			window.clearTimeout(timer);
			const now = new Date();
			setToday(now);
			const midnight = new Date(now);
			midnight.setHours(24, 0, 0, 0);
			timer = window.setTimeout(refresh, midnight.getTime() - now.getTime());
		}
		refresh();
		window.addEventListener("focus", refresh);
		document.addEventListener("visibilitychange", refresh);
		return () => {
			window.clearTimeout(timer);
			window.removeEventListener("focus", refresh);
			document.removeEventListener("visibilitychange", refresh);
		};
	}, []);

	return today;
}

type TodoActions = {
	complete: (id: string, checked: boolean) => void;
	selectDay: (id: string, inToday: boolean) => void;
	archive: (id: string) => void;
	reorder: (id: string, inToday: boolean, step: -1 | 1) => void;
};

export function TodoPage() {
	const { todos, error, save } = useTodos();
	const today = useToday();
	const [title, setTitle] = useState("");
	const [adding, setAdding] = useState(false);

	async function addTodo(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		const trimmedTitle = title.trim();
		if (!trimmedTitle || adding) return;

		const id = crypto.getRandomValues(new Uint32Array(4)).join("-");
		setAdding(true);
		const saved = await save((current) => [
			...current,
			{
				id,
				title: trimmedTitle,
				createdAt: new Date().toISOString(),
				completedAt: null,
				archivedAt: null,
				todayOn: null,
			},
		]);
		setAdding(false);
		if (saved) setTitle((value) => (value === title ? "" : value));
	}

	const actions: TodoActions = {
		complete: (id, checked) =>
			void save((current) =>
				current.map((todo) =>
					todo.id === id && !todo.archivedAt
						? {
								...todo,
								completedAt: checked
									? (todo.completedAt ?? new Date().toISOString())
									: null,
							}
						: todo,
				),
			),
		selectDay: (id, inToday) =>
			void save((current) => {
				const todo = current.find((item) => item.id === id);
				if (!todo || todo.archivedAt) return current;
				const todayOn = inToday ? dateKey(new Date()) : null;
				if (todo.todayOn === todayOn) return current;
				return [
					...current.filter((item) => item.id !== id),
					{ ...todo, todayOn },
				];
			}),
		archive: (id) =>
			void save((current) =>
				current.map((todo) =>
					todo.id === id && !todo.archivedAt
						? { ...todo, archivedAt: new Date().toISOString() }
						: todo,
				),
			),
		reorder: (id, inToday, step) =>
			void save((current) => {
				const todayKey = dateKey(new Date());
				const list = current.filter(
					(todo) => !todo.archivedAt && (todo.todayOn === todayKey) === inToday,
				);
				const index = list.findIndex((todo) => todo.id === id);
				const neighbor = list[index + step];
				if (index === -1 || !neighbor) return current;
				return current.map((todo) => {
					if (todo.id === id) return neighbor;
					if (todo.id === neighbor.id) return list[index];
					return todo;
				});
			}),
	};

	const todayKey = today && dateKey(today);
	const active = todos?.filter((todo) => !todo.archivedAt) ?? [];
	const backlog = active.filter((todo) => todo.todayOn !== todayKey);
	const selected = active.filter((todo) => todo.todayOn === todayKey);
	const archived =
		todos
			?.filter((todo) => todo.archivedAt !== null)
			.sort((a, b) => (b.archivedAt ?? "").localeCompare(a.archivedAt ?? "")) ??
		[];

	return (
		<div className={styles.page}>
			<header className={styles.pageHeading}>
				<h1>TODO</h1>
				<p>データはこのブラウザーに保存されます。</p>
			</header>
			{error && (
				<p className={styles.error} role="alert">
					{error}
				</p>
			)}
			{todos && today ? (
				<>
					<div className={styles.columns}>
						<section className={styles.panel} aria-labelledby="todo-backlog">
							<div className={styles.panelHeading}>
								<h2 id="todo-backlog">やることリスト</h2>
								<span>{backlog.length} 件</span>
							</div>
							<form className={styles.form} onSubmit={addTodo}>
								<label htmlFor="todo-title">やることを追加</label>
								<div className={styles.formControls}>
									<input
										className={styles.input}
										id="todo-title"
										type="text"
										value={title}
										onChange={(event) => setTitle(event.target.value)}
										required
									/>
									<button
										className={styles.addButton}
										type="submit"
										disabled={adding}
									>
										追加
									</button>
								</div>
							</form>
							<TodoList todos={backlog} inToday={false} actions={actions} />
						</section>
						<section className={styles.todayPanel} aria-labelledby="todo-today">
							<div className={styles.panelHeading}>
								<h2 id="todo-today">今日やること</h2>
								<span>{dayFormat.format(today)}</span>
							</div>
							<TodoList todos={selected} inToday actions={actions} />
						</section>
					</div>
					<details className={styles.archive}>
						<summary className={styles.archiveHeading}>
							アーカイブ <span>{archived.length} 件</span>
						</summary>
						{archived.length > 0 ? (
							<ul className={styles.list}>
								{archived.map((todo) => (
									<li key={todo.id} className={styles.row}>
										<p className={styles.taskTitle}>{todo.title}</p>
										<TodoDates todo={todo} />
									</li>
								))}
							</ul>
						) : (
							<p className={styles.empty}>アーカイブは空です。</p>
						)}
					</details>
				</>
			) : (
				!error && <p role="status">読み込み中…</p>
			)}
		</div>
	);
}

function TodoList({
	todos,
	inToday,
	actions,
}: {
	todos: Todo[];
	inToday: boolean;
	actions: TodoActions;
}) {
	if (todos.length === 0) {
		return (
			<p className={styles.empty}>
				{inToday
					? "やることリストから今日のタスクを選べます。"
					: "やることはまだありません。"}
			</p>
		);
	}

	return (
		<ol className={styles.list}>
			{todos.map((todo, index) => (
				<li key={todo.id} className={styles.row}>
					<label className={styles.taskLabel}>
						<input
							className={styles.checkbox}
							type="checkbox"
							checked={todo.completedAt !== null}
							onChange={(event) =>
								actions.complete(todo.id, event.target.checked)
							}
						/>
						<span className={styles.taskTitle}>{todo.title}</span>
					</label>
					<TodoDates todo={todo} />
					<div className={styles.actions}>
						<button
							className={styles.actionButton}
							type="button"
							aria-label="上へ移動"
							title="上へ移動"
							disabled={index === 0}
							onClick={() => actions.reorder(todo.id, inToday, -1)}
						>
							↑
						</button>
						<button
							className={styles.actionButton}
							type="button"
							aria-label="下へ移動"
							title="下へ移動"
							disabled={index === todos.length - 1}
							onClick={() => actions.reorder(todo.id, inToday, 1)}
						>
							↓
						</button>
						<button
							className={styles.selectButton}
							type="button"
							onClick={() => actions.selectDay(todo.id, !inToday)}
						>
							{inToday ? "リストに戻す" : "今日やる"}
						</button>
						<button
							className={styles.actionButton}
							type="button"
							onClick={() => actions.archive(todo.id)}
						>
							アーカイブ
						</button>
					</div>
				</li>
			))}
		</ol>
	);
}

function TodoDates({ todo }: { todo: Todo }) {
	return (
		<dl className={styles.dates}>
			<TodoDate label="追加" timestamp={todo.createdAt} />
			{todo.completedAt && (
				<TodoDate label="完了" timestamp={todo.completedAt} />
			)}
			{todo.archivedAt && !todo.completedAt && (
				<div>
					<dt>状態</dt>
					<dd>未完了</dd>
				</div>
			)}
			{todo.archivedAt && (
				<TodoDate label="アーカイブ" timestamp={todo.archivedAt} />
			)}
		</dl>
	);
}

function TodoDate({ label, timestamp }: { label: string; timestamp: string }) {
	return (
		<div>
			<dt>{label}</dt>
			<dd>
				<time dateTime={timestamp}>
					{dateTimeFormat.format(new Date(timestamp))}
				</time>
			</dd>
		</div>
	);
}
