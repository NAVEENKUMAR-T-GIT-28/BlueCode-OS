"use client";
import { Check, Clock, Mail, MousePointer2, Reply, AlertCircle } from "lucide-react";
import { replyPayload, replyEvents } from "./reply-policy.mjs";
import { post } from "./outreach-api.js";
import "./MailActivity.css";

const types = {
  CREATED: ["Draft created", Clock], GENERATED: ["Draft generated", Mail],
  APPROVED: ["Draft approved", Check], SENT: ["Email sent", Mail],
  SUBMITTED: ["Submitted to Gmail", Check], SENDING: ["Sending", Clock],
  OPENED: ["Pixel loaded (may be automated)", Mail], CLICKED: ["Link requested (may be automated)", MousePointer2],
  REPLIED: ["Reply received", Reply], BOUNCED: ["Email bounced", AlertCircle],
  ADDRESS_NOT_FOUND: ["Address not found", AlertCircle], SEND_FAILED: ["Send failed", AlertCircle],
  DELIVERY_UNKNOWN: ["Delivery uncertain", AlertCircle],
};

function ReplyText({ text }) {
  const quote = text.search(/(?:^|\s)On [^\n]{5,250}?wrote:\s*(?:>|\n)|(?:^|\n)>/i);
  if (quote < 0) return <p>{text}</p>;
  return <><p>{text.slice(0, quote).trim()}</p><details><summary>Quoted email</summary><p>{text.slice(quote).trim()}</p></details></>;
}

export default function MailActivity({ record, deliveryBlocked, authorizedRecipient, connected, busy, dirty, refresh, run }) {
  const replies = new Map((record.outreach_replies ?? []).filter(r => r.provider_message_id).map(r => [r.provider_message_id, r]));
  const events = [
    { kind:"CREATED", at:record.created_at }, { kind:"GENERATED", at:record.draft_generated_at },
    { kind:"APPROVED", at:record.approved_at }, { kind:"SENT", at:record.sent_at },
  ];
  const matched = new Set();
  for (const message of (record.mail_messages ?? [])) {
    events.push({ key:message.id, kind:message.submission, at:message.submission==='SUBMITTED'?message.accepted_at:message.created_at, text:message.subject });
    for (const o of (message.mail_observations ?? [])) {
      const reply = o.kind === "REPLIED" && replies.get(o.event_key);
      if (reply) matched.add(reply.id);
      events.push({ key:message.id + o.event_key, kind:o.kind, at:o.observed_at,
        text:reply?.body || o.excerpt, eventKey:o.event_key, message });
    }
  }
  for (const r of (record.outreach_replies ?? [])) {
    if (!matched.has(r.id)) events.push({ key:r.id, kind:"REPLIED", at:r.received_at, text:r.body });
  }
  const timeline = events.filter(e => e.at).sort((a,b) => Date.parse(a.at) - Date.parse(b.at));
  return <section className="mail-activity" aria-label="Mail activity">
    <header><div><h3>Mail activity</h3><p className="field-help">Recorded events only. Submission does not confirm delivery.</p></div><button className="button button-secondary" disabled={busy || dirty} onClick={refresh}>Refresh history</button></header>
    {!timeline.length && <p>No recorded mail activity yet.</p>}
    <ol>{timeline.map(({ key, kind, at, text, message, eventKey }) => {
      const replyBlocked = deliveryBlocked || !authorizedRecipient || message?.recipient?.toLowerCase() !== authorizedRecipient;
      const [label, Icon] = types[kind] || [kind, Mail];
      return <li key={key || kind}><span className="activity-icon"><Icon size={15} aria-hidden="true"/></span>
        <div className={kind === "REPLIED" ? "activity-entry bc-incoming-message" : "activity-entry"}><header><strong>{label}</strong><time dateTime={at}>{new Date(at).toLocaleString()}</time></header>
          {text && (kind === "REPLIED" ? <ReplyText text={text}/> : <p>{text}</p>)}
          {kind === "REPLIED" && replyEvents(message,eventKey) && <details className="bc-reply-composer"><summary>Reply to {message.recipient}</summary>
            <form onSubmit={e => {
        e.preventDefault();
        const form = e.currentTarget;
        const replyBody = form.elements.reply.value.trim();
        if (busy || replyBlocked || !connected || dirty || !replyBody || !window.confirm("Send reply to " + message.recipient + "?")) return;
        form.dataset.requestId ||= crypto.randomUUID();
        run(async () => {
          const result = await post("/outreach/messages/" + message.id + "/sync", replyPayload({message,eventKey,body:replyBody,requestId:form.dataset.requestId,deliveryBlocked:replyBlocked,connected,dirty}));
          if (result?.message?.submission === "SUBMITTED") { form.reset(); delete form.dataset.requestId; }
          return result;
        });
      }}><label>Message<textarea className="input" name="reply" rows={5} disabled={busy} required maxLength={10000}/></label>
        <button className="button button-secondary" disabled={busy || dirty || replyBlocked || !connected}>Send reply</button>{replyBlocked && <p className="field-help">Load the matching qualified controlled recipient in live development before replying.</p>}</form>
          </details>}
        </div></li>;
    })}</ol>
    {(record.mail_messages ?? []).filter(m => m.thread_id||['SENDING','DELIVERY_UNKNOWN'].includes(m.submission)).map(m => <footer key={m.id}>
      <div><strong>{m.subject}</strong><small>{m.links?.length || 0} tracked {m.links?.length === 1 ? "link" : "links"}</small></div>
      <button className="button button-secondary" aria-label={"Sync Gmail thread for " + m.subject} disabled={busy || dirty || !connected}
        onClick={() => run(() => post("/outreach/messages/" + m.id + "/sync", {}))}>{m.submission==='SUBMITTED'?'Sync Gmail thread':'Check Gmail Sent'}</button></footer>)}
  </section>;
}
