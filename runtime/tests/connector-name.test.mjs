// The link page's "Add to Claude" button: claude.ai cannot rename a custom connector later, so the name is set here.
import test from "node:test";
import assert from "node:assert/strict";
import { CONNECTOR_NAME, claudeAddLink } from "../src/hub.js";

test("Add to Claude link names the connector Suzi Connect and carries the hub address", () => {
  const link = "https://hub.example.test/pc-bridge/mcp/" + "k".repeat(43);
  const add = new URL(claudeAddLink(link));
  assert.equal(CONNECTOR_NAME, "Suzi Connect");
  assert.equal(add.origin + add.pathname, "https://claude.ai/customize/connectors");
  assert.equal(add.searchParams.get("modal"), "add-custom-connector");
  assert.equal(add.searchParams.get("connectorName"), "Suzi Connect");
  const url = new URL(add.searchParams.get("connectorUrl"));
  assert.equal(url.origin + url.pathname, "https://hub.example.test/pc-bridge/mcp/" + "k".repeat(43), "same hub path, so the same key works");
  assert.equal(url.searchParams.get("app"), "suzi-connect", "differs from a bare-address connector so both can exist while switching");
});

test("an address that already has a query keeps it", () => {
  const url = new URL(new URL(claudeAddLink("https://h.example.test/mcp/abc?x=1")).searchParams.get("connectorUrl"));
  assert.equal(url.searchParams.get("x"), "1");
  assert.equal(url.searchParams.get("app"), "suzi-connect");
});
