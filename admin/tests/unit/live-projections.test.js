import {describe,it,expect} from 'vitest';
import {mapOperatingTrend,mapRecordedFeatures} from '../../src/services/api-mappers.js';

describe('live chart adapters',()=>{
 it('keeps backend dates, costs and zeroes without generating missing days',()=>{
  expect(mapOperatingTrend([{day:'2026-12-03',recorded_cost_inr:0,units:4}])).toEqual([{label:'2026-12-03',cost:0,units:4}]);
  expect(mapOperatingTrend([])).toEqual([]);
 });
 it('keeps feature counts and formats recorded feature names',()=>{
  expect(mapRecordedFeatures({email_draft:3})).toEqual([{feature:'email draft',usage:3}]);
  expect(mapRecordedFeatures({})).toEqual([]);
 });
});
