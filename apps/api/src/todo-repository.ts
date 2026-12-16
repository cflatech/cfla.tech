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

export type TodoSnapshot = {
  revision: number;
  items: StoredTodo[];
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
  // Read the revision, active items in order, and the target even if archived.
  read(owner: string, id: string): Promise<TodoSnapshot>;

  readPages(owner: string, today: string, pages: TodoPages): Promise<TodoListSnapshot>;

  // Apply changes and advance the revision only if it still matches. Titles and creation dates are immutable.
  write(owner: string, revision: number, changes: StoredTodo[]): Promise<boolean>;
}
