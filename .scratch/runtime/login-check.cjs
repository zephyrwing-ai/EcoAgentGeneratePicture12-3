const path = require('node:path');
const { chromium } = require(path.join(process.env.HOME, '.npm/_npx/705bc6b22212b352/node_modules/playwright'));

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 1800 } });
  page.setDefaultTimeout(15000);
  await page.goto('http://127.0.0.1:3000/login', { waitUntil: 'networkidle' });
  console.log('login_url', page.url(), 'title', await page.title());
  await page.getByLabel('用户名').fill('admin');
  await page.getByLabel('密码').fill('eco-local-admin-password');
  await page.getByRole('button', { name: '登录' }).click();
  await page.waitForURL(url => !url.pathname.startsWith('/login'), { timeout: 20000 });
  await page.waitForLoadState('networkidle');
  console.log('after_login_url', page.url(), 'title', await page.title());
  console.log(await page.locator('body').ariaSnapshot());
  await page.screenshot({ path: path.join(__dirname, 'after-login.png') });
  await browser.close();
})().catch(error => { console.error(error); process.exitCode = 1; });
