"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import Making from "@/components/Making";
import ShareLink from "@/components/ShareLink";
import UsageTag from "@/components/UsageTag";
import { downloadUrl, getStatus, refreshData, resultUrl, sendEdit, startVideo, videoUrl, type ChatMessage, type JobStatus } from "@/lib/api";
import { beginDraft } from "@/lib/draft";

const LABEL: Record<string, string> = {
  queued: "Queueing the job",
  extract: "Reading the content",
  design: "Preparing the style",
  story: "Writing the story",
  scenes: "Drawing the animation",
  render: "Laying it out",
  review: "Polishing on screen",
  done: "Ready",
};

export default function Composer({ jobId }: { jobId?: string }) {
  const router = useRouter();
  const [job, setJob] = useState<JobStatus | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [videoAsked, setVideoAsked] = useState(false);
  const logRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const sawWork = useRef(false);

  useEffect(() => {
    if (jobId) return;
    const task = beginDraft();
    if (!task) { router.replace("/app/new"); return; }
    let alive = true;
    task.then(
      (res) => { if (alive) router.replace(`/app/g/${res.id}`); },
      (e) => { if (alive) setLocalError(e instanceof Error ? e.message : "Unexpected error"); },
    );
    return () => { alive = false; };
  }, [jobId, router]);

  const failed = !!localError || !!job?.error;
  const done = !!job && job.stage === "done" && !job.error;
  const working = !!job && job.stage !== "done" && !job.error;
  const visible = !!job?.result_at && !job.error;          // il risultato si vede già mentre viene rifinito
  const ready = done && visible && !sending;
  const motion = job?.product === "motion";
  const video = job?.video;
  const videoPending = videoAsked && video?.state !== "done" && video?.state !== "error";
  const recording = video?.state === "working" || videoPending;

  useEffect(() => {
    if (!jobId || failed) return;
    let stop = false;
    let timer = 0;
    const tick = async () => {
      try {
        const st = await getStatus(jobId);
        if (stop) return;
        setJob(st);
        const filming = st.video?.state === "working" || (videoAsked && st.video?.state !== "done" && st.video?.state !== "error");
        if (!st.error && (st.stage !== "done" || sending || filming)) timer = window.setTimeout(tick, 1400);
      } catch (e) {
        if (stop) return;
        if (/404|not found|non trov/i.test(e instanceof Error ? e.message : "")) { setLocalError("This item no longer exists."); return; }
        timer = window.setTimeout(tick, 2000);
      }
    };
    timer = window.setTimeout(tick, 0);
    return () => { stop = true; window.clearTimeout(timer); };
  }, [jobId, failed, sending, videoAsked, job?.stage]);

  useEffect(() => {
    if (!sending) { sawWork.current = false; return; }
    if (job && job.stage !== "done") sawWork.current = true;
    if (job?.error || (sawWork.current && job?.stage === "done")) setSending(false);
  }, [sending, job]);

  const messages: ChatMessage[] = job?.messages?.length
    ? job.messages
    : [{ role: "assistant", text: localError ?? "Sending the content. It will start taking shape in a moment.", at: 0 }];

  useEffect(() => {
    const el = logRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages.length, sending, working]);

  const label = failed
    ? (localError || job?.message || "Something stopped")
    : (job?.message || (job ? LABEL[job.stage] ?? "In progress" : jobId ? "Opening" : "Sending the content"));

  const fail = (e: unknown) => {
    setSending(false);
    setJob((j) => j ? { ...j, messages: [...(j.messages ?? []), { role: "assistant", text: e instanceof Error ? e.message : "Unexpected error", at: Date.now() / 1000 }] } : j);
  };
  const submit = async () => {
    const value = text.trim();
    if (!value || !jobId || !ready) return;
    setText(""); setSending(true); setVideoAsked(false);
    try {
      const res = await sendEdit(jobId, value);
      setJob((j) => (j ? { ...j, stage: "story", message: "Applying the change", messages: res.messages } : j));
    } catch (e) { fail(e); }
  };
  const newData = async (files: FileList | null) => {
    if (!files?.length || !jobId || !ready) return;
    setSending(true); setVideoAsked(false);
    try {
      const res = await refreshData(jobId, Array.from(files));
      setJob((j) => (j ? { ...j, stage: "render", message: "Reading the numbers from the new file", messages: res.messages } : j));
    } catch (e) { fail(e); }
  };
  const makeVideo = async () => {
    if (!jobId) return;
    setVideoAsked(true);
    try { const v = await startVideo(jobId); setJob((j) => (j ? { ...j, video: v } : j)); }
    catch (e) { setVideoAsked(false); fail(e); }
  };
  const retry = () => {
    setLocalError(null);
    const task = beginDraft();
    if (!task) { router.replace("/app/new"); return; }
    task.then((res) => router.replace(`/app/g/${res.id}`), (e) => setLocalError(e instanceof Error ? e.message : "Unexpected error"));
  };

  return (
    <div className="composer">
      <aside className="chat-pane">
        <header className="chat-head">
          <div>
            <h1>{job?.title || (motion ? "Your animation" : "Your work")}</h1>
            <p>{visible && !done ? label : motion ? "Unfold Motion" : job?.product === "report" ? "Unfold Reports" : " "}</p>
          </div>
          {job?.usage && <UsageTag usage={job.usage} />}
        </header>
        <div className="chat-log" ref={logRef}>
          {messages.map((m, i) => <p key={`${m.at}-${i}`} className={`bubble ${m.role}`}>{m.text}</p>)}
          {(working || sending || (!job && !failed)) && <p className="bubble assistant typing" aria-hidden="true"><i /><i /><i /></p>}
        </div>
        <footer className="chat-foot">
          {done && visible && jobId && (
            <div className="out">
              {motion && (
                video?.state === "done"
                  ? <div className="out-row"><a className="btn sm hot" href={videoUrl(jobId)}>Download the MP4 video</a><span className="hint">{video.seconds ? `${Math.round(video.seconds)} s · 1920×1080` : "1920×1080"}</span></div>
                  : recording
                    ? <><p className="hint">Recording the video, frame by frame.</p><div className="bar-line"><b style={{ transform: `scaleX(${Math.max(0.03, video?.progress ?? 0)})` }} /></div></>
                    : <div className="out-row"><button type="button" className="btn sm hot" onClick={makeVideo} disabled={sending}>Create the MP4 video</button><span className="hint">for PowerPoint and Keynote</span></div>
              )}
              {motion && video?.state === "error" && <p className="err">{video.error}</p>}
              {job?.bound && (
                <div className="out-row">
                  <button type="button" className="btn sm ghost" disabled={!ready} onClick={() => fileRef.current?.click()}>Update with new data</button>
                  <span className="hint">same report, numbers from the new file</span>
                  <input ref={fileRef} type="file" hidden accept=".xlsx,.xlsm,.csv,.tsv" multiple onChange={(e) => { newData(e.target.files); e.target.value = ""; }} />
                </div>
              )}
              {job?.slug && <ShareLink slug={job.slug} hasPin={!!job.has_pin} compact />}
              {!motion && <a className="link-btn" href={downloadUrl(jobId)}>Download as an HTML file</a>}
            </div>
          )}
          {failed && (
            <div className="chat-recover">
              {localError && !jobId && <button type="button" className="btn sm" onClick={retry}>Try again</button>}
              <Link className="link-btn" href="/app/new">Back to the content</Link>
            </div>
          )}
          <form className="chat-form" onSubmit={(e) => { e.preventDefault(); submit(); }}>
            <label className="sr" htmlFor="edit">Ask for a change</label>
            <textarea id="edit" rows={2} value={text} disabled={!ready}
              placeholder={ready ? (motion ? "E.g. make the warehouse check clearer" : "E.g. sort the channels by cost") : "You can write as soon as it is ready"}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); submit(); } }} />
            <button type="submit" className="btn" disabled={!ready || !text.trim()} aria-label="Send">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 19V5M6 11l6-6 6 6" /></svg>
            </button>
          </form>
        </footer>
      </aside>

      <section className="stage-pane" aria-label="Result">
        <div className={`plate${visible ? " show" : ""}`}>
          {visible && jobId && <iframe className="plate-frame" title={job?.title || "Result"} src={`${resultUrl(jobId)}?v=${job?.result_at}`} />}
          <div className={visible ? "wait-slot out" : "wait-slot"}><Making label={label} failed={failed} /></div>
        </div>
      </section>
    </div>
  );
}
