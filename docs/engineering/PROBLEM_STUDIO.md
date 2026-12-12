# Problem Studio

Problem Studio is the workspace where verified Physcratic authors turn a physics question into a problem students can solve. The author works on a private draft, checks what the student will see, and decides when to publish it. Open it from **Problem Studio** in the workspace navigation or at `/dashboard/author`.

## From a question to a published problem

1. **Choose a starting point.** New problem opens a blank editor. Start a three-part problem prepares three editable parts for a longer question. Upload PDFs accepts a statement or a statement and solution. When two files are supplied, the author identifies the statement.
2. **Write and check the problem.** Add the question, parts, equations and images. Configure the answer for each part and supply the worked solution. The editor supports numerical and expression checks and manual review. The student preview lets the author read the statement and questions without exposing private grading information.
3. **Prepare publication.** In Details, set the title and relevant metadata, identify the source and complete the rights declaration. Review surfaces missing requirements and leads back to the relevant fields. PDF authoring presents its applicable controls alongside the files.
4. **Publish and return.** Publishing makes the eligible revision available to students. View published problem opens the reader. Authors can reopen working content and use the confirmation flow to remove a publication from discovery. Historical revisions and student records are retained.

## Returning to work

The library shows problems saved to the author's account. Search matches titles among loaded rows. Load more extends the search to older work. Each row identifies the problem and its state. The editor reports save status and provides recovery and conflict tools when local edits and the saved copy differ. Landing-page Recovery handles cleanup of old unused uploads, with confirmation. These are distinct tasks.

## Contest sheets and online contests

A verified author can open **Create a contest sheet**, enter a title, duration and instructions, write and reorder questions, then print, save a PDF or download text. The working sheet stays in the current browser tab for that account. Download it for a durable copy.

Organizers open **Contests → Manage contests** to select eligible problems, schedule an online round, save a contest draft and review publication. The server checks organizer permission. A downloaded sheet can be used offline without creating a hosted event.

## Three design drafts

The development gallery at `/design/problem-studio` uses synthetic content. Each draft isolates one part of the author workflow for review. Inputs in the gallery are temporary.

| Focus | Design choice | Task to try | Tradeoff |
| --- | --- | --- | --- |
| First-time author | Put the starting format before the editor and reveal the relevant first task after selection. | Choose a three-part problem, enter a question and preview it. | A returning author would need a shortcut to their library. |
| Returning author | Put searchable saved work first. Select a row to inspect its state and next action. | Find the pendulum draft and distinguish it from a publication. | Creation needs a visible secondary entry point. |
| Publication review | Pair the student-facing question with a checklist of outstanding publication requirements. | Inspect the student view, correct the missing information and recheck readiness. | This assumes a draft already exists. |

The drafts share the product's typography, spacing, native keyboard controls and responsive layouts. The review draft omits private answer values from the student view. On phones the reading and focus order follows the visual order. Review the opening task and its completion at both phone and desktop widths before selecting a direction.
