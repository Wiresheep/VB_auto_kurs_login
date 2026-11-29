import {test,expect} from '@playwright/test';
import {NOW} from '../helpers.mjs';
test('iPhone-sized login, connection, planning, confirmation and offline failure',async({page},info)=>{
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.request.post('/__reset');
  await page.clock.install({time:new Date(NOW)});await page.goto('/');
  await page.getByRole('button',{name:'Bisherigen Zugang übernehmen',exact:true}).click();
  await page.getByLabel('Kursfenster-E-Mail',{exact:true}).fill('owner@example.invalid');
  await page.locator('#auth-password').fill('test-only-personal-password');await page.locator('#auth-repeat').fill('test-only-personal-password');
  await page.getByLabel('Bisheriger Kursfenster-Zugangscode',{exact:true}).fill('test-only-private-access-code');
  await page.getByRole('button',{name:'Persönliches Konto einrichten',exact:true}).click();await expect(page.locator('#dashboard')).toBeVisible();
  await page.getByRole('button',{name:'Einstellungen',exact:true}).click();
  await page.locator('#email').fill('test@example.invalid');await page.locator('#password').fill('wrong-test-password');
  await page.getByRole('button',{name:'Prüfen & speichern'}).click();await expect(page.locator('#account-dialog [role=alert]')).toBeVisible();
  await page.locator('#password').fill('test-only-provider-password');await page.getByRole('button',{name:'Prüfen & speichern'}).click();await expect(page.locator('#account-dialog')).not.toBeVisible();
  await page.locator('#studio').selectOption('74');await page.getByRole('button',{name:'Kurse laden',exact:true}).click();
  await expect(page.locator('#courses h3')).toHaveText('Pilates');
  await page.getByRole('button',{name:'Automatische Anmeldung planen',exact:true}).click();await expect(page.locator('#plan-dialog')).toBeVisible();
  await expect(page.locator('#plan-summary')).toContainText('VeniceBeach Grünstadt');
  await page.getByRole('button',{name:'Automatische Buchung planen',exact:true}).click();
  await expect(page.locator('#plans h3')).toHaveText('Pilates');
  await expect(async()=>{await page.getByRole('button',{name:'Aktualisieren',exact:true}).click();await expect(page.locator('#plans .badge')).toHaveText('Angemeldet');}).toPass({timeout:10000});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await expect(page.getByRole('button',{name:'Kurse laden',exact:true})).toHaveCSS('color','rgb(255, 255, 255)');
  await page.evaluate(()=>window.scrollTo(0,0));
  await page.getByRole('button',{name:'Kurse laden',exact:true}).screenshot({path:`test-results/${info.project.name}-button.png`});
  await page.screenshot({path:`test-results/${info.project.name}-dashboard.png`,fullPage:true});
  page.once('dialog',d=>d.accept());await page.getByRole('button',{name:'Plan entfernen',exact:true}).click();await expect(page.locator('#plans')).toContainText('Noch keine Kurse geplant');
  await page.route('**/api/courses?**',route=>route.abort());await page.getByRole('button',{name:'Kurse laden',exact:true}).click();
  await expect(page.locator('#courses')).toContainText('Kurse konnten nicht geladen');await expect(page.locator('#notice')).toContainText('Keine Verbindung');
  expect(errors).toEqual([]);
});

test('invitation onboarding, private plans, password change and personal sign-in',async({page,browser},info)=>{
  await page.request.post('/__reset');await page.clock.install({time:new Date(NOW)});await page.goto('/');
  await page.getByRole('button',{name:'Bisherigen Zugang übernehmen',exact:true}).click();
  await page.locator('#auth-email').fill('owner@example.invalid');await page.locator('#auth-password').fill('test-only-personal-password');await page.locator('#auth-repeat').fill('test-only-personal-password');await page.locator('#owner-code').fill('test-only-private-access-code');
  await page.locator('#auth-submit').click();await expect(page.locator('#dashboard')).toBeVisible();
  await page.locator('#settings').click();await page.getByRole('button',{name:'Personen & Einladungen',exact:true}).click();
  await page.getByRole('button',{name:'Einladungslink erstellen',exact:true}).click();await expect(page.locator('#share-value')).not.toHaveValue('');const link=await page.locator('#share-value').inputValue();
  expect(link).toContain('#invite=');expect(new URL(link).search).toBe('');
  const context=await browser.newContext({viewport:{width:390,height:844},colorScheme:info.project.name==='dark'?'dark':'light'});
  try{
    const member=await context.newPage();await member.clock.install({time:new Date(NOW)});await member.goto(link);await expect(member.locator('#auth-title')).toHaveText('Dein Konto erstellen');expect(member.url()).not.toContain('invite=');
    await member.locator('#auth-email').fill('member@example.invalid');await member.locator('#auth-password').fill('test-only-member-password');await member.locator('#auth-repeat').fill('test-only-member-password');await member.locator('#auth-submit').click();await expect(member.locator('#dashboard')).toBeVisible();
    await member.locator('#settings').click();await expect(member.locator('#signed-in')).toContainText('member@example.invalid');await expect(member.locator('#manage-users')).not.toBeVisible();
    await member.locator('#email').fill('member-vb@example.invalid');await member.locator('#password').fill('test-only-provider-password');await member.getByRole('button',{name:'Prüfen & speichern'}).click();await expect(member.locator('#account-dialog')).not.toBeVisible();
    await member.getByRole('button',{name:'Kurse laden',exact:true}).click();await member.getByRole('button',{name:'Automatische Anmeldung planen',exact:true}).click();await member.locator('#confirm-plan').click();await expect(member.locator('#plans h3')).toHaveText('Pilates');
    await page.getByRole('button',{name:'Verwaltung schließen'}).click();await page.locator('#refresh').click();await expect(page.locator('#plans')).toContainText('Noch keine Kurse geplant');
    await member.locator('#settings').click();await member.locator('#password-settings summary').click();await member.locator('#current-password').fill('test-only-member-password');await member.locator('#new-password').fill('test-only-member-password-changed');await member.locator('#repeat-password').fill('test-only-member-password-changed');await member.getByRole('button',{name:'Passwort speichern',exact:true}).click();await expect(member.locator('#account-dialog')).not.toBeVisible();
    await member.locator('#settings').click();await member.locator('#logout').click();await expect(member.locator('#login')).toBeVisible();await expect(member.locator('#plans')).toBeEmpty();await expect(member.locator('#email')).toHaveValue('');
    await member.locator('#auth-email').fill(' MEMBER@example.invalid ');await member.locator('#auth-password').fill('test-only-member-password-changed');await member.locator('#auth-submit').click();await expect(member.locator('#dashboard')).toBeVisible();await expect(member.locator('#plans h3')).toHaveText('Pilates');
    expect(await member.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    await member.screenshot({path:`test-results/${info.project.name}-member.png`,fullPage:true});
    await page.locator('#settings').click();await page.locator('#manage-users').click();
    await page.locator('.person').filter({hasText:'member@example.invalid'}).getByRole('button',{name:'Passwort-Link erstellen'}).click();
    await expect(page.locator('#share-value')).toHaveValue(/#reset=/);const resetLink=await page.locator('#share-value').inputValue();expect(resetLink).toContain('#reset=');
    await member.goto(resetLink);await expect(member.locator('#auth-title')).toHaveText('Neues Passwort festlegen');await member.locator('#auth-email').fill('member@example.invalid');await member.locator('#auth-password').fill('test-only-reset-member-password');await member.locator('#auth-repeat').fill('test-only-reset-member-password');await member.locator('#auth-submit').click();await expect(member.locator('#plans h3')).toHaveText('Pilates');
    let release,received,done;const gate=new Promise(resolve=>release=resolve),intercepted=new Promise(resolve=>received=resolve),fulfilled=new Promise(resolve=>done=resolve);
    await member.route('**/api/state',async route=>{const response=await route.fetch();received();await gate;await route.fulfill({response});done();});
    await member.locator('#refresh').click();await intercepted;await member.locator('#settings').click();await member.locator('#logout').click();await expect(member.locator('#login')).toBeVisible();release();await fulfilled;
    await expect(member.locator('#dashboard')).not.toBeVisible();await expect(member.locator('#plans')).toBeEmpty();await expect(member.locator('#signed-in')).toHaveText('');

  }finally{await context.close();}
});
