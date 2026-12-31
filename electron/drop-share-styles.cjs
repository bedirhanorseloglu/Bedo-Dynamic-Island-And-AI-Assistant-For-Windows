// Embedded in the QR landing page so a phone needs no external assets.
module.exports = `
  :root {
    color-scheme: dark;
    --base: #101216;
    --text: #f7f8fb;
    --secondary: #b1b7c3;
    --glass: #ffffff0b;
    --edge: #ffffff17;
    --accent: #9acaff;
    --error: #ff9e9a;
    --tint: #78a8ee20;
    --side: max(16px, env(safe-area-inset-left), env(safe-area-inset-right));
  }
  @media (prefers-color-scheme: light) {
    :root {
      color-scheme: light;
      --base: #f2f4f8;
      --text: #131820;
      --secondary: #515d70;
      --glass: #ffffffa8;
      --edge: #24345317;
      --accent: #095fbb;
      --error: #ab2721;
      --tint: #a2c5ff47;
    }
  }
  * { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
  body {
    margin: auto;
    max-width: 560px;
    height: 100vh;
    height: 100dvh;
    padding: env(safe-area-inset-top) var(--side) calc(12px + env(safe-area-inset-bottom));
    display: flex;
    flex-direction: column;
    background: radial-gradient(ellipse 100% 48% at 50% 110%, var(--tint), transparent), var(--base);
    color: var(--text);
    font: 15px/1.32 -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    -webkit-font-smoothing: antialiased;
  }
  a { text-decoration: none; color: inherit; }
  button { font: inherit; cursor: pointer; border: none; }
  :focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
  .wrap { min-height: 0; flex: 1; overflow-y: auto; }
  .hdr-left, .hdr-sub, .section-title, .file-card, .file-body {
    display: flex; align-items: center;
  }
  .hdr-left { gap: 10px; padding: 20px 2px 0; }
  .hdr-title-group { display: flex; flex: 1; gap: 6px; align-items: center; justify-content: space-between; flex-wrap: wrap; }
  .hdr-title { font-size: 17px; font-weight: 650; letter-spacing: -.035em; }
  .hdr-sub { gap: 6px; font-size: 12px; color: var(--secondary); }
  .live-dot { background: #32c977; width: 7px; height: 7px; border-radius: 50%; }
  .live-dot.is-offline { background: #ef9825; }
  .robo-eyes {
    display: flex; align-items: center; justify-content: center; gap: 9px;
    width: 42px; height: 23px; border: 1px solid #ffffff36; border-radius: 55% 55% 12px 12px;
    background: linear-gradient(#343942, #101217 65%);
    box-shadow: inset 0 1px 2px #ffffff40, 0 3px 9px #0002;
  }
  .robo-eye { width: 5px; height: 10px; background: var(--eye-color); border-radius: 6px; box-shadow: 0 0 6px var(--eye-color); }
  .is-happy .robo-eye { height: 4px; width: 8px; }
  .section-title { gap: 10px; padding: 30px 2px 14px; }
  h1 { margin: 0; font-size: 31px; letter-spacing: -.045em; }
  .count-pill { font-size: 13px; font-weight: 600; background: var(--edge); color: var(--secondary); padding: 3px 9px; border-radius: 32px; }
  .list { background: var(--glass); border: 1px solid var(--edge); border-radius: 23px; overflow: hidden; }
  .file-card { padding: 0 9px 0 14px; gap: 6px; position: relative; }
  .file-card + .file-card::before { content: ''; position: absolute; inset: 0 0 auto 66px; height: 1px; background: var(--edge); }
  .file-body { flex: 1; min-width: 0; gap: 12px; padding: 14px 0; }
  .file-icon, .download { flex: none; display: grid; place-items: center; color: var(--accent); }
  .file-icon { width: 40px; height: 40px; background: var(--tint); border-radius: 12px; overflow: hidden; }
  .file-icon img { width: 40px; height: 40px; object-fit: cover; }
  svg { width: 21px; height: 21px; stroke: currentColor; fill: none; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
  .meta { min-width: 0; }
  .name { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; overflow-wrap: anywhere; font-weight: 600; letter-spacing: -.02em; }
  .sub { display: block; color: var(--secondary); font-size: 12px; margin-top: 3px; font-variant-numeric: tabular-nums; }
  .download { width: 44px; height: 44px; border-radius: 50%; background: radial-gradient(circle, var(--edge) 54%, transparent 56%); }
  .download svg { width: 18px; height: 18px; }
  .empty { text-align: center; padding: 44px 22px; }
  .empty-title { font-size: 18px; font-weight: 650; letter-spacing: -.025em; }
  .empty-sub { color: var(--secondary); max-width: 29ch; margin: 7px auto 0; font-size: 14px; }
  .dock { flex: none; padding-top: 12px; text-align: center; }
  .dock-inner { padding: 8px 8px 12px; border: 1px solid var(--edge); background: var(--glass); border-radius: 32px; box-shadow: inset 0 1px #ffffff18, 0 6px 20px #00000008; }
  .upload-card { width: 100%; min-height: 48px; border-radius: 24px; color: var(--base); background: var(--text); font-size: 16px; font-weight: 650; letter-spacing: -.02em; }
  .upload-card:disabled { opacity: .6; }
  .upload-hint, .status { font-size: 13px; color: var(--secondary); margin-top: 9px; font-variant-numeric: tabular-nums; }
  .status.is-error, .retry-btn { color: var(--error); }
  .retry-btn { background: transparent; min-height: 44px; font-weight: 600; }
  .status:not(.is-visible), .progress-track:not(.is-visible), .retry-btn:not(.is-visible) { display: none; }
  .progress-track { margin: 9px 12px 1px; height: 4px; border-radius: 5px; overflow: hidden; background: var(--edge); }
  .progress-fill { height: 100%; background: var(--accent); }
  @media (max-height: 480px) {
    .hdr-left { padding-top: 8px; }
    .section-title { padding-block: 8px; }
    h1 { font-size: 22px; }
    .upload-hint { display: none; }
    .dock-inner { padding: 4px; }
  }
  @media (prefers-reduced-motion: no-preference) {
    .file-card, .empty { animation: arrive 220ms cubic-bezier(.22,1,.36,1); }
    .is-happy { animation: nod 360ms ease-in-out; }
    .robo-eye { transition: height 160ms, width 160ms; }
    .progress-fill { transition: width 120ms linear; }
    .upload-card, .download { transition: transform 140ms ease; }
    .upload-card:active, .download:active { transform: scale(.97); }
  }
  @keyframes arrive { from { opacity: 0; transform: translateY(5px); } }
  @keyframes nod { 35% { transform: translateY(3px) scaleY(.92); } 70% { transform: translateY(-1px); } }
`;
