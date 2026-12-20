// Module hooks for the test run (installed by fake-host.js). They do two things, and touch
// no file under herdr/:
//  1. "herdr", "gpui-kit" and "gpui-base", which the real app provides, resolve to the fakes here.
//  2. Every file a mod imports by a relative path gets the same `?gen=N` as the file that
//     imported it, so each load of a mod gets its own copy of its module-level state.
const here = new URL("./", import.meta.url);
const VIRTUAL = { herdr: "fake-herdr.js", "gpui-kit": "fake-gpui-kit.js", "gpui-base": "fake-gpui-base.js" };

export function resolve(specifier, context, nextResolve) {
  if (Object.hasOwn(VIRTUAL, specifier)) return { url: new URL(VIRTUAL[specifier], here).href, shortCircuit: true };
  const gen = /[?&]gen=(\d+)/.exec(context.parentURL ?? "")?.[1];
  const tag = (resolved) => (gen && resolved.url.startsWith("file:") && resolved.url.includes("/herdr/mods/") && !resolved.url.includes("?")
    ? { ...resolved, url: `${resolved.url}?gen=${gen}` }
    : resolved);
  const next = nextResolve(specifier, context);
  return typeof next?.then === "function" ? next.then(tag) : tag(next); // sync with registerHooks, async with register
}
