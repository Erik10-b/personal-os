import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import ts from "typescript";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const exports = {};
new Function(
  "require",
  "exports",
  ts.transpileModule(fs.readFileSync(new URL("../components/ui/ConfirmSubmitButton.tsx", import.meta.url), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX },
  }).outputText
)(require, exports);

const { ConfirmSubmitButton } = exports;

test("cancel prevents a destructive form submit and preserves its click handler", () => {
  const previousWindow = globalThis.window;
  let called = 0;
  let prevented = false;
  let confirmationMessage = "";
  try {
    globalThis.window = { confirm: (message) => { confirmationMessage = message; return false; } };
    const button = ConfirmSubmitButton({ message: "Eintrag löschen?", onClick: () => called++, className: "btn" });
    assert.equal(button.props.type, "submit");
    assert.equal(button.props.className, "btn");
    button.props.onClick({ preventDefault: () => { prevented = true; } });
    assert.equal(confirmationMessage, "Eintrag löschen?");
    assert.equal(prevented, true);
    assert.equal(called, 0);

    globalThis.window.confirm = () => true;
    prevented = false;
    button.props.onClick({ preventDefault: () => { prevented = true; } });
    assert.equal(prevented, false);
    assert.equal(called, 1);
  } finally {
    if (previousWindow === undefined) delete globalThis.window;
    else globalThis.window = previousWindow;
  }
});
