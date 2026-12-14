import { useState } from "react";
import { useNavigate } from "react-router";
import { CheckCircle2, User } from "lucide-react";
import { useRouteAnnouncer } from "@/shared/a11y/useRouteAnnouncer";
import { announce } from "@/shared/a11y/announcer";

type HomeTab = "my-exams" | "archive" | "demo-tests";

interface ExamCardData {
  id: string;
  title: string;
  statusText: string;
  statusType: "not-taken" | "completed" | "in-progress";
  startDate: string;
  endDate: string;
  timeLimit: string;
  actionText: string;
  targetUrl?: string;
}

export function DesktopHomeDemoRoute() {
  const [activeTab, setActiveTab] = useState<HomeTab>("my-exams");
  const navigate = useNavigate();

  useRouteAnnouncer(
    "Student home - LearnAble Assessment",
    "Student home"
  );

  const handleTabChange = (tab: HomeTab, tabName: string) => {
    setActiveTab(tab);
    announce(`Switched to ${tabName}`);
  };

  const todayExams: ExamCardData[] = [
    {
      id: "demo-assignment-01",
      title: "University Demo Assignment with Logins",
      statusText: "This test is not taken yet",
      statusType: "not-taken",
      startDate: "October 13, 2019 10:00 AM",
      endDate: "October 13, 2019 12:00 PM",
      timeLimit: "Time limit: 1 hours",
      actionText: "Click here to get ready",
      targetUrl: "/thi-thu",
    },
  ];

  const archiveExams: ExamCardData[] = [
    {
      id: "exam-archive-01",
      title: "Proficiency Exam - CSD201: Data Structures & Algorithms",
      statusText: "Completed • Score: 9.0/10",
      statusType: "completed",
      startDate: "September 10, 2026 08:00 AM",
      endDate: "September 10, 2026 09:30 AM",
      timeLimit: "Time limit: 90 minutes",
      actionText: "View exam result",
      targetUrl: "/ket-qua",
    },
    {
      id: "exam-archive-02",
      title: "Object-Oriented Programming Progress Test (PRO192)",
      statusText: "Completed • Score: 8.5/10",
      statusType: "completed",
      startDate: "August 24, 2026 02:00 PM",
      endDate: "August 24, 2026 03:00 PM",
      timeLimit: "Time limit: 60 minutes",
      actionText: "View exam result",
      targetUrl: "/ket-qua",
    },
  ];

  const demoTests: ExamCardData[] = [
    {
      id: "demo-practice-01",
      title: "Sample exam: Trees & Graph Algorithms",
      statusText: "Practice exam with unlimited attempts",
      statusType: "not-taken",
      startDate: "Any time",
      endDate: "Deadline: 31/12/2026",
      timeLimit: "Time limit: 30 minutes",
      actionText: "Take practice exam",
      targetUrl: "/thi-thu",
    },
    {
      id: "demo-coding-01",
      title: "Sample exam: C Programming (PRO192)",
      statusText: "Practice exam with unlimited attempts",
      statusType: "not-taken",
      startDate: "Any time",
      endDate: "Deadline: 31/12/2026",
      timeLimit: "Time limit: 60 minutes",
      actionText: "Start coding exam",
      targetUrl: "/desktop-demos/coding-workspace",
    },
    {
      id: "demo-plantuml-01",
      title: "Sample exam: PlantUML Diagrams (SWR302)",
      statusText: "Practice exam with unlimited attempts",
      statusType: "not-taken",
      startDate: "Any time",
      endDate: "Deadline: 31/12/2026",
      timeLimit: "Time limit: 60 minutes",
      actionText: "Start diagram exam",
      targetUrl: "/desktop-demos/plantuml-workspace",
    },
    {
      id: "demo-checkout-01",
      title: "Sample screen: Exam submitted & check-out",
      statusText: "Post-submission check-out preview",
      statusType: "not-taken",
      startDate: "Any time",
      endDate: "Deadline: 31/12/2026",
      timeLimit: "Lockdown & check-out controls",
      actionText: "Open check-out screen",
      targetUrl: "/desktop-demos/submission-receipt",
    },
  ];

  return (
    <div className="flex min-h-dvh flex-col bg-[#f9fbfb] text-[#18181b]">
      {/* Top Header / App Bar */}
      <header
        role="banner"
        className="sticky top-0 z-10 flex h-[68px] items-center justify-between border-b border-black/10 bg-white px-6 shadow-xs"
      >
        {/* Left: Brand Logo & Title */}
        <div className="flex items-center gap-3">
          <div className="flex size-9 items-center justify-center rounded-lg bg-[#16306e] font-bold text-white shadow-xs">
            L
          </div>
          <span className="font-heading text-lg font-bold leading-tight tracking-tight text-[#18181b]">
            LearnAble
            <span className="block text-xs font-normal text-zinc-500">
              Assessment
            </span>
          </span>
        </div>

        {/* Center: Navigation Tabs */}
        <nav aria-label="Exam sections" className="flex h-full items-center">
          <div className="flex h-full items-center">
            {/* Tab: My exams */}
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "my-exams"}
              onClick={() => handleTabChange("my-exams", "My exams")}
              className={`relative flex h-full min-w-[130px] items-center justify-center px-4 text-base font-medium transition-colors ${
                activeTab === "my-exams"
                  ? "font-semibold text-black"
                  : "text-black/70 hover:text-black"
              }`}
            >
              <span>My exams</span>
              {activeTab === "my-exams" ? (
                <div className="absolute bottom-0 left-0 right-0 h-[4px] bg-black" />
              ) : (
                <div className="absolute bottom-0 left-0 right-0 h-[1px] bg-transparent" />
              )}
            </button>

            {/* Tab: Archive */}
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "archive"}
              onClick={() => handleTabChange("archive", "Archive")}
              className={`relative flex h-full min-w-[130px] items-center justify-center px-4 text-base transition-colors ${
                activeTab === "archive"
                  ? "font-semibold text-black"
                  : "text-black/70 hover:text-black"
              }`}
            >
              <span>Archive</span>
              {activeTab === "archive" ? (
                <div className="absolute bottom-0 left-0 right-0 h-[4px] bg-black" />
              ) : (
                <div className="absolute bottom-0 left-0 right-0 h-[1px] bg-transparent" />
              )}
            </button>

            {/* Tab: Demo tests */}
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "demo-tests"}
              onClick={() => handleTabChange("demo-tests", "Demo tests")}
              className={`relative flex h-full min-w-[130px] items-center justify-center px-4 text-base transition-colors ${
                activeTab === "demo-tests"
                  ? "font-semibold text-black"
                  : "text-black/70 hover:text-black"
              }`}
            >
              <span>Demo tests</span>
              {activeTab === "demo-tests" ? (
                <div className="absolute bottom-0 left-0 right-0 h-[4px] bg-black" />
              ) : (
                <div className="absolute bottom-0 left-0 right-0 h-[1px] bg-transparent" />
              )}
            </button>
          </div>
        </nav>

        {/* Right: User Profile Avatar */}
        <div className="flex items-center gap-3">
          <button
            type="button"
            aria-label="Candidate account"
            title="Account: SV0004"
            className="flex size-[38px] items-center justify-center rounded-full bg-zinc-300 font-semibold text-zinc-700 transition-transform hover:scale-105 focus:outline-3 focus:outline-[#16306e] focus:outline-offset-2"
          >
            <User className="size-5 text-zinc-600" />
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main id="main" className="mx-auto flex w-full max-w-[660px] flex-col px-4 py-8">
        {/* Section Heading */}
        <div className="mb-4">
          <h1
            tabIndex={-1}
            className="font-heading text-base font-normal text-black/70 focus:outline-none"
          >
            {activeTab === "my-exams" && "Today’s exams"}
            {activeTab === "archive" && "Past exams & results"}
            {activeTab === "demo-tests" && "Available practice tests"}
          </h1>
        </div>

        {/* Tab 1: My exams */}
        {activeTab === "my-exams" && (
          <div className="flex flex-col gap-6">
            {todayExams.map((exam) => (
              <article
                key={exam.id}
                aria-labelledby={`exam-title-${exam.id}`}
                className="overflow-hidden rounded-lg border border-black/10 bg-white shadow-xs"
              >
                {/* 1. Header Section with Alert Banner & Title */}
                <div className="flex flex-col items-center p-5 text-center">
                  {/* Status Banner */}
                  <div className="w-full rounded bg-[#dbeafe] px-5 py-2.5 text-center">
                    <span className="text-sm font-medium text-[#1c398e]">
                      {exam.statusText}
                    </span>
                  </div>

                  {/* Title */}
                  <h2
                    id={`exam-title-${exam.id}`}
                    className="mt-4 font-heading text-lg font-medium text-black"
                  >
                    {exam.title}
                  </h2>

                  {/* Schedule Time Range */}
                  <div className="mt-2 flex flex-wrap items-center justify-center gap-2 text-base text-black">
                    <span>{exam.startDate}</span>
                    <span aria-hidden="true" className="text-zinc-400">
                      —
                    </span>
                    <span>{exam.endDate}</span>
                  </div>
                </div>

                {/* 2. Middle Section with Time Limit */}
                <div className="border-t border-black/10 py-5 text-center">
                  <p className="text-base text-black">{exam.timeLimit}</p>
                </div>

                {/* 3. Footer Action Section with Primary Button */}
                <div className="border-t border-black/10 p-5">
                  <div className="flex justify-center">
                    <button
                      type="button"
                      onClick={() => {
                        if (exam.targetUrl) {
                          navigate(exam.targetUrl);
                        }
                      }}
                      className="inline-flex min-h-[44px] items-center justify-center rounded-md bg-[#bd4d00] px-6 py-2.5 text-[15px] font-medium text-white shadow-xs transition-colors hover:bg-[#a34200] focus:outline-3 focus:outline-[#16306e] focus:outline-offset-2"
                    >
                      <span>{exam.actionText}</span>
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}

        {/* Tab 2: Archive */}
        {activeTab === "archive" && (
          <div className="flex flex-col gap-6">
            {archiveExams.map((exam) => (
              <article
                key={exam.id}
                aria-labelledby={`exam-title-${exam.id}`}
                className="overflow-hidden rounded-lg border border-black/10 bg-white shadow-xs"
              >
                <div className="flex flex-col items-center p-5 text-center">
                  <div className="w-full rounded bg-emerald-100 px-5 py-2.5 text-center">
                    <span className="flex items-center justify-center gap-1.5 text-sm font-medium text-emerald-900">
                      <CheckCircle2 className="size-4 text-emerald-700" />
                      <span>{exam.statusText}</span>
                    </span>
                  </div>

                  <h2
                    id={`exam-title-${exam.id}`}
                    className="mt-4 font-heading text-lg font-medium text-black"
                  >
                    {exam.title}
                  </h2>

                  <div className="mt-2 flex flex-wrap items-center justify-center gap-2 text-base text-zinc-600">
                    <span>{exam.startDate}</span>
                    <span aria-hidden="true" className="text-zinc-400">
                      —
                    </span>
                    <span>{exam.endDate}</span>
                  </div>
                </div>

                <div className="border-t border-black/10 py-4 text-center">
                  <p className="text-base text-zinc-700">{exam.timeLimit}</p>
                </div>

                <div className="border-t border-black/10 p-5">
                  <div className="flex justify-center">
                    <button
                      type="button"
                      onClick={() => {
                        if (exam.targetUrl) navigate(exam.targetUrl);
                      }}
                      className="inline-flex min-h-[44px] items-center justify-center rounded-md border-2 border-[#16306e] bg-white px-6 py-2.5 text-[15px] font-medium text-[#16306e] shadow-xs transition-colors hover:bg-zinc-50 focus:outline-3 focus:outline-[#16306e] focus:outline-offset-2"
                    >
                      <span>{exam.actionText}</span>
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}

        {/* Tab 3: Demo tests */}
        {activeTab === "demo-tests" && (
          <div className="flex flex-col gap-6">
            {demoTests.map((exam) => (
              <article
                key={exam.id}
                aria-labelledby={`exam-title-${exam.id}`}
                className="overflow-hidden rounded-lg border border-black/10 bg-white shadow-xs"
              >
                <div className="flex flex-col items-center p-5 text-center">
                  <div className="w-full rounded bg-purple-100 px-5 py-2.5 text-center">
                    <span className="text-sm font-medium text-purple-900">
                      {exam.statusText}
                    </span>
                  </div>

                  <h2
                    id={`exam-title-${exam.id}`}
                    className="mt-4 font-heading text-lg font-medium text-black"
                  >
                    {exam.title}
                  </h2>

                  <div className="mt-2 flex flex-wrap items-center justify-center gap-2 text-base text-zinc-600">
                    <span>{exam.startDate}</span>
                    <span aria-hidden="true" className="text-zinc-400">
                      —
                    </span>
                    <span>{exam.endDate}</span>
                  </div>
                </div>

                <div className="border-t border-black/10 py-4 text-center">
                  <p className="text-base text-zinc-700">{exam.timeLimit}</p>
                </div>

                <div className="border-t border-black/10 p-5">
                  <div className="flex justify-center">
                    <button
                      type="button"
                      onClick={() => {
                        if (exam.targetUrl) navigate(exam.targetUrl);
                      }}
                      className="inline-flex min-h-[44px] items-center justify-center rounded-md bg-[#bd4d00] px-6 py-2.5 text-[15px] font-medium text-white shadow-xs transition-colors hover:bg-[#a34200] focus:outline-3 focus:outline-[#16306e] focus:outline-offset-2"
                    >
                      <span>{exam.actionText}</span>
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
