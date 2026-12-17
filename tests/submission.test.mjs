import {test} from 'node:test';
import assert from 'node:assert/strict';
import {activeSubmission,submissionScope,descriptionBody} from '../src/core/submission.mjs';

test('confirmation keeps changes from an open PR visible and counts uploads by panel',()=>{
  const preview={
    patch:'--- a/example.java\n+++ b/example.java\n@@ -1,1 +1,1 @@\n-old\n+new\n',
    changes:[{id:'A',action:'edit'},{id:'B',action:'remove'}],
    states:{A:{after:{name:'Current'}},B:{before:{name:'Earlier'}}},
    evidence:{panels:[{id:'one'},{id:'two'}]},reused:{one:'url',unrelated:'ignored'}
  };
  const scope=submissionScope(preview,['A']);
  assert.deepEqual(scope.retained,[{id:'B',name:'Earlier',action:'remove',retained:true}]);
  assert.equal(scope.encounters[0].name,'Current');
  assert.deepEqual(scope.files,['example.java']);
  assert.equal(scope.total,2);
  assert.equal(scope.uploads,1);
  assert.equal(scope.reused,1);
});

test('description preview replaces only the introduction and preserves submitted text',()=>{
  const preview={introduction:' Old ',body:'Old\n\n## Old\n\nDetails'};
  assert.equal(descriptionBody(preview,' New '),'New\n\n## Old\n\nDetails');
  assert.equal(descriptionBody({...preview,pr:{number:1}},'New'),preview.body);
});

test('every in-flight worker status prevents another submission',()=>{
  for(const status of ['working','creating-fork','uploading-screenshots','committing-code','creating-pr','updating-pr'])
    assert.equal(activeSubmission(status),true);
  for(const status of ['prepared','retry','complete','closed','merged'])assert.equal(activeSubmission(status),false);
});
