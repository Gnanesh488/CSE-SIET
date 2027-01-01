import { expect, type Page } from "@playwright/test";
export async function navigate(page:Page,label:string) {
  const nav=page.getByRole("navigation",{name:"Main navigation"});
  await expect(nav).toBeVisible();
  const menu=nav.getByRole("button",{name:"Menu",exact:true});
  const link=nav.getByRole("link",{name:label,exact:true});
  if(await menu.isVisible()) await menu.click();
  else if(!await link.isVisible()) await nav.getByRole("button",{name:"More",exact:true}).click();
  await link.click();
}
