"use client";

import { useId, useRef, useState } from "react";
import { Calculator, ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Separator } from "@/components/ui/separator";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import type { runPlainMath } from "@/lib/plain-math";
import { MathFormula } from "./math-formula";

let engine: Promise<typeof import("@/lib/plain-math")> | undefined;
function loadCalculator() {
  return engine ??= import("@/lib/plain-math").catch((error: unknown) => {
    engine = undefined;
    throw error;
  });
}

export type CalculatorFeedbackState = { error?: string; loadFailed?: boolean; value?: ReturnType<typeof runPlainMath> };

/** What one press of Calculate shows. A failed engine download never reads the expression, so it is not blamed. */
export async function calculationFeedback(
  load: () => Promise<{ runPlainMath: typeof runPlainMath }>,
  expression: string,
  bindings: string,
): Promise<CalculatorFeedbackState> {
  let calculator: { runPlainMath: typeof runPlainMath };
  try {
    calculator = await load();
  } catch {
    return { loadFailed: true, error: "Press Calculate to try again." };
  }
  try {
    return { value: calculator.runPlainMath(expression, bindings) };
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Could not read this expression." };
  }
}

export function CalculatorFeedback({ feedback }: { feedback: CalculatorFeedbackState | null }) {
  return <>
    {feedback?.error && <Alert variant="destructive"><AlertTitle>{feedback.loadFailed ? "Calculator didn't load" : "Check the expression"}</AlertTitle><AlertDescription>{feedback.error}</AlertDescription></Alert>}
    {feedback?.value && <Alert><AlertTitle>{feedback.value.result === null ? "Notation understood" : "Calculated result"}</AlertTitle><AlertDescription><MathFormula formula={`$$${feedback.value.symbol ? `${feedback.value.symbol} = ` : ""}${feedback.value.tex}$$`} /><p className="text-lg font-semibold text-foreground">{feedback.value.result === null ? `Add values for: ${feedback.value.missing.join(", ")}` : `${feedback.value.symbol ?? "result"} = ${Number(feedback.value.result.toPrecision(12))}`}</p></AlertDescription></Alert>}
  </>;
}

/**
 * `neutral` is for a page whose one accent colour belongs to another main action, such as Check answer beside it.
 * Calculate and its icon then stay neutral.
 */
export function PlainMathCheck({ neutral = false, archiveCopy = false }: { neutral?: boolean; archiveCopy?: boolean } = {}) {
  const id = useId();
  const [expression, setExpression] = useState("");
  const [bindings, setBindings] = useState("");
  const [feedback, setFeedback] = useState<CalculatorFeedbackState | null>(null);
  const [calculating, setCalculating] = useState(false);
  const generation = useRef(0);
  function clearFeedback() {
    generation.current++;
    setFeedback(null);
  }
  async function calculate() {
    const request = ++generation.current;
    setCalculating(true);
    setFeedback(null);
    try {
      const next = await calculationFeedback(loadCalculator, expression, bindings);
      if (generation.current === request) setFeedback(next);
    } finally {
      setCalculating(false);
    }
  }
  return (
    <details className="group/calculator min-w-0 rounded-lg border bg-muted/30 text-foreground" onToggle={(event) => {
      // Warm the existing engine while the user enters an equation. No UI is deferred.
      if (event.currentTarget.open) void loadCalculator().catch(() => {});
    }}>
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-lg p-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
        <span className="flex min-w-0 items-center gap-3">
          <span className={neutral ? "flex size-10 shrink-0 items-center justify-center rounded-none border bg-background text-foreground" : "flex size-10 shrink-0 items-center justify-center rounded-md bg-accent text-accent-foreground"}>
            <Calculator className="size-5" aria-hidden="true" />
          </span>
          <span className="flex min-w-0 flex-col gap-1">
            <span className="text-base font-semibold">Equation calculator</span>
            <span className="text-sm leading-relaxed text-muted-foreground">Try an equation with your own values.</span>
          </span>
        </span>
        <ChevronDown className="size-4 shrink-0 text-muted-foreground transition-transform group-open/calculator:rotate-180" aria-hidden="true" />
      </summary>
      <Separator />
      <div className="flex min-w-0 flex-col gap-4 p-4">
        <FieldGroup className="gap-4">
          <Field>
            <FieldLabel htmlFor={`${id}-expression`}>Equation</FieldLabel>
            <Input id={`${id}-expression`} value={expression} onChange={(event) => { setExpression(event.target.value); clearFeedback(); }} maxLength={350} placeholder="a = g*sin(theta)" onKeyDown={(event) => {
              // Enter calculates. It never submits a form the calculator sits in, such as the answer check.
              if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
              event.preventDefault();
              if (expression.trim() && !calculating) void calculate();
            }} enterKeyHint="go" autoCapitalize="off" autoComplete="off" spellCheck={false} />
          </Field>
          <Field>
            <FieldLabel htmlFor={`${id}-values`}>Variable values</FieldLabel>
            <Textarea id={`${id}-values`} rows={3} maxLength={2000} value={bindings} onChange={(event) => { setBindings(event.target.value); clearFeedback(); }} placeholder={"g = 9.81\ntheta = pi/6"} spellCheck={false} aria-describedby={`${id}-values-help`} />
            <FieldDescription id={`${id}-values-help`}>{archiveCopy ? "One value per line. The angles are in radians" : "Optional, one value per line. Leave blank to preview the notation."}</FieldDescription>
          </Field>
        </FieldGroup>
        <div className="flex flex-col items-start gap-2 sm:flex-row sm:items-center">
          <Button type="button" variant={neutral ? "outline" : "default"} className="min-h-11" disabled={!expression.trim() || calculating} onClick={calculate}>
            <Calculator data-icon="inline-start" />{calculating ? "Calculating…" : "Calculate"}
          </Button>
          {!archiveCopy && <p className="text-sm leading-relaxed text-muted-foreground">Angles in <strong className="font-medium text-foreground">radians</strong>. Keep units separate.</p>}
        </div>
        <div aria-live="polite" role="status" aria-busy={calculating}>
          <CalculatorFeedback feedback={feedback} />
        </div>
        <Separator />
        <div className="flex flex-col gap-2 text-sm leading-relaxed text-muted-foreground">
          {!archiveCopy && <p><strong className="font-medium text-foreground">Calculator only.</strong> Results do not check your physics or units and are not graded.</p>}
          <details>
            <summary className="flex min-h-11 cursor-pointer items-center rounded-sm font-medium underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">Supported notation</summary>
            <p className="pt-2">Use <code className="font-mono text-foreground">+ - * / ^</code>, sqrt, sin, cos, tan, log / ln, exp, abs, pi and Greek letter names.{!archiveCopy && " Parentheses control grouping."}</p>
          </details>
        </div>
      </div>
    </details>
  );
}
