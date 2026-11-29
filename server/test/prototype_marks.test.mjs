import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";

const html = readFileSync(new URL("../../prototype/index.html", import.meta.url), "utf8");
const renderer = html.match(/^function renderMarkChips\([\s\S]*?^}/m)?.[0];

const node = (name, namespace) => ({
  name,
  namespace,
  children: [],
  dataset: {},
  attributes: {},
  appendChild(child) { this.children.push(child); },
  setAttribute(key, value) { this.attributes[key] = value; },
  set innerHTML(_) { assert.fail("Mark chips must use DOM nodes"); },
});

test("prototype mark chips keep drawing labels and IDs as text and data", () => {
  const label = 'Valve "front" & left';
  const marked = `f13:${label}`;
  const suggested = "svc";
  const state = { sent: false, marked: { [marked]: true } };
  const container = { replaceChildren(fragment) { this.chips = fragment.children; } };
  const document = {
    createDocumentFragment: () => node("fragment"),
    createElement: (name) => node(name),
    createElementNS: (namespace, name) => node(name, namespace),
  };
  assert.ok(renderer);
  const context = {
    document, state, marked, suggested,
    $(selector) {
      assert.equal(selector, "#markChips");
      return container;
    },
    nm: (id) => id === marked ? label : "Vena cava",
  };
  const render = `${renderer}\nrenderMarkChips([marked], [marked, suggested]);`;
  runInNewContext(render, context);
  const [removeChip, addChip] = container.chips;
  assert.equal(container.chips.length, 2);
  assert.equal(removeChip.name, "button");
  assert.equal(removeChip.type, "button");
  assert.equal(removeChip.className, "chip red");
  assert.deepEqual(removeChip.dataset, { unmark: marked });
  assert.equal(removeChip.textContent, label);
  assert.equal(removeChip.children[0].namespace, "http://www.w3.org/2000/svg");
  assert.equal(removeChip.children[0].children[0].name, "path");
  assert.deepEqual(addChip.dataset, { mark: suggested });
  assert.equal(addChip.textContent, "Mark vena cava");

  state.sent = true;
  runInNewContext(render, context);
  assert.equal(container.chips.length, 1);
  assert.deepEqual(container.chips[0].dataset, { unmark: marked });
  assert.deepEqual(container.chips[0].children, []);
});
