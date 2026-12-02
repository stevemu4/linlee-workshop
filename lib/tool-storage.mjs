// One browser-local scratch area per signed-in account. Tool keys stay compatible inside it.
export function accountToolStorage(accountId) {
  const prefix = 'workshop-scratch:' + encodeURIComponent(accountId) + ':';
  const storageKey = key => prefix + key;
  const keys = () => Object.keys(localStorage).filter(key => key.startsWith(prefix));
  return {
    storageKey,
    get length() { return keys().length; },
    key(index) { return keys()[index]?.slice(prefix.length) ?? null; },
    getItem(key) { return localStorage.getItem(storageKey(key)); },
    setItem(key, value) { localStorage.setItem(storageKey(key), value); },
    removeItem(key) { localStorage.removeItem(storageKey(key)); }
  };
}
