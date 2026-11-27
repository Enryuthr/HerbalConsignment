import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { transformSync } from "esbuild";
import React, { useState } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const source = readFileSync(new URL("../src/main.jsx", import.meta.url), "utf8");
const code = source.slice(source.indexOf("const TabPage ="), source.indexOf("function AppSidebar"));
const compiled = transformSync(`${code}\nTabPage;`, { loader: "jsx" }).code;
const PageVisibility = React.createContext(true);
const TabPage = runInNewContext(compiled, { React, useState, PageVisibility });
let expensiveRenders = 0;
function ExpensivePage() { expensiveRenders++; return React.createElement("p", null, "Report calculations"); }
const hidden = renderToStaticMarkup(React.createElement(TabPage, { active: false }, React.createElement(ExpensivePage)));
assert.equal(expensiveRenders, 0, "A never-visited page must not run hidden report calculations");
assert.doesNotMatch(hidden, /Report calculations/);
const visible = renderToStaticMarkup(React.createElement(TabPage, { active: true }, React.createElement(ExpensivePage)));
assert.equal(expensiveRenders, 1);
assert.match(visible, /Report calculations/);
assert.doesNotMatch(visible, /hidden=/);

let visited, samePage;
const modelReact = { memo: (component, compare) => { samePage = compare; return component; }, createElement: (tag, props, ...children) => ({ tag, props: props || {}, children }) };
const PageModel = runInNewContext(compiled, { React: modelReact, PageVisibility: { Provider: "visibility" }, useState(initial) { if (visited === undefined) visited = initial; return [visited, (value) => { visited = value; }]; } });
const child = { tag: "filter-state", props: { selected: "apotek-a" } };
assert.equal(PageModel({ active: false, children: child }).children[0], false);
const opened = PageModel({ active: true, children: child });
assert.equal(opened.children[0].children[0], child);
const retained = PageModel({ active: false, children: child });
assert.equal(retained.children[0].tag, opened.children[0].tag);
assert.equal(retained.children[0].children[0], child, "Visited page content stays mounted so filters and draft state survive navigation");
assert.equal(retained.children[0].props.hidden, true);
assert.equal(retained.props.value, false, "Inactive pages still tell their dialogs to close");
assert.equal(samePage({ active: false, canEdit: true }, { active: false, canEdit: true }), true, "Keep skipping ordinary hidden-page refreshes");
assert.equal(samePage({ active: false, canEdit: true }, { active: false, canEdit: false }), false, "Hidden forms must receive editing permission changes before the next visit");
console.log("Lazy first page rendering, retained visited state and dialog visibility passed");
