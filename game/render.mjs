import { createView } from './mesh-view.mjs';
import { sky, glow, line, circle, vortex } from './space.mjs';
import { FIELD, BOSS_HP, POWERS } from './simulation.mjs';

const { PI, sin, cos, min, max }=Math;
const tau=PI*2;
const cyan='#65f3ff', danger='#ff6249', gold='#ffbd48';
const clamp01=x=>max(0,min(1,x));

function jets(c,{anchors,scale,throttle},t,title,lives) {
  c.save();
  c.globalCompositeOperation='lighter';
  for (let i=0;i<4;i++) {
    const {x,y}=anchors[i];
    if(i>=2) {
      const color=i===2?'#ff4428':cyan;
      glow(c,x,y,scale*(6+sin(t*4)*2),color);
      circle(c,x,y,max(scale*.6,.8),'#ffffff');
      continue;
    }
    const damaged=lives<=i+1;
    const intensity=.83+.085*sin(t*67+i)+(damaged ? .2*cos(t*29) : 0);
    const reach=title ? min(x, (c.canvas.height/c.getTransform().d-y)*1.45) : Infinity;
    const l=min(reach*.92,(title?58:29)*scale*intensity*(1+throttle*.75));
    const r=scale*5;
    c.save();
    c.translate(x,y);
    c.rotate(title?1.03-.04*cos(t*.6):0);
    // Additive, tapered plasma plumes with a hot core and a diffuse tail.
    for (let k=0;k<3;k++) {
      c.save();
      c.scale(r*[2.25,1.14,.52][k],l*[1,.83,.52][k]);
      c.beginPath(); c.rect(-1,-.05,2,1.05); c.clip();
      glow(c,0,0,1,['#0068ff','#14c9ff','#e3ffff'][k],[.68,.88,.92][k]);
      c.restore();
    }
    for(let j=0;j<9;j++) {
      const f=(j/9+t*(title ? .58 : 1.5))%1;
      const offset=sin(j*26)*r;
      c.globalAlpha=.75*(1-f);
      line(c,offset,f*l,offset*1.22,(f+.09)*l,cyan,r*.054);
    }
    c.globalAlpha=1;
    glow(c,0,0,4.2*r,'#008cff',intensity);
    glow(c,0,0,2.2*r,'#3dfaff',intensity);
    c.scale(1,.56);
    circle(c,0,0,.89*r,'#e0ffff');
    if(title) {
      c.scale(4,.23);
      glow(c,0,0,1.7*r,'#48edff');
    }
    c.restore();
  }
  c.restore();
}

function label(c,str,x,y,color) {
  c.font='bold 9px Orbitron, sans-serif';
  c.textAlign='center';
  c.lineWidth=3; c.strokeStyle='#071022';
  c.strokeText(str,x,y); c.fillStyle=color; c.fillText(str,x,y);
}

function arrow(c,x,y,angle,color) {
  c.save(); c.translate(x,y); c.rotate(angle);
  for (const h of [0,-6]) {
    line(c,-5,h-4,0,h,color,1.6);
    line(c,5,h-4,0,h,color,1.6);
  }
  c.restore();
}

function novaArea(c,e,t) {
  const left=e.x-e.gap/2, right=e.x+e.gap/2;
  const pulse=sin(t*14)*.5+.5;
  const armed=!e.delay;
  c.fillStyle=armed?'#ff592653':'#ff552413';
  c.fillRect(0,0,left,640); c.fillRect(right,0,360-right,640);
  if (armed) {
    const y=e.age/36*870;
    const band=c.createLinearGradient(0,y-235,0,y);
    band.addColorStop(0,'#ff350000'); band.addColorStop(.82,'#ffaa2da0'); band.addColorStop(1,'#fff8a4');
    c.fillStyle=band;
    c.fillRect(0,y-235,left,235); c.fillRect(right,y-235,360-right,235);
  }
  c.fillStyle='#1afedc1a'; c.fillRect(left,0,e.gap,640);
  for(const s of [-1,1]) {
    const x=s===1?right:left;
    line(c,x,0,x,640,cyan,1.35+pulse);
    line(c,x,497,x-11*s,497,cyan,2.5);
    line(c,x,637,x-11*s,637,cyan,2.5);
    for(let y=-10;y<655;y+=16) line(c,x+2*s,y,x+10*s,y-8,'#ff9f47',2);
  }
  label(c,armed?'SAFE':(e.delay/60).toFixed(1)+' s',e.x,484,cyan);
  label(c,e.follow?'SECOND PULSE':'SUPERNOVA',180,44,gold);
}

function telegraph(c,e,t) {
  const blink=.75+sin(t*17)*.22;
  c.save();
  c.globalAlpha=blink;
  switch (e.kind) {
    case 'well':
      c.fillStyle='#389bff22';
      c.fillRect(e.x-e.radius,0,2*e.radius,640);
      c.setLineDash([8,6]);
      for(const side of [-1,1]) {
        const x=e.x+side*e.radius;
        line(c,x,0,x,640,'#65ceff',1.5);
      }
      c.setLineDash([]);
      arrow(c,e.x,38,0,cyan);
      label(c,'GRAVITY',e.x,22,cyan);
      break;
    case 'rock':
      c.setLineDash([5,8]);
      line(c,e.x,e.y,e.x+e.vx*e.life,e.y+e.vy*e.life,'#ffac5b98',2);
      c.setLineDash([]);
      arrow(c,e.x,28,-Math.atan2(e.vx,e.vy),gold);
      break;
    case 'flanker':
      arrow(c,e.vx>0?20:340,e.y,e.vx>0?-PI/2:PI/2,danger);
      break;
    case 'bolt':
      c.setLineDash([3,7]);
      line(c,e.x,e.y,e.x+e.vx*e.life,e.y+e.vy*e.life,'#ff865e8c');
      c.setLineDash([]);
      if(e.shooter) glow(c,e.shooter.x,e.shooter.y,17,'#ff5029',.7);
      glow(c,e.x,e.y,13,danger);
      circle(c,e.x,e.y,3+e.delay/12,'#ffb375',1);
      break;
  }
  c.restore();
}

function hologram(c,p,t) {
  const w=8+1.5*cos(t*5);
  glow(c,p.x,p.y,19,gold,.73);
  c.fillStyle='#674019'; c.fillRect(p.x-w,p.y-5,w*2,10);
  c.strokeStyle='#ffde77'; c.lineWidth=1.5;
  c.strokeRect(p.x-w,p.y-5,w*2,10);
  for(const sign of [-1,1]) {
    line(c,p.x+w*sign,p.y-5,p.x,p.y+1,'#fffeca',1.4);
    line(c,p.x+w*sign,p.y+5,p.x+3*sign,p.y,gold,1);
  }
  line(c,p.x-w,p.y+5*sin(5*t),p.x+w,p.y+5*sin(5*t),'#fff8dc9e');
}

function impact(c,p,age,low) {
  if(p.kind==='dispatch') return;
  if(p.kind==='pickup'||p.kind==='saved') {
    const color=powerColors[p.type??'seal'], f=age/56;
    c.save(); c.globalAlpha=1-f;
    circle(c,p.x,p.y,13+32*f,color,2);
    label(c,p.kind==='saved'?'HIT BLOCKED':POWERS[p.type].toUpperCase(),
      Math.max(68,Math.min(292,p.x)),p.y-23-f*30,color);
    c.restore();
    return;
  }
  if(p.kind==='fire') {
    if(age<5) glow(c,p.x,p.y-12,13-age*2,cyan,.9);
    return;
  }
  const letter=p.kind==='letter', skim=p.kind==='skim';
  const big=p.kind==='engine'||p.kind==='rupture';
  const f=clamp01(age/(big?56:skim?13:letter?38:25));
  if (f===1) return;
  const size=big?106:skim?12:p.kind==='rock-hit'?16:letter?25:34;
  const color=skim?cyan:letter?gold:p.kind==='hit'?danger:'#ff922f';
  c.save();
  c.translate(p.x,p.y);
  c.globalAlpha=1-f;
  if (skim) {
    line(c,0,-6,0,14,'#9ddfff',1.2);
    glow(c,0,0,11,cyan);
  } else {
    c.globalCompositeOperation='lighter';
    const wave=size*(1-(1-f)**3);
    if(f<.62) {
      glow(c,0,0,size*(1-f),color);
      glow(c,0,0,size*.4*(1-f),'#fff6c2');
    }
    circle(c,0,0,wave,color+'8a',1.4);
    for(let i=0;i<(low?9:big?54:23);i++) {
      const a=i*2.4+p.tick;
      const reach=.28+Math.abs(sin(i*1.23));
      const dx=cos(a)*wave*reach,dy=sin(a)*wave*reach;
      line(c,dx,dy,dx*(1.15-f*.14),dy*(1.15-f*.14),i%4?color:'#fffbd9',.8+i%3*.41);
    }
    c.globalCompositeOperation='source-over';
    for (let i=0;i<(big?21:7);i++) {
      const a=i*4.1+p.tick;
      c.save(); c.translate(wave*cos(a),wave*sin(a)+f*f*6);
      c.rotate(a+f*12);
      c.fillStyle=letter?'#ffe79b':i%2?'#958077':'#ff743c';
      c.fillRect(-1,-1,big?7:2.8,big?4:1.8); c.restore();
    }
    if(letter) label(c,'+'+p.points,0,-15-f*23,'#ffdd88');
  }
  c.restore();
}

const powerColors={seal:'#62f5e2',express:'#92ceff',double:'#ffd477',life:'#9cff8b'};
const roleColors={drifter:'#ff5599',hunter:'#ff3622',diver:'#ac63ff',carrier:'#ffc748',escort:'#9eb7e3'};

function specialDelivery(c,p,t) {
  const color=powerColors[p.type];
  c.save();
  c.translate(p.x,p.y);
  glow(c,0,0,27+3*sin(t*5),color,.75);
  circle(c,0,0,12,'#08142c');
  circle(c,0,0,12,color,1.8);
  for(let j=0;j<3;j++) {
    c.beginPath(); c.arc(0,0,15,t*2+j*tau/3,t*2+j*tau/3+1.2);
    c.lineWidth=1; c.strokeStyle=color; c.stroke();
  }
  if(p.type==='life') {
    line(c,-6,0,6,0,color,4); line(c,0,-6,0,6,color,4);
  } else if(p.type==='seal') {
    c.beginPath(); c.moveTo(0,-7); c.lineTo(6,-5); c.lineTo(5,3);
    c.lineTo(0,8); c.lineTo(-5,3); c.lineTo(-6,-5); c.closePath();
    c.lineWidth=2; c.strokeStyle=color; c.stroke();
  } else if(p.type==='express') arrow(c,0,-5,PI,color);
  else label(c,'2×',0,3,color);
  if(p.y<360) label(c,POWERS[p.type].toUpperCase(),0,28,color);
  c.restore();
}

function stormBand(c,e,t) {
  const active=!e.delay;
  c.fillStyle=active?'#ec4aff4a':'#b43fca22';
  c.fillRect(e.x-e.radius,0,2*e.radius,640);
  for(const sign of [-1,1]) {
    const x=e.x+sign*e.radius;
    line(c,x,0,x,640,active?'#ff97ee':'#e789ff',active?2:1);
    for(let i=0;i<640;i+=18) line(c,x-sign*9,i+10,x,i,'#d163faad',2);
  }
  if(active) {
    for(let j=0;j<3;j++) {
      c.beginPath();
      for(let y=0;y<=646;y+=17) {
        c.lineTo(e.x+sin(y*.17+Math.floor(t*13)+j)*8+12*(j-1),y);
      }
      c.lineWidth=j===1?2:1; c.strokeStyle=j===1?'#ffd4ff':'#b56bf5'; c.stroke();
    }
  }
  label(c,active?'STORM':(e.delay/60).toFixed(1)+' s',e.x,462,'#ffa7ff');
  label(c,'SOLAR STORM',e.x<180?260:100,38,'#ffa7ff');
}

function engine(c,b,t) {
  const x=b.targetX,y=b.targetY;
  const hot=b.open?'#ffba3b':'#8fc1d7';
  const phase=['','INITIALIZATION','OVERLOAD','CRITICAL FAILURE'][b.phase];
  label(c,'SORTING ENGINE   /   '+phase,180,18,b.phase===3?'#ff8467':'#ffd599');
  line(c,65,26,295,26,'#030915',6);
  line(c,65,26,65+230*b.hp/BOSS_HP,26,danger,4);
  for(const n of [17,35]) line(c,65+230*n/BOSS_HP,22,65+230*n/BOSS_HP,30,'#d2eaff');
  if(b.phase>1) {
    for(let i=0;i<(b.phase===3?16:6);i++) {
      const f=(i*.123+t*.65)%1,a=i*2.42;
      const u=b.x+cos(a)*(28+f*45),v=b.y+sin(a)*34+f*53;
      line(c,u,v,u+cos(a)*4,v+5,'#ff9e3aad',1.7);
      if(i%3===0) glow(c,b.x+cos(a)*30,b.y+sin(a)*26,18,danger,.45+.3*sin(t*6+i));
    }
    if(b.phase===3) {
      for(const side of [-1,1]) {
        c.beginPath();
        for(let j=0;j<9;j++) c.lineTo(b.x+side*j*6,b.y-10+sin(j*17+Math.floor(t*9))*5);
        c.lineWidth=1.5;c.strokeStyle='#9ff3ff';c.stroke();
      }
    }
  }
  if(b.tray) line(c,b.x,b.y,x,y,'#ffd789b0',3);
  circle(c,x,y,21,'#040917');
  if(b.open) {
    glow(c,x,y,33,'#ff6619',.86);
    circle(c,x,y,15,'#b51d16');
    for(const side of [-1,1]) line(c,x+side*12,y-5,x,y+4,'#fff2bc',3);
  } else {
    for(let i=0;i<8;i++) {
      const a=i*PI/4+b.clock*.01;
      line(c,x+cos(a)*5,y+sin(a)*5,x+cos(a-.36)*17,y+sin(a-.36)*17,'#536a80',4);
    }
  }
  circle(c,x,y,21,hot,1.5);
  const progress=b.open ? (145-b.clock)/67 : (b.clock<=78 ? b.clock/78 : 0);
  c.beginPath(); c.arc(x,y,24,-PI/2,-PI/2+tau*clamp01(progress));
  c.strokeStyle=b.open?'#ffeed0':'#91eaff';c.lineWidth=2.4;c.stroke();
  label(c,b.open?'OPEN':'LOCKED',x,y+37,hot);
}

function powerStatus(c,s) {
  if(s.seal) {
    circle(c,s.x,s.y,19,'#69ffe2',1.3);
    for(let i=0;i<6;i++) circle(c,s.x+cos(i*PI/3)*19,s.y+sin(i*PI/3)*19,1.6,'#bcffef');
  }
  for(const [i,key] of ['express','double'].entries()) {
    if(!s[key]) continue;
    const start=i?277:10;
    const text=(i?'2× ':'FAST ')+Math.ceil(s[key]/60)+' s';
    label(c,text,start+36,502,powerColors[key]);
    line(c,start,509,start+72*s[key]/(i?480:360),509,powerColors[key],2.5);
  }
}

function droneLights(c,e,t) {
  const color=roleColors[e.role]??'#ff2823';
  glow(c,e.x,e.y,9,color,.92);
  circle(c,e.x,e.y,1.65,'#fff6c2');
  if(e.role==='interceptor') {
    for(let i=0;i<e.hp;i++) line(c,e.x-10+6*i,e.y-17,e.x-6+6*i,e.y-17,danger,2.5);
    if(e.hp<=2) glow(c,e.x,e.y,18,danger,.64+.18*sin(t*9));
  } else if(e.role==='carrier') hologram(c,e,t);
  else if(e.role==='diver' && e.age<e.diveAt && e.diveAt-e.age<46) {
    const turn=e.turns[0];
    const x=e.x, y=e.y+e.vy*(e.diveAt-e.age);
    c.setLineDash([4,8]);
    line(c,x,y,x+turn.vx*150,y+turn.vy*150,'#d3a0ffba',1.25);
    c.setLineDash([]);
    arrow(c,x,e.y+20,0,color);
  }
  if(e.kind==='flanker' && e.turns?.[0]?.at>e.age && e.turns[0].at-e.age<22) {
    const turn=e.turns[0];
    arrow(c,e.x+Math.sign(e.vx)*14,e.y,-Math.atan2(turn.vx,turn.vy),'#ffdd8b');
  }
}

function playingField(c,s,effects,low) {
  const t=s.tick/60;
  line(c,0,FIELD.ceiling,360,FIELD.ceiling,'#89deff33',.7);
  for (const x of [0,360]) line(c,x,512,x===0?10:350,512,'#8edbfe',1.6);
  if(s.debris) {
    if(s.debris>215) label(c,'DEBRIS FIELD',180,54,gold);
    c.save();
    c.globalAlpha=.45*min(1,s.debris/40);
    for(let i=0;i<36;i++) {
      const x=180+Math.sin(i*61+t*.17)*176;
      const y=(i*221+t*(100+i*3))%640;
      line(c,x,y,x+2*Math.cos(i),y+3+i%3,'#be9b79',1.2);
    }
    c.restore();
  }
  for (const e of s.threats) {
    if(e.kind==='nova') {
      if (e.delay<=e.warning) novaArea(c,e,t);
    } else if(e.kind==='storm') stormBand(c,e,t);
    else if(e.delay) telegraph(c,e,t);
    else if(e.kind==='well') {
      vortex(c,e.x,e.y,36,t,false,low);
      circle(c,e.x,e.y,e.radius,'#9cdfffcc',1.25);
    } else if(e.kind==='bolt') {
      line(c,e.x,e.y,e.x-e.vx*4,e.y-e.vy*4,'#ff3750a8',3.5);
      glow(c,e.x,e.y,11,'#ff3828');
      circle(c,e.x,e.y,3.5,'#f63a21');
      circle(c,e.x,e.y,2.3,'#fff1bf');
    } else if (e.kind==='rock') {
      if(e.hp===1 || (e.radius>17&&e.hp<4)) {
        circle(c,e.x,e.y,e.radius,'#ff853788',1);
        glow(c,e.x,e.y,18,gold,.44/e.hp);
      }
    } else droneLights(c,e,t);
  }
  for(const p of s.shots) {
    line(c,p.x,p.y,p.x,p.y+12,'#00aaff4d',6);
    line(c,p.x,p.y,p.x,p.y+11,cyan,2.7);
    line(c,p.x,p.y,p.x,p.y+9,'#f5ffff',1.4);
    glow(c,p.x,p.y,6,cyan,.72);
  }
  for (const p of s.letters) hologram(c,p,t);
  if(s.pickup) specialDelivery(c,s.pickup,t);
  powerStatus(c,s);
  if(s.station===4 && s.wave>840 && !s.boss) {
    label(c,'ENGINE INBOUND',180,18,gold);
  }
  if(s.boss) engine(c,s.boss,t);
  if(s.shield) {
    const r=18+1.2*sin(t*9);
    circle(c,s.x,s.y,r,'#58faff22');
    circle(c,s.x,s.y,r,'#68daff',.9);
    c.beginPath();
    for(let j=0;j<=6;j++) c.lineTo(s.x+cos(j*tau/6+t)*r,s.y+sin(j*tau/6+t)*r);
    c.strokeStyle='#85fdff85'; c.stroke();
    c.beginPath(); c.arc(s.x,s.y,r+2,-PI/2,tau*s.shield/120-PI/2);
    c.strokeStyle='#ccffff'; c.lineWidth=1.8; c.stroke();
  }
  for(const p of effects) impact(c,p,s.tick-p.tick,low);
}

// Both layers use the same logical coordinates. Only the sky and the model
// pose respond to steering. The center of every collider stays on its pixel.
export function createRenderer({background,models,field,images,reduced}) {
  const view=createView(models), c=field.getContext('2d');
  const paintSky=sky(background,images);
  let low=false,slowFrames=0,fastFrames=0,lastTime=0,lastSky=-1;
  let previousWidth=0,previousHeight=0,previousRun=null;
  return function draw(time,s=null,effects=[],mouse={x:0,y:0}) {
    const dt=(time-lastTime)*.001;
    lastTime=time;
    if (s && dt>0 && dt<.15) {
      slowFrames=dt>.024?slowFrames+1:Math.max(0,slowFrames-2);
      fastFrames=dt<.019?fastFrames+1:0;
      if (slowFrames>=18) low=true;
      if (fastFrames>=240) low=false;
    }
    const box=field.getBoundingClientRect();
    if(!box.width || !box.height) return;
    const w=s?360:box.width,h=s?640:box.height;
    const ratio=min(devicePixelRatio,low?1.15:2)*box.width/w;
    const pw=Math.round(w*ratio),ph=Math.round(h*ratio);
    const resize=pw!==previousWidth || ph!==previousHeight || previousRun!==s;
    if (resize) {
      previousWidth=pw; previousHeight=ph; previousRun=s;
      view.size(w,h,ratio);
      field.width=pw; field.height=ph;
    }
    const still=reduced.matches;
    const t=s?s.tick/60:still?3:time*.001;
    const x=still?0:s?(180-s.x)/172:mouse.x;
    const y=still?0:s?(576-s.y)/56:mouse.y;
    if (resize || time-lastSky>=(low?49:29) || lastSky===-1) {
      paintSky(s,still?0:t,x,y,low,still,box);
      lastSky=time;
    }
    c.setTransform(pw/w,0,0,ph/h,0,0); c.clearRect(0,0,w,h);
    const pose=s?view.flight(s,effects,Math.min(.05,dt),still):view.dock(t,x,y);
    if(!s||s.lives>0) jets(c,pose,t,!s,s?.lives??3);
    if(s) playingField(c,s,effects,low);
  };
}
