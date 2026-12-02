import assert from 'node:assert/strict';
import test from 'node:test';
import { isRepairTaskStage, repairTaskStages } from './workshopStages';

test('repair workflow defines seven validated stages including parts waiting', () => {
  assert.equal(repairTaskStages.length, 7);
  assert.equal(isRepairTaskStage('WAITING_PARTS'), true);
  assert.equal(isRepairTaskStage('UNKNOWN'), false);
});
