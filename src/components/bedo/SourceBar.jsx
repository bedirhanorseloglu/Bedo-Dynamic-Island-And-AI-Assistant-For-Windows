import React from 'react'
import { ArrowUpRight } from 'lucide-react'
import './SourceBar.css'

export default function SourceBar({ title, items, onOpen }) {
  return (
    <div className="robo-sources-bar" role="group" aria-label={title}>
      <span className="robo-sources-caption">{title}</span>
      <div className="robo-sources-chips">
        {items.map(({ id, url, label, meta }, index) => {
          const Tag = url ? 'a' : 'span'
          const props = url ? {
            href: url, target: '_blank', rel: 'noreferrer',
            onClick: event => onOpen(event, url),
          } : {}
          return (
            <Tag key={index} {...props} className="robo-source-chip"
              title={[label, meta, url].filter(Boolean).join('\n')}>
              {id && <span className="source-ref">[{id}]</span>}
              <span className="robo-source-name">{label}</span>
              {meta && <span className="source-meta">{meta}</span>}
              {url && <ArrowUpRight className="robo-source-arrow" size={11} aria-hidden="true" />}
            </Tag>
          )
        })}
      </div>
    </div>
  )
}
