import termsHtml from "./legal/terms.html?raw";
import termsFile from "./legal/terms.docx?url";
import privacyHtml from "./legal/privacy.html?raw";
import privacyFile from "./legal/privacy.docx?url";
import emailHtml from "./legal/email.html?raw";
import emailFile from "./legal/email.docx?url";
import billingHtml from "./legal/billing.html?raw";
import billingFile from "./legal/billing.docx?url";
export const LEGAL_DOCUMENTS = [
{"id": "terms", "slug": "platform-terms", "short": "Platform Terms", "title": "Platform Terms, Acceptable Use & AI Usage Agreement", "version": "1.0", "sha256": "9b0fa370a341acded1aa45633a320d1ab5f3cbe870bf5bc3647b89bf3e261c8d", "html": termsHtml, "file": termsFile },
{"id": "privacy", "slug": "privacy-policy", "short": "Privacy Policy", "title": "Privacy Notice, Data Processing & Data Retention Agreement", "version": "2026-12-02", "sha256": "cc8a35625914cf834cb492972f7ef3bc317b7ad3368b5aa8c43aba52f365f187", "html": privacyHtml, "file": privacyFile },
{"id": "email", "slug": "email-outreach-authorisation", "short": "Email Outreach Authorisation", "title": "Email Outreach Authorisation & Customer Declaration", "version": "2026-12-02", "sha256": "e3e3f4dae5639a09b85c6722580758238ae1ce7987ca8bc5fb9da5a86e8ee594", "html": emailHtml, "file": emailFile },
{"id": "billing", "slug": "subscription-policy", "short": "Subscription Policy", "title": "Subscription, Billing, Cancellation, Refund & Third-Party Service Policy", "version": "2026-12-02", "sha256": "63dba098adc230af625cb27e4940f591f0fcee78b0b5298237fbfb708f6c78f4", "html": billingHtml, "file": billingFile }
];
