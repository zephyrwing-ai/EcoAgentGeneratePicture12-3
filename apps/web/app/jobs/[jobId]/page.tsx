import type { Metadata } from "next";
import { JobWorkspaceScreen } from "../../../components/generation/job-workspace-screen";

export const metadata: Metadata = {
  title: "任务结果 · EcoAgent",
  description: "查看套图进度、图片版本、图层对照与下载结果。"
};

type JobPageProps = {
  params: Promise<{
    jobId: string;
  }>;
};

export default async function JobPage({ params }: JobPageProps) {
  const { jobId } = await params;

  return <JobWorkspaceScreen jobId={jobId} key={jobId} />;
}
