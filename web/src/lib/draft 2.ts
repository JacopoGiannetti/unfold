import { createJob, type NewJob } from "@/lib/api";

let draft: NewJob | null = null;
let task: Promise<{ id: string; slug: string }> | null = null;
let created: { id: string; slug: string } | null = null;

export function holdDraft(next: NewJob) {
  draft = next;
  created = null;
}

/** Una sola creazione anche se la pagina si monta due volte. In caso di errore i file restano per un nuovo tentativo. */
export function beginDraft() {
  if (task) return task;
  if (!draft) return created ? Promise.resolve(created) : null;
  const current = draft;
  task = createJob(current)
    .then((res) => {
      draft = null;
      created = res;
      return res;
    })
    .finally(() => {
      task = null;
    });
  return task;
}
