import { once } from "node:events";
import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { expect, test } from "@playwright/test";

test("indexes a folder, finds source and callers, and deletes the snapshot", async ({
  page,
  request,
}) => {
  const root = resolve(import.meta.dirname, "../../..");
  const fixture = resolve(root, "test/fixtures/seatworks");
  const data = await mkdtemp(resolve(tmpdir(), "repomind-browser-"));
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

    await page
      .getByRole("button", { name: "Dependencies", exact: true })
      .click();
    await expect(page.getByText(/reachable symbols/)).toBeVisible();
    await expect(page.locator(".chain").first()).toBeVisible();
    await expect(page.locator(".map canvas").first()).toBeVisible();

    await page.getByRole("button", { name: "Index", exact: true }).click();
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
