import test from "node:test";
import assert from "node:assert/strict";
import {existsSync} from "node:fs";
import {LEGAL_DOCUMENTS} from "../src/legalDocuments.js";
import {createHash} from "node:crypto";
test("public and onboarding native routes exist",()=>{for(const route of ["login","about","contact","onboarding","onboarding/icp","onboarding/icp-review","onboarding/booking",...LEGAL_DOCUMENTS.map(d=>d.slug)])assert.ok(existsSync(`src/app/(public)/${route}/page.js`),route);});
test("legal document HTML matches reference archive bytes",()=>{const hashes={terms:"f741aa39e8d1a68f51259c94ad3155e765629bc17a27004e35466aa02a266739",privacy:"daa5f97df2b4c77bf056f426393dd0741dc11e7dbaedfcd65733c7380dc64951",email:"bf209a7dcca8596a97c4b5806c1cd495a4c0081872e15acf99fa10c9a915265b",billing:"b471e0e32a3597a8c9e83731383ded236c0144864ea92b9f1f0ed74651b63208"};for(const doc of LEGAL_DOCUMENTS)assert.equal(createHash("sha256").update(doc.html).digest("hex"),hashes[doc.id]);});
