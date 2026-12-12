import { createView } from './mesh-view.mjs';
import { sky, glow, line, circle, vortex } from './space.mjs';
import { FIELD } from './simulation.mjs';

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
  label(c,'SUPERNOVA',180,44,gold);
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
  if(p.kind==='fire') {
    if(age<5) glow(c,p.x,p.y-12,13-age*2,cyan,.9);
    return;
  }
  const letter=p.kind==='letter', skim=p.kind==='skim';
  const big=p.kind==='engine';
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
    if(letter) label(c,'+250',0,-15-f*23,'#ffdd88');
  }
  c.restore();
}

function playingField(c,s,effects,low) {
  const t=s.tick/60;
  line(c,0,FIELD.ceiling,360,FIELD.ceiling,'#89deff33',.7);
  for (const x of [0,360]) line(c,x,512,x===0?10:350,512,'#8edbfe',1.6);
  for (const e of s.threats) {
    if(e.kind==='nova') {
      if (e.delay<=e.warning) novaArea(c,e,t);
    } else if(e.delay) telegraph(c,e,t);
    else if(e.kind==='well') {
      vortex(c,e.x,e.y,36,t,false,low);
      circle(c,e.x,e.y,e.radius,'#9cdfffcc',1.25);
    } else if(e.kind==='bolt') {
      line(c,e.x,e.y,e.x-e.vx*4,e.y-e.vy*4,'#ff3750a8',3.5);
      glow(c,e.x,e.y,11,'#ff3828');
      circle(c,e.x,e.y,3.5,'#f63a21');
      circle(c,e.x,e.y,2.3,'#fff1bf');
    } else if (e.kind==='rock') {
      if(e.hp<3) {
        circle(c,e.x,e.y,12,'#ff853788',1);
        glow(c,e.x,e.y,18,gold,.44/e.hp);
      }
    } else {
      glow(c,e.x,e.y,8,'#ff2823',.92);
      circle(c,e.x,e.y,1.65,'#fff6c2');
    }
  }
  for(const p of s.shots) {
    line(c,p.x,p.y,p.x,p.y+12,'#00aaff4d',6);
    line(c,p.x,p.y,p.x,p.y+11,cyan,2.7);
    line(c,p.x,p.y,p.x,p.y+9,'#f5ffff',1.4);
    glow(c,p.x,p.y,6,cyan,.72);
  }
  for (const p of s.letters) hologram(c,p,t);
  if(s.station===4 && s.wave>840 && !s.boss) {
    label(c,'ENGINE INBOUND',180,18,gold);
  }
  if(s.boss) {
    const b=s.boss;
    glow(c,b.x,b.y,23,'#ff2532',.51+.34*sin(t*8));
    circle(c,b.x,b.y,22,'#ffdfa8',1);
    label(c,'SORTING ENGINE',180,18,'#ffd599');
    line(c,90,25,270,25,'#030915',5);
    line(c,90,25,90+180*b.hp/30,25,danger,3);
  }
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
