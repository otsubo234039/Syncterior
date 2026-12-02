export function createRoomHistory(limit = 100) {
  let past = [];
  let future = [];
  const copy = value => structuredClone(value);

  return {
    getState() {
      return { canUndo: past.length > 0, canRedo: future.length > 0 };
    },
    record(before) {
      past = [...past, copy(before)].slice(-limit);
      future = [];
    },
    undo(current) {
      if (!past.length) return null;
      future = [...future, copy(current)].slice(-limit);
      return copy(past.pop());
    },
    redo(current) {
      if (!future.length) return null;
      past = [...past, copy(current)].slice(-limit);
      return copy(future.pop());
    },
    clear() {
      past = [];
      future = [];
    },
  };
}
