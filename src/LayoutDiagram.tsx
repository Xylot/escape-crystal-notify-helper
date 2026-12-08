import {useId} from 'react';
import {LAYOUT_CHOICES} from './core/questions.mjs';
import type {EntranceLayout} from './types';

// A side-on cut through the way in: the approach on the left, the entrance,
// then the area. Hatching marks every place the crystal warns, so the three
// layouts differ exactly where the plugin's behaviour differs.

export function LayoutDiagram({layout}:{layout:EntranceLayout}) {
  const id=useId().replace(/:/g,'');
  const warn=`url(#${id}-warn)`;
  const doorX=layout==='inside'?150:96;
  return <svg className={`layout-diagram is-${layout}`} viewBox="0 0 220 112" role="img" aria-label={diagramLabel(layout)}>
    <defs>
      <pattern id={`${id}-warn`} width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <rect width="7" height="7" className="diagram-warn-fill"/><line x1="0" y1="0" x2="0" y2="7" className="diagram-warn-line"/>
      </pattern>
    </defs>
    {/* Approach */}
    <rect x="8" y="34" width={88} height="56" rx="4" className={layout==='lobby'?'diagram-safe':layout==='dangerous'?'diagram-zone':'diagram-plain'} fill={layout==='dangerous'?warn:undefined}/>
    {/* Area */}
    <rect x="104" y="20" width="108" height="70" rx="5" className="diagram-zone" fill={warn}/>
    <line x1="4" x2="216" y1="90" y2="90" className="diagram-ground"/>
    {/* Entrance */}
    <g transform={`translate(${doorX} 58)`} className="diagram-door">
      {layout==='lobby'&&<circle r="17" className="diagram-door-glow"/>}
      <path d="M-8 32V-6a8 8 0 0 1 16 0V32Z"/>
    </g>
    {/* Player walking in */}
    <g transform="translate(34 62)"><g className="diagram-player"><circle cy="-10" r="5"/><path d="M0 -4V14M0 14l-6 12M0 14l6 12M-8 4h16"/></g></g>
    <path d={`M48 76H${doorX-16}`} className="diagram-path"/>
    <text x="52" y="27" textAnchor="middle" className="diagram-label">approach</text>
    <text x="158" y="13" textAnchor="middle" className="diagram-label">area</text>
  </svg>;
}
function diagramLabel(layout:EntranceLayout){
  if(layout==='inside')return 'The entrance stands inside the area. Only the area warns.';
  if(layout==='dangerous')return 'The approach and the area both warn.';
  return 'The approach is safe. Only the entrance and the area warn.';
}

/** The three ways an entrance can relate to its area, as cards. */
export default function EntranceLayoutCards({value,onChoose,disabled}:{value:EntranceLayout|null;onChoose:(layout:EntranceLayout)=>void;disabled?:boolean}) {
  return <div className="layout-cards" role="radiogroup" aria-label="How players reach the area">
    {LAYOUT_CHOICES.map(choice=><button type="button" role="radio" aria-checked={value===choice.value} disabled={disabled} key={choice.value} className={`layout-card ${value===choice.value?'is-chosen':''}`} onClick={()=>onChoose(choice.value as EntranceLayout)}>
      <LayoutDiagram layout={choice.value as EntranceLayout}/>
      <span><strong>{choice.title}</strong><small>{choice.description}</small></span>
    </button>)}
    <p className="layout-legend"><span className="legend-swatch is-warn"/>Warns <span className="legend-swatch is-safe"/>Safe <span className="legend-swatch is-door"/>Entrance</p>
  </div>;
}
