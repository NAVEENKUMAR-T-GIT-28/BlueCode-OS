import {z} from 'zod';

// Metadata for validating the Founder policy manifest. Legal content stays in frontend.
export const currentAgreements = [
  {
    "id": "terms",
    "title": "Platform Terms, Acceptable Use & AI Usage Agreement",
    "version": "1.0",
    "sha256": "9b0fa370a341acded1aa45633a320d1ab5f3cbe870bf5bc3647b89bf3e261c8d"
  },
  {
    "id": "privacy",
    "title": "Privacy Notice, Data Processing & Data Retention Agreement",
    "version": "2026-12-02",
    "sha256": "cc8a35625914cf834cb492972f7ef3bc317b7ad3368b5aa8c43aba52f365f187"
  },
  {
    "id": "email",
    "title": "Email Outreach Authorisation & Customer Declaration",
    "version": "2026-12-02",
    "sha256": "e3e3f4dae5639a09b85c6722580758238ae1ce7987ca8bc5fb9da5a86e8ee594"
  },
  {
    "id": "billing",
    "title": "Subscription, Billing, Cancellation, Refund & Third-Party Service Policy",
    "version": "2026-12-02",
    "sha256": "63dba098adc230af625cb27e4940f591f0fcee78b0b5298237fbfb708f6c78f4"
  }
];
const consent = z.discriminatedUnion('documentId',currentAgreements.map(doc=>z.object({
  documentId:z.literal(doc.id), documentTitle:z.literal(doc.title), version:z.literal(doc.version),
  sha256:z.literal(doc.sha256), openedAt:z.string().datetime(),
  readAt:z.string().datetime(), accepted:z.literal(true), acceptedAt:z.string().datetime()
})));
export const legalConsentsSchema=z.array(consent).length(currentAgreements.length)
  .refine(items=>new Set(items.map(item=>item.documentId)).size===currentAgreements.length,
    'Accept each current agreement exactly once').refine(items=>items.every(i=>Date.parse(i.openedAt)<=Date.parse(i.readAt)&&Date.parse(i.readAt)<=Date.parse(i.acceptedAt)&&Date.parse(i.acceptedAt)<=Date.now()+60000),'Invalid agreement timestamps');

export const legalConsentsContract={type:'array',minItems:4,maxItems:4,
  description:'Exactly one acceptance for each current document ID.',items:{oneOf:currentAgreements.map(doc=>({
    type:'object',required:['documentId','documentTitle','version','openedAt','readAt','accepted','acceptedAt'],
    properties:{documentId:{type:'string',enum:[doc.id]},documentTitle:{type:'string',enum:[doc.title]},
      version:{type:'string',enum:[doc.version]},sha256:{type:'string',enum:[doc.sha256]},
      openedAt:{type:'string',format:'date-time',nullable:true},readAt:{type:'string',format:'date-time',nullable:true},
      acceptedAt:{type:'string',format:'date-time'},accepted:{type:'boolean',enum:[true]}}
  }))}};
