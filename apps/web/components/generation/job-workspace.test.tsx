import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { partialJobFixture, succeededJobFixture } from "../../lib/job-test-fixture";
import { JobWorkspace } from "./job-workspace";

describe("JobWorkspace", () => {
  it("renders the four-slot result workspace, versions and whole-set download", () => {
    const html = renderToStaticMarkup(
      <JobWorkspace job={succeededJobFixture()} />
    );

    expect(html).toContain("四图结果");
    expect(html).toContain("主体与核心卖点");
    expect(html).toContain("真实使用场景");
    expect(html).toContain("下载整套");
    expect(html).toContain("/api/generation-jobs/job_fixture/download");
    expect(html).toContain("逐层核对商品");
    expect(html).toContain("单张重试");
    expect(html).toContain("价格更新");
    expect(html).toContain("任务快照");
  });

  it("keeps successful images visible for a partial result and explains the failed slot", () => {
    const html = renderToStaticMarkup(
      <JobWorkspace job={partialJobFixture()} />
    );

    expect(html).toContain("部分完成");
    expect(html).toContain("3/4");
    expect(html).toContain("生成服务短时限流");
    expect(html).toContain("下载整套");
    expect(html).toContain("主体与核心卖点最终图");
  });

  it("disables whole-set download before any image is ready", () => {
    const job = succeededJobFixture();
    const queuedJob = {
      ...job,
      status: "queued" as const,
      finishedAt: null,
      queue: { position: 2, estimatedWaitSeconds: 75 },
      outputs: job.outputs.map((output) => ({
        ...output,
        status: "queued" as const,
        currentVersionId: null,
        versions: []
      }))
    };
    const html = renderToStaticMarkup(<JobWorkspace job={queuedJob} />);

    expect(html).toContain("暂无可下载结果");
    expect(html).toContain("队列第 2 位");
    expect(html).not.toContain('href="/api/generation-jobs/job_fixture/download"');
  });
});
