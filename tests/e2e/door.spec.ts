import { addGuest, BASIC, cameraFilm, expect, makeEvent, organiser, staffLink, test, unique, watch } from "./helpers";

test("the camera reads tickets, and stops a second use and a stranger's code", async ({ page, playwright }) => {
  const call = await organiser(page);
  const slug = await makeEvent(call);
  const ada = await addGuest(call, slug, "Ada Obi");
  const film = `.e2e/${slug}.y4m`;
  cameraFilm(film, [`http://localhost:3100/t/${ada.code}`, "http://localhost:3100/t/AAAAAAAAAAAAAAAAAAAAAA"]);
  const browser = await playwright.chromium.launch({
    ...test.info().project.use.launchOptions,
    args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", `--use-file-for-fake-video-capture=${film}`],
  });
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, permissions: ["camera"] });
  const errors: string[] = [];
  watch(context, errors);
  const phone = await context.newPage();
  await phone.goto(await staffLink(call, slug, "SCANNER"));
  const result = phone.locator("[data-outcome]");
  await expect(result).toHaveAttribute("data-outcome", "ADMITTED", { timeout: 20_000 });
  await expect(result).toContainText("Ada Obi");
  await expect(result).toHaveAttribute("data-outcome", "UNKNOWN", { timeout: 10_000 });
  // The film loops, so Ada's ticket comes round again.
  await expect(result).toHaveAttribute("data-outcome", "ALREADY_IN", { timeout: 15_000 });
  await expect(phone.getByText("1 inside")).toBeVisible();
  expect(errors).toEqual([]);
  await browser.close();
});

test.describe("without a connection", () => {
  test.use({ allowErrors: { like: [/ERR_INTERNET_DISCONNECTED/, /NotFoundError|Requested device not found/] } });
  test("scans are kept, survive a reload, sync later and report a clash", async ({ page, browser }) => {
    const call = await organiser(page);
    const slug = await makeEvent(call);
    const ada = await addGuest(call, slug, "Ada Obi");
    await addGuest(call, slug, "Ben Hale");
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const phone = await context.newPage();
    await phone.goto(await staffLink(call, slug, "LEAD", "Side door"));
    await expect(phone.getByText(/Ready to work offline/)).toBeVisible();
    await context.setOffline(true);

    const letIn = async (name: string) => {
      await phone.getByRole("button", { name: "Find" }).click();
      await phone.getByLabel("Guest name").fill(name);
      await phone.getByRole("button", { name: new RegExp(name) }).click();
      await phone.getByRole("dialog").getByRole("button", { name: "Let in" }).click();
      await expect(phone.locator("[data-outcome]")).toHaveAttribute("data-outcome", "ADMITTED");
      await phone.getByRole("button", { name: "Next" }).click();
    };
    await letIn("Ada Obi");
    await letIn("Ben Hale");
    await expect(phone.getByText(/Offline\. .* 2 to send/)).toBeVisible();

    // The phone is restarted in a dead spot: the page and both scans are still there.
    await phone.reload();
    await expect(phone.getByText(/2 to send/)).toBeVisible();
    await phone.getByRole("button", { name: "Find" }).click();
    await expect(phone.getByRole("button", { name: /Ada Obi/ })).toContainText("In since");

    // Meanwhile Ada's ticket is used at another door.
    await call("POST", `/door/${slug}/scan`, { code: ada.code });
    await context.setOffline(false);
    await expect(phone.getByText("1 offline scan needs a look")).toBeVisible({ timeout: 15_000 });
    await expect(phone.getByText(/The same ticket was used at/)).toBeVisible();
    await expect(phone.getByText(/to send/)).toHaveCount(0);
    const live = await call<{ arrived: number; recent: { name: string; by: string }[] }>("GET", `/events/${slug}/live`);
    expect(live.arrived).toBe(2);
    expect(live.recent.find((r) => r.name === "Ben Hale")?.by).toBe("Side door");
    await phone.getByRole("button", { name: "Done with Ada Obi" }).click();
    await expect(phone.getByText(/needs a look/)).toHaveCount(0);
    await context.close();
  });
});

test.describe("at the door", () => {
  test.use({ allowErrors: { like: [/NotFoundError|Requested device not found/, /status of 404/] } });
  test("a lead adds a walk-in, undoes a mistake and checks someone out", async ({ page }) => {
    const call = await organiser(page);
    const slug = await makeEvent(call, { settings: { consentText: "We'll email you once." } });
    await addGuest(call, slug, "Ada Obi");
    await page.goto(`/door/${slug}`);
    await page.getByRole("button", { name: "Walk-in" }).click();
    await page.getByLabel("Full name").fill("Wanda Walker");
    await page.getByLabel("Email").fill("wanda@example.com");
    await page.getByLabel("They've read this and agree").check();
    await page.getByRole("button", { name: "Add and let in" }).click();
    await expect(page.locator("[data-outcome]")).toContainText("Wanda Walker");
    await page.getByRole("button", { name: "Undo" }).click();
    await expect(page.getByText("0 inside")).toBeVisible();
    await page.getByRole("button", { name: "Find" }).click();
    await page.getByRole("button", { name: /Ada Obi/ }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Let in" }).click();
    await expect(page.getByText("1 inside")).toBeVisible();
    await page.getByRole("button", { name: "Next" }).click();
    await page.getByRole("button", { name: /Ada Obi/ }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Check out" }).click();
    await expect(page.getByRole("button", { name: /Ada Obi/ })).toContainText("Left");
  });

  test("a kiosk checks guests in without ever showing the list", async ({ page, browser }) => {
    const call = await organiser(page);
    const slug = await makeEvent(call);
    await call("POST", `/events/${slug}/guests`, { fullName: "Zoë Hart", email: "zoe@example.com" });
    const context = await browser.newContext({ viewport: { width: 820, height: 1180 } });
    const tablet = await context.newPage();
    await tablet.goto(await staffLink(call, slug, "KIOSK"));
    await tablet.getByRole("button", { name: "I registered but have no ticket" }).click();
    await tablet.getByLabel("Email you registered with").fill("zoe@example.com");
    await tablet.getByLabel("Full name").fill("Someone Else");
    await tablet.getByRole("button", { name: "Check in" }).click();
    await expect(tablet.getByText(/couldn't find that name and email together/)).toBeVisible();
    await tablet.getByLabel("Full name").fill("zoe hart");
    await tablet.getByRole("button", { name: "Check in" }).click();
    await expect(tablet.getByText("You're in")).toBeVisible();
    // It goes back by itself for the next person.
    await expect(tablet.getByRole("button", { name: "I have a ticket" })).toBeVisible({ timeout: 10_000 });
    const list = await tablet.request.get(`/api/door/${slug}`);
    expect(list.status()).toBe(403);
    await context.close();
  });
});

test("before the database update, the site still runs events", async ({ page, browser }) => {
  const call = await organiser(page, BASIC);
  const slug = await makeEvent(call, { capacity: 5 });
  await page.goto(`${BASIC}/dashboard/events/${slug}`);
  await expect(page.getByText("Database update needed.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Staff" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Scan tickets" })).toHaveCount(0);

  const context = await browser.newContext();
  const guest = await context.newPage();
  await guest.goto(`${BASIC}/checkin/${slug}`);
  await guest.getByLabel("Full name").fill("Ada Obi");
  await guest.getByLabel("Email").fill(`${unique("a")}@example.com`);
  await guest.getByRole("button", { name: "Check in" }).click();
  await expect(guest.getByText("You're in")).toBeVisible();
  await expect(page.getByLabel("Attendance")).toContainText("1inside now", { timeout: 10_000 });

  await page.getByRole("link", { name: "Settings" }).click();
  await page.getByLabel("Capacity").fill("9");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Saved")).toBeVisible();
  await context.close();
});
