import test from 'node:test';
import assert from 'node:assert/strict';
import {withTransferSources} from '../src/drop/transferSources.mjs';
import {transferRows} from '../src/drop/transferRows.mjs';

const file = {name:'Plan.pdf',time:300000};
const notification = {app:'WhatsApp',title:'Ayşe',body:'📄 Plan.pdf',timestamp:304000};
const source = overrides => withTransferSources([file],[{...notification,...overrides}])[0].sourceLabel;

test('direct, group and generic WhatsApp titles',()=>{
  assert.equal(source({}),'Ayşe');
  assert.equal(source({title:'Proje',body:'Ali: 📄 Plan.pdf'}),'Ali / Proje');
  assert.equal(source({title:'WhatsApp',body:'Ali: Plan.pdf'}),'Ali');
  assert.equal(source({title:'WhatsApp'}),undefined);
  assert.equal(source({title:'Ayşe @ Proje',sender:'Ayşe'}),'Ayşe @ Proje');
});
test('ignores old, unrelated, partial and hidden notifications',()=>{
  for(const patch of [{timestamp:1},{app:'Mail'},{body:'Eski Plan.pdf'},{body:''},{body:'📄 Belge'}]) {
    assert.equal(source(patch),undefined);
  }
  assert.equal(withTransferSources([file],undefined)[0].sourceLabel,undefined);
});
test('conflicting senders or duplicate file names cannot be attributed',()=>{
  assert.equal(withTransferSources([file],[notification,{...notification,title:'Ece'}])[0].sourceLabel,undefined);
  assert.ok(withTransferSources([file,{...file}],[notification]).every(row=>!row.sourceLabel));
});
test('search includes group name without changing original file data',()=>{
  const rows=withTransferSources([file],[{...notification,title:'İş Grubu'}]);
  assert.equal(transferRows(rows,'docs','iş grubu').length,1);
  assert.equal(file.sourceLabel,undefined);
});
