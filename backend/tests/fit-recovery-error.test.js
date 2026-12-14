import test from 'node:test';
import assert from 'node:assert/strict';
import {classifyFitRecoveryError as classify} from '../src/modules/prospects/services/fit-recovery-error.js';
test('uncertain duplicate requires reconciliation',()=>{assert.equal(classify(Object.assign(Error('AI_DUPLICATE_OPERATION'),{executionState:'uncertain'})).reason,'AI_RECOVERY_UNCERTAIN');});
test('other duplicate and identity conflict are safe conflicts',()=>{for(const code of ['AI_DUPLICATE_OPERATION','AI_OPERATION_CONFLICT'])assert.equal(classify(Error(code)).conflict,true);});
test('provider failures remain unavailable and unknown details are redacted',()=>{assert.deepEqual(classify(Error('secret')), {reason:'FIT_RECOVERY_UNKNOWN',conflict:false});assert.deepEqual(classify(Error('AI_PROVIDER_ERROR')),{reason:'AI_PROVIDER_ERROR',conflict:false});});
