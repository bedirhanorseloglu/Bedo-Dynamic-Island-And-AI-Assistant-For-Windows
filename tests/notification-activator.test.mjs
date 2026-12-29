import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  decodeToastPayloadBuffer,
  isPackagedAumid,
  isSafeLaunchUri,
  isSafeLocalDocumentPath,
  extractGmailEntryLink,
  extractExecutableNameFromShortcut,
  resolveShortcutExecutableName,
  resolveShortcutToastClsid,
  extractSiteHints,
  parseToastPayloadXml,
  toastXmlMatchesNotification,
  resolveNotificationActivationPlan,
  shouldTryNativeComActivation,
  shouldTryActionCenterInvoke,
} = require('../electron/notification-activator.cjs');

test('parseToastPayloadXml extracts protocol deep-link URIs (e.g. Antigravity / VS Code)', () => {
  const xml = `<toast activationType="protocol" launch="antigravity-ide://google.google-antigravity/open-conversation?cascadeId=abc-123&amp;path=/repo"><visual></visual></toast>`;
  const parsed = parseToastPayloadXml(xml);
  assert.equal(parsed.activationType, 'protocol');
  assert.equal(
    parsed.protocolUrl,
    'antigravity-ide://google.google-antigravity/open-conversation?cascadeId=abc-123&path=/repo'
  );
  assert.equal(parsed.launch, parsed.protocolUrl);
});

test('parseToastPayloadXml extracts UWP WhatsApp chat launch payload without treating it as a URL', () => {
  const xml = `<toast launch="action=Click&amp;key=msg%3Afalse_12345%40lid_ABCD&amp;tag=12345%40lid"><visual></visual></toast>`;
  const parsed = parseToastPayloadXml(xml);
  assert.equal(parsed.protocolUrl, '');
  assert.equal(parsed.launch, 'action=Click&key=msg%3Afalse_12345%40lid_ABCD&tag=12345%40lid');

  const plan = resolveNotificationActivationPlan({
    appId: '5319275A.WhatsAppDesktop_cv1g1gvanyjgm!App',
    app: 'WhatsApp',
    xmlPayload: parsed,
  });
  assert.equal(plan.strategy, 'uwp-aumid');
  assert.equal(plan.isPackaged, true);
  assert.equal(plan.invokedArgs, 'action=Click&key=msg%3Afalse_12345%40lid_ABCD&tag=12345%40lid');
});

test('parseToastPayloadXml preserves Chromium web-push launch ID and extracts fallback origin + siteHint', () => {
  const xml = `<toast launch="1|0|Default|0|https://mail.google.com/|p#https://mail.google.com/#0#msg_42"><visual><binding template="ToastGeneric"><text>Ali Yılmaz</text><text>Toplantı notları</text></binding></visual></toast>`;
  const parsed = parseToastPayloadXml(xml);
  assert.equal(parsed.protocolUrl, '');
  assert.equal(parsed.launch, '1|0|Default|0|https://mail.google.com/|p#https://mail.google.com/#0#msg_42');
  assert.equal(parsed.fallbackUrl, 'https://mail.google.com/');

  const plan = resolveNotificationActivationPlan({
    appId: 'Chrome.UserData.Profile1',
    app: 'Google Chrome',
    title: 'Ali Yılmaz',
    body: 'Toplantı notları',
    xmlPayload: parsed,
  });
  assert.equal(plan.strategy, 'com-or-focus');
  assert.equal(plan.invokedArgs, parsed.launch);
  assert.equal(plan.fallbackUrl, 'https://mail.google.com/');
  assert.equal(plan.siteHint, 'Gmail');
});

test('parseToastPayloadXml preserves JSON launch payloads (Teams / Slack / Discord)', () => {
  const xml = `<toast launch="{&quot;type&quot;:&quot;chat&quot;,&quot;conversationId&quot;:&quot;19:abc@thread&quot;}"><visual></visual></toast>`;
  const parsed = parseToastPayloadXml(xml);
  assert.equal(parsed.launch, '{"type":"chat","conversationId":"19:abc@thread"}');
  const plan = resolveNotificationActivationPlan({
    appId: 'MSTeams_8wekyb3d8bbwe!MSTeams',
    app: 'Microsoft Teams',
    xmlPayload: parsed,
  });
  assert.equal(plan.strategy, 'uwp-aumid');
  assert.equal(plan.invokedArgs, '{"type":"chat","conversationId":"19:abc@thread"}');
});

test('parseToastPayloadXml picks protocol deep-link from <action> element when <toast launch> is empty', () => {
  const xml = `<toast><visual></visual><actions><action content="Aç" activationType="protocol" arguments="https://github.com/org/repo/pull/42"/></actions></toast>`;
  const parsed = parseToastPayloadXml(xml);
  assert.equal(parsed.protocolUrl, 'https://github.com/org/repo/pull/42');
  assert.equal(parsed.fallbackUrl, 'https://github.com/org/repo/pull/42');
});

test('isSafeLaunchUri blocks dangerous URI schemes while allowing app deep links and https', () => {
  assert.equal(isSafeLaunchUri('https://example.com/chat/1'), true);
  assert.equal(isSafeLaunchUri('antigravity-ide://open?id=1'), true);
  assert.equal(isSafeLaunchUri('whatsapp://send?phone=905551112233'), true);
  assert.equal(isSafeLaunchUri('tg://resolve?domain=news'), true);
  assert.equal(isSafeLaunchUri('file:///C:/Windows/System32/cmd.exe'), false);
  assert.equal(isSafeLaunchUri('javascript:alert(1)'), false);
  assert.equal(isSafeLaunchUri('ms-msdt:/id'), false);
  assert.equal(isPackagedAumid('5319275A.WhatsAppDesktop_cv1g1gvanyjgm!App'), true);
  assert.equal(isPackagedAumid('Microsoft.VisualStudioCode'), false);
});

test('local document paths in toast protocol launch resolve to local-file while blocking executables', () => {
  const xml = `<toast activationType="protocol" launch="C:\\Users\\Test\\Downloads\\Lecture Notes.pdf"><visual></visual></toast>`;
  const parsed = parseToastPayloadXml(xml);
  assert.equal(parsed.protocolUrl, '');
  assert.equal(parsed.localFilePath, 'C:\\Users\\Test\\Downloads\\Lecture Notes.pdf');

  const plan = resolveNotificationActivationPlan({
    appId: '5319275A.WhatsAppDesktop_cv1g1gvanyjgm!App',
    xmlPayload: parsed,
  });
  assert.equal(plan.strategy, 'local-file');
  assert.equal(plan.localFilePath, 'C:\\Users\\Test\\Downloads\\Lecture Notes.pdf');

  assert.equal(isSafeLocalDocumentPath('C:\\Users\\Test\\report.pdf'), true);
  assert.equal(isSafeLocalDocumentPath('C:\\Users\\Test\\slides.ppt'), true);
  assert.equal(isSafeLocalDocumentPath('C:\\Users\\Test\\malware.exe'), false);
  assert.equal(isSafeLocalDocumentPath('C:\\Users\\Test\\script.ps1'), false);
  assert.equal(isSafeLaunchUri('C:\\Users\\Test\\report.pdf'), false);
});

test('resolveShortcutToastClsid matches exact, profile/PWA sub-AUMIDs, and browser families', () => {
  const shortcuts = [
    { appIdLower: 'chrome', toastActivatorClsid: '{A2C6CB58-C076-425C-ACB7-6D19D64428CD}' },
    { appIdLower: 'comet.idiawiinzmid6cwujc6566rnza', toastActivatorClsid: '{7ADFC10A-CB1B-4D95-A6D2-143E62F40889}' },
    { appIdLower: 'msedge', toastActivatorClsid: '{4A749F25-A9E2-4CBE-9859-CF7B15255E14}' },
    { appIdLower: 'electron.app.antigravity', toastActivatorClsid: '{20E40E99-BADA-44FF-911E-8EB0072143CD}' },
  ];
  assert.equal(resolveShortcutToastClsid('Chrome', shortcuts), '{A2C6CB58-C076-425C-ACB7-6D19D64428CD}');
  assert.equal(resolveShortcutToastClsid('Chrome.UserData.Profile1', shortcuts), '{A2C6CB58-C076-425C-ACB7-6D19D64428CD}');
  assert.equal(resolveShortcutToastClsid('Chrome._crx_abcdefgh', shortcuts), '{A2C6CB58-C076-425C-ACB7-6D19D64428CD}');
  assert.equal(
    resolveShortcutToastClsid('Comet.IDIAWIINZMID6CWUJC6566RNZA.Profile2', shortcuts),
    '{7ADFC10A-CB1B-4D95-A6D2-143E62F40889}'
  );
  assert.equal(
    resolveShortcutToastClsid('Microsoft.MicrosoftEdge.Stable_8wekyb3d8bbwe!App', shortcuts),
    '{4A749F25-A9E2-4CBE-9859-CF7B15255E14}'
  );
});

test('extractGmailEntryLink extracts exact Gmail conversation URL and internal Bedo plans resolve cleanly', () => {
  const entry = `<title>Fatura</title><link rel="alternate" href="https://mail.google.com/mail?account_id=test@gmail.com&amp;message_id=18f0abc&amp;view=conv&amp;extsrc=atom" type="text/html"/>`;
  assert.equal(
    extractGmailEntryLink(entry),
    'https://mail.google.com/mail?account_id=test@gmail.com&message_id=18f0abc&view=conv&extsrc=atom'
  );

  const calPlan = resolveNotificationActivationPlan({ appId: 'twocode.calendar', app: 'Takvim' });
  assert.equal(calPlan.strategy, 'internal-calendar');

  const gmailFallback = resolveNotificationActivationPlan({ appId: 'com.google.gmail', app: 'Gmail' });
  assert.equal(gmailFallback.strategy, 'protocol');
  assert.equal(gmailFallback.protocolUrl, 'https://mail.google.com/');
});

test('toastXmlMatchesNotification prevents opening the wrong chat when scanning recent rows', () => {
  const ayseXml = `<toast launch="action=Click&amp;key=ayse"><visual><binding><text>Ayşe</text><text>Akşam görüşürüz</text></binding></visual></toast>`;
  assert.equal(toastXmlMatchesNotification(ayseXml, { title: 'Ayşe', body: 'Akşam görüşürüz' }), true);
  assert.equal(toastXmlMatchesNotification(ayseXml, { title: 'Ali', body: 'Dosyayı gönderdim' }), false);
  assert.equal(extractSiteHints({ title: 'New PR on github.com/org/repo' }), 'github');
  assert.equal(extractSiteHints({ url: 'https://app.brandnewservice.io/inbox/42' }), 'brandnewservice');
});

test('shortcut executable extraction and dynamic resolution work for arbitrary installed apps', () => {
  assert.equal(
    extractExecutableNameFromShortcut({ target: 'C:\\Program Files\\BrandNewApp\\NewAppClient.exe' }),
    'NewAppClient'
  );
  assert.equal(
    extractExecutableNameFromShortcut({
      target: 'C:\\Users\\Test\\AppData\\Local\\MyChat\\Update.exe',
      args: '--processStart MyChatDesktop.exe',
    }),
    'MyChatDesktop'
  );
  assert.equal(
    extractExecutableNameFromShortcut({
      target: 'C:\\Users\\Test\\AppData\\Local\\Other\\Update.exe',
      args: '--processStart "Custom Messenger.exe"',
    }),
    'Custom Messenger'
  );

  const shortcuts = [
    { nameLower: 'brand new chat', appIdLower: 'com.acme.brandnewchat', exeName: 'BrandNewChatBin' },
    { nameLower: 'custom browser', appIdLower: 'custombrowser.id123', exeName: 'cbrowser' },
  ];
  assert.equal(resolveShortcutExecutableName('com.acme.brandnewchat', '', shortcuts), 'BrandNewChatBin');
  assert.equal(resolveShortcutExecutableName('custombrowser.id123.Profile2', '', shortcuts), 'cbrowser');
  assert.equal(resolveShortcutExecutableName('', 'Brand New Chat', shortcuts), 'BrandNewChatBin');
});

test('parseToastPayloadXml extracts <header> and foreground <action> deep-link arguments while ignoring dismiss/system actions', () => {
  const headerXml = `<toast><header id="chat_99" title="Team Chat" arguments="openConversation=99"/><visual></visual></toast>`;
  const parsedHeader = parseToastPayloadXml(headerXml);
  assert.equal(parsedHeader.launch, 'openConversation=99');
  assert.equal(parsedHeader.activationType, 'foreground');

  const actionXml = `<toast><visual></visual><actions><action content="Dismiss" activationType="system" arguments="dismiss"/><action content="Mark Read" activationType="background" arguments="markAsRead"/><action content="Open Thread" arguments="threadId=42&amp;channel=dev"/></actions></toast>`;
  const parsedAction = parseToastPayloadXml(actionXml);
  assert.equal(parsedAction.launch, 'threadId=42&channel=dev');
  assert.equal(parsedAction.activationType, 'foreground');

  const contextOnlyXml = `<toast><visual></visual><actions><action content="Mute" placement="contextMenu" arguments="mute_1"/></actions></toast>`;
  assert.equal(parseToastPayloadXml(contextOnlyXml).launch, '');
});

test('decodeToastPayloadBuffer handles UTF-8 BOM and UTF-16LE XML payloads cleanly', () => {
  const sample = '<toast launch="chat=abc"><visual/></toast>';
  const utf8Bom = Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(sample, 'utf8')]);
  assert.equal(parseToastPayloadXml(decodeToastPayloadBuffer(utf8Bom)).launch, 'chat=abc');

  const utf16le = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(sample, 'utf16le')]);
  assert.equal(parseToastPayloadXml(decodeToastPayloadBuffer(utf16le)).launch, 'chat=abc');

  const utf16leNoBom = Buffer.from(sample, 'utf16le');
  assert.equal(parseToastPayloadXml(decodeToastPayloadBuffer(utf16leNoBom)).launch, 'chat=abc');
});

test('shouldTryNativeComActivation covers System Toasts, Registry Win32 apps, MSIX apps, and invokedArgs', () => {
  assert.equal(
    shouldTryNativeComActivation({ appId: 'Windows.Defender.SecurityCenter', isBrowserApp: false }),
    true
  );
  assert.equal(
    shouldTryNativeComActivation({ appId: 'Microsoft.Office.OUTLOOK.EXE.16', isBrowserApp: false }),
    true
  );
  assert.equal(
    shouldTryNativeComActivation({
      appId: 'C:/Users/Someone/AppData/Local/PowerToys/PowerToys.PowerLauncher.exe',
      isBrowserApp: false,
    }),
    true
  );
  assert.equal(
    shouldTryNativeComActivation({ appId: 'Chrome', isBrowserApp: true, shortcutClsid: '{ABC}', invokedArgs: '' }),
    false
  );
  assert.equal(
    shouldTryNativeComActivation({ appId: 'Chrome', isBrowserApp: true, invokedArgs: '1|0|Default|0|https://mail.google.com/' }),
    true
  );
});

test('shouldTryActionCenterInvoke gates universal Action Center invocation to live non-internal notifications', () => {
  assert.equal(
    shouldTryActionCenterInvoke({
      existsInActionCenter: true,
      appId: 'electron.app.Antigravity',
      title: 'Task completed',
      body: 'Ready for review',
    }),
    true
  );
  assert.equal(
    shouldTryActionCenterInvoke({
      existsInActionCenter: false,
      appId: 'electron.app.Antigravity',
      title: 'Old history item',
    }),
    false
  );
  assert.equal(
    shouldTryActionCenterInvoke({
      existsInActionCenter: true,
      appId: 'twocode.calendar',
      title: 'Meeting',
    }),
    false
  );
});
