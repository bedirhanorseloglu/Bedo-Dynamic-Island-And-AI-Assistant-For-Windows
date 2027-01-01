// Shared browser assertions for the release review harness.
export async function reviewPlayer(slides, lang, standalone) {
  const q = s => document.querySelector(s);
  const delay = ms => new Promise(resolve => setTimeout(resolve,ms));
  const wait = async (fn,msg) => {
    for(let n=0;n<100;n++){
      if(fn())return;
      await delay(25);
    }
    throw Error(msg+' '+document.body.innerText.slice(-240));
  };
  await wait(()=>q('.wn-player'),'Missing player');
  if(lang==='en' && !matchMedia('(prefers-reduced-motion: reduce)').matches) throw Error('Expected reduced motion');
  if(standalone && lang==='en'){
    q('.wnp-nav button').click();
    q('.wnp-nav button:last-child').click();
    await delay(160);
  }
  if (!standalone && slides.length === 1) {
    const select = async (selector, match) => {
      q(selector).click();
      await wait(() => q('.wnp-options button'), 'Missing menu');
      const option = [...document.querySelectorAll('.wnp-options button')].find(button => match(button.textContent));
      if (!option) throw Error('Missing option');
      option.click();
      await delay(100);
    };
    await select('.wnp-toolbar > div button', text => text.startsWith('v' + slides[0].version + ' '));
    if (q('.wn-player').dataset.preset !== slides[0].preset) {
      await select('.wnp-toolbar nav div button', text => text.trim() === slides[0].title);
    }
  }
  let checked=0;
  for(const [i,{preset,title,steps}] of slides.entries()){
    await wait(()=>q('.wn-player')?.dataset.preset===preset && q('.wnp-caption h2')?.textContent===title,preset);
    q('.wn-player').scrollIntoView({block:'center'});
    await wait(()=>q('.wn-player .ris-stage'),'No scene '+preset);
    if(lang==='en') await wait(()=>q('.wn-player').dataset.step===String(steps.length-1),'Reduced motion '+preset);
    for(const k of [...steps.keys()].reverse().concat(steps.length-1)){
      const button=q('.wn-controls').children[k];
      if(button.textContent!==steps[k]) throw Error('Label '+preset+' '+button.textContent);
      button.click();
      await wait(()=>q('.wn-player')?.dataset.step===String(k) && q('.ris-stage'),'Step '+preset);
      if (preset === 'apps-view') {
        const grid = q('.wn-player .apps-lg-installed-grid');
        const item = grid?.querySelector('.apps-lg-installed-item');
        if (!item || getComputedStyle(grid).display !== 'grid' || getComputedStyle(item).display !== 'flex')
          throw Error('Installed apps lost their layout in the preview');
        if (k === steps.length - 1 && !item.classList.contains('is-added'))
          throw Error('Pinning an app did not show the result');
      }
    }
    q('.wn-replay').click();
    await wait(()=>q('.wn-player')?.dataset.step==='0','Replay '+preset);
    checked++;
    if(i+1<slides.length) q('.wnp-toolbar nav > button:last-child').click();
  }
  if (slides.length === 1) return checked;
  q('.wnp-toolbar nav > button:first-child').click();
  await wait(()=>q('.wn-player')?.dataset.preset===slides.at(-2).preset,'Previous');
  q('.wnp-toolbar nav > button:last-child').click();
  await wait(()=>q('.wn-player')?.dataset.preset===slides.at(-1).preset && q('.ris-stage'),'Reopen');
  return checked;
}

