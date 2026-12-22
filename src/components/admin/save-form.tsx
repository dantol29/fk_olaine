"use client";
import { useActionState, type ReactNode } from "react";
type Result = { error?: string; message?: string };
export function SaveForm({
  action,
  children,
  label = "Saglabāt",
  className = "",
  confirmText,
}: {
  action: (state: Result, data: FormData) => Promise<Result>;
  children?: ReactNode;
  label?: string;
  className?: string;
  confirmText?: string;
}) {
  const [state, submit, pending] = useActionState(action, {});
  return (
    <form
      className={className}
      action={submit}
      onSubmit={(e) => {
        if (confirmText && !window.confirm(confirmText)) e.preventDefault();
      }}
    >
      {children}
      <div className="flex flex-wrap items-center gap-3">
        <button
          disabled={pending}
          className="bg-club-red px-4 py-2 font-semibold text-white hover:bg-club-red-dark disabled:opacity-50"
        >
          {pending ? "Saglabā…" : label}
        </button>
        {state.error ? (
          <span role="alert" className="text-sm text-club-red">
            {state.error}
          </span>
        ) : (
          <span role="status" className="text-sm text-emerald-800">
            {state.message}
          </span>
        )}
      </div>
    </form>
  );
}
