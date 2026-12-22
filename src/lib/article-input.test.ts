import assert from "node:assert/strict";
import { test } from "node:test";
import { parseArticleInput } from "./article-input";
import { articleLabel } from "./jaunumi";

for (const [title, excerpt] of [
  ["Ziņas", ""],
  ["", "Ievads"],
  ["", ""],
  ["Ziņas", "Ievads"],
]) {
  test(`article accepts title=${JSON.stringify(title)}, excerpt=${JSON.stringify(excerpt)}`, () => {
    const data = new FormData();
    for (const [key, value] of Object.entries({
      title,
      excerpt,
      body: "Teksts",
      date: "2026-12-23",
      category: "Klubs",
    })) {
      data.set(key, key === "category" ? value : " " + value + " ");
    }
    const result = parseArticleInput(data);
    if ("error" in result) assert.fail(result.error);
    assert.equal(result.title, title);
    assert.equal(result.excerpt, excerpt);
    assert.equal(result.baseSlug, title ? "zinas" : "jaunums-2026-12-23");
    assert.ok(articleLabel(result));
    data.delete("body");
    assert.ok("error" in parseArticleInput(data));
  });
}
