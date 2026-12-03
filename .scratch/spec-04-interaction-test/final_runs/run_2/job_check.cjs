const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium, firefox } = require(process.env.PLAYWRIGHT_MODULE);
const { partialJobFixture } = require('../../../../apps/web/lib/job-test-fixture.ts');
const fixture = partialJobFixture();
const url = process.env.WEB_TEST_URL || 'http://127.0.0.1:33042';
const jobApi = '**/api/generation-jobs/job_fixture';
const logPath = path.join(__dirname, 'final_script_log.txt');
const screens = path.join(__dirname, 'screenshots');
const viewport = { width: 1280, height: 1800 };
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jJZkAAAAASUVORK5CYII=', 'base64');
let step = 0;
function log(message) {
  const line = `step ${++step} action: ${message}`;
  fs.appendFileSync(logPath, `${line}\n`);
  console.log(line);
}
function screen(page, name) {
  return page.screenshot({ path: path.join(screens, `final_execution_${step}_${name}.png`) });
}
const wait = (ms) => new Promise(resolve => setTimeout(resolve, ms));
async function until(condition) {
  for (let i = 0; i < 200; i++) {
    if (await condition()) return;
    await wait(25);
  }
  throw new Error('Condition was not reached within 5 seconds');
}
async function main() {
  fs.mkdirSync(screens, { recursive: true });
  fs.writeFileSync(logPath, '');
  const browser = await (fs.existsSync(firefox.executablePath()) ? firefox : chromium).launch();
  try {
    const live = await browser.newPage({ viewport });
    const routes = ['/login','/products','/products/demo','/jobs/new','/jobs/job_fixture','/history','/account','/admin/users','/admin/jobs','/admin/jobs/demo','/admin/overview','/admin/audit'];
    const statuses = [];
    for (const route of routes) {
      const response = await live.goto(url + route);
      const heading = await live.locator('h1').first().innerText();
      statuses.push([route, response.status(), live.url().slice(url.length), heading]);
    }
    log(`Web ${url} (${browser.browserType().name()}) 路由结果: ${JSON.stringify(statuses)}`);
    await live.close();
    const page = await browser.newPage({ viewport });
    page.setDefaultTimeout(5000);
    await page.clock.install();
    const requests = [];
    let state = 'queued';
    let downloads = 0;
    await page.route('**/api/generation-jobs/job_fixture/outputs/**', route => route.fulfill({ body: png, contentType: 'image/png' }));
    await page.route('**/api/generation-jobs/job_fixture/download', route => {
      downloads++;
      return route.fulfill({ body: 'fixture ZIP endpoint', headers: { 'content-type': 'application/zip', 'content-disposition': 'attachment; filename="fixture.zip"' } });
    });
    await page.route(jobApi, route => {
      requests.push(route.request().headers()['if-none-match'] ?? null);
      if (state === 'unchanged') return route.fulfill({ status: 304 });
      const job = state === 'queued' ? { ...fixture, status: 'queued', queue: { position: 2, estimatedWaitSeconds: 20 }, finishedAt: null,
        outputs: fixture.outputs.map(output => ({ ...output, status: 'queued', currentVersionId: null, versions: [], error: null })) } : fixture;
      return route.fulfill({ json: job, headers: { etag: state === 'queued' ? '"queued-1"' : '"partial-2"' } });
    });
    assert.equal((await page.goto(url + '/jobs/job_fixture')).status(), 200);
    await page.getByText('队列第 2 位 · 约 20 秒').waitFor();
    assert.equal(await page.locator('.job-timeline li').count(), 5);
    assert.equal(await page.locator('.result-card').count(), 4);
    log(`排队：有队列位次、等待和五阶段/四槽位；取消按钮数 ${await page.getByRole('button', {name: /取消任务|取消排队/}).count()}。`);
    await screen(page, 'queued');
    state = 'unchanged';
    await page.clock.runFor(2050);
    await until(() => requests.length === 2);
    assert.equal(requests[1], '"queued-1"');
    await page.getByText('队列第 2 位 · 约 20 秒').waitFor();
    await page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' }); document.dispatchEvent(new Event('visibilitychange')); });
    await page.clock.runFor(6000);
    assert.equal(requests.length, 2);
    state = 'partial';
    await page.evaluate(() => { delete document.visibilityState; document.dispatchEvent(new Event('visibilitychange')); });
    await page.getByRole('heading', { name: '部分完成' }).waitFor();
    assert.equal(requests[2], '"queued-1"');
    assert.equal(await page.getByRole('link', { name: '下载原图' }).count(), 3);
    log(`2 秒轮询带 If-None-Match 接收 304 并保留画面，隐藏暂停、恢复立即读取；部分完成有 3 张下载、失败提示 ${JSON.stringify(await page.locator('.result-error-copy').innerText())}，单张重试按钮数 ${await page.getByRole('button', { name: '重试此图' }).count()}。`);
    await screen(page, 'partial');
    await page.reload();
    await page.getByRole('heading', { name: '部分完成' }).waitFor();
    assert.equal(requests[3], null);
    const versions = page.getByRole('combobox', { name: '主体与核心卖点版本' });
    await versions.selectOption('output_1_version_1');
    const preview = page.getByRole('button', { name: '全屏预览主体与核心卖点，版本 1' });
    await preview.focus();
    await page.keyboard.press('Enter');
    const dialog = page.getByRole('dialog');
    await dialog.waitFor();
    assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), '关闭全屏预览');
    await page.keyboard.press('ArrowRight');
    await dialog.getByRole('heading', { name: '真实使用场景' }).waitFor();
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'hidden' });
    assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), '全屏预览主体与核心卖点，版本 1');
    const compare = page.getByLabel('对照槽位');
    await compare.selectOption('output_2');
    assert.equal(await page.locator('.layer-grid img').count(), 4);
    const [single] = await Promise.all([page.waitForEvent('download'), page.getByRole('link', {name:'下载原图'}).first().click()]);
    assert.equal(single.suggestedFilename(), 'ecoagent-hero-v1.png');
    const [zip] = await Promise.all([page.waitForEvent('download'), page.getByRole('link', {name:'下载整套'}).click()]);
    assert.equal(zip.suggestedFilename(), 'fixture.zip');
    assert.equal(downloads, 1);
    log('刷新后恢复部分完成；历史版本、对照槽位、键盘全屏/右键切换/Esc 归焦、单图与整套下载入口均可操作（合成测试响应，未验证真实文件或 ZIP 内容）。');
    await page.setViewportSize({ width: 390, height: 1800 });
    const layout = await page.evaluate(() => ({ width: innerWidth, content: document.documentElement.scrollWidth, grid: getComputedStyle(document.querySelector('.result-grid')).gridTemplateColumns }));
    log(`390px 任务页：${JSON.stringify(layout)}。`);
    await screen(page, 'mobile_partial');
    await page.unroute(jobApi);
    await page.route(jobApi, route => route.fulfill({ status: 403, json: { error: { code: 'FORBIDDEN', message: '无权限', requestId: 'req_fixture' } } }));
    await page.reload();
    const main = page.getByRole('main');
    await main.getByRole('link', {name: /历史/}).waitFor();
    log(`模拟 403：${await main.getByRole('heading', {level:1}).innerText()}，返回历史链接 ${await main.getByRole('link', {name:/历史/}).getAttribute('href')}。`);
    await screen(page, 'forbidden');
    log('FINAL_RESPONSE: 完成任务工作台 Mock API 交互验证；其余业务路由与真实后端不纳入通过结论。');
  } finally {
    await browser.close();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
