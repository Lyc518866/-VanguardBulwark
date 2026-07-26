import { expect, test } from "@playwright/test";

test("loads the game and deploys the first tower", async ({ page }) => {
  await page.goto("./");
  await expect(page).toHaveTitle(/VanguardBulwark/);
  await expect(page.getByRole("heading", { name: /先锋壁垒/ })).toBeVisible();

  await page.getByRole("button", { name: "选择关卡" }).click();
  await expect(page.getByRole("heading", { name: "选择防线" })).toBeVisible();
  await page.getByRole("button", { name: /部署防线|再次防守/ }).first().click();

  const canvas = page.locator("#game-canvas");
  await expect(canvas).toBeVisible();
  await canvas.evaluate((element) => {
    const rect = element.getBoundingClientRect();
    element.dispatchEvent(
      new PointerEvent("pointerdown", {
        bubbles: true,
        clientX: rect.left + (110 / 1280) * rect.width,
        clientY: rect.top + (285 / 720) * rect.height,
      }),
    );
  });
  await page.getByRole("button", { name: /连射/ }).click();
  await expect(page.locator("#gold-value")).toHaveText("300");
  await expect(page.getByRole("heading", { name: /连射塔/ })).toBeVisible();
});

test("keeps the primary HUD usable in a landscape viewport", async ({ page }) => {
  await page.goto("./");
  await page.getByRole("button", { name: /进入防线/ }).click();
  await expect(page.locator("#game-canvas")).toBeVisible();
  await expect(page.locator("#gold-value")).toBeVisible();
  await expect(page.locator("#core-value")).toBeVisible();
  await expect(page.getByRole("button", { name: /提前开波/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "暂停" })).toBeVisible();
});
