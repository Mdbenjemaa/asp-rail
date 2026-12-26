import { expect, openApp, shot, test } from './helpers';

for(const viewport of [{width:834,height:1112},{width:1440,height:900}]){
  test(`terrain : carte et navigation adaptées à ${viewport.width} px`,async({page})=>{
    await page.setViewportSize(viewport);
    await openApp(page,{home:true,general:true});
    const nav=page.getByRole('navigation',{name:'Navigation principale'});
    await expect(nav).toBeVisible();
    expect(await page.locator('.ds-page').evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
    await nav.getByRole('button',{name:'Carte',exact:true}).click();
    await expect(page.locator('.map canvas')).toBeVisible();
    await shot(page,`saas-terrain-${viewport.width}`);
    const b=await nav.boundingBox(), map=await page.locator('.map').boundingBox();
    expect(b).not.toBeNull();expect(map).not.toBeNull();
    if(viewport.width>=900) expect(b!.x+b!.width).toBeLessThanOrEqual(map!.x+1);
    else expect(b!.y).toBeGreaterThan(viewport.height*0.8);
    await nav.getByRole('button',{name:'Accueil',exact:true}).click();
    await expect(page.getByRole('main',{name:/Accueil/})).toBeVisible();
  });
}
