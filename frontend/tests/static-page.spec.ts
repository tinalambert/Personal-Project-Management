import { expect, test } from "@playwright/test";

test("serves the exported login page from FastAPI", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
  await expect(page.getByText("Demo credentials: user / password")).toBeVisible();
});
