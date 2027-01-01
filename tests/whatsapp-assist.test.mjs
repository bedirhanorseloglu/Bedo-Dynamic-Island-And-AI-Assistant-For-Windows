import test from 'node:test';
import assert from 'node:assert/strict';
import { whatsappPolicy, whatsappQuery } from '../src/whatsapp/assistant.mjs';
import assist from '../electron/whatsapp-assist.cjs';
const settings = {waAi:true,waPrivate:true,waCompact:true,waGroups:true,waPriority:'Ayşe',waMuted:'Ekip',geminiApiKey:'test'};
const rows = ['Ali','Ayşe'].map(title => ({app:'WhatsApp',title,body:'Merhaba'}));
const query = (q,s=settings) => whatsappQuery(q,rows,s,true);
test('local read and scoped draft', () => {
  assert.equal(query('Son WhatsApp mesajını oku').text,'Ali\nMerhaba');
  assert.equal(query("Ayşe’nin son WhatsApp mesajını oku").text,'Ayşe\nMerhaba');
  assert.deepEqual(query('Son WhatsApp mesajına cevap hazırla').messages,[['Ali','Merhaba']]);
  assert.equal(query('WhatsApp mesajlarını özetle').messages.length,2);
  assert.equal(query('WhatsApp mesajlarını özetle',{...settings,waAi:false}).messages,undefined);
  assert.equal(query('WhatsApp mesajlarını özetle',{...settings,notifShowText:'Hide'}).messages,undefined);
  assert.match(query('WhatsApp mesajlarını özetle',{}).text, /Gemini.*kapalı/);
  assert.equal(query('WhatsApp mesajı gönder'),undefined);
});
test('priority, group mute and modes', () => {
  const n = {...rows[0],title:'Ekip',isGroup:true};
  assert.ok(whatsappPolicy(n,settings,'meeting').private);
  assert.ok(whatsappPolicy(n,settings,'game').compact);
  assert.ok(whatsappPolicy(n,settings).mute);
  assert.equal(whatsappPolicy({...n,sender:'Ayşe'},settings).mute,false);
  assert.deepEqual(whatsappPolicy({...n,app:'Mail'},settings),{});
});
test('isolated Gemini request', async () => {
  const payload = query('WhatsApp mesajlarını özetle');
  await assert.rejects(assist(payload,{},()=>['model']));
  assert.equal(await assist(payload,settings,()=>['model'],async (_,opts)=>{
    const body = JSON.parse(opts.body);
    assert.equal(body.tools,undefined);
    assert.deepEqual(JSON.parse(body.contents[0].parts[0].text),payload.messages);
    return {ok:true,json:()=>({candidates:[{content:{parts:[{text:'Özet'}]}}]})};
  }),'Özet');
});

import {notificationRequest, isWhatsAppCommand, normalizeWhatsApp} from '../src/whatsapp/assistant.mjs';
test('voice respects privacy, mode and recipient without trial switch', () => {
  const voice = {...settings,waAi:false};
  const request = {action:'read', contact:'Ayşe'};
  const get = (s,mode) => notificationRequest(request,rows,s,true,mode,true);
  assert.equal(get({...settings,notifShowText:'Hide'}).notifications,undefined);
  assert.equal(get(voice,'meeting').notifications,undefined);
  assert.equal(get({...voice,doNotDisturb:true}).notifications,undefined);
  assert.deepEqual(get(voice).notifications,[{title:'Ayşe',body:'Merhaba'}]);
  assert.equal(notificationRequest({...request,contact:'Ay'}, rows, voice,true,'normal',true).notifications,undefined);
  assert.equal(notificationRequest({action:'summary'}, Array(12).fill(rows[0]),voice,true,'normal',true).notifications.length,8);
});
test('route dictation errors and Turkish suffixes', () => {
  assert.ok(isWhatsAppCommand("whatssaoo'tan kendime deneme yaz"));
  assert.equal(normalizeWhatsApp('Vatsap aç'),'WhatsApp aç');
  assert.ok(query("WhatsApp'taki son mesajı oku").text.includes('Ali'));
});
