import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";

const ISSUER = "http://127.0.0.1:4010";
const API = "http://localhost:8080/api/v1";
const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
const SHOTS = "e2e/screens";
mkdirSync(SHOTS, { recursive: true });

const EMAIL = { coord: "cava.coordinator@example.com", admin: "cava.admin@example.com", a: "cava.driver.a@example.com", b: "cava.driver.b@example.com", c: "cava.driver.c@example.com" };

async function token(email: string) {
  const r = await fetch(`${ISSUER}/token?email=${encodeURIComponent(email)}`);
  return r.text();
}
async function api<T = any>(tok: string, method: string, path: string, body?: unknown): Promise<{ status: number; body: T }> {
  const r = await fetch(`${API}${path}`, { method, headers: { Authorization: `Bearer ${tok}`, ...(body ? { "Content-Type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, body: (await r.json()) as T };
}
async function session(browser: Browser, email: string, viewport: { width: number; height: number }, opts: { reducedMotion?: "reduce" } = {}): Promise<{ ctx: BrowserContext; page: Page; tok: string }> {
  const tok = await token(email);
  const ctx = await browser.newContext({ viewport, reducedMotion: opts.reducedMotion ?? "no-preference", deviceScaleFactor: 1 });
  await ctx.addInitScript((t) => window.localStorage.setItem("cava.test.token", t), tok);
  return { ctx, page: await ctx.newPage(), tok };
}

/** Put orders on exactly the sample plan with capacity-safe moves (docs/28 section 2.5). */
async function arrangeSamplePlan(tok: string, planId: string) {
  const orders = (await api(tok, "GET", `/orders?serviceDate=${today}&limit=100`)).body.data as { id: string; orderCode: string }[];
  const id = Object.fromEntries(orders.map((o) => [o.orderCode, o.id]));
  let plan = (await api(tok, "GET", `/plans/${planId}`)).body.data;
  const vid = Object.fromEntries(plan.vehicles.map((v: any) => [v.name, v.vehicleId]));
  const move = async (code: string, to: string | null) => {
    const r = await api(tok, "PATCH", `/plans/${planId}/moves`, { orderId: id[code], toVehicleId: to, version: plan.version });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    plan = r.body.data;
  };
  for (const code of Object.keys(id)) await move(code, null);
  for (const [v, codes] of Object.entries({ "Van A": ["O2", "O5", "O4"], "Van B": ["O3", "O1"], "Auto C": ["O6"] })) for (const c of codes) await move(c, vid[v]);
}

const noHorizontalScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1);

test.describe.serial("CAVA demo scenario in a real browser", () => {
  let browser: Browser;
  let coord: Awaited<ReturnType<typeof session>>;
  test.beforeAll(async ({ browser: b }) => { browser = b; coord = await session(b, EMAIL.coord, { width: 1440, height: 900 }); });
  test.afterAll(async () => { await coord.ctx.close(); });

  test("landing hero shows the map and the capacity demo; Sign in leads to the login page", async () => {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Plan the load." })).toBeVisible();
    await expect(page.getByText("Simulated road grid — not live streets or traffic").first()).toBeVisible();
    await expect(page.getByText(/Dijkstra: \d+ of 81 nodes settled|Path: 3 stops/)).toBeVisible({ timeout: 8000 });
    await page.waitForTimeout(2500);
    await page.screenshot({ path: `${SHOTS}/01-hero-1440.png` });
    await page.getByRole("button", { name: "Move O1 (180 kg) onto Auto C" }).scrollIntoViewIfNeeded();
    await page.getByRole("button", { name: "Move O1 (180 kg) onto Auto C" }).click();
    await expect(page.getByText("Auto C would carry 240 kg. Its limit is 200 kg. Remove 40 kg. The plan is unchanged.")).toBeVisible();
    await page.screenshot({ path: `${SHOTS}/01b-landing-demo-1440.png`, fullPage: true });
    await page.goto("/");
    await page.getByRole("navigation", { name: "Site" }).getByRole("link", { name: "Sign in" }).click();
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole("button", { name: "Continue with Google" })).toBeVisible();
    await page.waitForTimeout(1800);
    await page.screenshot({ path: `${SHOTS}/01c-login-1440.png` });
    await ctx.close();
  });

  test("dashboard: day at a glance, next action, navigation badges and the command palette", async () => {
    const { page } = coord;
    await page.goto("/dashboard");
    await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
    const glance = page.getByLabel("Day at a glance");
    await expect(glance).toContainText(/Pending\s*6/);
    await expect(glance).toContainText("820 kg");
    await expect(page.getByRole("button", { name: "Suggest plan" }).last()).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Breadcrumb" })).toContainText("Operate");
    await expect(page.getByRole("link", { name: /Orders/ }).first()).toBeVisible();
    await expect(page.locator('[aria-label="6 pending"]:visible')).toHaveCount(1);
    await expect(page.getByText("Live", { exact: true })).toBeVisible({ timeout: 15000 });
    await page.waitForTimeout(1200);
    await page.screenshot({ path: `${SHOTS}/02-dashboard-1440.png`, fullPage: true });
    await page.keyboard.press("Control+k");
    await page.getByRole("combobox", { name: "Search pages and actions" }).fill("break");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/breakdown/);
    await page.goto("/dashboard");
  });
  let planId = "";
  test("suggest plan from the next-action bar opens a capacity-safe draft", async () => {
    const { page } = coord;
    await page.getByRole("button", { name: "Suggest plan" }).last().click();
    await expect(page).toHaveURL(/allocation/);
    await expect(page.getByRole("heading", { name: "Draft summary" })).toBeVisible();
    await expect(page.getByText("Greedy baseline")).toBeVisible();
    await expect(page.getByText(/Graph distances · demo-grid-v1|Road distances · OpenStreetMap/)).toBeVisible();
    const cur = await api(coord.tok, "GET", `/plans/current?serviceDate=${today}`);
    planId = cur.body.data.openDraft.planId;
    expect(cur.body.data.openDraft.servedCount).toBe(6);
  });

  test("overload is refused in the UI with exact kilograms and the draft stays unchanged", async () => {
    const { page, tok } = coord;
    await arrangeSamplePlan(tok, planId);
    await page.reload();
    await expect(page.getByText("490 / 500 kg · 10 kg free")).toBeVisible();
    await expect(page.getByText("270 / 300 kg · 30 kg free")).toBeVisible();
    await expect(page.getByText("60 / 200 kg · 140 kg free")).toBeVisible();
    await page.screenshot({ path: `${SHOTS}/03-allocation-1440.png`, fullPage: true });

    await page.getByRole("button", { name: "Move order O1" }).click();
    await page.getByLabel("Move to").selectOption({ label: "Auto C (140 kg free)" });
    await expect(page.getByText("Auto C after move")).toBeVisible();
    await expect(page.getByText("Auto C would carry 240 kg. Its limit is 200 kg. Remove 40 kg.")).toBeVisible();
    await page.getByRole("dialog").getByRole("button", { name: "Move order" }).click();
    const alert = page.getByRole("alert").filter({ hasText: "Auto C would carry 240 kg" });
    await expect(alert).toBeVisible();
    await expect(page.getByText("The draft was not changed.")).toBeVisible();
    await expect(page.getByText("60 / 200 kg · 140 kg free").first()).toBeVisible();
    await page.screenshot({ path: `${SHOTS}/04-overload-refused-1440.png`, fullPage: true });
  });

  test("confirm plan; a driver sees only their own stops on a 360 px phone and marks O2 delivered", async () => {
    const { page } = coord;
    await page.getByRole("button", { name: "Confirm plan" }).first().click();
    await expect(page.getByText("Drivers will see this plan immediately.")).toBeVisible();
    await page.getByRole("dialog").getByRole("button", { name: "Confirm plan" }).click();
    await expect(page.getByText("Plan confirmed").first()).toBeVisible();

    const a = await session(browser, EMAIL.a, { width: 360, height: 740 });
    await a.page.goto("/drive");
    await expect(a.page.getByRole("heading", { name: "Your stops" })).toBeVisible();
    for (const code of ["O2", "O5", "O4"]) await expect(a.page.getByText(code, { exact: true }).first()).toBeVisible();
    for (const code of ["O1", "O3", "O6"]) await expect(a.page.getByText(code, { exact: true })).toHaveCount(0);
    await expect(a.page.getByText("Van B")).toHaveCount(0);
    expect(await noHorizontalScroll(a.page)).toBe(true);
    const btn = a.page.getByRole("button", { name: "Mark delivered" });
    await expect(btn).toHaveCount(1);
    expect((await btn.boundingBox())!.height).toBeGreaterThanOrEqual(48);
    await a.page.waitForTimeout(900);
    await a.page.screenshot({ path: `${SHOTS}/05-driver-360.png`, fullPage: true });

    await coord.page.goto("/dashboard");
    await btn.click();
    await expect(a.page.getByText("Order marked delivered").first()).toBeVisible();
    // live update reaches the coordinator without a reload
    await expect(coord.page.getByLabel("Day at a glance")).toContainText(/Delivered\s*1/, { timeout: 8000 });
    await a.page.screenshot({ path: `${SHOTS}/06-driver-delivered-360.png`, fullPage: true });
    await a.ctx.close();
  });

  test("driver B reports a breakdown; the coordinator sees the alert live and re-plans honestly", async () => {
    const b = await session(browser, EMAIL.b, { width: 360, height: 740 });
    await b.page.goto("/drive");
    await expect(b.page.getByRole("heading", { name: "Your stops" })).toBeVisible();
    await b.page.getByRole("button", { name: "Report breakdown" }).last().click();
    await b.page.getByLabel("Note (optional)").fill("clutch failed");
    await b.page.getByRole("dialog").getByRole("button", { name: "Report breakdown" }).click();
    await expect(b.page.getByText("Breakdown reported").first()).toBeVisible();
    await b.ctx.close();

    const { page } = coord;
    await expect(page.getByText(/Van B broke down/)).toBeVisible({ timeout: 8000 });
    await page.screenshot({ path: `${SHOTS}/07-dashboard-breakdown-1440.png`, fullPage: true });
    await page.getByRole("button", { name: "Re-plan" }).last().click();
    await expect(page).toHaveURL(/allocation/);
    await expect(page.getByRole("heading", { name: "Draft summary" })).toBeVisible();
    await expect(page.getByText("150 / 200 kg · 50 kg free")).toBeVisible();
    await expect(page.getByText("490 / 500 kg · 10 kg free")).toBeVisible();
    const un = page.getByRole("region", { name: "Unassigned orders" });
    await expect(un.getByText("O1", { exact: true })).toBeVisible();
    await expect(un.getByText("No available vehicle has that much room left", { exact: false })).toBeVisible();
    await page.screenshot({ path: `${SHOTS}/08-replan-1440.png`, fullPage: true });
    await page.getByRole("button", { name: "Confirm plan" }).first().click();
    await page.getByRole("dialog").getByRole("button", { name: "Confirm plan" }).click();
    await expect(page.getByText("Plan confirmed").first()).toBeVisible();
  });

  test("routes: animation plays to the final path, leg table available, and Mark repaired works", async () => {
    const { page } = coord;
    await page.goto("/routes");
    await expect(page.getByText(/Simulated road grid — not live streets or traffic|OpenStreetMap roads — estimated/)).toBeVisible();
    await page.getByRole("button", { name: "Play route search" }).click();
    await expect(page.getByText(/Search: \d+ node visits of \d+ road nodes/)).toBeVisible({ timeout: 8000 });
    await page.waitForTimeout(1200);
    await page.screenshot({ path: `${SHOTS}/09-route-searching-1440.png`, fullPage: true });
    await page.getByRole("button", { name: "Skip" }).click();
    await expect(page.getByText(/Path: \d+ stops? · /)).toBeVisible();
    await expect(page.getByRole("table", { name: /Route legs/ })).toBeVisible();
    await page.screenshot({ path: `${SHOTS}/10-route-done-1440.png`, fullPage: true });

    await page.goto("/breakdown");
    await page.getByRole("button", { name: "Mark repaired" }).click();
    await expect(page.getByText("Vehicle marked repaired").first()).toBeVisible();
  });

  test("responsive checks at 1280, 768 and 360 px, and reduced motion shows the static final route", async () => {
    for (const [w, h] of [[1280, 800], [768, 1024]] as const) {
      const s = await session(browser, EMAIL.coord, { width: w, height: h });
      for (const p of ["/dashboard", "/allocation", "/orders", "/fleet"]) {
        await s.page.goto(p);
        await s.page.waitForLoadState("networkidle");
        expect(await noHorizontalScroll(s.page), `${p} @${w}`).toBe(true);
      }
      await s.page.goto("/dashboard");
      await s.page.waitForTimeout(900);
      await s.page.screenshot({ path: `${SHOTS}/11-dashboard-${w}.png`, fullPage: true });
      await s.ctx.close();
    }
    const rm = await session(browser, EMAIL.coord, { width: 1280, height: 800 }, { reducedMotion: "reduce" });
    await rm.page.goto("/routes");
    await rm.page.getByRole("button", { name: "Show route" }).click();
    await expect(rm.page.getByText(/Path: \d+ stops? · /)).toBeVisible();
    await expect(rm.page.getByText(/Reduced motion is on/)).toBeVisible();
    await rm.ctx.close();
  });
});
