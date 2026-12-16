import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const source=readFileSync('src/features/outreach/Outreach.jsx','utf8');
const css=readFileSync('src/features/outreach/outreach-workspace.css','utf8');
test('outreach generation uses a modal and existing conversations take priority',()=>{
 assert.match(source,/dialog.showModal\(\)/);
 assert.match(source,/if\(page\.total>0\)/);
 assert.match(source,/handledTarget\.current=key;setGenerationOpen\(false\)/);
 assert.match(source,/router\.replace\(pathname/);
 assert.match(source,/handledTarget\.current=key;setGenerationOpen\(true\)/);
 assert.match(source,/aria-controls="outreach-generation"/);
 assert.ok(source.includes('const meeting=local&&ready.data?.localProviders?.development===true'));
 assert.ok(source.includes('const deliveryBlocked=!meeting||!testRecipient'));
});
test('outreach list search is page-local and persisted messages are read-only',()=>{
 assert.match(source,/page\.outreach\.filter/);
 assert.match(source,/bc-persisted-email/);
 assert.match(source,/aria-current=\{o.id===id/);
 assert.match(css,/grid-template-columns:minmax\(0,1fr\)/);
});

test('drawer preserves pending generation and restores trigger focus after close',()=>{
 assert.match(source,/if\(!generationLock.current\)setGenerationOpen\(false\)/);
 assert.match(source,/dialog.close\(\);generationTrigger.current\?\.focus\(\)/);
 assert.match(source,/onCancel=\{e=>\{e.preventDefault\(\);closeGeneration\(\);\}\}/);
 assert.match(css,/::backdrop/);
});

test('draft review exposes revision and separates approval from delivery',()=>{
 assert.match(source,/bc-revision-label/);
 assert.match(source,/Approval does not send email/);
 assert.match(source,/disabled=\{busy\|\|dirty\|\|!hasPersistedContent\|\|!hasValidRecipient\}/);
 assert.match(source,/bc-send-review/);
 assert.match(source,/window\.confirm/);
 assert.ok(source.includes("action:'enqueue',revisionId:revision.id,confirm:true"));
 assert.ok(source.includes('testRecipient?.address!==recipientEmail.toLowerCase()'));
 assert.ok(source.includes('recipientId:testRecipient.recipientId'));
});

test('incoming messages preserve persisted reply binding and explicit delivery lock',()=>{
 const mail=readFileSync('src/features/outreach/MailActivity.jsx','utf8');
 assert.match(mail,/bc-incoming-message/);
 assert.match(mail,/bc-reply-composer/);
 assert.match(mail,/replyEvents\(message,eventKey\)/);
 assert.match(mail,/if \(busy \|\| deliveryBlocked/);
 assert.match(mail,/Reply delivery is locked/);
 assert.match(mail,/Quoted email/);
});

test('mailbox controls are grouped separately from conversation navigation',()=>{
 assert.match(source,/<details className="panel bc-mailbox-panel">/);
 assert.match(source,/disabled=\{!liveApiEnabled\|\|disconnecting\|\|connecting\}/);
 assert.match(source,/Status unavailable/);
 assert.match(source,/Gmail submission is not confirmation of delivery/);
 assert.equal((source.match(/onClick=\{connect\}/g)||[]).length,1);
});

test('outreach narrow layout preserves keyboard targets and wraps message content',()=>{
 assert.match(css,/draft-list-item:focus-visible/);
 assert.match(css,/draft-list-item\[aria-current="true"\]/);
 assert.match(css,/max-height: min\(40dvh,320px\)/);
 assert.match(css,/mail-activity \.activity-entry p\{white-space:pre-wrap\}/);
 assert.match(css,/min-height:44px;max-width:100%;white-space:normal/);
});
