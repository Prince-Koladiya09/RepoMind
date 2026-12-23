import { once } from "node:events";
import { spawn } from "node:child_process";
import { copyFile, cp, mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { expect, test } from "@playwright/test";

test("indexes a folder, finds source and callers, and deletes the snapshot", async ({
  page,
  request,
}) => {
  const root = resolve(import.meta.dirname, "../../..");
  const data = await mkdtemp(resolve(tmpdir(), "repomind-browser-"));
  const fixture = resolve(data, "seatworks");
  await cp(resolve(root, "test/fixtures/seatworks"), fixture, {
    recursive: true,
  });
  await copyFile(
    resolve(root, "test/fixtures/browser/broken.ts"),
    resolve(fixture, "broken.ts"),
  );
  const socket = createServer();
  socket.listen(0, "127.0.0.1");
  await once(socket, "listening");
  const address = socket.address();
  if (!address || typeof address === "string")
    throw new Error("No TCP port allocated");
  await new Promise<void>((resolveClose) => socket.close(() => resolveClose()));

  const url = `http://127.0.0.1:${address.port}`;
  const server = spawn(process.execPath, ["dist/server/server.js"], {
    cwd: root,
    env: {
      ...process.env,
      PORT: String(address.port),
      DATA_DIR: data,
      EMBED_MODEL: "",
      CHAT_MODEL: "",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let log = "";
  server.stdout.on("data", (chunk: Buffer) => {
    log += chunk.toString();
  });
  server.stderr.on("data", (chunk: Buffer) => {
    log += chunk.toString();
  });

  try {
    await expect
      .poll(
        async () => {
          try {
            return (
              await request.get(`${url}/state`, {
                headers: { "X-RepoMind": "1" },
                timeout: 500,
              })
            ).ok();
          } catch {
            return false;
          }
        },
        { timeout: 10_000 },
      )
      .toBe(true);

    const browserErrors: string[] = [];
    page.on("pageerror", (error) => browserErrors.push(error.message));
    await page.goto(url);
    await expect(
      page.getByRole("heading", { name: "Follow a change through your code." }),
    ).toBeVisible();

    page.once("dialog", (dialog) => dialog.accept(fixture));
    await page.getByRole("button", { name: "Import folder" }).click();
    await expect(
      page.getByRole("heading", { name: "Ask this snapshot" }),
    ).toBeVisible({ timeout: 15_000 });
    await page
      .getByRole("textbox", { name: "Search question" })
      .fill("bookingFee");
    await page.getByRole("button", { name: "Search", exact: true }).click();
    await page.getByRole("button", { name: /^\[1\] bookingFee/ }).click();
    await expect(page.locator("#filename")).toContainText("pricing.ts");
    await expect(page.locator(".cm-content")).toContainText(
      "function bookingFee",
    );
    await expect(page.locator(".cm-content .hl").first()).toBeVisible();
    await page.getByRole("button", { name: "Find references" }).click();
    await expect(
      page.getByRole("list", { name: "Source locations" }),
    ).toContainText("pricing.ts:6:");
    await page.getByRole("button", { name: "Go to definition" }).click();
    await expect(page.locator("#filename")).toContainText(/pricing\.ts.*2.2/);

    await page.getByRole("button", { name: "Chat", exact: true }).click();
    await expect(
      page.getByText("Chat is disabled.", { exact: false }),
    ).toBeVisible();

    await page
      .getByRole("button", { name: "Dependencies", exact: true })
      .click();
    await expect(page.getByText(/reachable symbols/)).toBeVisible();
    await expect(page.locator(".chain").first()).toBeVisible();
    await expect(page.locator(".map canvas").first()).toBeVisible();
    await expect(page.getByText("Stable ID", { exact: true })).toBeVisible();
    const evidence = page.getByRole("button", { name: /calls.*exact.*L4/ });
    await evidence
      .and(page.getByTitle("Open evidence in checkout.ts:4"))
      .click();
    await expect(page.locator("#filename")).toContainText(/checkout\.ts.*4–4/);
    await expect(page.locator(".cm-content .hl")).toHaveText(
      "return { seat: ticket.seat, amount: totalCost(ticket) };",
    );

    const caller = page
      .locator(".chain button:not(.active):not(.edge)")
      .first();
    const callerName = await caller.innerText();
    await caller.click();
    await expect(page.getByRole("heading", { name: callerName })).toBeVisible();
    await expect(page.getByText(/reachable symbols/)).toBeVisible();
    await expect(page.locator("header")).toBeVisible();

    await page.getByRole("button", { name: "Overview", exact: true }).click();
    await expect(
      page.getByRole("heading", { name: "Snapshot overview" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Open graph", exact: true }).click();
    await expect(page.locator(".graph-canvas canvas").first()).toBeVisible();
    for (const format of ["JSON", "SVG", "PNG"]) {
      const download = page.waitForEvent("download", { timeout: 5000 });
      await page
        .getByRole("button", { name: "Export visible graph as " + format })
        .click();
      const item = await download;
      expect(
        item
          .suggestedFilename()
          .toLowerCase()
          .endsWith("." + format.toLowerCase()),
      ).toBe(true);
      expect(await item.failure()).toBeNull();
    }
    await page.getByRole("button", { name: "Insights", exact: true }).click();
    await expect(
      page.getByRole("button", { name: "Export architecture Markdown" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Settings", exact: true }).click();
    const theme = page.getByRole("combobox", { name: "Theme" });
    await theme.selectOption("dark");
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(theme).toHaveValue("dark");
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(390);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.getByRole("button", { name: "Index", exact: true }).click();
    await expect(
      page.getByRole("heading", { name: "Index diagnostics" }),
    ).toBeVisible();
    await expect(
      page.getByRole("listitem").filter({ hasText: "broken.ts" }),
    ).toContainText(/skip|parse|syntax/i);
    page.once("dialog", (dialog) => dialog.accept());
    await page.getByRole("button", { name: "Delete snapshot" }).click();
    await expect(
      page.getByRole("heading", { name: "Follow a change through your code." }),
    ).toBeVisible();
    expect(browserErrors).toEqual([]);
  } catch (error) {
    throw new Error(`Browser smoke test failed. Server output:\n${log}`, {
      cause: error,
    });
  } finally {
    if (server.exitCode === null && server.signalCode === null) {
      const exited = once(server, "exit");
      server.kill();
      await exited;
    }
    await rm(data, { recursive: true, force: true });
  }
});
