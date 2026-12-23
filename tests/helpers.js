// Minimale Browser-Stubs, damit Module ohne Browser importiert werden können
const mem = {};
globalThis.localStorage ??= { getItem: k => mem[k] ?? null, setItem: (k, v) => { mem[k] = String(v); }, removeItem: k => { delete mem[k]; } };
globalThis.addEventListener ??= () => {};
globalThis.document ??= { addEventListener() {}, hidden: false, visibilityState: 'visible' };
