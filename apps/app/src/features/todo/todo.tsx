import type { components } from "@cfla/api-client/private";
import {
	type FormEvent,
	type ReactNode,
	useEffect,
	useId,
	useRef,
	useState,
} from "react";
import * as styles from "./todo.css";
import { createTodo, updateTodo } from "./todo-functions";
import { useTodoDrag } from "./use-todo-drag";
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
	edit: (todo: Todo, trigger: HTMLButtonElement) => void;
	complete: (id: string, checked: boolean) => void;
	selectDay: (id: string, selected: boolean) => void;
	archive: (id: string) => void;
	reorder: (id: string, direction: "up" | "down") => void;
	move: (id: string, anchorId: string, placement: "before" | "after") => void;
};

type TitleEdit = {
	id: string;
	title: string;
	revision: number;
	state: "editing" | "conflict" | "notFound";
};

export function TodoPage() {
	const todos = useTodos();
	// Form state belongs to the verified account for the current list.
	return <TodoPageContent key={todos.list?.accountScope} {...todos} />;
}

function TodoPageContent({
	list,
	error,
	pending,
	refresh,
	changePage,
	save,
}: ReturnType<typeof useTodos>) {
	const [title, setTitle] = useState("");
	const [edit, setEdit] = useState<TitleEdit | null>(null);
	const editTrigger = useRef<HTMLButtonElement>(null);
	// Reuse the submission ID if the request was saved but the reply was lost.
	const submission = useRef<components["schemas"]["CreateTodo"] | null>(null);
	const editedTodo =
		edit &&
		(list?.selected.items.find(({ id }) => id === edit.id) ??
			list?.backlog.items.find(({ id }) => id === edit.id));
	const editUnavailable =
		edit !== null &&
		(edit.state === "notFound" ||
			list?.archive.items.some(({ id }) => id === edit.id) === true);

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
		const result = await save((pages) =>
			createTodo({ data: { body, pages: { ...pages, backlog: 1 } } }),
		);
		if (result === "ok") {
			submission.current = null;
			setTitle((value) => (value === title ? "" : value));
		}
	}

	function closeEditor() {
		setEdit(null);
		const trigger = editTrigger.current;
		window.requestAnimationFrame(() => trigger?.focus());
	}

	async function saveTitle(title: string) {
		if (pending || !edit || !list || editUnavailable) return;
		if (edit.state === "conflict" && !editedTodo) return;

		const revision = edit.state === "conflict" ? list.revision : edit.revision;
		const result = await save((pages) =>
			updateTodo({
				data: {
					pages,
					body: {
						action: "edit",
						id: edit.id,
						revision,
						title,
						accountScope: list.accountScope,
					},
				},
			}),
		);
		if (result === "ok" || result === "unauthenticated") {
			closeEditor();
		} else if (result === "conflict" || result === "notFound") {
			setEdit((current) => current && { ...current, state: result });
		}
	}

	const actions: TodoActions | null = list && {
		edit: (todo, trigger) => {
			editTrigger.current = trigger;
			setEdit({
				id: todo.id,
				title: todo.title,
				revision: list.revision,
				state: "editing",
			});
		},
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
		move: (id, anchorId, placement) =>
			void save((pages) =>
				updateTodo({
					data: {
						pages,
						body: {
							action: "move",
							id,
							anchorId,
							placement,
							day: list.today,
							revision: list.revision,
							accountScope: list.accountScope,
						},
					},
				}),
			),
	};

	const editor = edit && {
		id: edit.id,
		form: (
			<TodoTitleEditor
				edit={edit}
				currentTodo={editedTodo ?? undefined}
				unavailable={editUnavailable}
				pending={pending}
				onChange={(title) =>
					setEdit((current) => current && { ...current, title })
				}
				onCancel={closeEditor}
				onSave={saveTitle}
			/>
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
					{editor && !editedTodo && (
						<div className={styles.detachedEditor}>{editor.form}</div>
					)}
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
								editor={editor}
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
								editor={editor}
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

function TodoTitleEditor({
	edit,
	currentTodo,
	unavailable,
	pending,
	onChange,
	onCancel,
	onSave,
}: {
	edit: TitleEdit;
	currentTodo?: Todo;
	unavailable: boolean;
	pending: boolean;
	onChange: (title: string) => void;
	onCancel: () => void;
	onSave: (title: string) => Promise<void>;
}) {
	const inputId = useId();
	const input = useRef<HTMLInputElement>(null);
	useEffect(() => input.current?.focus(), []);

	const title = edit.title.trim();
	const valid =
		title.length > 0 && title.length <= 256 && !title.includes("\0");
	const conflict = edit.state === "conflict";
	const canSave =
		valid && !pending && !unavailable && (!conflict || !!currentTodo);

	return (
		<form
			className={styles.editor}
			onSubmit={(event) => {
				event.preventDefault();
				if (canSave) void onSave(title);
			}}
			onKeyDown={(event) => {
				if (
					event.key === "Escape" &&
					!event.nativeEvent.isComposing &&
					!pending
				) {
					event.preventDefault();
					onCancel();
				}
			}}
		>
			<label htmlFor={inputId}>TODOのタイトル</label>
			<input
				className={styles.input}
				id={inputId}
				ref={input}
				type="text"
				value={edit.title}
				aria-invalid={!valid || undefined}
				aria-describedby={!valid ? `${inputId}-error` : undefined}
				readOnly={pending || unavailable}
				onChange={(event) => onChange(event.target.value)}
			/>
			{!valid && (
				<p id={`${inputId}-error`}>タイトルを1〜256文字で入力してください。</p>
			)}
			{unavailable ? (
				<p role="status">アーカイブ済みか、編集できなくなったTODOです。</p>
			) : conflict ? (
				<p role="status">
					{currentTodo
						? `現在のタイトル「${currentTodo.title}」`
						: "一覧で対象のTODOを表示してから再保存してください。"}
				</p>
			) : (
				!currentTodo && (
					<p role="status">編集中のTODOがこのページにありません。</p>
				)
			)}
			<div className={styles.actions}>
				<button
					className={styles.selectButton}
					type="submit"
					disabled={!canSave}
				>
					{conflict ? "再保存" : "保存"}
				</button>
				<button
					className={styles.actionButton}
					type="button"
					disabled={pending}
					onClick={onCancel}
				>
					キャンセル
				</button>
			</div>
		</form>
	);
}

function TodoList({
	page,
	inToday,
	actions,
	editor,
	pending,
}: {
	page: TodoListPage;
	inToday: boolean;
	actions: TodoActions;
	editor: { id: string; form: ReactNode } | null;
	pending: boolean;
}) {
	const { items: todos, pageSize, total } = page;
	const firstIndex = (page.page - 1) * pageSize;
	const { listRef, preview, start } = useTodoDrag(todos, pending, actions.move);
	const sortable = todos.length > 1;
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
		<ol ref={listRef} className={styles.list} start={firstIndex + 1}>
			{todos.map((todo, index) => (
				<li
					key={todo.id}
					className={styles.row}
					data-dragging={preview?.source === index || undefined}
					data-drop={
						preview?.insertion === index
							? "before"
							: preview?.insertion === todos.length &&
									index === todos.length - 1
								? "after"
								: undefined
					}
				>
					<div className={styles.rowHeader}>
						{editor?.id === todo.id ? (
							editor.form
						) : (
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
						)}
						<div className={styles.rowHeaderActions}>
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
							<button
								className={styles.actionButton}
								type="button"
								aria-label={`「${todo.title}」を編集`}
								disabled={pending || editor !== null}
								onClick={(event) => actions.edit(todo, event.currentTarget)}
							>
								編集
							</button>
							<button
								className={styles.dragHandle}
								type="button"
								aria-label={`「${todo.title}」を並べ替え`}
								aria-keyshortcuts="ArrowUp ArrowDown"
								title="ドラッグまたは上下キーで並べ替え"
								disabled={total === 1}
								aria-disabled={pending || undefined}
								onPointerDown={
									sortable ? (event) => start(event, index) : undefined
								}
								onContextMenu={(event) => event.preventDefault()}
								onKeyDown={(event) => {
									if (event.key !== "ArrowUp" && event.key !== "ArrowDown")
										return;
									event.preventDefault();
									if (pending || preview || event.repeat) return;

									const up = event.key === "ArrowUp";
									const destination = firstIndex + index + (up ? -1 : 1);
									if (destination >= 0 && destination < total) {
										actions.reorder(todo.id, up ? "up" : "down");
									}
								}}
							>
								<span aria-hidden="true">⠿</span>
							</button>
						</div>
					</div>
					<div className={styles.rowFooter}>
						<TodoDates todo={todo} />
						<div className={styles.actions}>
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
