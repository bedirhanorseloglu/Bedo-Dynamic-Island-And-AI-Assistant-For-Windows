import React, { useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { X } from 'lucide-react';
import BedoProgress from './BedoProgress';

export default function CameraPreview({ frame, langCode, onClose, active }) {
  const tr = langCode === 'tr';
  const reduced = useReducedMotion();
  return (
    <motion.div className="bedo-v2-cam-frame"
      initial={reduced ? false : { opacity: 0, scale: 0.97 }}
      animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.22 }}>
      <CameraImage key={Boolean(frame) ? 'stream' : 'waiting'} {...{ frame, tr, active }} />
      <button type="button" className="bedo-v2-cam-close" onClick={onClose}
        aria-label={tr ? 'Kamerayı kapat' : 'Close camera'}>
        <X size={12} />
      </button>
    </motion.div>
  );
}

function CameraImage({ frame, tr, active }) {
  const [state, setState] = useState('waiting');
  return (
    <>
      {frame && <img className="bedo-v2-cam-img" src={frame} decoding="async"
        alt={tr ? 'Kamera önizlemesi' : 'Camera preview'}
        style={{ visibility: state === 'live' ? 'visible' : 'hidden' }}
        onLoad={() => setState('live')} onError={() => setState('failed')} />}
      {state === 'live' ? (
        <span className="bedo-v2-cam-badge"><i aria-hidden="true" />{tr ? 'Canlı' : 'Live'}</span>
      ) : state === 'failed' ? (
        <span role="status">{tr ? 'Görüntü alınamadı' : 'Preview unavailable'}</span>
      ) : (
        <BedoProgress active={active}>{tr ? 'Kamera açılıyor' : 'Starting camera'}</BedoProgress>
      )}
    </>
  );
}
