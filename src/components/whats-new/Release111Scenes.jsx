import React from 'react';
import FocusCompactBar from '../focus/FocusCompactBar';
import { RealIslandShowcaseHost } from './RealIslandShowcaseHost';
import { AppsViewScene } from './Release110Scenes';

export function FocusTickScene({ step, langCode }) {
  const seconds = 61 - step;
  const time = ['01:01', '01:00', '00:59', '00:58'][step];
  return (
    <RealIslandShowcaseHost designWidth={340} designHeight={146} centered langCode={langCode}>
      <div style={{ width: 92, height: 26, scale: '3' }}>
        <div className="notch-morph-shell state-focus-bar style-floating size-normal">
          <div className="morph-layer layer-focus-bar is-visible">
            <FocusCompactBar timerSeconds={seconds} focusMinutes={5} formattedTime={time}/>
          </div>
        </div>
      </div>
    </RealIslandShowcaseHost>
  );
}

export function PreviewPinScene(props) {
  return <AppsViewScene {...props}/>;
}
