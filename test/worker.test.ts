// Le Worker est appelé en HTTP par un vrai client MCP, sans réseau.
import { describe, it, expect } from "vitest";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import worker from "../worker/index";

const URL_MCP = "https://tedori.reeska.dev/mcp";
// Ancienne adresse, encore configurée chez les assistants déjà branchés
const ANCIENNE_URL_MCP = "https://tedori.swinv.com/mcp";
const viaWorker = async (url: string | URL, init?: RequestInit) => worker.fetch(new Request(url, init));

describe("Worker", () => {
  it.each([URL_MCP, ANCIENNE_URL_MCP])("sert les outils MCP sur %s", async url => {
    const client = new Client({ name: "test", version: "1.0.0" });
    await client.connect(new StreamableHTTPClientTransport(new URL(url), { fetch: viaWorker }));
    const { tools } = await client.listTools();
    expect(tools.map(t => t.name).sort()).toEqual(["balayer", "hypotheses", "simuler", "tjm_equivalent"]);
    const r = await client.callTool({ name: "simuler", arguments: { chiffreAffairesAnnuel: 60000 } });
    expect(JSON.parse((r.content as { text: string }[])[0]!.text).meilleur.netAnnuel).toBeGreaterThan(0);
    await client.close();
  });

  it("refuse un corps trop gros", async () => {
    const r = await viaWorker(URL_MCP, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "ping", params: { x: "a".repeat(70_000) } }),
    });
    expect(r.status).toBe(413);
  });

  it("répond 404 ailleurs", async () => {
    expect((await viaWorker("https://tedori.reeska.dev/inconnu")).status).toBe(404);
  });
});
