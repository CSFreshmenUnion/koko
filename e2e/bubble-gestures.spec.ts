import { test, expect } from '@playwright/test';

test('narrow viewport, rotation, jitter and multi-touch cancellation', async ({ browser, baseURL }) => {
  const page = await browser.newPage({ baseURL, viewport: { width: 720, height: 450 }, deviceScaleFactor: 2, hasTouch: true, reducedMotion: 'reduce' });
  await page.goto('/preview/home');
  const bubble = page.locator('.topic-orb').first();
  for (const [width,height] of [[720,450],[375,812],[812,375],[375,812]]) {
    await page.setViewportSize({width,height});
    await expect(bubble).toBeVisible();
    await page.waitForTimeout(300);
    expect(await page.locator('.topic-stage').evaluate(el => {
      const r = el.getBoundingClientRect();
      return Array.from(el.querySelectorAll('.topic-orb')).every(b=>{
        const p=b.getBoundingClientRect();
        return p.top>=r.top && p.bottom<=r.bottom && p.left>=r.left && p.right<=r.right;
      });
    })).toBe(true);
  }
  const session = await page.context().newCDPSession(page);
  const touch = (type:'touchStart'|'touchMove'|'touchEnd'|'touchCancel',touchPoints:{x:number;y:number;id:number}[])=>session.send('Input.dispatchTouchEvent',{type,touchPoints});
  const box = (await bubble.boundingBox())!;
  const second = page.locator('.topic-orb').nth(1);
  const b = (await second.boundingBox())!;
  const a1 = { x:box.x+box.width/2, y:box.y+box.height/2, id:1 };
  const a2 = { x:b.x+b.width/2, y:b.y+b.height/2, id:2 };
  await touch('touchStart',[a1]);
  await touch('touchStart',[a1,a2]);
  await touch('touchMove',[a1,{...a2,y:a2.y+55}]);
  await touch('touchCancel',[]);
  await expect(page.locator('[data-dragging=true]')).toHaveCount(0);
  expect(await second.boundingBox()).toEqual(b);
  await touch('touchStart',[a1]);
  await touch('touchMove',[{...a1,x:a1.x+2}]);
  await touch('touchEnd',[]);
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.close();
});
