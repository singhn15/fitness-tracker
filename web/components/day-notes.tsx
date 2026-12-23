"use client";

import { Check } from "lucide-react";
import { useState, useTransition } from "react";
import { saveNote } from "@/app/actions";
import { ActionForm, Field, FIELD } from "@/components/action-form";
import { TAGS, type Note, type Tag } from "@/lib/notes";

const CHIP = "inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm transition-colors";

/** Tags save as they're pressed; the comment saves with its button. */
export function DayNotes({ date, note }: { date: string; note: Note | undefined }) {
  const [tags, setTags] = useState<Tag[]>(note?.tags ?? []);
  const [text, setText] = useState(note?.text ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const save = (nextTags: Tag[], nextText: string) => start(async () => setError(await saveNote(date, nextTags, nextText)));
  const toggle = (tag: Tag) => {
    const next = tags.includes(tag) ? tags.filter((t) => t !== tag) : [...tags, tag];
    setTags(next);
    save(next, text);
  };
  return (
    <div>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Tags for this day">
        {(Object.keys(TAGS) as Tag[]).map((tag) => {
          const on = tags.includes(tag);
          return (
            <button key={tag} type="button" aria-pressed={on} onClick={() => toggle(tag)}
              className={`${CHIP} ${on ? "border-blue bg-raised text-ink" : "border-line text-sub hover:bg-raised hover:text-ink"}`}>
              {on && <Check size={14} aria-hidden />}{TAGS[tag]}
            </button>
          );
        })}
      </div>
      <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); save(tags, text); }}>
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={200} aria-label="Comment" placeholder="Anything else worth remembering?" className={FIELD} />
        <button type="submit" disabled={pending || text === (note?.text ?? "")} className="shrink-0 rounded-xl border border-line px-3 py-2 text-sm transition-colors hover:bg-raised disabled:opacity-50">Save</button>
      </form>
      <p aria-live="polite" className="mt-2 min-h-5 text-sm text-sub">{error ? <span className="text-bad-text">{error}</span> : pending ? "Saving…" : ""}</p>
    </div>
  );
}

/** For a trip or an illness that lasted a while. */
export function TagSeveralDays({ action, date }: { action: (previous: string | null, form: FormData) => Promise<string | null>; date: string }) {
  return (
    <details className="text-sm">
      <summary className="cursor-pointer text-sub hover:text-ink">Tag several days at once</summary>
      <ActionForm action={action} submit="Add tag" className="mt-3 space-y-3">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Field label="Tag"><select name="tag" className={FIELD}>{Object.entries(TAGS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}</select></Field>
          <Field label="From"><input name="from" type="date" required max={date} defaultValue={date} className={FIELD} /></Field>
          <Field label="To"><input name="to" type="date" required max={date} defaultValue={date} className={FIELD} /></Field>
        </div>
      </ActionForm>
    </details>
  );
}
