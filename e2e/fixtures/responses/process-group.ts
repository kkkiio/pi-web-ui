import { fauxAssistantMessage, fauxThinking, fauxToolCall } from "@earendil-works/pi-ai";

export default [
  fauxAssistantMessage(
    [
      fauxThinking("**Inspecting the process**\n\nI will inspect the process before reporting the result."),
      fauxToolCall("bash", { command: "sleep 2 && printf 'Process check passed'" }),
    ],
    { stopReason: "toolUse" },
  ),
  fauxAssistantMessage("The process check passed."),
];

export const streamingProcessGroupResponses = [
  fauxAssistantMessage([
    fauxThinking(
      Array.from(
        { length: 28 },
        (_, index) =>
          `**Review checkpoint ${index + 1}**\nCompare the current results with the earlier observations and record any remaining questions before moving to the next check.`,
      ).join("\n\n"),
    ),
    { type: "text", text: "The review is complete." },
  ]),
];

const investigationReasoning = [
  [
    "Frame the request",
    "The user asked for a workspace validation pass, so the first job is to understand what evidence is already present before changing anything.",
  ],
  [
    "Choose an entry point",
    "I should start with the project notes rather than scanning every file blindly; that keeps the investigation focused and makes the later tool output easier to interpret.",
  ],
  [
    "Check the execution shape",
    "A shell scan can establish whether the workspace is readable, whether generated files are present, and whether there are obvious inconsistencies in the layout.",
  ],
  [
    "Preserve the user's context",
    "The validation pass should not mutate source files, so the first command needs to be read-only and cheap to rerun.",
  ],
  [
    "Look for missing pieces",
    "If the scan reports absent documentation or generated artifacts, the follow-up read should target the narrowest file that can explain the gap.",
  ],
  [
    "Compare evidence across steps",
    "The scan output alone is not enough; I need to compare it with the checked-in project note before deciding whether the workspace is healthy.",
  ],
  [
    "Keep the transcript legible",
    "Intermediate observations should be compact enough that a later synthesis can cite them without repeating every line of tool output.",
  ],
  [
    "Avoid premature edits",
    "A validation command can feel like progress even when it has not proven anything, so I should not modify files until the evidence identifies a concrete problem.",
  ],
  [
    "Watch for noisy output",
    "If the scan prints too much information, the important signal is whether the expected project files exist and whether their roles are consistent.",
  ],
  [
    "Plan the first command",
    "The shell command should print a small sequence of labeled scan lines so the transcript shows both progress and the final result without needing a large fixture repository.",
  ],
  [
    "Anticipate the follow-up",
    "After the scan completes, I should read the product note that describes the workspace artifact and compare its stated intent with what the scan observed.",
  ],
  [
    "Prepare the synthesis",
    "The final response should separate what was verified, what was not verified, and whether any user action is needed.",
  ],
  [
    "Handle ambiguous evidence",
    "If the file contents are shorter than expected, that is still useful evidence as long as the scan confirms the file is the intended baseline artifact.",
  ],
  [
    "Keep tool use proportional",
    "Two or three narrow calls are enough for this pass; broad recursive inspection would make the example noisy without adding a realistic decision point.",
  ],
  [
    "Validate before answering",
    "A final lightweight validation command can confirm that the evidence gathered from the scan and the note leads to a consistent conclusion.",
  ],
  [
    "Report plainly",
    "The answer should be concise, but it should mention the sequence of evidence so the user can trust that the conclusion came from the tool calls rather than guessing.",
  ],
]
  .map(([title, body], index) => `**${title}**\nInvestigation checkpoint ${index + 1}: ${body}`)
  .join("\n\n");

const synthesisReasoning = [
  [
    "Scan result",
    "The workspace scan completed and printed the expected sequence of labeled checks, so the workspace is readable and the basic layout probe succeeded.",
  ],
  [
    "Document result",
    "The product note exists and describes the baseline workspace artifact, which matches the assumption used by the scan.",
  ],
  [
    "Remaining risk",
    "This pass did not execute the product itself, so the conclusion should be limited to workspace structure and artifact consistency.",
  ],
  [
    "Validation choice",
    "A final command can print a compact validation verdict that ties the scan and document checks together without introducing new mutations.",
  ],
  [
    "Answer shape",
    "The final response should say that the workspace evidence is consistent, name the validation limit, and avoid unnecessary implementation detail.",
  ],
  [
    "User impact",
    "No follow-up action is needed unless the user expected this pass to modify files or run the full application.",
  ],
]
  .map(([title, body], index) => `**${title}**\nSynthesis checkpoint ${index + 1}: ${body}`)
  .join("\n\n");

const realisticProcessGroupCycle = [
  () =>
    fauxAssistantMessage(
      [
        fauxThinking(investigationReasoning),
        fauxToolCall("bash", {
          command: [
            "printf 'workspace scan starting\\n'",
            "for step in 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16 17 18; do",
            "  printf 'scan[%02d] inspected workspace evidence chunk: layout consistent\\n' \"$step\"",
            "  sleep 0.05",
            "done",
            "printf 'workspace scan complete\\n'",
          ].join("\n"),
        }),
      ],
      { stopReason: "toolUse" },
    ),
  () =>
    fauxAssistantMessage(
      [
        fauxThinking(
          "**Triage the scan output**\nThe scan completed without a structural mismatch. Before answering, I should read the small product note that the scan identified as the baseline artifact.",
        ),
        fauxToolCall("read", { path: "docs/prd/workspace-status-float.md" }),
      ],
      { stopReason: "toolUse" },
    ),
  () =>
    fauxAssistantMessage(
      [
        fauxThinking(synthesisReasoning),
        fauxToolCall("bash", {
          command: "printf 'validation: scan evidence and workspace note are consistent\\n'",
        }),
      ],
      { stopReason: "toolUse" },
    ),
  () =>
    fauxAssistantMessage(
      "I inspected the workspace in stages: first a read-only scan, then the baseline product note, and finally a compact validation check. The evidence is consistent. This did not run the full application, but no workspace follow-up is needed.",
    ),
];

export const realisticProcessGroupResponses = [...realisticProcessGroupCycle, ...realisticProcessGroupCycle];
