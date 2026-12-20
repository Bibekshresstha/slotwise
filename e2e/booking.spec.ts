import { type Page, expect, test } from "@playwright/test";

async function bookFirstTimeAfterCutoff(page: Page, name: string) {
  await page.getByRole("button", { name: /Women's cut/ }).click();
  // Focus moves to the new step's heading (keyboard and screen reader users land in the right place).
  await expect(
    page.getByRole("heading", { name: "Who would you like?" }),
  ).toBeFocused();
  await page.getByRole("button", { name: /Any available/ }).click();
  await expect(
    page.getByRole("heading", { name: "Pick a date and time" }),
  ).toBeFocused();

  // Choose a day a few days out so the booking is outside the 24-hour cancellation cut-off.
  const openDays = page.locator('[data-date]:not([aria-disabled="true"])');
  await expect(openDays.first()).toBeVisible();
  await openDays.nth(3).click();
  const firstTime = page
    .locator('section[aria-label*="times on"] button')
    .first();
  await expect(firstTime).toBeVisible();
  await firstTime.click();

  await expect(
    page.getByRole("heading", { name: "Your details" }),
  ).toBeFocused();
  await page.getByRole("button", { name: "Review booking" }).click();
  await expect(page.getByText("Enter a name")).toBeVisible(); // validation shows before submitting
  await page.getByLabel("Full name").fill(name);
  await page.getByLabel("Email").fill("avery@example.com");
  await page.getByLabel("Phone").fill("(503) 555-0142");
  await page.getByRole("button", { name: "Review booking" }).click();
  await expect(
    page.getByRole("heading", { name: "Check and confirm" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Confirm booking" }).click();
}

test("a customer books on the shared demo, gets a confirmation and cancels with the manage link", async ({
  page,
}) => {
  await page.goto("/b/juniper-demo");
  await expect(
    page.getByRole("heading", { name: "Juniper Hair Studio" }),
  ).toBeVisible();
  await bookFirstTimeAfterCutoff(page, "Avery Example");

  await expect(
    page.getByRole("heading", { name: "You're booked, Avery." }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Add to Apple or Outlook calendar" }),
  ).toHaveAttribute("href", /\/api\/manage\/.+\/calendar\.ics$/);
  await expect(
    page.getByRole("link", { name: /Add to Google Calendar/ }),
  ).toHaveAttribute("href", /calendar\.google\.com/);

  await page.getByRole("link", { name: "Manage booking" }).click();
  await expect(page).toHaveURL(/\/manage\/[A-Za-z0-9_-]+$/);
  await page.getByRole("button", { name: "Cancel booking" }).click();
  const dialog = page.getByRole("dialog", { name: "Cancel this booking?" });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Cancel booking" }).click();
  await expect(
    page.getByRole("heading", { name: "This booking is cancelled" }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Book a new time" }),
  ).toBeVisible();
});

test('"Try the live demo" opens a private sandbox dashboard, and its own booking page feeds it', async ({
  page,
  context,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Try the live demo" }).click();
  await expect(page).toHaveURL(/\/app$/);
  await expect(
    page.getByRole("heading", { name: "Today", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText(
      "This is your private sandbox. It deletes itself in 24 hours.",
    ),
  ).toBeVisible();

  const bookingLink = page.getByRole("link", {
    name: /Book as a customer on your booking page/,
  });
  const href = await bookingLink.getAttribute("href");
  expect(href).toMatch(/^\/b\/juniper-[a-f0-9]{6}$/);

  const customer = await context.newPage();
  await customer.goto(href!);
  await bookFirstTimeAfterCutoff(customer, "Sandbox Visitor");
  await expect(
    customer.getByRole("heading", { name: "You're booked, Sandbox." }),
  ).toBeVisible();
  await customer.close();

  await page.goto("/app/bookings?q=Sandbox%20Visitor");
  await expect(
    page.getByText("Sandbox Visitor").filter({ visible: true }).first(),
  ).toBeVisible();
});

test("the date picker and time slots work with the keyboard alone", async ({
  page,
}) => {
  await page.goto("/b/juniper-demo?service=&step=service");
  await page.getByRole("button", { name: /Men's cut/ }).focus();
  await page.keyboard.press("Enter");
  await page.getByRole("button", { name: /Any available/ }).focus();
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("heading", { name: "Pick a date and time" }),
  ).toBeFocused();

  // Wait for the availability to arrive: while it loads every day is "checking times".
  await expect(page.locator("[data-date][data-loading]")).toHaveCount(0, {
    timeout: 20_000,
  });
  const tabStop = page.locator('[data-date][tabindex="0"]');
  await expect(tabStop).toHaveCount(1);
  const start = (await tabStop.getAttribute("data-date"))!;
  await tabStop.focus();
  await page.keyboard.press("ArrowDown"); // one week later
  const weekLater = new Date(Date.parse(`${start}T00:00:00Z`) + 7 * 86_400_000)
    .toISOString()
    .slice(0, 10);
  await expect(page.locator(`[data-date="${weekLater}"]`)).toBeFocused();
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("ArrowRight");
  await expect(page.locator(`[data-date="${weekLater}"]`)).toBeFocused();
  // The demo calendar has closed and fully booked days that move with the real date,
  // so walk right (keyboard only) to the first open day from a week ahead.
  let picked = weekLater;
  for (let step = 0; step < 14; step++) {
    const focused = page.locator(`[data-date="${picked}"]`);
    if ((await focused.getAttribute("aria-disabled")) !== "true") break;
    await page.keyboard.press("ArrowRight");
    picked = new Date(Date.parse(`${picked}T00:00:00Z`) + 86_400_000)
      .toISOString()
      .slice(0, 10);
    await expect(page.locator(`[data-date="${picked}"]`)).toBeFocused();
  }
  await page.keyboard.press("Enter");
  await expect(page.locator(`[data-date="${picked}"]`)).toHaveAttribute(
    "aria-pressed",
    "true",
  );

  const firstTime = page
    .locator('section[aria-label*="times on"] button')
    .first();
  await firstTime.focus();
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("heading", { name: "Your details" }),
  ).toBeFocused();
});
