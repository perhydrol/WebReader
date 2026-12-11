import { expect, test } from "@playwright/test";
import { chapterText, textPayload } from "./syntheticText";
import { showReaderToolbar } from "./readerControls";

test.describe("touch navigation", () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });

  test("returns to the shelf only after a completed horizontal swipe from the left edge", async ({
    page,
    context,
  }) => {
    await page.goto("/");
    await page
      .locator('input[type="file"]')
      .setInputFiles(textPayload(chapterText(4, 5), "edge.txt"));
    const book = page.getByRole("button", { name: "打开《edge》" });
    await book.click();
    const reader = page.locator(".reader-shell");
    await expect(page.locator('.text-stage[data-view-ready="book"]')).toBeVisible();
    const session = await context.newCDPSession(page);
    const swipe = async (x: number, dx: number, dy: number, cancel = false) => {
      await session.send("Input.dispatchTouchEvent", {
        type: "touchStart",
        touchPoints: [{ x, y: 380 }],
      });
      await session.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: [{ x: x + dx, y: 380 + dy }],
      });
      await expect(reader).toBeVisible();
      await session.send("Input.dispatchTouchEvent", {
        type: cancel ? "touchCancel" : "touchEnd",
        touchPoints: [],
      });
    };

    await swipe(70, 120, 0);
    await swipe(10, 35, 0);
    await swipe(10, 110, 100);
    await swipe(10, 120, 0, true);
    await expect(reader).toBeVisible();
    await swipe(10, 120, 0);
    await expect(book).toBeVisible();
  });
});

test("combines file selection and drag import in the upload area", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("button", { name: "添加图书", exact: true })).toHaveCount(0);
  const upload = page.getByRole("button", { name: /点击选择或拖入/ });
  const chooser = page.waitForEvent("filechooser");
  await upload.click();
  await (await chooser).setFiles(textPayload(chapterText(1, 2), "selected.txt"));
  await expect(page.getByRole("button", { name: "打开《selected》" })).toBeVisible();
  await upload.evaluate((element) => {
    const transfer = new DataTransfer();
    transfer.items.add(new File(["拖入测试正文。"], "dropped.txt", { type: "text/plain" }));
    element.dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: transfer }));
  });
  await expect(page.getByRole("button", { name: "打开《dropped》" })).toBeVisible();
});

test("uses neutral dark controls with readable labels instead of saturated accent fills", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.locator(".library-shell")).toHaveClass(/dark/);
  for (const name of ["应用设置", "选择文件"]) {
    const style = await page.getByRole("button", { name, exact: true }).evaluate((element) => {
      const css = getComputedStyle(element);
      return { color: css.color, background: css.backgroundColor };
    });
    const rgb = (value: string) => (value.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number);
    const foreground = rgb(style.color);
    const background = rgb(style.background);
    expect(Math.min(...foreground), name).toBeGreaterThan(220);
    expect(Math.max(...background) - Math.min(...background), name).toBeLessThan(15);
    expect(Math.max(...background), name).toBeLessThan(85);
  }
  await page.locator('input[type="file"]').setInputFiles(textPayload(chapterText(2, 2), "card.txt"));
  const open = page.getByRole("button", { name: "打开《card》" });
  await expect(open).toBeVisible();
  const cardStyle = await open.evaluate((element) => {
    const css = getComputedStyle(element);
    return { display: css.display, radius: css.borderRadius, background: css.backgroundColor };
  });
  expect(cardStyle).toEqual({ display: "grid", radius: "0px", background: "rgba(0, 0, 0, 0)" });
});

test("aligns narrow sheets and follows system appearance until a manual theme is chosen", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.locator('input[type="file"]').setInputFiles(textPayload(chapterText(4, 5), "layout.txt"));
  const notice = await page.locator(".notice").evaluate((element) => getComputedStyle(element).backgroundColor);
  expect(notice).toBe("rgb(28, 28, 30)");
  await page.getByRole("button", { name: "打开《layout》" }).click();
  await expect(page.locator(".reader-shell")).toHaveClass(/theme-night/);
  await page.getByRole("button", { name: "阅读设置", exact: true }).click();
  const header = await page.locator(".settings-panel .reader-panel-header").boundingBox();
  const modes = await page.getByRole("group", { name: "阅读方式" }).boundingBox();
  expect(modes!.y).toBeGreaterThanOrEqual(header!.y + header!.height);
  expect(modes!.x + modes!.width).toBeLessThanOrEqual(378);
  await page.getByRole("button", { name: "暖纸", exact: true }).click();
  await expect(page.locator(".reader-shell")).toHaveClass(/theme-paper/);
  await page.getByRole("button", { name: "关闭阅读设置" }).click();
  await page.emulateMedia({ colorScheme: "light" });
  await expect(page.locator(".reader-shell")).toHaveClass(/theme-paper/);
  await showReaderToolbar(page);
  await page.getByRole("button", { name: "阅读设置", exact: true }).click();
  await page.getByRole("button", { name: "跟随系统" }).click();
  await page.getByRole("button", { name: "关闭阅读设置" }).click();
  await expect(page.locator(".reader-shell")).toHaveClass(/theme-white/);
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(page.locator(".reader-shell")).toHaveClass(/theme-night/);
  await showReaderToolbar(page);
  await page.getByRole("button", { name: "书内搜索", exact: true }).click();
  const input = await page.getByRole("searchbox").boundingBox();
  const clear = await page.locator(".reader-search-form").getByRole("button", { name: "关闭提示" }).boundingBox();
  const submit = await page.getByRole("button", { name: "搜索", exact: true }).boundingBox();
  expect(Math.abs(input!.y - clear!.y)).toBeLessThanOrEqual(2);
  expect(Math.abs(input!.y - submit!.y)).toBeLessThanOrEqual(2);
  expect(input!.x + input!.width).toBeLessThanOrEqual(clear!.x);
  expect(clear!.x + clear!.width).toBeLessThanOrEqual(submit!.x);
  expect(submit!.x + submit!.width).toBeLessThanOrEqual(378);
});

test("uses an icon back action and confines toolbar blur to its glass pane", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByRole("button", { name: "应用设置" }).click();
  const back = page.getByRole("button", { name: "返回书架" });
  expect((await back.textContent())?.trim()).toBe("");
  expect(await page.getByRole("button", { name: "中", exact: true }).evaluate((element) => getComputedStyle(element).backgroundColor)).toBe("rgba(0, 0, 0, 0)");
  await back.click();
  await page.locator('input[type="file"]').setInputFiles(textPayload(chapterText(3, 4), "glass.txt"));
  await page.getByRole("button", { name: "打开《glass》" }).click();
  await expect(page.locator('.text-stage[data-view-ready="book"]')).toBeVisible();
  const outsideBlur = await page.locator(".reader-toolbar").evaluate((root) => [root, ...root.querySelectorAll("*")]
    .filter((element) => getComputedStyle(element).backdropFilter !== "none" && !element.closest(".reader-toolbar-pane")).length);
  expect(outsideBlur).toBe(0);
  const pane = await page.locator(".reader-toolbar-pane").boundingBox();
  expect(844 - pane!.y - pane!.height).toBeCloseTo(12, 0);
});

test("ships the iOS theme offline and keeps reader geometry stable under sheets", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator(".k-ios")).toHaveCount(1);
  await page.locator('input[type="file"]').setInputFiles(textPayload(chapterText(5, 8), "chrome.txt"));
  await page.getByRole("button", { name: "打开《chrome》" }).click();
  await expect(page.locator('.text-stage[data-view-ready="book"]')).toBeVisible();
  const surface = page.locator(".reading-surface");
  const before = await surface.boundingBox();
  await page.getByRole("button", { name: "阅读设置", exact: true }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  expect(await surface.boundingBox()).toEqual(before);
  await page.getByRole("button", { name: "滚动", exact: true }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(page.locator('.text-stage[data-view-ready="article"]')).toBeAttached();
  await page.getByRole("button", { name: "关闭阅读设置" }).click();
  expect(await surface.boundingBox()).toEqual(before);
});

test("traps sheet focus and preserves the paginator through repeated openings", async ({ page }) => {
  await page.goto("/");
  await page.locator('input[type="file"]').setInputFiles(textPayload(chapterText(4, 6), "focus.txt"));
  await page.getByRole("button", { name: "打开《focus》" }).click();
  await expect(page.locator('.text-stage[data-view-ready="book"]')).toBeVisible();
  await page.locator("foliate-paginator").evaluate((element) => element.setAttribute("data-identity-probe", "original"));
  for (let index = 0; index < 20; index += 1) {
    await showReaderToolbar(page);
    const trigger = page.getByRole("button", { name: "阅读设置", exact: true });
    await trigger.click();
    await expect(page.getByRole("dialog")).toHaveCount(1);
    await page.getByRole("button", { name: "关闭阅读设置" }).focus();
    await page.keyboard.press("Tab");
    expect(await page.evaluate(() => Boolean(document.activeElement?.closest("[role='dialog']")))).toBe(true);
    await page.keyboard.press("Escape");
    await expect(trigger).toBeFocused();
    await expect(page.locator(".reader-sheet")).toHaveCount(0);
  }
  await expect(page.locator('foliate-paginator[data-identity-probe="original"]')).toHaveCount(1);
});

test("reveals chrome from real paged content without changing its source or viewport", async ({ page }) => {
  await page.goto("/");
  await page.locator('input[type="file"]').setInputFiles(textPayload(chapterText(4, 6), "tap.txt"));
  await page.getByRole("button", { name: "打开《tap》" }).click();
  const stage = page.locator('.text-stage[data-view-ready="book"]');
  await expect(stage).toBeVisible();
  const before = await stage.boundingBox();
  const offset = await stage.getAttribute("data-source-offset");
  await page.waitForTimeout(4200);
  await expect(page.locator(".reader-toolbar")).toBeHidden();
  const frame = page.frames().find((item) => item.url().startsWith("blob:"));
  expect(frame).toBeDefined();
  const x = before!.x + before!.width / 2;
  const y = before!.y + 120;
  await page.mouse.click(x, y);
  await page.waitForTimeout(600);
  await expect(page.locator(".reader-toolbar")).toBeVisible();
  expect(await stage.boundingBox()).toEqual(before);
  expect(await stage.getAttribute("data-source-offset")).toBe(offset);
  await page.mouse.dblclick(x, y);
  await page.waitForTimeout(5000);
  await expect(page.locator(".reader-toolbar")).toBeVisible();
  await frame!.evaluate(() => getSelection()?.removeAllRanges());
  await page.waitForTimeout(4200);
  await expect(page.locator(".reader-toolbar")).toBeHidden();
  await page.locator(".chrome-reveal").focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "返回书架" })).toBeVisible();
});


test("keeps feedback actions and their labels inside the dialog across languages and widths", async ({ page }) => {
  for (const language of ["zh", "en"]) {
    for (const width of [320, 390, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto("/");
      await page.evaluate((value) => localStorage.setItem("webreader.language", value), language);
      await page.reload();
      await page.getByRole("button", { name: language === "zh" ? "反馈" : "Feedback", exact: true }).click();
      const dialog = page.locator(".feedback-dialog");
      const actions = dialog.locator(".dialog-actions");
      const link = actions.getByRole("link");
      await expect(link).toHaveAttribute("href", "https://github.com/perhydrol/WebReader/issues");
      for (const action of [actions.getByRole("button"), link]) {
        const bounds = await action.evaluate((element) => {
          const box = element.getBoundingClientRect();
          const range = document.createRange();
          range.selectNodeContents(element);
          const text = range.getBoundingClientRect();
          const parent = element.closest(".dialog-actions")!.getBoundingClientRect();
          return { x: box.x, right: box.right, y: box.y, bottom: box.bottom, height: box.height,
            textX: text.x, textRight: text.right, textY: text.y, textBottom: text.bottom,
            parentX: parent.x, parentRight: parent.right };
        });
        expect(bounds.height).toBeGreaterThanOrEqual(44);
        expect(bounds.x).toBeGreaterThanOrEqual(bounds.parentX - 1);
        expect(bounds.right).toBeLessThanOrEqual(bounds.parentRight + 1);
        expect(bounds.textX).toBeGreaterThanOrEqual(bounds.x - 1);
        expect(bounds.textRight).toBeLessThanOrEqual(bounds.right + 1);
        expect(bounds.textY).toBeGreaterThanOrEqual(bounds.y - 1);
        expect(bounds.textBottom).toBeLessThanOrEqual(bounds.bottom + 1);
      }
      const cancelBox = await actions.getByRole("button").boundingBox();
      const linkBox = await link.boundingBox();
      if (width < 480) expect(linkBox!.y).toBeGreaterThanOrEqual(cancelBox!.y + cancelBox!.height);
      await page.keyboard.press("Escape");
    }
  }
});
