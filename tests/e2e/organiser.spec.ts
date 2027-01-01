import { writeFileSync, mkdirSync } from "node:fs";
import { addGuest, expect, makeEvent, organiser, staffLink, test, today, unique } from "./helpers";

test("an organiser signs up, creates an event, and sees a guest register and arrive", async ({ page, browser }) => {
  await page.goto("/");
  await page.getByRole("main").getByRole("link", { name: "Create an event" }).click();
  await page.getByLabel("Your name").fill("Ngozi Ade");
  await page.getByLabel("Email").fill(`${unique("org")}@example.com`);
  await page.getByLabel("Password").fill("a-long-test-password");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: "Create your first event" })).toBeVisible();

  await page.getByRole("link", { name: "New event" }).first().click();
  const title = unique("Harvest Dinner");
  await page.getByLabel("Name", { exact: true }).fill(title);
  await page.getByRole("button", { name: "Add ticket type" }).click();
  await page.getByPlaceholder("Name, such as General").fill("General");
  await page.getByRole("button", { name: "Add question" }).click();
  await page.getByLabel("Question", { exact: true }).fill("Anything you can't eat?");
  await page.getByLabel("Consent wording").fill("We keep your details for a week.");
  await page.getByLabel("Message after check-in").fill("You're at table 4");
  await page.getByRole("button", { name: "Create event" }).click();
  await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
  await expect(page.getByText("Nobody has registered yet.")).toBeVisible();

  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, permissions: ["clipboard-read", "clipboard-write"] });
  const guest = await phone.newPage();
  await guest.goto(page.url().replace("/dashboard/events/", "/checkin/"));
  await guest.getByLabel("Full name").fill("Ada Obi");
  await guest.getByLabel("Email").fill("ada@example.com");
  await guest.getByRole("button", { name: "Register", exact: true }).click();
  await expect(guest.getByText("Choose a ticket type", { exact: true })).toBeVisible();
  await guest.getByLabel("Ticket type").selectOption("General");
  await guest.getByLabel("Anything you can't eat?").fill("Peanuts");
  await guest.getByLabel("I agree").check();
  await guest.getByRole("button", { name: "Register", exact: true }).click();
  await expect(guest.getByText("You're registered.")).toBeVisible();
  await expect(guest.getByRole("img", { name: "Your ticket code" })).toBeVisible();
  await guest.getByRole("button", { name: "I’m here, check me in" }).click();
  await expect(guest.getByText("You're at table 4")).toBeVisible();

  // The ticket survives a return visit, and the dashboard notices by itself.
  await guest.reload();
  await guest.getByRole("link", { name: "Open my ticket" }).click();
  await expect(guest.getByText("Checked in", { exact: true })).toBeVisible();
  await expect(page.getByLabel("Attendance")).toContainText("1inside now", { timeout: 10_000 });
  await page.getByRole("link", { name: "Guests", exact: true }).click();
  await page.getByRole("button", { name: /Ada Obi/ }).click();
  await expect(page.getByRole("dialog")).toContainText("Peanuts");
  await phone.close();
});

test("a CSV with unusual headings is matched, imported and its bad rows explained", async ({ page }) => {
  const call = await organiser(page);
  const slug = await makeEvent(call, { settings: { ticketTypes: [{ name: "VIP", capacity: null }] } });
  mkdirSync(".e2e", { recursive: true });
  const file = `.e2e/${slug}.csv`;
  // Saved by Excel in the old Western code page, where é is a single byte.
  writeFileSync(file, Buffer.from('Surname,Given,Contact,Level\r\n"Obi, Jr",Ren\u00e9,rene@example.com,vip\r\nHale,Ben,not-an-email,\r\nCole,Cy,cy@example.com,Gold\r\n', "latin1"));
  await page.goto(`/dashboard/events/${slug}/guests`);
  await page.getByRole("button", { name: "Import a spreadsheet" }).click();
  await page.getByLabel("Choose a CSV file").last().setInputFiles(file);
  await expect(page.getByText("Choose the columns that hold the name and the email.")).toBeVisible();
  await page.getByLabel(/^First name/).selectOption("Given");
  await page.getByLabel(/^Email/).selectOption("Contact");
  await page.getByLabel(/^Ticket type/).selectOption("Level");
  await expect(page.getByText("René Obi, Jr, rene@example.com, vip")).toBeVisible();
  await page.getByRole("button", { name: "Import 3 guests" }).click();
  await expect(page.getByText("1 added.")).toBeVisible();
  await expect(page.getByText("Enter a valid email address")).toBeVisible();
  await expect(page.getByText('There\'s no ticket type called "Gold"')).toBeVisible();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download the skipped rows to fix" }).click();
  expect((await download).suggestedFilename()).toBe("skipped.csv");
  await page.getByRole("button", { name: "Done" }).click();
  await expect(page.getByRole("button", { name: /René Obi, Jr/ })).toBeVisible();
});

test("guests can be edited, checked in, checked out, cancelled and erased", async ({ page }) => {
  const call = await organiser(page);
  const slug = await makeEvent(call);
  await page.goto(`/dashboard/events/${slug}/guests`);
  await page.getByRole("button", { name: "Add guest" }).click();
  await page.getByLabel("Full name").fill("Mo Farouk");
  await page.getByLabel("Email").fill("mo@example.com");
  await page.getByRole("dialog").getByRole("button", { name: "Add guest" }).click();
  await page.getByRole("button", { name: /Mo Farouk/ }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Edit" }).click();
  await dialog.getByLabel("Full name").fill("Mona Farouk");
  await dialog.getByRole("button", { name: "Save changes" }).click();
  await expect(dialog.getByRole("heading", { name: "Mona Farouk" })).toBeVisible();
  await dialog.getByRole("button", { name: "Check in" }).click();
  await expect(dialog.getByText(/In since/)).toBeVisible();
  await dialog.getByRole("button", { name: "Check out" }).click();
  await expect(dialog.getByText(/^Left/)).toBeVisible();
  await dialog.getByRole("button", { name: "Cancel their ticket" }).click();
  await expect(dialog.getByText("Cancelled", { exact: true })).toBeVisible();
  await dialog.getByRole("button", { name: "Erase" }).click();
  await dialog.getByRole("button", { name: "Erase", exact: true }).click();
  await expect(page.getByRole("heading", { name: "No guests yet" })).toBeVisible();
});

test("settings save, a new address redirects, and deleting needs the event's name", async ({ page }) => {
  const call = await organiser(page);
  const slug = await makeEvent(call);
  await page.goto(`/dashboard/events/${slug}/settings`);
  await page.getByLabel("Capacity").fill("40");
  await page.getByLabel("Web address").fill(`${slug}-new`);
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page).toHaveURL(new RegExp(`${slug}-new/settings`));
  await page.reload();
  await expect(page.getByLabel("Capacity")).toHaveValue("40");
  await page.getByRole("button", { name: "Delete event" }).click();
  const confirm = page.getByRole("dialog").getByRole("button", { name: "Delete event" });
  await expect(confirm).toBeDisabled();
  await page.getByRole("dialog").getByRole("textbox").fill("Spring Supper");
  await confirm.click();
  await expect(page.getByRole("heading", { name: "Create your first event" })).toBeVisible();
});

test("badges print for confirmed guests, at the chosen size", async ({ page }) => {
  const call = await organiser(page);
  const slug = await makeEvent(call);
  for (const name of ["Ada Obi", "Bartholomew Featherstonehaugh-Cholmondeley", "Cy Cole"]) await addGuest(call, slug, name);
  await page.goto(`/dashboard/events/${slug}/badges`);
  await expect(page.getByRole("button", { name: "Print 3 badges" })).toBeVisible();
  await page.getByLabel("Paper").selectOption("label");
  const pdf = await page.pdf({ preferCSSPageSize: true });
  // One label per guest, each exactly 100 × 62 mm.
  const boxes = [...pdf.toString("latin1").matchAll(/\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/g)].map((m) => [Math.round(Number(m[1]) / 2.8346), Math.round(Number(m[2]) / 2.8346)]);
  expect(boxes).toEqual([[100, 62], [100, 62], [100, 62]]);
});

test.describe("staff", () => {
  test.use({ allowErrors: { like: [/status of 40[134]/] } });
  test("a link opens only the door, and stops working when it's turned off", async ({ page, browser }) => {
    const call = await organiser(page);
    const slug = await makeEvent(call);
    await addGuest(call, slug, "Ada Obi");
    await page.goto(`/dashboard/events/${slug}/access`);
    await page.getByLabel("Who is it for?").fill("Side door");
    await page.getByRole("button", { name: "Create link" }).click();
    const url = await page.getByText(/\/join#/).innerText();

    const context = await browser.newContext();
    const staff = await context.newPage();
    await staff.goto(url);
    await expect(staff).toHaveURL(new RegExp(`/door/${slug}$`));
    await expect(staff.getByRole("button", { name: "Walk-in" })).toHaveCount(0);
    await staff.goto(`/dashboard/events/${slug}/guests`);
    await expect(staff.getByRole("heading", { name: "Sign in" })).toBeVisible();

    await page.getByRole("button", { name: "Done" }).click();
    await page.getByRole("button", { name: "Turn off Side door" }).click();
    await page.getByRole("button", { name: "Turn off", exact: true }).click();
    await expect(page.getByText("Only you, so far.")).toBeVisible();
    await staff.goto(`/door/${slug}`);
    await expect(staff.getByRole("heading", { name: /don’t have access/ })).toBeVisible();
    await staff.goto(url);
    await expect(staff.getByText(/expired or been turned off/)).toBeVisible();
    await context.close();
  });

  test("a team invite survives signing up, and a viewer can't change anything", async ({ page, browser }) => {
    const call = await organiser(page);
    const slug = await makeEvent(call);
    await addGuest(call, slug, "Ada Obi");
    const url = await staffLink(call, slug, "VIEWER", "Finance");
    const context = await browser.newContext();
    const viewer = await context.newPage();
    await viewer.goto(url);
    await expect(viewer).toHaveURL(/\/auth\?next=\/join/);
    await viewer.getByRole("button", { name: "Create an account" }).click();
    await viewer.getByLabel("Your name").fill("Vi Ewer");
    await viewer.getByLabel("Email").fill(`${unique("viewer")}@example.com`);
    await viewer.getByLabel("Password").fill("a-long-test-password");
    await viewer.getByRole("button", { name: "Create account" }).click();
    await expect(viewer).toHaveURL(new RegExp(`/dashboard/events/${slug}$`));
    await expect(viewer.getByRole("link", { name: "Settings" })).toHaveCount(0);
    await viewer.getByRole("link", { name: "Guests", exact: true }).click();
    await viewer.getByRole("button", { name: /Ada Obi/ }).click();
    await expect(viewer.getByRole("dialog").getByText("Registered", { exact: true })).toBeVisible();
    await expect(viewer.getByRole("button", { name: "Edit" })).toHaveCount(0);
    await context.close();
  });
});

test("a full event keeps a waiting list, and giving up a place moves it along", async ({ page }) => {
  const call = await organiser(page);
  const slug = await makeEvent(call, { capacity: 1, eventDate: today(), settings: { waitlistEnabled: true } });
  const tickets: string[] = [];
  for (const name of ["First Guest", "Second Guest"]) {
    await page.goto(`/checkin/${slug}`);
    await page.getByLabel("Full name").fill(name);
    await page.getByLabel("Email").fill(`${unique("w")}@example.com`);
    await page.getByRole("button", { name: "Register", exact: true }).click();
    await expect(page.getByText(name)).toBeVisible();
    tickets.push((await page.evaluate((s) => localStorage.getItem(`ticket:${s}`), slug))!);
  }
  await expect(page.getByText(/number 1 in line/)).toBeVisible();
  await page.goto(`/t/${tickets[0]}`);
  await page.getByRole("button", { name: "Give up my place" }).click();
  await page.getByRole("button", { name: "Cancel my ticket and erase my details" }).click();
  await expect(page.getByText(/details have been erased/)).toBeVisible();
  await page.goto(`/t/${tickets[1]}`);
  await expect(page.getByRole("img", { name: "Your ticket code" })).toBeVisible();
});
