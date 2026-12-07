import React, { useState } from "react";
import { createRoot } from "react-dom/client";
import { MathAnswerField } from "../components/physics/math-answer-field";

/** Two maths fields as students and Studio use them: a student answer box, and a Studio equation with Backspace undo on. */
function Box({ name, undoConversions }: { name: string; undoConversions: boolean }) {
  const [value, setValue] = useState("");
  return <div className="flex flex-col gap-2">
    <label id={`${name}-label`} htmlFor={name}>{name}</label>
    <MathAnswerField id={name} labelId={`${name}-label`} value={value} onChange={setValue} symbols={["v", "g", "d"]} undoConversions={undoConversions} />
    <output data-testid={`${name}-reported`}>{value}</output>
  </div>;
}

createRoot(document.getElementById("root")!).render(<React.StrictMode>
  <main className="mx-auto flex max-w-3xl flex-col gap-6 p-4"><h1 className="text-2xl">Android delete test</h1>
    <Box name="student" undoConversions={false} />
    <Box name="studio" undoConversions />
  </main>
</React.StrictMode>);
