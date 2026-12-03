const path = require('node:path');
const { chromium } = require(path.join(process.env.HOME, '.npm/_npx/705bc6b22212b352/node_modules/playwright'));

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 1800 } });
  page.setDefaultTimeout(20000);
  await page.goto('http://localhost:3000/login', { waitUntil: 'networkidle' });
  await page.getByLabel('用户名').fill('admin');
  await page.getByLabel('密码').fill('eco-local-admin-password');
  await page.getByRole('button', { name: '登录' }).click();
  await page.waitForURL(url => !url.pathname.startsWith('/login'));
  await page.goto('http://localhost:3000/products', { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: '新建商品' }).click();
  await page.waitForURL(url => /\/products\/[0-9a-f-]+/.test(url.pathname));
  await page.waitForLoadState('networkidle');
  console.log('detail', page.url());

  const [response] = await Promise.all([
    page.waitForResponse(r => r.url().includes('/assets') && r.request().method() === 'POST'),
    page.setInputFiles('input[type=file]', path.join(__dirname, '../volc-connect/out.png'))
  ]);
  console.log('upload_status', response.status());
  console.log('upload_body', (await response.text()).slice(0, 800));
  await page.waitForTimeout(1500);
  console.log(await page.locator('body').ariaSnapshot());
  await page.screenshot({ path: path.join(__dirname, 'product-upload.png') });
  await browser.close();
})().catch(error => { console.error(error); process.exitCode = 1; });
