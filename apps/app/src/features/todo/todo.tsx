import type { components } from "@cfla/api-client/private";
import { type FormEvent, useRef, useState } from "react";
import * as styles from "./todo.css";
import { createTodo, updateTodo } from "./todo-functions";
import { useTodos } from "./use-todos";

type Todo = components["schemas"]["Todo"];
type TodoListPage = components["schemas"]["TodoPage"];

const dateTimeFormat = new Intl.DateTimeFormat("ja-JP", {
	dateStyle: "medium",
	timeStyle: "short",
});
const dayFormat = new Intl.DateTimeFormat("ja-JP", {
	month: "long",
	day: "numeric",
	weekday: "short",
	timeZone: "UTC",
});

type TodoActions = {
	complete: (id: string, checked: boolean) => void;
	selectDay: (id: string, selected: boolean) => void;
	archive: (id: string) => void;
	reorder: (id: string, direction: "up" | "down") => void;
};

export function TodoPage() {
	const { list, error, pending, refresh, changePage, save } = useTodos();
	const [title, setTitle] = useState("");
	// Reuse the submission ID if the request was saved but the reply was lost.
	const submission = useRef<components["schemas"]["CreateTodo"] | null>(null);

	async function addTodo(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		const trimmedTitle = title.trim();
		if (!trimmedTitle || pending || !list) return;

		if (submission.current?.title !== trimmedTitle) {
			const bytes = crypto.getRandomValues(new Uint8Array(16));
			const id = Array.from(bytes, (byte) =>
				byte.toString(16).padStart(2, "0"),
			).join("");
			submission.current = { id, title: trimmedTitle };
		}
		const body = submission.current;
		const backlog = Math.floor(list.backlog.total / list.backlog.pageSize) + 1;
		if (
			await save((pages) =>
				createTodo({ data: { body, pages: { ...pages, backlog } } }),
			)
		) {
			submission.current = null;
			setTitle((value) => (value === title ? "" : value));
		}
	}

	const actions: TodoActions | null = list && {
		complete: (id, checked) =>
			void save((pages) =>
				updateTodo({
					data: {
						pages,
						body: { action: "complete", id, checked, revision: list.revision },
					},
				}),
			),
		selectDay: (id, selected) =>
			void save((pages) =>
				updateTodo({
					data: {
						pages,
						body: {
							action: "selectDay",
							id,
							selected,
							day: list.today,
							revision: list.revision,
						},
					},
				}),
			),
		archive: (id) =>
			void save((pages) =>
				updateTodo({
					data: {
						pages: { ...pages, archive: 1 },
						body: { action: "archive", id, revision: list.revision },
					},
				}),
			),
		reorder: (id, direction) =>
			void save((pages) =>
				updateTodo({
					data: {
						pages,
						body: {
							action: "reorder",
							id,
							direction,
							day: list.today,
							revision: list.revision,
						},
					},
				}),
			),
	};

	return (
		<div className={styles.page}>
			<header className={styles.pageHeading}>
				<h1>TODO</h1>
			</header>
			{error && (
				<p className={styles.error} role="alert">
					{error}
				</p>
			)}
			{list && actions ? (
				<>
					<div className={styles.columns}>
						<section className={styles.todayPanel} aria-labelledby="todo-today">
							<div className={styles.panelHeading}>
								<h2 id="todo-today">今日やること</h2>
								<span>{dayFormat.format(new Date(list.today))}</span>
							</div>
							<TodoList
								page={list.selected}
								inToday
								actions={actions}
								pending={pending}
							/>
							<TodoPager
								label="今日やること"
								page={list.selected}
								pending={pending}
								onChange={(page) => void changePage("selected", page)}
							/>
						</section>
						<section
							className={styles.backlogPanel}
							aria-labelledby="todo-backlog"
						>
							<div className={styles.panelHeading}>
								<h2 id="todo-backlog">やることリスト</h2>
								<span>{list.backlog.total} 件</span>
							</div>
							<form className={styles.form} onSubmit={addTodo}>
								<label htmlFor="todo-title">やることを追加</label>
								<div className={styles.formControls}>
									<input
										className={styles.input}
										id="todo-title"
										type="text"
										maxLength={256}
										value={title}
										onChange={(event) => setTitle(event.target.value)}
										required
									/>
									<button
										className={styles.addButton}
										type="submit"
										disabled={pending}
									>
										追加
									</button>
								</div>
							</form>
							<TodoList
								page={list.backlog}
								inToday={false}
								actions={actions}
								pending={pending}
							/>
							<TodoPager
								label="やることリスト"
								page={list.backlog}
								pending={pending}
								onChange={(page) => void changePage("backlog", page)}
							/>
						</section>
					</div>
					<details className={styles.archive}>
						<summary className={styles.archiveHeading}>
							アーカイブ <span>{list.archive.total} 件</span>
						</summary>
						{list.archive.items.length > 0 ? (
							<ul className={styles.list}>
								{list.archive.items.map((todo) => (
									<li key={todo.id} className={styles.row}>
										<p className={styles.taskTitle}>{todo.title}</p>
										<TodoDates todo={todo} />
									</li>
								))}
							</ul>
						) : (
							<p className={styles.empty}>アーカイブは空です。</p>
						)}
						<TodoPager
							label="アーカイブ"
							page={list.archive}
							pending={pending}
							onChange={(page) => void changePage("archive", page)}
						/>
					</details>
				</>
			) : error ? (
				<button
					className={styles.actionButton}
					type="button"
					disabled={pending}
					onClick={() => void refresh()}
				>
					再読み込み
				</button>
			) : (
				<p role="status">読み込み中…</p>
			)}
		</div>
	);
}

function TodoList({
	page,
	inToday,
	actions,
	pending,
}: {
	page: TodoListPage;
	inToday: boolean;
	actions: TodoActions;
	pending: boolean;
}) {
	const { items: todos, pageSize, total } = page;
	const firstIndex = (page.page - 1) * pageSize;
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
		<ol className={styles.list} start={firstIndex + 1}>
			{todos.map((todo, index) => (
				<li key={todo.id} className={styles.row}>
					<div className={styles.rowHeader}>
						<label className={styles.taskLabel}>
							<input
								className={styles.checkbox}
								type="checkbox"
								disabled={pending}
								checked={todo.completedAt !== null}
								onChange={(event) =>
									actions.complete(todo.id, event.target.checked)
								}
							/>
							<span className={styles.taskTitle}>{todo.title}</span>
						</label>
						<button
							className={styles.archiveButton}
							type="button"
							aria-label={`「${todo.title}」をアーカイブ`}
							title="アーカイブ"
							disabled={pending}
							onClick={() => actions.archive(todo.id)}
						>
							<span className={styles.trashIcon} aria-hidden="true" />
						</button>
					</div>
					<div className={styles.rowFooter}>
						<TodoDates todo={todo} />
						<div className={styles.actions}>
							<button
								className={styles.actionButton}
								type="button"
								aria-label="上へ移動"
								title="上へ移動"
								disabled={pending || firstIndex + index === 0}
								onClick={() => actions.reorder(todo.id, "up")}
							>
								↑
							</button>
							<button
								className={styles.actionButton}
								type="button"
								aria-label="下へ移動"
								title="下へ移動"
								disabled={pending || firstIndex + index === total - 1}
								onClick={() => actions.reorder(todo.id, "down")}
							>
								↓
							</button>
							<button
								className={styles.selectButton}
								type="button"
								disabled={pending}
								onClick={() => actions.selectDay(todo.id, !inToday)}
							>
								{inToday ? "リストに戻す" : "今日やる"}
							</button>
						</div>
					</div>
				</li>
			))}
		</ol>
	);
}

function TodoPager({
	label,
	page: { page, pageSize, total },
	pending,
	onChange,
}: {
	label: string;
	page: TodoListPage;
	pending: boolean;
	onChange: (page: number) => void;
}) {
	const pageCount = Math.ceil(total / pageSize);
	if (pageCount <= 1) return null;

	return (
		<nav className={styles.pager} aria-label={`${label}のページ`}>
			<button
				className={styles.actionButton}
				type="button"
				disabled={pending || page === 1}
				onClick={() => onChange(page - 1)}
			>
				前へ
			</button>
			<span role="status">
				{page} / {pageCount} ページ
			</span>
			<button
				className={styles.actionButton}
				type="button"
				disabled={pending || page === pageCount}
				onClick={() => onChange(page + 1)}
			>
				次へ
			</button>
		</nav>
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
