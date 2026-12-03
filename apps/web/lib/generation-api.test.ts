import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchGenerationJob } from "./generation-api";
import { succeededJobFixture } from "./job-test-fixture";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("fetchGenerationJob", () => {
  it("sends the stored ETag and accepts a 304 response", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 304 }));
    vi.stubGlobal("fetch", fetchMock);

    const result = await fetchGenerationJob("job_fixture", {
      etag: 'W/"job-revision-4"',
      requestId: "web_test_request_01"
    });

    expect(result.kind).toBe("not-modified");

    const request = fetchMock.mock.calls[0];
    const init = request?.[1] as RequestInit;
    const headers = init.headers as Headers;

    expect(headers.get("if-none-match")).toBe('W/"job-revision-4"');
    expect(headers.get("x-request-id")).toBe("web_test_request_01");
  });

  it("parses a complete workspace response and returns its ETag", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        Response.json(succeededJobFixture(), {
          status: 200,
          headers: {
            etag: '"job-revision-5"'
          }
        })
      )
    );

    const result = await fetchGenerationJob("job_fixture");

    expect(result.kind).toBe("found");

    if (result.kind === "found") {
      expect(result.job.outputs).toHaveLength(4);
      expect(result.etag).toBe('"job-revision-5"');
    }
  });

  it("turns an API error envelope into a permission-facing problem", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        Response.json(
          {
            error: {
              code: "FORBIDDEN",
              message: "当前账号无法查看这个任务。",
              requestId: "req_forbidden_01"
            }
          },
          { status: 403 }
        )
      )
    );

    const result = await fetchGenerationJob("job_fixture");

    expect(result.kind).toBe("problem");

    if (result.kind === "problem") {
      expect(result.problem.code).toBe("FORBIDDEN");
      expect(result.problem.status).toBe(403);
    }
  });
});
