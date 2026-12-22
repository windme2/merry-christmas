import assert from "node:assert/strict";
import test from "node:test";
import { availableGivers } from "../lib/draw/exchange.ts";

const roster = (size) => Array.from({ length: size }, (_, i) => ({
  id: String(i + 1), code: "P" + (i + 1), name: "Guest", dept: "",
}));
const match = (drawerId, giverId) => ({ drawerId, giverId, at: "" });

test("1 draws 4, then 4 can only get 2 or 3", () => {
  const state = { participants: roster(4), matches: [match("1", "4")] };
  assert.deepEqual(availableGivers(state, "4").map((p) => p.id), ["2", "3"]);
  assert.deepEqual(availableGivers(state, "1"), []);
  assert.deepEqual(availableGivers(state, "missing"), []);
});

test("small groups and duplicate employee codes cannot start", () => {
  for (const size of [0, 1, 2]) {
    assert.deepEqual(availableGivers({ participants: roster(size), matches: [] }, "1"), []);
  }
  const participants = roster(3);
  participants[1].code = " p1 ";
  assert.deepEqual(availableGivers({ participants, matches: [] }, "1"), []);
});

test("all orders and outcomes finish with distinct gifts and no reciprocal pair", () => {
  for (const n of [3, 4, 5]) {
    const participants = roster(n);
    function visit(matches) {
      const used = new Set(matches.map((m) => m.giverId));
      assert.equal(used.size, matches.length);
      if (matches.length === n) return;
      for (const { id } of participants) {
        if (matches.some((m) => m.drawerId === id)) continue;
        const choices = availableGivers({ participants, matches }, id);
        assert.equal(choices.length, Math.max(1, n - matches.length - 1));
        for (const giver of choices) {
          assert.notEqual(giver.id, id);
          assert(!used.has(giver.id));
          assert(!matches.some((m) => m.drawerId === giver.id && m.giverId === id));
          visit([...matches, match(id, giver.id)]);
        }
      }
    }
    visit([]);
  }
});
