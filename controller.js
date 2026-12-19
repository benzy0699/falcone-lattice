// Falcone Lattice — original fixed-point controller for the Battle.training simulation.
// Pure deterministic game logic. No third-party code or network access.
(() => {
  const Q=65536, A=4096, TAU=2*Math.PI;
  let H,W,N,map,rules,fields,goals,assign,stuck,spawn,side,valid,adj,costs;
  const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
  const angle=(x,y)=>Math.round(Math.atan2(y,x)*A/TAU+A)%A;
  const turn=(a,b)=>((b-a+A/2+A)%A)-A/2;
  const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
  const idx=(x,y)=>clamp(Math.floor(y/Q),0,H-1)*W+clamp(Math.floor(x/Q),0,W-1);
  const xy=i=>({x:(i%W+0.5)*Q,y:(Math.floor(i/W)+0.5)*Q});
  const pass=i=>i>=0&&i<N&&!!valid[i];
  function neighbors(i) {
    const a=[]; if(i%W>0)a.push(i-1);if(i%W<W-1)a.push(i+1);
    if(i>=W)a.push(i-W);if(i<N-W)a.push(i+W);return a;
  }
  function field(goal,radius=Q) {
    // Weighted reverse shortest paths. Narrow or slow cells are more expensive.
    const d=new Float64Array(N);d.fill(Infinity);
    const heap=[];
    const push=(i,p)=>{let k=heap.length;heap.push([i,p]);while(k){let par=(k-1)>>1;if(heap[par][1]<=p)break;heap[k]=heap[par];k=par;}heap[k]=[i,p];};
    const pop=()=>{const v=heap[0],last=heap.pop();if(heap.length){let k=0;while(k*2+1<heap.length){let c=k*2+1;if(c+1<heap.length&&heap[c+1][1]<heap[c][1])c++;if(last[1]<=heap[c][1])break;heap[k]=heap[c];k=c;}heap[k]=last;}return v;};
    let best=-1, bd=Infinity;
    for(let i=0;i<N;i++)if(valid[i]){let dx=(i%W+.5)*Q-goal.x,dy=(Math.floor(i/W)+.5)*Q-goal.y,dd=Math.sqrt(dx*dx+dy*dy);if(dd<bd){best=i;bd=dd;}
      if(dd<=radius){d[i]=dd/Q*0.2;push(i,d[i]);}}
    if(!heap.length&&best>=0){d[best]=0;push(best,0);}
    while(heap.length){const [i,p]=pop();if(p!==d[i])continue;
      for(const j of adj[i]){
        const slope=Math.max(0,map.heights[i]-map.heights[j])/35;
        const cost=costs[j]+slope;
        if(p+cost<d[j]){d[j]=p+cost;push(j,d[j]);}}
    }return d;
  }
  function clear(a,b) {
    const count=Math.ceil(dist(a,b)/(Q*.32));let prev=idx(a.x,a.y);
    for(let k=1;k<=count;k++){let t=k/count,i=idx(a.x+(b.x-a.x)*t,a.y+(b.y-a.y)*t);
      if(!pass(i))return false;
      if(i!==prev&&i%W!==prev%W&&Math.floor(i/W)!==Math.floor(prev/W)){
        if(!pass(Math.floor(prev/W)*W+i%W)||!pass(Math.floor(i/W)*W+prev%W))return false;
      }prev=i;
    }return true;
  }
  function next(u,f,g) {
    if(dist(u,g)<1.1*Q&&clear(u,g))return g;
    let i=idx(u.x,u.y);if(!pass(i))return g;
    let chosen=xy(i),last=i;
    for(let step=0;step<6;step++){let best=last; for(const k of adj[last])if(f[k]<f[best]-1e-5)best=k; if(best===last)break;last=best;const p=xy(last);if(!clear(u,p))break;chosen=p;}
    if(dist(u,chosen)<Q*.32&&last===i){if(clear(u,g))return g;return chosen;}
    return chosen;
  }
  function drive(u,p,speed=1){let d=dist(u,p),a=angle(p.x-u.x,p.y-u.y),err=turn(u.heading,a),spec=rules.units[u.kind];
    return {steer:Math.round(Q*clamp(err/Math.max(1,spec.turnRate),-1,1)),
      throttle:Math.round(Q*clamp((1-Math.abs(err)/950)*speed,0,1)*(d<Q*.7?clamp(d/(Q*.7),0,1):1))};}
  function roles(units,obs) {
    const living=units.filter(u=>u.alive), count=goals.map(()=>0), out={};
    const order=living.slice().sort((a,b)=>(a.kind==='apc'?-3:a.kind==='mbt'?-2:-1)-(b.kind==='apc'?-3:b.kind==='mbt'?-2:-1));
    for(const u of order){
      let best=-1,score=-Infinity;
      for(let j=0;j<goals.length;j++){
        const g=goals[j], v=fields[j][idx(u.x,u.y)], state=obs?.[j];
        if(!Number.isFinite(v))continue;
        const occupancy=count[j];
        const capture=(u.kind==='apc'?1.25:1);
        const quality=g.weight*17*capture/(1+occupancy*.68)-v*0.7
          +(state?.owner===side?3:0)+(state?.owner===1-side?2:0)
          +(assign?.[u.id]===j?10:0);
        if(quality>score){score=quality;best=j;}
      }
      if(best<0)best=0;out[u.id]=best;count[best]++;
    }return out;
  }
  function lane(u,e,units){
    if(!rules.friendlyFire)return true;
    let dx=e.x-u.x,dy=e.y-u.y,ss=dx*dx+dy*dy;
    for(const friend of units){if(friend.id===u.id||!friend.alive||friend.kind==='drone')continue;
      const p=((friend.x-u.x)*dx+(friend.y-u.y)*dy)/Math.max(1,ss);
      if(p>0&&p<1&&Math.hypot(friend.x-u.x-p*dx,friend.y-u.y-p*dy)<(rules.units[friend.kind].radius+Q*.2))return false;
    }return true;
  }
  function target(u,obs,gun){
    let best=null,quality=-Infinity;
    for(const e of obs.contacts){if(e.kind==='drone'&&rules.airCannotCapture&&!gun.antiAir)continue;
      if(!e.seenBy.includes(u.id))continue;
      const d=dist(u,e);if(d>gun.maxRange*.98||d<gun.minRange)continue;
      if(!lane(u,e,obs.units))continue;
      const priority=e.kind==='mbt'?3:e.kind==='apc'?2.6:e.kind==='missile'?2.5:e.kind==='artillery'?2:e.kind==='scout'?1.7:0.5;
      const q=priority*3+(1-e.hpFrac/Q)*4-d/gun.maxRange*5;
      if(q>quality){quality=q;best=e;}
    }return best;
  }
  globalThis.controller={
    draft(h){
      const roster=h.draft.roster;
      const squad=['mbt','apc','apc','scout'];
      return squad.every(k=>roster.includes(k))&&squad.reduce((a,k)=>a+h.draft.costs[k],0)<=h.draft.budget?squad:h.draft.default;
    },
    hello(h){
      map=h.map;rules=h.rules;side=h.side;W=map.width;H=map.height;N=W*H;
      valid=new Uint8Array(N);adj=new Array(N);costs=new Float64Array(N);
      for(let i=0;i<N;i++)valid[i]=rules.terrainSpeed[map.terrain[i]]>0?1:0;
      for(let i=0;i<N;i++){const n=neighbors(i);adj[i]=n.filter(j=>valid[j]);if(valid[i])costs[i]=Q/rules.terrainSpeed[map.terrain[i]]+.12*(n.length-adj[i].length);}
      goals=h.objectives.map(g=>({...g})); spawn={x:(map.spawns[side][0]+.5)*Q,y:(map.spawns[side][1]+.5)*Q};
      fields=goals.map(g=>field(g,Math.max(Q,g.radius*.56)));fields.push(field(spawn,Q*1.3));
      assign={};stuck={};assign=roles(h.units);
    },
    tick(o){
      if(!goals.length)return {units:[]};
      if(o.tick%120===0)assign=roles(o.units,o.objectives);
      return {units:o.units.filter(u=>u.alive).map(u=>{
        const spec=rules.units[u.kind],gun=spec.gun,gid=assign[u.id]??0,g=goals[gid];
        const order={id:u.id};
        if(o.canMove){order.throttle=0;order.steer=0;}
        const e=target(u,o,gun);
        const mustReload=u.ammo===0&&Number.isFinite(fields[goals.length][idx(u.x,u.y)]);
        
        const within=dist(u,g)<g.radius*.82;
        let dest=mustReload?spawn:g,f=mustReload?fields[goals.length]:fields[gid];
        // Break stationary formations for incoming simulator warnings and avoid stacking at capture points.
        let evade=null;
        for(const inc of o.incoming||[]){if(dist(u,inc)<Q*4.0){
          const a=Math.atan2(u.y-inc.y,u.x-inc.x);
          for(const off of [0,.68,-.68,1.3,-1.3]){const p={x:clamp(u.x+Q*5*Math.cos(a+off),Q,(W-1)*Q),y:clamp(u.y+Q*5*Math.sin(a+off),Q,(H-1)*Q)};if(clear(u,p)){evade=p;break;}}
        }}
        if(o.canMove){
          if(evade)Object.assign(order,drive(u,evade));
          else if(mustReload&&dist(u,spawn)>Q*1.8 || !mustReload&&!within)
            Object.assign(order,drive(u,next(u,f,dest)));
          else if(!mustReload&&within){
            // Spread within an objective circle while preserving capture.
            const close=o.units.find(v=>v.alive&&v.id!==u.id&&dist(u,v)<Q*1.6);
            if(close){const a=Math.atan2(u.y-close.y,u.x-close.x);const p={x:u.x+2*Q*Math.cos(a),y:u.y+2*Q*Math.sin(a)};
              if(dist(p,g)<g.radius*.85&&clear(u,p))Object.assign(order,drive(u,p,.6));}
            if(e&&dist(u,e)>0&&order.throttle===0)order.steer=Math.round(Q*clamp(turn(u.heading,angle(e.x-u.x,e.y-u.y))/spec.turnRate,-1,1)*.65);
          }
          const rec=stuck[u.id]||(stuck[u.id]={n:0,t:0});
          rec.n=u.blocked?rec.n+1:Math.max(0,rec.n-1);
          if(rec.n>12){rec.t=15;rec.n=0;}
          if(rec.t>0&&order.throttle>0){rec.t--;order.throttle=-Q/2;order.steer=u.id%2?Q:-Q;}
        }
        if(e){
          const travel=dist(u,e)/Math.max(Q,gun.shellSpeed), rad=e.heading*TAU/A;
          let aim={x:Math.round(clamp(e.x+travel*e.speed*Math.cos(rad),0,W*Q-1)),y:Math.round(clamp(e.y+travel*e.speed*Math.sin(rad),0,H*Q-1))};
          order.aimAt=[aim.x,aim.y];
          const desired=angle(aim.x-u.x,aim.y-u.y);
          if(u.reload<=0&&u.ammo!==0&&Math.abs(turn(u.turret,desired))<=gun.aimTolerance&&lane(u,aim,o.units)){
            if(!evade&&o.canMove)order.throttle=0;
            order.fire=order.aimAt;
          }else if(o.canMove&&u.reload<6&&!evade&&within)order.throttle=0;
        }
        return order;
      })};
    }
  };
})();
