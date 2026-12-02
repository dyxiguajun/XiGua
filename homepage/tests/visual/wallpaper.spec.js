import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const active = '.cover img[data-wallpaper-id]';
const bytes = readFileSync(new URL('../../../static/assets/whale-day.webp', import.meta.url));
const id = createHash('sha256').update(bytes).digest('hex');
const url = 'https://upload.wikimedia.org/wikipedia/commons/test/fixture.webp';
const record = { id, url, title: 'Test landscape', layout: 'pc', audience: 'public' };
const catalogue = (route, items) => route.fulfill({ json: { items } });
const switchButton = page => page.getByRole('button', { name: '换一张' });

for (const [width, height] of [[1440,900],[917,1383],[2560,1440],[390,844]]) {
  for (const scheme of ['dark','light']) {
    test(`${width}x${height} ${scheme}: layout, scroll, theme and reload`, async ({page}) => {
      await page.setViewportSize({width,height});
      await page.emulateMedia({colorScheme:scheme,reducedMotion:'reduce'});
      await page.route('**/api/wallpapers', r => catalogue(r, []));
      await page.goto('/');
      const expected = scheme === 'dark' ? 'sea-gaze-dark' : 'cannon-beach-dusk';
      await expect(page.locator(active)).toHaveAttribute('data-wallpaper-id',expected);
      await page.waitForFunction(sel => document.querySelector(sel)?.naturalWidth >= 1920,active);
      expect(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
      const profile = await page.locator('.left').boundingBox();
      if (width < 1024) expect(profile.y).toBeLessThan(140);
      else {
        const column = await page.locator('.module-scroll').boundingBox();
        expect(Math.abs(profile.y + profile.height / 2 - column.y - column.height / 2)).toBeLessThan(40);
      }
      if(width < 1024) {
        await page.evaluate(()=>scrollBy(0,350));
        expect((await page.locator('.search-rail').boundingBox()).y).toBeLessThan(20);
      } else {
        await page.locator('.module-scroll').evaluate(e=>e.scrollBy(0,500));
        await expect(page.locator('.search-rail')).toBeInViewport();
      }
      await page.reload();
      await expect(page.locator(active)).toHaveAttribute('data-wallpaper-id',expected);
      if(width===1440 && scheme==='light') {
        await page.locator(`${active}.bg-loaded`).waitFor();
        await expect(page).toHaveScreenshot('coastal-crop.png',{clip:{x:0,y:680,width:160,height:120}, animations:'disabled'});
      }
    });
  }
}

test('slow approved photo paints; failed refresh preserves pixels; offline retains current image',async({page,context})=>{
  let fail = false;
  await page.route('**/api/wallpapers',r=>catalogue(r,[record]));
  await page.route(url,async r=>{
    if(fail)return r.abort();
    await new Promise(resolve=>setTimeout(resolve,3000));
    return r.fulfill({body:bytes,contentType:'image/webp'});
  });
  await page.goto('/');
  await expect(page.locator(active)).toHaveAttribute('data-source','local');
  await expect(page.locator(active)).toHaveAttribute('data-wallpaper-id',id,{timeout:10000});
  await page.locator(`${active}.bg-loaded`).waitFor();
  fail=true;
  await page.route('**/api/wallpapers',r=>catalogue(r,[{...record,id:'a'.repeat(64)}]));
  await page.getByRole('button',{name:'设置',exact:true}).click();
  await switchButton(page).click();
  await expect(switchButton(page)).toBeEnabled();
  await expect(page.locator(active)).toHaveAttribute('data-wallpaper-id',id);
  await context.setOffline(true);
  expect(await page.locator(active).evaluate(e=>e.complete && e.naturalWidth===2560)).toBeTruthy();
});

test('permission revoked during actual crossfade removes restricted bytes from both layers',async({page})=>{
  await page.route('**/api/home-auth/session',r=>r.fulfill({json:{enabled:true,user:{role:'admin',username:'fixture'}}}));
  await page.route('**/api/wallpapers',r=>catalogue(r,[]));
  await page.route('**/api/wallpapers/review',r=>r.fulfill({json:{enabled:true,items:[]}}));
  await page.route('**/api/wallpapers/admin',r=>catalogue(r,[{...record,audience:'sensitive'}]));
  await page.route(url,r=>r.fulfill({contentType:'image/webp',body:bytes}));
  await page.goto('/');
  await page.getByRole('button',{name:'设置',exact:true}).click();
  const consent=page.locator('.sensitive-option input');
  await consent.check();
  await expect(page.locator(active)).toHaveAttribute('data-wallpaper-id',id);
  const restricted=await page.locator(active).getAttribute('src');
  await consent.uncheck();
  await expect(page.locator(`.cover img[src="${restricted}"]`)).toHaveCount(0);
});

test('latest theme wins during a delayed preload; offline manual change keeps decoded local art',async({page,context})=>{
  await page.route('**/api/wallpapers',r=>catalogue(r,[]));
  await page.goto('/');
  await page.locator(`${active}.bg-loaded`).waitFor();
  await page.route('**/whale-night-*.webp',async r=>{await new Promise(resolve=>setTimeout(resolve,450));await r.continue()});
  await page.getByRole('button',{name:'设置',exact:true}).click();
  await page.locator('input[value="dark"]').evaluate(e=>e.click());
  await page.locator('input[value="light"]').evaluate(e=>e.click());
  await page.waitForTimeout(600);
  await expect(page.locator(active)).toHaveAttribute('data-wallpaper-id','cannon-beach-dusk');
  await context.setOffline(true);
  await switchButton(page).click();
  await expect(page.locator(active)).toHaveClass(/bg-loaded/);
  expect(await page.locator(active).evaluate(e=>e.naturalWidth>=1920)).toBeTruthy();
});
