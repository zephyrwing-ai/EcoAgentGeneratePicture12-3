const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium, firefox, expect: unused } = require(process.env.PLAYWRIGHT_MODULE);

const url = process.env.WEB_TEST_URL || 'http://127.0.0.1:33040';
const logPath = path.join(__dirname, 'final_script_log.txt');
const screens = path.join(__dirname, 'screenshots');
const endpoint = '**/api/system/status';
const viewport = { width: 1280, height: 1800 };
const wait = (ms) => new Promise(resolve => setTimeout(resolve, ms));
const until = async (condition) => {
  for (let i = 0; i < 200; i++) {
    if (await condition()) return;
    await wait(25);
  }
  throw new Error('Condition was not reached within 5 seconds');
};
let step = 0;
function log(message) {
  const line = `step ${++step} action: ${message}`;
  fs.appendFileSync(logPath, `${line}\n`);
  console.log(line);
}
function screen(page, name) {
  return page.screenshot({ path: path.join(screens, `final_execution_${step}_${name}.png`) });
}
function payload(status, requestId) {
  const checkedAt = '2026-12-03T10:00:00.000Z';
  const component = (state, latencyMs) => ({ state, latencyMs, checkedAt });
  return { status, service: 'api', version: 'fixture', startedAt: checkedAt, checkedAt, requestId,
    components: { postgres: component(status === 'down' ? 'down' : 'up', 15), objectStorage: component('up', 21), worker: component(status === 'degraded' ? 'degraded' : 'up', 5) } };
}
async function main() {
  fs.mkdirSync(screens, { recursive: true });
  fs.writeFileSync(logPath, '');
  const browserType = fs.existsSync(firefox.executablePath()) ? firefox : chromium;
  const browser = await browserType.launch({ headless: true });
  try {
    const live = await browser.newPage({ viewport });
    live.setDefaultTimeout(5000);
    const [home, statusResponse] = await Promise.all([
      live.goto(url), live.waitForResponse(res => res.url() === `${url}/api/system/status`)
    ]);
    assert.equal(home.status(), 200);
    assert.equal(statusResponse.status(), 503);
    assert.ok(statusResponse.headers()['x-request-id']);
    await live.getByText('运行状态接口暂不可用，请检查 API 容器。').waitFor();
    log(`${browserType.name()}: 首页 200；真实同源状态请求 503，带 X-Request-Id；显示可重试的错误。`);
    await screen(live, 'real_api_fallback');

    const protectedPaths = ['/login','/products','/products/00000000-0000-4000-8000-000000000001','/jobs/new','/jobs/00000000-0000-4000-8000-000000000002','/history','/account','/admin/users','/admin/jobs','/admin/jobs/00000000-0000-4000-8000-000000000002','/admin/overview','/admin/audit'];
    const results = [];
    for (const route of protectedPaths) {
      const response = await live.goto(url + route);
      const result = { route, status: response.status(), final: live.url().slice(url.length), title: await live.title() };
      results.push(result);
      log(JSON.stringify(result));
      if (route === '/history') await screen(live, 'history_route');
    }
    assert.equal(results.length, 12);
    await live.close();

    const desktop = await browser.newPage({ viewport });
    desktop.setDefaultTimeout(5000);
    await desktop.clock.install();
    let state = 'ok';
    let hits = 0;
    let unblockInitial;
    const initial = new Promise(resolve => { unblockInitial = resolve; });
    await desktop.route(endpoint, async route => {
      const id = ++hits;
      if (id === 1) await initial;
      await route.fulfill({ json: payload(state, `fixture-${id}`) });
    });
    await desktop.goto(url);
    await until(() => hits === 1);
    await desktop.getByText('正在读取运行状态').waitFor();
    log('慢响应：先展示加载状态。');
    await screen(desktop, 'loading');
    unblockInitial();
    await desktop.getByText('全部正常', { exact: true }).waitFor();
    assert.equal(await desktop.locator('.component-card').count(), 3);
    log('模拟契约正常响应：渲染全部正常及 3 张组件卡片。');
    await screen(desktop, 'ok');
    state = 'degraded';
    await desktop.clock.runFor(10001);
    if (hits === 1) await desktop.clock.runFor(50);
    await desktop.getByText('部分降级', { exact: true }).waitFor();
    assert.equal(hits, 2);
    log('虚拟时间推进 10 秒触发轮询：刷新为部分降级。');
    await desktop.evaluate(() => Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }));
    await desktop.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await desktop.clock.runFor(20000);
    assert.equal(hits, 2);
    state = 'down';
    await desktop.evaluate(() => { delete document.visibilityState; document.dispatchEvent(new Event('visibilitychange')); });
    await desktop.getByText('核心异常', { exact: true }).waitFor();
    assert.equal(hits, 3);
    log('模拟隐藏时 20 秒无请求；恢复可见立即请求并展示核心异常。');
    await screen(desktop, 'down');
    await desktop.close();

    const mobile = await browser.newPage({ viewport });
    mobile.setDefaultTimeout(5000);
    await mobile.setViewportSize({ width: 390, height: 1800 });
    let retryHits = 0;
    let finishRetry;
    const retry = new Promise(resolve => { finishRetry = resolve; });
    await mobile.route(endpoint, async route => {
      if (++retryHits === 1) {
        await route.fulfill({ status: 503, contentType: 'text/html', body: '<html>Temporary unavailable</html>' });
      } else {
        await retry;
        await route.fulfill({ json: payload('ok', 'fixture-recovered') });
      }
    });
    await mobile.goto(url);
    const retryButton = mobile.getByRole('button', { name: '重新检查' });
    await retryButton.waitFor();
    const message = await mobile.locator('.status-panel-error p').innerText();
    const dimensions = await retryButton.boundingBox();
    assert.ok(dimensions.width >= 44 && dimensions.height >= 44);
    await mobile.keyboard.press('Tab');
    assert.equal(await mobile.evaluate(() => document.activeElement.getAttribute('aria-label')), 'EcoAgent 首页');
    await mobile.keyboard.press('Tab');
    assert.equal(await mobile.evaluate(() => document.activeElement.textContent.trim()), '重新检查');
    log(`390px + 非 JSON 503：界面显示 ${JSON.stringify(message)}；Tab 抵达重试，按钮 ${Math.round(dimensions.width)}×${Math.round(dimensions.height)}。`);
    await screen(mobile, 'mobile_error_keyboard');
    await mobile.keyboard.press('Enter');
    await until(() => retryHits === 2);
    log(`键盘重试请求等待期间：disabled=${await retryButton.isDisabled()}, loading=${await mobile.getByText('正在读取运行状态').count()}, error=${await mobile.getByText('连接未建立').count()}。`);
    finishRetry();
    await mobile.getByText('全部正常', { exact: true }).waitFor();
    const layout = await mobile.evaluate(() => ({
      width: innerWidth, documentWidth: document.documentElement.scrollWidth,
      columns: getComputedStyle(document.querySelector('.component-grid')).gridTemplateColumns,
      focus: document.activeElement.tagName
    }));
    assert.equal(layout.width, 390);
    assert.equal(layout.documentWidth, 390);
    assert.equal(layout.columns.split(' ').length, 1);
    log(`键盘重试成功恢复；移动布局 ${JSON.stringify(layout)}。`);
    await screen(mobile, 'mobile_recovered');
    await mobile.close();

    const invalid = await browser.newPage({ viewport });
    invalid.setDefaultTimeout(5000);
    await invalid.route(endpoint, route => route.fulfill({ json: {} }));
    await invalid.goto(url);
    await invalid.getByText('运行状态响应不符合契约。').waitFor();
    log('合法 JSON、字段不合规：显示契约错误。');
    await invalid.close();
    log(`FINAL_RESPONSE: 路由 ${results.filter(result => result.status === 404).length}/12 返回 404；已检查状态面板 3 种状态、轮询、键盘重试和 390px。`);
  } finally {
    await browser.close();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
