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

export interface TodoRepository {
  // Read the revision and its ordered items from the same snapshot.
  read(owner: string): Promise<TodoSnapshot>;

  // Apply all changes and advance the revision only if it still matches.
  write(owner: string, revision: number, changes: StoredTodo[]): Promise<boolean>;
}
