export function buildTimeline(session, byId) {
  const phases = [{index:0,seconds:5,label:'Ready',ready:true,countdown:true}];
  const gaps = session.ids.length - 1;
  const base = gaps ? Math.floor(session.transitionSeconds / gaps) : 0;
  const extra = gaps ? session.transitionSeconds % gaps : 0;
  for (const [index,id] of session.ids.entries()) {
    const {pattern,pace,sequence} = byId.get(id);
    const seconds = session.exerciseSeconds[index];
    if (pattern === 'switch' || pattern === 'sequence') {
      const first = Math.ceil(seconds / 2);
      const labels = sequence || ['First side','Other side'];
      phases.push({index,seconds:first,label:labels[0]}, {index,seconds:seconds-first,label:labels[1]});
    } else {
      phases.push({index,seconds,label:pattern==='alternate' ? 'Alternate sides' : pace});
    }
    if (index<gaps) {
      const seconds = base+(index<extra?1:0);
      if (seconds>3) phases.push({index,seconds:seconds-3,label:'Transition',transition:true});
      if (seconds>0) phases.push({index,seconds:Math.min(3,seconds),label:'Next exercise',transition:true,countdown:true});
    }
  }
  return phases;
}

export function sessionRemaining(state) {
  return (state.phases[state.phase].ready ? 0 : state.remaining) + state.phases.slice(state.phase + 1).reduce((total,p)=>total+p.seconds,0);
}

export function countdownNumber(phases, index, remaining) {
  if (remaining <= 0) return null;
  const phase = phases[index];
  if (phase.countdown) return remaining;
  const next = phases[index + 1];
  const exerciseEnding = !phase.ready && !phase.transition
    && (!next || next.transition || next.index !== phase.index);
  return exerciseEnding && remaining <= 3 ? remaining : null;
}
