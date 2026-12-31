import React from 'react';
import './link-peek.css';

export default function LinkPeek({ data, summary }) {
  return (
    <div className="peek-body">
      <div className="peek-result link-peek-host" title={data.meta?.host || data.title} dir="rtl">
        <bdi dir="ltr">{data.title}</bdi>
      </div>
      <div className="peek-detail">{summary}</div>
    </div>
  );
}
