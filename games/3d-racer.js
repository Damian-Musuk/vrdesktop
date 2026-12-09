(() => {
  'use strict';
  const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)), colors=['#e5c94f','#44a9d1','#55a76e','#b767b4','#e47e4d'];
  let active=false,phase='title',clock=0,goTime=0,roadTravel=0,steer=0,speed=0,playerLane=0,turbo=1,damage=0,flash=0,mountainSway=0,layout=null;
  const keys=new Set(), cars=[], held=new Map();
  const shift=(z,sg,sep)=>((.5-z)*sg*sep*1.22);
  function enter(){active=true;phase='title';clock=0;keys.clear();held.clear()}
  function exit(){active=false;keys.clear();held.clear()}
  function reset(){clock=0;goTime=0;roadTravel=0;steer=0;speed=0;playerLane=0;turbo=1;damage=0;flash=0;mountainSway=0;cars.length=0;for(let i=0;i<7;i++)cars.push({z:.12+i*.115,lane:[-.58,.05,.58][i%3],color:colors[i%colors.length],hit:false,cruise:.055+Math.random()*.08});phase='lights'}
  // Exponential perspective gives the foreground much more visual weight than the horizon.
  function depth(z){return (Math.exp(3.2*clamp(z,0,1))-1)/(Math.exp(3.2)-1)}
  function curveAt(z){return Math.sin((roadTravel*.08+z*.72))*0.23+Math.sin(roadTravel*.03+z*1.9)*.08}
  function hillAt(){return Math.sin(roadTravel*.065)*.055+Math.sin(roadTravel*.023+1)*.025}
  function keepTrafficSpaced(){
    for(const lane of [-.58,.05,.58]){
      const row=cars.filter(car=>car.lane===lane).sort((a,b)=>a.z-b.z);
      for(let i=1;i<row.length;i++)if(row[i].z-row[i-1].z<.17)row[i].z=row[i-1].z+.17;
    }
  }
  function update(dt){if(!active)return;dt=Math.min(dt,.05);clock+=dt;if(phase==='lights'){if(clock>4.2){phase='race';goTime=clock}return}if(phase!=='race')return;
    const left=keys.has('left'),right=keys.has('right'),accel=keys.has('accel'),brake=keys.has('brake'),boost=keys.has('turbo')&&turbo>0;
    const max=boost?1.35:1;speed=clamp(speed+(accel?1.15: -.19)*dt-(brake?1.9*dt:0),0,max);if(boost){turbo=Math.max(0,turbo-dt*.34);speed=Math.min(max,speed+dt*.75)}else turbo=Math.min(1,turbo+dt*.045);
    steer+=(Number(left)-Number(right)-steer)*Math.min(1,dt*8);playerLane=clamp(playerLane-steer*dt*(.45+speed*.72),-.72,.72);
    roadTravel+=speed*dt*.12;
    // Let the distant mountains lag behind the road's bends, moving opposite the turn.
    const targetMountainSway=-curveAt(.9);
    mountainSway+=(targetMountainSway-mountainSway)*(1-Math.exp(-dt*1.2));
    if(flash>0)flash-=dt;cars.forEach(car=>{car.z-=dt*car.cruise;car.hit=false;if(car.z<-.04){car.z=1.08+Math.random()*.12;car.lane=[-.58,.05,.58][Math.random()*3|0];car.cruise=.055+Math.random()*.08}});keepTrafficSpaced();
    for(const car of cars){if(car.z>.88&&car.z<.99&&Math.abs(car.lane-playerLane)<.22&&!car.hit){speed*=.45;damage=Math.min(1,damage+.35);flash=.45;car.hit=true;car.z=-.15}}
    damage=Math.max(0,damage-dt*.012);
  }
  function poly(c,p,color){c.beginPath();c.moveTo(p[0][0],p[0][1]);for(let i=1;i<p.length;i++)c.lineTo(p[i][0],p[i][1]);c.closePath();c.fillStyle=color;c.fill()}
  function car(c,x,y,w,h,color,player=false,bank=0){c.save();c.translate(x,y);c.rotate(bank*.13);c.fillStyle='rgba(0,0,0,.36)';c.fillRect(-w*.56,h*.65,w*1.12,h*.2);c.fillStyle='#171a23';c.fillRect(-w*.48,h*.38,w*.18,h*.35);c.fillRect(w*.3,h*.38,w*.18,h*.35);
    poly(c,[[-w*.5,h*.3],[-w*.43,-h*.09],[-w*.24,-h*.32],[w*.2,-h*.32],[w*.43,-h*.06],[w*.52,h*.3],[w*.43,h*.54],[-w*.43,h*.54]],color);
    poly(c,[[-w*.29,-h*.08],[-w*.16,-h*.26],[w*.16,-h*.26],[w*.3,-h*.07]],'#94c8d1');c.fillStyle=player?'#f7d64c':'#ff786a';c.fillRect(-w*.39,h*.28,w*.16,h*.12);c.fillRect(w*.23,h*.28,w*.16,h*.12);
    if(player&&Math.abs(bank)>.08){const side=Math.sign(bank);poly(c,side>0?[[w*.39,h*.25],[w*.52,h*.3],[w*.43,h*.54],[w*.31,h*.49]]:[[-w*.39,h*.25],[-w*.52,h*.3],[-w*.43,h*.54],[-w*.31,h*.49]],'#873c4a');c.fillStyle='#f39d7e';c.fillRect(side>0?w*.38:-w*.49,h*.4,w*.1,h*.07)}
    if(player){c.fillStyle='#f6d54b';c.fillRect(-w*.11,-h*.31,w*.22,h*.83);c.fillStyle='#283042';c.fillRect(-w*.26,h*.46,w*.52,h*.08)}c.restore()}
  function draw(c,sg,W,OP,sep=34){layout={OP,W,sep};const{x,y,w,h}=OP,H=y+h,hor=y+h*(.35+hillAt()),mid=x+w*.5;
    let sky=c.createLinearGradient(0,y,0,hor);sky.addColorStop(0,'#168de1');sky.addColorStop(1,'#f3ba83');c.fillStyle=sky;c.fillRect(x,y,w,hor-y);
    const roadTop=hor+h*.15;
    const groundY=hor+h*.13;c.fillStyle='#b9d649';c.fillRect(x,hor,w,h*.36);c.fillStyle='#79aa32';c.fillRect(x,groundY+h*.18,w,H-groundY-h*.18);
    // Distant ridges sit at the road's vanishing point and drift opposite its bends.
    for(let r=0;r<3;r++){const z=.035+r*.04,dy=shift(z,sg,sep)+mountainSway*w*.42*(1-z),ridgeY=roadTop+r*h*.008;c.save();c.translate(dy,0);c.fillStyle=['#a8459a','#ca5b92','#d88c80'][r];c.beginPath();c.moveTo(x,ridgeY);for(let i=0;i<=16;i++){let px=x+w*i/16;c.lineTo(px,ridgeY-h*(.035+Math.sin(i*2.4+r)*.012))}c.lineTo(x+w,ridgeY+h*.035);c.fill();c.restore()}
    const roadBottom=H,topHalf=w*.035,bottomHalf=w*.47;
    const edge=(z,side)=>mid+curveAt(z)*w*.55+shift(depth(z),sg,sep)+(side<0?-1:1)*(topHalf+(bottomHalf-topHalf)*depth(z));
    // Match the road's moving bands with long, shallow streaks in both fields.
    for(let i=0;i<26;i++){
      const z=((i/26+roadTravel*.65)%1),z2=Math.min(1,z+.014),pz=depth(z),pz2=depth(z2),yy=roadTop+(roadBottom-roadTop)*pz,yy2=roadTop+(roadBottom-roadTop)*pz2;
      for(const side of [-1,1]){
        const inner=edge(z,side)+side*w*.012,inner2=edge(z2,side)+side*w*.012,outer=x+(side<0?0:w),outer2=outer;
        poly(c,[[inner,yy],[outer,yy],[outer2,yy2],[inner2,yy2]],i%2?'rgba(235,245,166,.19)':'rgba(70,133,44,.14)');
      }
    }
    poly(c,[[edge(0,-1),roadTop],[edge(0,1),roadTop],[edge(1,1),roadBottom],[edge(1,-1),roadBottom]],'#565664');
    // horizontal road bands, kerbs and lane dashes follow the same curve projection.
    for(let i=0;i<24;i++){let z=((i/24+roadTravel*.65)%1),z2=Math.min(1,z+.012),yy=roadTop+(roadBottom-roadTop)*depth(z),yy2=roadTop+(roadBottom-roadTop)*depth(z2);if(i%2===0)poly(c,[[edge(z,-1),yy],[edge(z,1),yy],[edge(z2,1),yy2],[edge(z2,-1),yy2]],'rgba(255,255,255,.08)');for(const side of [-1,1]){const inset=w*.008;poly(c,[[edge(z,side),yy],[edge(z,side)-side*inset,yy],[edge(z2,side)-side*inset,yy2],[edge(z2,side),yy2]],i%2?'#eee6c7':'#d74e60')}}
    for(let lane=1;lane<3;lane++)for(let i=0;i<16;i++){const z=((i/16+roadTravel*.72)%1);if(i%2)continue;const z2=Math.min(1,z+.012),pz=depth(z),pz2=depth(z2),y1=roadTop+(roadBottom-roadTop)*pz,y2=roadTop+(roadBottom-roadTop)*pz2;const xx=(edge(z,-1)+edge(z,1))*.5+(edge(z,1)-edge(z,-1))*(lane-1)*.31,xx2=(edge(z2,-1)+edge(z2,1))*.5+(edge(z2,1)-edge(z2,-1))*(lane-1)*.31,th=w*(.001+0.004*pz);poly(c,[[xx-th,y1],[xx+th,y1],[xx2+th*1.5,y2],[xx2-th*1.5,y2]],'#f2edda')}
    // roadside trees, rocks and chevron signs grow as they approach and sit at scene depth.
    for(let i=0;i<18;i++){let z=((i/18+roadTravel*.45)%1),pz=depth(z),yy=roadTop+(roadBottom-roadTop)*pz,size=h*(.006+Math.pow(pz,1.55)*.34),bend=curveAt(z)*w*.55;for(const side of [-1,1]){let tx=mid+bend+side*(topHalf+(bottomHalf-topHalf)*pz+size*.72)+shift(pz,sg,sep);c.fillStyle='#75412d';c.fillRect(tx-size*.055,yy-size*.22,size*.11,size*.28);poly(c,[[tx,yy-size],[tx-size*.4,yy-size*.2],[tx+size*.4,yy-size*.2]],i%2?'#168a73':'#20a97c');poly(c,[[tx,yy-size*.68],[tx-size*.33,yy-size*.08],[tx+size*.33,yy-size*.08]],'#17735f')}}
    // next-turn signs are world objects and share the road's perspective/depth.
    const turn=curveAt(.9);if(Math.abs(turn)>.08){const z=.55,pz=depth(z),yy=roadTop+(roadBottom-roadTop)*pz,xx=mid+curveAt(z)*w*.55+(turn>0?1:-1)*(topHalf+(bottomHalf-topHalf)*pz)*1.12+shift(pz,sg,sep),sz=w*(.025+.09*pz);c.fillStyle='#e5dfc8';c.fillRect(xx-sz*.06,yy-sz,sz*.12,sz);c.fillStyle='#bd3845';c.fillRect(xx-sz*.52,yy-sz*1.7,sz,sz*.68);c.fillStyle='#fff';c.font=`bold ${sz*.47}px sans-serif`;c.textAlign='center';c.fillText(turn>0?'➜':'⬅',xx,yy-sz*1.24);c.fillStyle='#222';c.font=`${sz*.2}px sans-serif`;c.fillText(turn>0?'RIGHT':'LEFT',xx,yy-sz*1.43)}
    const carScale=z=>.012+.12*depth(z);
    cars.slice().sort((a,b)=>a.z-b.z).forEach(o=>{const z=clamp(o.z,0,1),pz=depth(z),yy=roadTop+(roadBottom-roadTop)*pz,roadW=topHalf+(bottomHalf-topHalf)*pz,xx=mid+curveAt(z)*w*.55+roadW*o.lane+shift(pz,sg,sep),scale=carScale(z),cw=w*scale,ch=h*scale*1.08;car(c,xx,yy-ch*.43,cw,ch,o.color,false,curveAt(z))});
    // near player car is the closest stereo object; body banks to expose a side through turns.
    const playerScale=carScale(1),pw=w*playerScale,ph=h*playerScale*1.08,px=mid+curveAt(1)*w*.55+bottomHalf*playerLane+shift(1.2,sg,sep);car(c,px,H-h*.15,pw,ph,'#bd4d54',true,steer);
    hud(c,x,y,w,h,speed,turbo,damage,clock-goTime);
    if(phase==='lights')drawLights(c,x,y,w,h,clock);
  }
  function hud(c,x,y,w,h,speed,turbo,damage,elapsed){c.save();c.font=`bold ${Math.max(12,w*.022)}px monospace`;c.textBaseline='top';c.textAlign='left';c.lineWidth=4;c.strokeStyle='#28212a';c.fillStyle='#fff';const lap=`LAP 1/3`;c.strokeText(lap,x+12,y+12);c.fillText(lap,x+12,y+12);c.textAlign='right';let tm=`${Math.floor(elapsed/60)}:${String(Math.floor(elapsed%60)).padStart(2,'0')}`;c.strokeText(tm,x+w-12,y+12);c.fillText(tm,x+w-12,y+12);c.restore();
    const r=Math.min(w,h)*.075,dx=x+w*.87,dy=y+h*.83;c.fillStyle='#ece8dc';c.beginPath();c.arc(dx,dy,r,0,Math.PI*2);c.fill();c.strokeStyle='#292839';c.lineWidth=4;c.stroke();c.fillStyle='#25283a';c.textAlign='center';c.font=`bold ${Math.max(12,r*.55)}px monospace`;c.fillText(`${Math.round(speed*230)}`,dx,dy+3);c.font=`${Math.max(8,r*.23)}px sans-serif`;c.fillText('MPH',dx,dy+r*.52);
    c.fillStyle='#241e2c';c.fillRect(x+w*.7,y+h*.05,w*.17,8);c.fillStyle='#54e3ff';c.fillRect(x+w*.7,y+h*.05,w*.17*turbo,8);if(damage){c.fillStyle=`rgba(255,35,24,${damage*.18})`;c.fillRect(x,y,w,h)}}
  function drawLights(c,x,y,w,h,t){const cx=x+w/2,cy=y+h*.4;c.fillStyle='rgba(14,18,28,.75)';c.fillRect(cx-w*.16,cy-h*.08,w*.32,h*.19);for(let i=0;i<3;i++){c.beginPath();c.arc(cx+(i-1)*w*.085,cy,w*.024,0,7);c.fillStyle=t>i*1.15?'#4a251f':'#f3372d';c.fill();c.strokeStyle='#fff0ce';c.lineWidth=2;c.stroke()}c.textAlign='center';c.font=`bold ${w*.055}px monospace`;c.lineWidth=5;c.strokeStyle='#24151a';c.fillStyle='#fff';let s=t<3.6?'GET READY':t<4.2?'GO!':'RACE!';c.strokeText(s,cx,cy+h*.12);c.fillText(s,cx,cy+h*.12)}
  function drawForeground(c,sg,W,OP){if(phase==='title'){c.fillStyle='rgba(7,14,24,.78)';c.fillRect(OP.x,OP.y+OP.h*.34,OP.w,OP.h*.34);c.textAlign='center';c.fillStyle='#ffe56d';c.font=`bold ${Math.max(25,OP.w*.065)}px monospace`;c.fillText('3D RACER',OP.x+OP.w/2,OP.y+OP.h*.44);c.fillStyle='#fff';c.font=`${Math.max(13,OP.w*.025)}px sans-serif`;c.fillText('Tap START · steer left/right · accelerate · brake · turbo',OP.x+OP.w/2,OP.y+OP.h*.51);button(c,'START',OP.x+OP.w*.39,OP.y+OP.h*.55,OP.w*.22,OP.h*.075)}else if(phase==='pause'){c.fillStyle='rgba(0,0,0,.68)';c.fillRect(OP.x,OP.y+OP.h*.42,OP.w,OP.h*.15);c.fillStyle='#fff';c.textAlign='center';c.font=`bold ${OP.w*.045}px monospace`;c.fillText('PAUSED · TAP TO RESUME',OP.x+OP.w/2,OP.y+OP.h*.51)}if(phase==='race')drawTouchControls(c,OP)}
  function button(c,label,x,y,w,h,selected=false){c.fillStyle=selected?'rgba(255,207,82,.9)':'rgba(18,26,39,.72)';c.strokeStyle=selected?'#fff0b8':'rgba(255,255,255,.78)';c.lineWidth=selected?3:2;c.beginPath();c.roundRect(x,y,w,h,Math.min(w,h)*.18);c.fill();c.stroke();c.fillStyle=selected?'#252333':'#fff';c.textAlign='center';c.textBaseline='middle';c.font=`bold ${Math.max(11,h*.3)}px sans-serif`;c.fillText(label,x+w/2,y+h/2)}
  function drawTouchControls(c,OP){const{x,y,w,h}=OP,btnW=Math.min(w*.105,h*.15),btnH=Math.min(h*.10,60),gap=6,base=y+h-btnH-12;button(c,'◀',x+12,base,btnW,btnH,keys.has('left'));button(c,'▶',x+18+btnW,base,btnW,btnH,keys.has('right'));button(c,'BRAKE',x+w-btnW*2-24-gap,base,btnW+gap,btnH,keys.has('brake'));button(c,'GAS',x+w-btnW-12,base,btnW,btnH,keys.has('accel'));button(c,'TURBO',x+w-btnW-12,base-btnH-gap,btnW,btnH,keys.has('turbo'))}
  function controlsAt(x,y){if(!layout)return null;const{OP}=layout,{w,h}=OP,bw=Math.min(w*.105,h*.15),bh=Math.min(h*.10,60),base=OP.y+h-bh-12;if(y<base-bh-8||y>base+bh+8)return null;if(x<OP.x+12+bw)return'left';if(x<OP.x+24+bw*2)return'right';if(x>OP.x+w-bw-12&&y<base-bh)return'turbo';if(x>OP.x+w-bw-12)return'accel';if(x>OP.x+w-bw*2-30)return'brake';return null}
  function pointerDown(x,y,W,OP,sep,id){if(phase==='title'){reset();return}if(phase==='lights')return;if(phase==='pause'){phase='race';return}const k=controlsAt(x,y)|| (x<OP.x+OP.w*.38?'left':x>OP.x+OP.w*.62?'right':'accel');held.set(id,k);keys.add(k)}
  function pointerMove(x,y,id){if(!held.has(id)||!layout)return;const old=held.get(id),k=controlsAt(x,y);if(old)keys.delete(old);if(k){held.set(id,k);keys.add(k)}else held.delete(id)}
  function pointerUp(id){const k=held.get(id);if(k)keys.delete(k);held.delete(id)}
  function keyDown(key){if(!active)return false;let k=key.toLowerCase();if(k==='escape'){if(phase==='race')phase='pause';else exit();return true}if(k==='enter'||(k===' '&&phase!=='race')){if(phase==='title')reset();else if(phase==='pause')phase='race';return true}if(k==='arrowleft'||k==='a')keys.add('left');else if(k==='arrowright'||k==='d')keys.add('right');else if(k==='arrowup'||k==='w')keys.add('accel');else if(k==='arrowdown'||k==='s')keys.add('brake');else if(k==='shift'||k==='x'||k===' ')keys.add('turbo');else return false;return true}
  function keyUp(key){let k=key.toLowerCase();if(['arrowleft','a'].includes(k))keys.delete('left');if(['arrowright','d'].includes(k))keys.delete('right');if(['arrowup','w'].includes(k))keys.delete('accel');if(['arrowdown','s'].includes(k))keys.delete('brake');if(['shift','x',' '].includes(k))keys.delete('turbo')}
  window.ThreeDRacer={isActive:()=>active,enter,exit,update,draw,drawForeground,pointerDown,pointerMove,pointerUp,keyDown,keyUp};
})();
