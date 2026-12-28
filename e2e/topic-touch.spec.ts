import { test, expect } from '@playwright/test';

test('only the first touch can swipe a topic room at 375px', async ({ browser, baseURL }) => {
  const page = await browser.newPage({ baseURL, viewport: {width:375,height:812}, hasTouch:true, reducedMotion:'reduce' });
  try {
    await page.goto('/preview/home');
    await page.getByRole('button',{name:/#Python/}).tap();
    const counter = page.locator('.room-position');
    await expect(counter).toHaveText('1 / 2');
    const stage = (await page.locator('.room-stage').boundingBox())!;
    const session = await page.context().newCDPSession(page);
    const touch = (type: 'touchStart'|'touchMove'|'touchEnd'|'touchCancel', touchPoints: { x:number; y:number; id:number }[]) =>
      session.send('Input.dispatchTouchEvent',{type,touchPoints});
    const a = {x:230,y:stage.y+stage.height/2,id:1};
    const b = {x:235,y:a.y-45,id:2};
    await touch('touchStart',[a]);
    await touch('touchStart',[a,b]);
    await touch('touchMove',[a,{...b,x:90}]);
    await touch('touchCancel',[]);
    await expect(counter).toHaveText('1 / 2');
    await touch('touchStart',[a]);
    await touch('touchMove',[{...a,x:100}]);
    await touch('touchEnd',[]);
    await expect(counter).toHaveText('2 / 2');
    await expect(page.getByRole('dialog',{name:'投稿詳細'})).toHaveCount(0);
  } finally { await page.close(); }
});
