export type Todo = {
  id: string;
  title: string;
  createdAt: string;
  completedAt: string | null;
  archivedAt: string | null;
  todayOn: string | null;
};

export type StoredTodo = {
  todo: Todo;
  position: number;
};

export type TodoChange = StoredTodo & { previousTitleHash?: string };

export type TodoSnapshot = {
  revision: number;
  items: StoredTodo[];
  creationTitleHash: string | null;
};

export type TodoGroup = 'backlog' | 'selected' | 'archive';
export type TodoPages = Partial<Record<TodoGroup, number>>;

export type TodoPage = {
  items: Todo[];
  page: number;
  pageSize: number;
  total: number;
};

export type TodoListSnapshot = Record<TodoGroup, TodoPage> & { revision: number };

export interface TodoRepository {
  // Read the revision, active items in order, and the target and its creation hash even if archived.
  read(owner: string, id: string): Promise<TodoSnapshot>;

  readPages(owner: string, today: string, pages: TodoPages): Promise<TodoListSnapshot>;

  // Apply changes and advance the revision only if it still matches. Keep the first previousTitleHash per TODO.
  write(owner: string, revision: number, changes: TodoChange[]): Promise<boolean>;
}
