import React from 'react';
import { FileArchive, FileAudio, FileImage, FileText, FileVideo, Presentation, Sheet } from 'lucide-react';
import './file-badge.css';

const icons = { image:FileImage, sheet:Sheet, slides:Presentation, audio:FileAudio, video:FileVideo, archive:FileArchive };
const shortLabels = { pdf:'PDF', word:'W', sheet:'X', slides:'P' };

export default function FileBadge({kind,src,hostRef}) {
  const Icon=icons[kind] || FileText;
  return <span ref={hostRef} className={'wa-art wa-'+kind} aria-hidden="true">
    {src ? <img src={src} loading="lazy" draggable={false} alt=""/> : shortLabels[kind] ?
      <span className="wa-paper"><b>{shortLabels[kind]}</b></span> : <Icon size={18}/>}
  </span>;
}

