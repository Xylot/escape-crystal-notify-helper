import type {ReactNode} from 'react';
import {Crystal,Icon,type IconName} from './Icons';

type FeedbackProps={title:string; detail:string; children?:ReactNode; icon?:IconName; tone?:'error'|'loading'|'empty'};
export function Feedback({title,detail,children,icon='compass',tone='empty'}:FeedbackProps){
  return <div className="feedback" data-tone={tone}>
    <div role={tone==='error'?'alert':'status'}>
      <span className="feedback-symbol"><Icon name={tone==='loading'?'sync':icon} size={24}/></span>
      <h3>{title}</h3><p>{detail}</p>
    </div>
    {children&&<div className="feedback-actions">{children}</div>}
  </div>;
}

export type LoadIssue={source:'library'|'storage';raw?:string|null};
export function Launch({issue,retry,backup,temporary}:{issue?:LoadIssue;retry:()=>void;backup:()=>void;temporary:()=>void}){
  const storage=issue?.source==='storage';
  return <main className="app-shell launch">
    <div><div className="launch-brand"><Crystal/>Escape Crystal</div>
      <Feedback tone={issue?'error':'loading'} icon={storage?'file':'layers'}
        title={!issue?'Opening your workspace':storage?'Couldn’t open local drafts':'Couldn’t load the encounter library'}
        detail={!issue?'Loading encounter data and checking this browser for saved drafts.':storage?
          issue.raw!=null?'This browser’s saved data couldn’t be read. Download a copy before troubleshooting. A temporary session leaves that data untouched.':
          'Allow site storage in this browser and try again, or continue without local saving.':
          'The published data is unavailable and there’s no usable local copy. Check your connection and try again.'}>
        {issue&&<><button onClick={retry}><Icon name="sync" size={16}/>Try again</button>
          {issue.raw!=null&&<button onClick={backup}>Download saved data</button>}
          {storage&&<button onClick={temporary}>Continue without saving</button>}</>}
      </Feedback>
    </div>
  </main>;
}

export function Advisory({title,detail,children,warning=false}:{title:string;detail:string;children?:ReactNode;warning?:boolean}){
  return <div className="advisory" data-warning={warning}>
    <Icon name={warning?'shield':'sync'}/><div role={warning?'alert':'status'}><strong>{title}</strong> {detail}</div>
    {children&&<div className="feedback-actions">{children}</div>}
  </div>;
}
