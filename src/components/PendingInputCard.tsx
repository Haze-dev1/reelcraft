"use client";

import { useState } from "react";
import { Check, HelpCircle, ShieldCheck, X } from "lucide-react";
import type { AnswerSubmission, SerializedPendingInput } from "@/types/chat";

interface PendingInputCardProps {
  responseId: string;
  input: SerializedPendingInput;
  disabled?: boolean;
  onSubmit: (submission: AnswerSubmission) => void;
}

export function PendingInputCard({
  responseId,
  input,
  disabled,
  onSubmit,
}: PendingInputCardProps) {
  const [selectedByQuestion, setSelectedByQuestion] = useState<Record<string, string[]>>({});
  const [textByQuestion, setTextByQuestion] = useState<Record<string, string>>({});

  if (input.status !== "pending") {
    return (
      <div className="rounded-xl border border-zinc-800/80 bg-zinc-900/50 px-3.5 py-2.5 text-xs text-zinc-400">
        {input.prompt} — <span className="font-medium capitalize text-zinc-300">{input.status}</span>
      </div>
    );
  }

  if (input.kind === "approval") {
    return (
      <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-4">
        <div className="flex items-start gap-2.5">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
          <div className="flex-1 space-y-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-amber-400">
                Approval Needed
              </p>
              <p className="mt-1 text-sm text-zinc-200">{input.prompt}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={disabled}
                onClick={() =>
                  onSubmit({
                    responseId,
                    inputRequestId: input.id,
                    answer: { kind: "approval", decision: "approve" },
                  })
                }
                className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3.5 py-1.5 text-xs font-semibold text-zinc-950 transition hover:bg-amber-400 disabled:opacity-50"
              >
                <Check className="h-3.5 w-3.5" />
                Approve &amp; Continue
              </button>
              <button
                type="button"
                disabled={disabled}
                onClick={() =>
                  onSubmit({
                    responseId,
                    inputRequestId: input.id,
                    answer: { kind: "approval", decision: "reject" },
                  })
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-3.5 py-1.5 text-xs font-medium text-zinc-300 transition hover:bg-zinc-800 disabled:opacity-50"
              >
                <X className="h-3.5 w-3.5" />
                Decline
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const questions = input.questions ?? [];

  function toggleOption(questionId: string, optionId: string, multiple: boolean) {
    setSelectedByQuestion((prev) => {
      const current = prev[questionId] ?? [];
      if (multiple) {
        const next = current.includes(optionId)
          ? current.filter((id) => id !== optionId)
          : [...current, optionId];
        return { ...prev, [questionId]: next };
      }
      return { ...prev, [questionId]: [optionId] };
    });
  }

  function handleClarificationSubmit() {
    const answers = questions.map((q) => ({
      question_id: q.id,
      selected_option_ids: selectedByQuestion[q.id] ?? [],
      ...(textByQuestion[q.id]?.trim() ? { text: textByQuestion[q.id].trim() } : {}),
    }));

    onSubmit({
      responseId,
      inputRequestId: input.id,
      answer: { kind: "answers", answers },
    });
  }

  const canSubmit = questions.every((q) => {
    const hasOption = (selectedByQuestion[q.id]?.length ?? 0) > 0;
    const hasText = Boolean(textByQuestion[q.id]?.trim());
    return hasOption || hasText;
  });

  return (
    <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-4">
      <div className="flex items-start gap-2.5">
        <HelpCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
        <div className="flex-1 space-y-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-amber-400">
              Agent Question
            </p>
            <p className="mt-1 text-sm text-zinc-200">{input.prompt}</p>
          </div>

          {questions.map((q) => {
            const selected = selectedByQuestion[q.id] ?? [];
            return (
              <div key={q.id} className="space-y-2">
                <p className="text-sm font-medium text-zinc-100">{q.text}</p>
                {q.options.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {q.options.map((opt) => {
                      const isSelected = selected.includes(opt.id);
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          disabled={disabled}
                          onClick={() => toggleOption(q.id, opt.id, q.multiple)}
                          className={`rounded-lg border px-3 py-1.5 text-left text-xs transition ${
                            isSelected
                              ? "border-amber-400 bg-amber-500/20 text-amber-100"
                              : "border-zinc-700 bg-zinc-900 text-zinc-300 hover:border-zinc-500"
                          }`}
                        >
                          <div className="font-medium">{opt.label}</div>
                          {opt.description && (
                            <div className="mt-0.5 text-[11px] text-zinc-400">
                              {opt.description}
                            </div>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
                {q.allowText && (
                  <input
                    type="text"
                    disabled={disabled}
                    value={textByQuestion[q.id] ?? ""}
                    onChange={(e) =>
                      setTextByQuestion((prev) => ({ ...prev, [q.id]: e.target.value }))
                    }
                    placeholder="Or type your own answer..."
                    className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-xs text-zinc-100 placeholder-zinc-500 focus:border-amber-500 focus:outline-none"
                  />
                )}
              </div>
            );
          })}

          <button
            type="button"
            disabled={disabled || !canSubmit}
            onClick={handleClarificationSubmit}
            className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3.5 py-1.5 text-xs font-semibold text-zinc-950 transition hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-40"
          >
            Submit Answer
          </button>
        </div>
      </div>
    </div>
  );
}
