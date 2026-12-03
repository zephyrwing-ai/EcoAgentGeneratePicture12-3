import { SystemStatusPanel } from "../components/system-status-panel";

export default function HomePage() {
  return (
    <main className="shell">
      <header className="masthead">
        <a className="wordmark" href="/" aria-label="EcoAgent 首页">
          <span className="wordmark-mark" aria-hidden="true">
            EA
          </span>
          <span>EcoAgent</span>
        </a>

        <a className="foundation-tag" href="/products">
          <span className="foundation-dot" aria-hidden="true" />
          进入商品工作台
        </a>
      </header>

      <section className="hero" aria-labelledby="page-title">
        <p className="eyebrow">箱包电商图片工作台</p>
        <h1 id="page-title">
          保留真实商品，
          <br />
          把场景和表达交给系统。
        </h1>
        <p className="hero-copy">
          本地运行的生产底座已经接上 Web、API、Worker、PostgreSQL
          与私有对象存储。后续切片会在这里完成商品录入、提示词确认与四图生成。
        </p>
      </section>

      <section className="status-section" aria-labelledby="status-title">
        <div className="section-heading">
          <p className="eyebrow">Live system</p>
          <h2 id="status-title">运行体检</h2>
          <p>
            浏览器只请求本站同源 <code>/api</code>，由 Web 服务转发到内部 API。
          </p>
        </div>
        <SystemStatusPanel />
      </section>

      <section className="principles" aria-label="系统原则">
        <article>
          <span className="principle-index">01</span>
          <h3>真实主体</h3>
          <p>商品外观、结构、材质和标识在后续生成链中保持参考图来源。</p>
        </article>
        <article>
          <span className="principle-index">02</span>
          <h3>确定性交付</h3>
          <p>参数、价格和中文文案由结构化资料驱动，使用可复现的渲染规则。</p>
        </article>
        <article>
          <span className="principle-index">03</span>
          <h3>私有素材</h3>
          <p>原图与结果保存在应用私有对象存储，通过受控接口读取。</p>
        </article>
      </section>
    </main>
  );
}
