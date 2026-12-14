// 確認待ちは1件だけ持ち、取消・差し替え・アンマウントで古い要求を実行させない。
export function createChangeConfirmation() {
  let pending = null;
  let state = null;
  const listeners = new Set();
  const publish = () => listeners.forEach(listener => listener());
  const settle = approved => {
    const current = pending;
    if (!current) return;
    pending = null; state = null; publish();
    current.resolve(Boolean(approved && current.isCurrent()));
  };
  return {
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
    getSnapshot: () => state,
    ask(details, isCurrent = () => true) {
      settle(false);
      return new Promise(resolve => {
        pending = { resolve, isCurrent };
        state = details; publish();
      });
    },
    confirm: () => settle(true),
    cancel: () => settle(false),
  };
}
