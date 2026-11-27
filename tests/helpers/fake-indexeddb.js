export function fakeIndexedDB() {
  const database = {
    values: new Map(), failPuts: false,
    open() {
      const request = { result: {
        close() {},
        transaction() {
          const transaction = {};
          function run(action) {
            const operation = {};
            queueMicrotask(() => {
              try { operation.result = action(); transaction.oncomplete?.(); }
              catch (error) { operation.error = transaction.error = error; transaction.onerror?.(); }
            });
            return operation;
          }
          transaction.objectStore = () => ({
            get: (key) => run(() => structuredClone(database.values.get(key))),
            put: (value, key) => run(() => {
              if (database.failPuts) throw new Error("Storage write failed");
              database.values.set(key, structuredClone(value)); return key;
            }),
            delete: (key) => run(() => database.values.delete(key)),
          });
          return transaction;
        },
      } };
      queueMicrotask(() => request.onsuccess?.());
      return request;
    },
  };
  return database;
}
