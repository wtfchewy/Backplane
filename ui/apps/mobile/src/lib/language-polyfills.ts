// What the hub's shared code uses and the phone's engine does not have: Hermes lacks the
// copying array methods, React Native lacks `AbortSignal.timeout`.

function add(on: object, name: string, value: unknown): void {
  if (name in on) return;
  Object.defineProperty(on, name, { value, configurable: true, writable: true });
}

add(
  Array.prototype,
  "toSorted",
  function (this: unknown[], compare?: (a: unknown, b: unknown) => number) {
    return Array.from(this).sort(compare);
  },
);

add(Array.prototype, "toReversed", function (this: unknown[]) {
  return Array.from(this).reverse();
});

add(AbortSignal, "timeout", (ms: number) => {
  const controller = new AbortController();
  setTimeout(() => controller.abort(), ms);
  return controller.signal;
});
