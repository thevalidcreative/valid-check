import AxeBuilder from "@axe-core/playwright";
import { addGuest, expect, makeEvent, organiser, test } from "./helpers";

test.use({ allowErrors: { like: [/NotFoundError|Requested device not found/, /status of 404/] } });

for (const [theme, half] of [["light", 0], ["light", 1], ["dark", 0], ["dark", 1]] as const)
  test(`pages pass automated accessibility checks, ${theme} theme, part ${half + 1}`, async ({ page }) => {
    test.setTimeout(90_000);
    const call = await organiser(page);
    const slug = await makeEvent(call, {
      capacity: 2, description: "Bring a dish to share.", locationName: "Old Town Hall", startTime: "00:00", endTime: "23:59", collectPhone: true,
      settings: { questions: [{ id: "diet", label: "Diet", type: "choice", options: ["None", "Vegan"] }, { id: "photo", label: "Photos are fine", type: "checkbox" }], consentText: "We keep this for a week.", ticketTypes: [{ name: "General", capacity: 10 }] },
    });
    const ada = await addGuest(call, slug, "Ada Obi");
    await addGuest(call, slug, "Ben Hale");
    await call("POST", `/door/${slug}/scan`, { registrationId: ada.id });
    await page.addInitScript((t) => localStorage.setItem("theme", t), theme);

    const check = async (where: string) => {
      const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"]).analyze();
      expect.soft(violations.map((v) => `${where}: ${v.id}: ${v.nodes.map((n) => n.target.join(" ")).slice(0, 3).join(" | ")}`)).toEqual([]);
      const wider = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      expect.soft(wider, `${where} scrolls sideways`).toBeLessThanOrEqual(0);
    };
    await page.setViewportSize({ width: 360, height: 780 });
    const pages: [string, string | RegExp][] = [
      ["/", "Know who’s in the room."], ["/privacy", "Privacy"], ["/terms", "Terms"], ["/nowhere", /nothing at this address/],
      ["/dashboard", "Your events"], ["/dashboard/create", "New event"], ["/dashboard/profile", "Activity on your events"],
      [`/dashboard/events/${slug}`, "Latest entries"], [`/dashboard/events/${slug}/access`, "Only you"], [`/dashboard/events/${slug}/settings`, "Erase and delete"],
      [`/dashboard/events/${slug}/badges`, "Ada Obi"], [`/dashboard/events/${slug}/poster`, "Scan to check in"], [`/dashboard/events/${slug}/guests`, "Ben Hale"],
      [`/checkin/${slug}`, "We keep this for a week."], [`/t/${ada.code}`, "Checked in"], [`/kiosk/${slug}`, "I have a ticket"], [`/door/${slug}`, "1 inside"],
    ];
    for (const [path, text] of pages.filter((_, i) => i % 2 === half)) {
      await page.goto(path);
      await expect(page.getByText(text).first()).toBeVisible();
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      await check(path.replace(slug, "…"));
    }
    if (half) return;
    await page.goto(`/door/${slug}`);
    await page.getByRole("button", { name: "Find" }).click();
    await page.getByRole("button", { name: /Ada Obi/ }).click();
    await check("door guest");
    await page.goto(`/dashboard/events/${slug}/guests`);
    await page.getByRole("button", { name: /Ben Hale/ }).click();
    await check("guest dialog");
    await page.context().clearCookies();
    await page.goto("/auth");
    await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
    await check("/auth");
  });

test("the keyboard alone can reach and use a guest's details", async ({ page }) => {
  const call = await organiser(page);
  const slug = await makeEvent(call);
  await addGuest(call, slug, "Ada Obi");
  await page.goto(`/dashboard/events/${slug}/guests`);
  const row = page.getByRole("button", { name: /Ada Obi/ });
  await expect(row).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Skip to content" })).toBeFocused();
  for (let i = 0; i < 40 && !(await row.evaluate((e) => e === document.activeElement)); i++) await page.keyboard.press("Tab");
  await expect(row).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(row).toBeFocused();
});
