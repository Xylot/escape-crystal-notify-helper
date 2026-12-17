import {useLayoutEffect,useRef,useState} from 'react';
import {Icon, type IconName} from './Icons';
import type {Destination} from './EditorHeader';

type Path='encounters'|'places'|'existing';
type Topic=Destination|'start'|'share';
type Props={
  storageError:boolean; path:Path; step?:Destination; encounter?:string; coverageOnly:boolean;
  close:()=>void; browse:(path:Path)=>void; importWiki:(path:Path)=>void; drafts:()=>void;
};
const chapters:Record<Topic,[string,IconName,string]>={
  start:['Get started','compass','Choose your first encounter'],
  overview:['Overview','grid','Check what’s already covered'],
  details:['Details','file','Set the encounter rules'],
  coverage:['Coverage','map','Mark where to warn'],
  entrance:['Entrance','layers','Trace the way in'],
  review:['Review','check','Check your changes'],
  share:['Export & share','external','Share your contribution'],
};
const paths:Record<Path,[string,string]>={
  encounters:['Boss or raid','Set the rules, mark the arena and check the entrance.'],
  places:['Dungeon, minigame or area','Mark coverage and check the death rule on the same screen.'],
  existing:['Edit a supported encounter','Compare the current settings and change one section at a time.'],
};

function CoverageExample(){
  const modes=[
    ['Regions','One region covers 64 × 64 tiles. Each small square here is an 8 × 8 chunk.'],
    ['Warn only','For a small arena, select just its chunks. Clearing the last one restores whole-region warnings.'],
    ['Exclude','For a mostly dangerous region, exclude the safe chunks. Here the path along the bottom stays quiet.'],
  ];
  const [mode,setMode]=useState(0);
  return <div className="guide-example">
    <div className="guide-grid" aria-hidden="true">{Array.from({length:64},(_,i)=>
      <i key={i} data-on={mode===0||(mode===1?i%8>=2&&i%8<6&&i>=16&&i<48:i<56)}/>)}</div>
    <div><strong>Try the map tools</strong>
      <div role="group" aria-label="Example coverage">{modes.map(([name],index)=>
        <button key={name} aria-pressed={index===mode} onClick={()=>setMode(index)}>{name}</button>)}</div>
      <p aria-live="polite">{modes[mode][1]}</p><small>Purple chunks warn. This example won’t change your draft.</small>
    </div>
  </div>;
}

export default function Guide(p:Props){
  const [path,setPath]=useState(p.path);
  const editing=path==='existing', places=path==='places';
  const topics:Topic[]=['start'];
  if(editing)topics.push('overview');
  if(!places&&!(editing&&p.coverageOnly))topics.push('details');
  topics.push('coverage');
  if(editing&&p.coverageOnly)topics.push('details');
  if(!places&&!p.coverageOnly)topics.push('entrance');
  topics.push('review','share');
  const [topic,setTopic]=useState<Topic>(p.step&&topics.includes(p.step)?p.step:'start');
  const index=topics.indexOf(topic), next=topics[index+1];
  const body=useRef<HTMLDivElement>(null);
  const heading=useRef<HTMLHeadingElement>(null);
  useLayoutEffect(()=>{
    body.current?.scrollTo({top:0});
    heading.current?.focus({preventScroll:true});
  },[topic]);
  return <div className="modal-backdrop guide-backdrop">
    <section className="modal field-guide" role="dialog" aria-modal="true" aria-labelledby="guide-title">
      <aside>
        <div className="guide-brand"><Icon name="book"/>Contributor guide</div>
        <nav aria-label="Guide chapters">{topics.map(id=>
          <button key={id} aria-current={topic===id?'step':undefined} onClick={()=>setTopic(id)}>
            <Icon name={chapters[id][1]} size={17}/>{chapters[id][0]}</button>)}</nav>
        <select aria-label="Guide chapter" value={topic} onChange={e=>setTopic(e.target.value as Topic)}>
          {topics.map((id,i)=><option key={id} value={id}>{i+1}. {chapters[id][0]}</option>)}
        </select>
      </aside>
      <div className="guide-page">
        <button className="close" onClick={p.close} aria-label="Close guide"><Icon name="close" size={18}/></button>
        <div className="guide-body" ref={body}>
          <div className="guide-counter">Step {index+1} of {topics.length}{p.encounter&&' · '+p.encounter}</div>
          <h2 id="guide-title" tabIndex={-1} data-autofocus ref={heading}>{chapters[topic][2]}</h2>
          {topic==='start'&&<>
            <p>Help the Escape Crystal plugin warn players in the right places. Start with an encounter you know well enough to verify in game.</p>
            {!p.encounter?<><div className="guide-paths" role="group" aria-label="Contribution type">
              {(Object.keys(paths) as Path[]).map(id=><button key={id} aria-pressed={path===id} onClick={()=>setPath(id)}>
                <span><strong>{paths[id][0]}</strong><small>{paths[id][1]}</small></span>
                {path===id&&<Icon name="check" size={18}/>}
              </button>)}
            </div>
            <div className="guide-links">
              <button onClick={()=>p.browse(path)}><Icon name="compass" size={16}/>{editing?'Browse supported':'Find encounters needing coverage'}</button>
              {!editing&&<button onClick={()=>p.importWiki(path)}><Icon name="plus" size={16}/>Add from wiki</button>}
            </div></>:<p><strong>{paths[path][0]}</strong> · {paths[path][1]} Close the guide to return to {p.encounter}.</p>}
            <p className="guide-note">{editing?'Open a result in Supported. Use Apply changes to save each edited section to your local draft. Reopen Guide for help with your current step.':'Open a result in Needs coverage or paste a wiki URL in Add encounter. Choose a death rule for a boss or select a region for a place to start a draft.'}</p>
          </>}
          {topic==='overview'&&<>
            <p>Read the current rules and map before making changes. If another area covers this encounter, open the linked area to edit it.</p>
            <dl><dt>Open one section</dt><dd>Choose a section in the top bar. For example, if a safe room is triggering warnings, start with Coverage.</dd>
              <dt>Apply changes</dt><dd>Check your edits, then choose Apply changes to save that section to your local draft. Cancel drops the unapplied edits.</dd>
              <dt>Compare with the plugin</dt><dd>Open Review to see which settings changed. Leave unrelated settings alone.</dd></dl>
          </>}
          {topic==='details'&&<>
            <p>{editing?'Check each setting against the encounter. Apply changes when you finish.':'Answer the questions in order. Use the question names at the top to revisit earlier answers.'}</p>
            <dl><dt>Death rule</dt><dd>Check who loses hardcore status on death. Regular and group hardcore accounts can have different rules.</dd>
            {p.coverageOnly?<><dt>Encounter name</dt><dd>Check the name against the wiki and keep the spelling players will recognize.</dd></>:<>
              <dt>Crystal limit</dt><dd>Set the seconds without player input before a teleport. Leave it blank to use the plugin default. The limit applies only with an entrance and teleporting enabled.</dd>
              <dt>Side panel icon</dt><dd>Check the suggested pet. If it’s missing or incorrect, enter the item ID for the icon players should see.</dd></>}</dl>
            <p className="guide-note">If you’re unsure about a rule, check the wiki and verify it in game before sharing.</p>
          </>}
          {topic==='coverage'&&<>
            <p>Use a wiki location or jump to coordinates. Check the floor, choose Regions and click the squares containing the dangerous area. Select again to remove a region.</p>
            <CoverageExample/>
            <p><strong>Check the edges.</strong> Would a player in a safe corridor get a warning? Would a player at the far end of the room miss one? Zoom in to adjust chunks.</p>
            <p className="guide-note">{places?'Check the name and death rule alongside the map. Dungeons, minigames and other areas go straight to Review.':editing?'Choose Apply changes to keep your map edits. Use Review to compare them with the saved coverage.':'Use Sources to check the wiki locations. Keep the approach outside the arena separate for the Entrance step.'}</p>
          </>}
          {topic==='entrance'&&<>
            <p>Follow the route a player takes. Decide where the first warning should happen, then identify what they interact with.</p>
            <dl><dt>Choose a layout</dt><dd>Use Inside the area for a gate in the arena. Choose Safe lobby if only the entrance should warn, or Dangerous approach if the walk up is risky too.</dd>
              <dt>Check the approach</dt><dd>{!editing&&'Confirm whether the fight is instanced. '}If prompted, mark the approach outside the arena. Check the floor and the chunk containing the way in.</dd>
              <dt>Identify the object or NPC</dt><dd>Match the door, cave or character to its in-game ID. Check the warning behavior against the action players take.</dd></dl>
            <p className="guide-note">No entrance to configure? {editing?'Leave the entrance unchanged.':'Choose “No entrance · review the area only” to continue with coverage alone.'}</p>
          </>}
          {topic==='review'&&<>
            <p>Open Review and read the settings as a player would experience them. Return to a section to fix anything unexpected.</p>
            <dl><dt>Trace a route</dt><dd>Check a safe tile, the first dangerous tile and the far edge of the area. Verify the floor and death rule{!places&&!p.coverageOnly?' and test the way in':''}.</dd>
              <dt>Inspect the changes</dt><dd>{editing?'Compare the original values with your edits.':'Check each new setting against your sources.'} Resolve any issues shown. Ready to export means the draft passes the editor’s checks. You still need to confirm the game behavior.</dd>
              <dt>Take a break</dt><dd>{p.storageError?'Saving is paused. Download your workspace before leaving this tab.':'Drafts stay in this browser. Open My drafts to resume at the last section.'}</dd></dl>
            {!p.encounter&&<div className="guide-links"><button onClick={p.drafts}><Icon name="file" size={16}/>Open My drafts</button></div>}
          </>}
          {topic==='share'&&<>
            <p>Use Review for one encounter. For several, open Review changes and check which drafts are selected. On a phone, tap More in the editor to find it.</p>
            <dl><dt>Download proposal</dt><dd>Save a JSON copy of your changes to keep or share with a maintainer. Download patch gives you the code changes instead.</dd>
              <dt>Preview pull request</dt><dd>Sign in and prepare a preview. Check the encounters, map evidence and code, then confirm the title and introduction. Look for an existing PR number before submitting.</dd></dl>
            <p className="guide-note">After submitting, open the PR on GitHub to follow checks and feedback. If the PR option is unavailable, you can still download a proposal or patch.</p>
          </>}
        </div>
        <footer>
          {index>0&&<button onClick={()=>setTopic(topics[index-1])}><Icon name="arrow" size={15}/>Back</button>}
          {next?<button className="primary" onClick={()=>setTopic(next)}>Next · {chapters[next][0]}<Icon name="arrow" size={15}/></button>
            :<button className="primary" onClick={p.encounter?p.close:()=>p.browse(path)}>{p.encounter?'Return to editor':editing?'Browse supported':'Find an encounter'} <Icon name="arrow" size={15}/></button>}
        </footer>
      </div>
    </section>
  </div>;
}
