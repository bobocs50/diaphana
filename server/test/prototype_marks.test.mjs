import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";

const html = readFileSync(new URL("../../prototype/index.html", import.meta.url), "utf8");
const renderer = html.match(/^function renderMarkChips\([\s\S]*?^}/m)?.[0];
const sanitizer = html.match(/^function cleanSvg\([\s\S]*?^}/m)?.[0];
const patient = readFileSync(new URL("../../web/src/patient/patient.js", import.meta.url), "utf8");
const patientSanitizer = patient.match(/^function cleanSvg\([\s\S]*?^}/m)?.[0];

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

for (const [surface, cleanSource] of [["prototype", sanitizer], ["patient", patientSanitizer]]) {
  test(`${surface} SVG import retains drawing markup and checks both root and descendants`, () => {
    const svgNS = "http://www.w3.org/2000/svg";
    const xlinkNS = "http://www.w3.org/1999/xlink";
    const make = (localName, properties = {}, children = [], namespaceURI = svgNS) => {
      const element = {
        localName, namespaceURI, children,
        attributes: Object.entries(properties).map(([name, value]) => ({
          name, value, localName: name.split(":").at(-1),
          namespaceURI: name.startsWith("xlink:") ? xlinkNS : null,
        })),
        removeAttribute(name) { this.attributes = this.attributes.filter((attr) => attr.name !== name); },
        removeAttributeNode(attr) { this.removeAttribute(attr.name); },
        remove() { this.parent.children = this.parent.children.filter((child) => child !== this); },
      };
      for (const child of children) child.parent = element;
      return element;
    };
    const attributes = (node) => Object.fromEntries(node.attributes.map(({ name, value }) => [name, value]));
    const gradient = make("linearGradient", { id: "shade" }, [make("stop", { offset: "0", "stop-color": "#fff" })]);
    const geometry = make("path", { id: "outline", d: "M0 0L1 1", fill: "url(#shade)", stroke: "url(https://example.invalid/paint)", onload: "sample" });
    const part = make("g", { "data-part": "sample", "aria-label": "Sample" }, [geometry, make("animate")]);
    const local = make("use", { "xlink:href": "#outline" });
    const outside = make("use", { href: "https://example.invalid/drawing.svg" });
    const scriptUrl = make("use", { href: "javascript:0", "xlink:href": "JaVaScRiPt:0" });
    const svg = make("svg", { viewBox: "0 0 10 10", width: "10", height: "10", onload: "sample", style: "color: red" }, [
      make("defs", {}, [gradient]), part, local, outside, scriptUrl, make("style"), make("foreignObject"),
      make("g", {}, [], "http://www.w3.org/1999/xhtml"),
    ]);
    const clean = (documentElement, doctype = null) => {
      assert.ok(cleanSource);
      const descendants = (node) => node.children.flatMap((child) => [child, ...descendants(child)]);
      documentElement.querySelectorAll = () => descendants(documentElement);
      return runInNewContext(`${cleanSource}\ncleanSvg("sample drawing");`, {
        DOMParser: class {
          parseFromString(_, type) {
            assert.equal(type, "image/svg+xml");
            return { documentElement, doctype };
          }
        },
        $$(selector, context) {
          assert.equal(selector, "*");
          return descendants(context);
        },
        document: { importNode: (element) => element },
      });
    };

    assert.equal(clean(svg), svg);
    assert.deepEqual(attributes(svg), surface === "prototype" ? { viewBox: "0 0 10 10" } : { viewBox: "0 0 10 10", width: "10", height: "10" });
    assert.deepEqual(svg.children.map(({ localName }) => localName), ["defs", "g", "use", "use", "use"]);
    assert.deepEqual(attributes(part), { "data-part": "sample", "aria-label": "Sample" });
    assert.deepEqual(part.children, [geometry]);
    assert.deepEqual(attributes(geometry), { id: "outline", d: "M0 0L1 1", fill: "url(#shade)" });
    assert.deepEqual(attributes(gradient.children[0]), { offset: "0", "stop-color": "#fff" });
    assert.deepEqual(attributes(local), { "xlink:href": "#outline" });
    assert.deepEqual(attributes(outside), {});
    assert.deepEqual(attributes(scriptUrl), {});
    assert.equal(clean(make("svg", {}, [], null)), null);
    assert.equal(clean(make("svg"), { name: "svg" }), null);
  });
}
