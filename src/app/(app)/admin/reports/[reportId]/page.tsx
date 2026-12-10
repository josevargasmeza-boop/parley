import type { Metadata } from "next";
import { ReportReview } from "@/features/admin/components/report-review";

export const metadata: Metadata = { title: "Review report · Admin" };

export default async function ReportReviewPage({ params }: { params: Promise<{ reportId: string }> }) {
  const { reportId } = await params;
  return <ReportReview reportId={reportId} />;
}
