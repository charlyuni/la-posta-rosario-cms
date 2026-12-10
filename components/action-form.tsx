"use client";

import { useFormState } from "react-dom";

export type ActionState = { ok?: string; error?: string } | undefined;

/**
 * Formulario que muestra el resultado de una server action.
 * (En producción Next oculta el texto de los errores lanzados con throw,
 * por eso las acciones devuelven { ok } o { error } en lugar de lanzar.)
 */
export default function ActionForm({
  action,
  children,
  className = "",
}: {
  action: (state: ActionState, formData: FormData) => Promise<ActionState>;
  children: React.ReactNode;
  className?: string;
}) {
  const [state, formAction] = useFormState(action, undefined);
  return (
    <form action={formAction} className={className}>
      {children}
      {state?.error && (
        <p role="alert" className="basis-full rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger">
          {state.error}
        </p>
      )}
      {state?.ok && (
        <p role="status" className="basis-full rounded-lg border border-accent2/30 bg-accent2/10 p-3 text-sm text-accent2">
          {state.ok}
        </p>
      )}
    </form>
  );
}
