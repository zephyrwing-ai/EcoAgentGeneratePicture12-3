import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import HomePage from "./page";

describe("HomePage", () => {
  it("renders the foundation content and status region", () => {
    const html = renderToStaticMarkup(<HomePage />);

    expect(html).toContain("把场景和表达交给系统。");
    expect(html).toContain("运行体检");
    expect(html).toContain("正在读取运行状态");
  });
});
