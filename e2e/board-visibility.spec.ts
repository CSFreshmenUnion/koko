import { test, expect } from '@playwright/test';

test('hidden board stops drawing and resumes without catching up', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/preview/home');
  const orb = page.locator('.topic-orb').first();
  await expect(orb).toBeVisible();
  await page.waitForTimeout(400);
  const frozen = await orb.evaluate(el => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    document.dispatchEvent(new Event('visibilitychange'));
    return [el.style.left, el.style.top];
  });
  await page.waitForTimeout(350);
  expect(await orb.evaluate(el => [el.style.left, el.style.top])).toEqual(frozen);
  const distance = await orb.evaluate(async el => {
    const x = parseFloat(el.style.left), y = parseFloat(el.style.top);
    Reflect.deleteProperty(document, 'hidden');
    const raf = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = cb => raf(t => cb(t + 3600000));
    document.dispatchEvent(new Event('visibilitychange'));
    await new Promise(resolve => raf(resolve));
    window.requestAnimationFrame = raf;
    return Math.hypot(parseFloat(el.style.left)-x, parseFloat(el.style.top)-y);
  });
  expect(distance).toBeLessThan(6);
  await expect.poll(()=>orb.evaluate(el => [el.style.left, el.style.top])).not.toEqual(frozen);
});
