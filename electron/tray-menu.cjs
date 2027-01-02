const { t } = require('./i18n.cjs');

function trayMenuTemplate({ language, version, icon, startup, shortcuts, gpu, safe }, actions) {
  const label = key => t(language, key);
  const divider = () => ({ type: 'separator' });
  const graphics = [
    ['default', 'trayGpuDefault'],
    ['integrated', 'trayGpuIntegrated'],
    ['discrete', 'trayGpuDiscrete'],
  ].map(([value, key]) => ({
    label: label(key),
    type: 'radio',
    checked: gpu === value,
    click: () => {
      if (gpu !== value) actions.graphics({ gpuPreference: value });
    },
  }));

  return [
    { label: `Bedo   ${version}`, icon, enabled: false },
    divider(),
    {
      label: label('trayOpenIsland'),
      ...(shortcuts && { accelerator: 'CommandOrControl+Alt+T' }),
      click: actions.expand,
    },
    { label: label('trayTuckIsland'), click: actions.collapse },
    divider(),
    { label: label('traySettings'), click: () => actions.settings('home') },
    { label: label('traySetup'), click: () => actions.settings('connections') },
    {
      label: label('trayStartWithWindows'), id: 'start-with-windows',
      type: 'checkbox', checked: startup,
      click: item => actions.startup(item.checked),
    },
    {
      label: label('trayGraphicsCard'),
      submenu: [
        ...graphics,
        divider(),
        {
          label: label('traySafeGraphics'), type: 'checkbox', checked: safe,
          click: item => actions.graphics({ safeGraphics: item.checked }),
        },
      ],
    },
    divider(),
    { label: label('trayRestart'), click: actions.restart },
    { label: label('trayQuit'), click: actions.quit },
  ];
}

module.exports = { trayMenuTemplate };
