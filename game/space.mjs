const { sin, cos, PI, max, min } = Math;
const tau = PI*2;
const noise = n=>Math.abs(sin(n*238.345+34.7)*8192)%1;

export function line(c,x,y,u,v,color,width=1) {
  c.beginPath(); c.moveTo(x,y); c.lineTo(u,v);
  c.lineWidth=width; c.strokeStyle=color; c.stroke();
}

export function circle(c,x,y,r,color,width=0) {
  c.beginPath(); c.arc(x,y,r,0,tau);
  if(width) { c.lineWidth=width; c.strokeStyle=color; c.stroke(); }
  else { c.fillStyle=color; c.fill(); }
}

export function glow(c,x,y,r,color,alpha=1) {
  const g=c.createRadialGradient(x,y,0,x,y,r);
  g.addColorStop(0,color);
  g.addColorStop(.29,color+'78');
  g.addColorStop(1,color+'00');
  const opacity=c.globalAlpha;
  c.globalAlpha=opacity*alpha;
  c.fillStyle=g; c.fillRect(x-r,y-r,2*r,2*r);
  c.globalAlpha=opacity;
}

// Tilt a disk in 3D, draw its far half, then the occulting sphere, then
// the near half. The far streams rise into a secondary gravitational arc.
export function vortex(c,x,y,r,t,gold=false,low=false) {
  const color=gold?'#ff9a35':'#398dff', hot=gold?'#fff1c1':'#96fcff';
  c.save();
  c.translate(x,y);
  c.rotate((gold ? .35 : -.3)+sin(.39*t)*.12);
  c.scale(r/36,r/36);
  const tilt=.32+sin(.51*t)*.08;
  const streams=low?72:158;
  glow(c,0,0,62,color,.94);
  for (let side=0;side<2;side++) {
    if(side) {
      c.globalCompositeOperation='source-over';
      circle(c,0,0,20,'#010311');
      circle(c,0,0,20.5,hot,1);
      circle(c,0,0,18.8,color,1);
      circle(c,0,0,17,'#02020b');
    }
    c.globalCompositeOperation='lighter';
    if (!side) {
      c.save();
      c.scale(1,tilt);
      for(let r=24;r<=43;r+=4) circle(c,0,0,r,color+'50',3);
      c.restore();
    } else {
      c.beginPath(); c.arc(0,0,22.7,-PI+.2,-.22);
      c.lineWidth=1.4; c.strokeStyle=color; c.stroke();
    }
    for (let i=0;i<streams;i++) {
      const u=noise(i), d=21+u*u*26, speed=1.2+2.7*(1-u);
      const start=noise(i+11)*tau+t*speed;
      const a=start%tau;
      if ((a<PI)!==Boolean(side)) continue;
      const span=min(.22+.86*noise(i+120), (side?PI:tau)-a);
      c.beginPath();
      for(let j=0;j<=9;j++) {
        const p=a+j*span/9;
        const radius=d+.22*j;
        const z=sin(p)*radius, perspective=165/(165-z);
        const dx=radius*cos(p);
        const lift=z<0?max(0,1-Math.abs(dx)/29)**.7*14:0;
        c.lineTo(dx*perspective,(z*tilt+sin(i*17)*1.32-lift)*perspective);
      }
      c.lineWidth=i%5 ? .64 : 1.55;
      c.strokeStyle=i%3?color+'6a':hot+'99';
      c.stroke();
    }
  }
  for (let i=0;i<52;i++) {
    const f=(noise(i)+t*.26)%1, a=i*13+f*6;
    const d=56-35*f;
    line(c,d*cos(a),d*sin(a)*.57,d*cos(a+.045),d*sin(a+.045)*.57,i%4?color:hot,.4+noise(3*i));
  }
  c.restore();
}

const stars=Array.from({length:360},(_,i)=>({x:noise(i),y:noise(i+117),z:noise(i+390),phase:i*1.71}));
const plates=[
  [2,0,'#80c9ff'],[1,0,'#f7b976'],[1,1,'#51b1ff'],[1,2,'#5bfde1'],
  [1,3,'#ffc384'],[2,1,'#ff7238'],[2,2,'#d79dff'],[2,3,'#7eb8ff']
];

// The same relays age with each return. Parallax fragments orbit a cracked
// eclipse in Dark Matter. The horizon tightens and heats on later circuits.
function eclipse(c,s,w,h,t,dx,low) {
  const tier=min(s.circuit-1,3);
  const u=min(w,h);
  const color=['','#bb83ff','#61caff','#ff7548'][tier];
  c.fillStyle=['','#35184f44','#06144770','#28061b66'][tier];
  c.fillRect(0,0,w,h);
  c.save();
  c.translate(w*(s.station%2 ? .27 : .73)+u*dx*.06,h*(.26+.025*cos(t*.2)));
  c.rotate(t*.027);
  const r=u*(.14+.033*tier);
  glow(c,0,0,r*1.75,color,.6);
  circle(c,0,0,r,'#030516');
  circle(c,0,0,r,color+'aa',u*.004);
  if(tier>1) {
    c.save();
    c.globalCompositeOperation='lighter';
    c.rotate(-.5);
    c.scale(1,.29);
    for(let i=0;i<tier*5;i++) {
      const d=r*(1.24+.1*i);
      const a=i*1.5+t*(i%3+1)*.12;
      c.beginPath(); c.arc(0,0,d,a,a+1.9);
      c.strokeStyle=i%4?color+'55':'#ffdebc99'; c.lineWidth=u*.009; c.stroke();
    }
    c.restore();
  }
  for(let i=0;i<(low?10:32);i++) {
    const a=noise(i)*tau+t*.04, d=r*(.94+noise(i+40)*.86);
    const x=cos(a)*d, y=sin(a)*d;
    c.save(); c.translate(x,y); c.rotate(a+i+t*.11);
    const f=u*.023*(noise(i+11)+.18);
    c.fillStyle='#050916';
    c.beginPath(); c.moveTo(-f,0); c.lineTo(0,-f); c.lineTo(f*.8,f*.65); c.closePath(); c.fill();
    line(c,-f,0,0,-f,color+'77',.9);
    c.restore();
  }
  c.restore();
}

function atmosphere(c,images,s,w,h,t,dx,dy,low,still,box) {
  const station=s?.station;
  const [atlas,slot,palette]=s?plates[station]:[0,0,'#9dcfff'];
  const img=images[atlas], u=min(w,h);
  c.fillStyle='#020716'; c.fillRect(0,0,w,h);
  if (img?.width && img.height) {
    const crop=atlas?4:0;
    const sw=img.width/(atlas?2:1), sh=img.height/(atlas?2:1);
    const scale=max(w/sw,h/sh)*1.055;
    const bias=s ? .5 : w<h ? .72 : .85;
    const sx=(slot%2)*sw+crop, sy=Math.floor(slot/2)*sh+crop;
    c.drawImage(img,sx,sy,sw-crop*2,sh-crop*2,(w-sw*scale)*bias+dx*u*.014,
      (h-sh*scale)*.38+dy*u*.015,sw*scale,sh*scale);
  }
  if (s?.circuit>1) eclipse(c,s,w,h,t,dx,low);
  if (station===7) {
    const cx=w*.5+dx*u*.04,cy=h*.29+dy*u*.04;
    const a=.33+.2*sin(t*.5), d=u*.2;
    vortex(c,cx-d*cos(a),cy+d*sin(a),.144*u,t,true,low);
    vortex(c,cx+d*cos(a),cy-d*sin(a),.146*u,t+3,false,low);
  }
  if (station===5) {
    c.globalCompositeOperation='lighter';
    glow(c,w*.7,h*.16,u*.6,palette,.25+.14*sin(t*2.7));
    c.globalCompositeOperation='source-over';
  }
  if (!still && station===6 && sin(1.82*t)>.91) {
    const f=Math.floor(t*12);
    let x=w*.78,y=-5;
    for(let j=0;j<15;j++) {
      const nx=x+u*(noise(f+j)-.66)*.16,ny=y+h*.034;
      line(c,x,y,nx,ny,'#d3a3ff38',8);
      line(c,x,y,nx,ny,'#f1deffbb',1.2);
      x=nx; y=ny;
    }
    glow(c,x,y,u*.35,'#b37cff',.55);
  }
  // Foreground drift has more parallax than the sky and the far dust.
  const warp=!still && s?.interlude ? sin(s.interlude*PI/(s.station===0&&s.circuit>1?240:120)) : 0;
  const count=low?128:stars.length;
  for(let i=0;i<count;i++) {
    const star=stars[i],z=star.z;
    let x=((star.x+1+dx*.043*z)%1)*w, y=((star.y+1+dy*.05*z+t*(s ? .012 : .001)*(1+z*z*6))%1)*h;
    if (s) {
      for(const e of s.threats) {
        if (e.kind!=='well'||e.delay) continue;
        const k=box.height/640;
        const a=x-((box.left??0)+e.x*k), b=y-((box.top??0)+e.y*k);
        const bend=min(.76,(46*k)**2/(a*a+b*b+1));
        x+=a*bend; y+=b*bend;
      }
    }
    c.globalAlpha=(.38+.21*sin(star.phase+t*2)+z*.3);
    if (warp) {
      const velocity=warp**2*(.05+z*.5);
      line(c,x,y,x+(x-w/2)*velocity,y+(y-h*.38)*velocity,i%3?palette:'#ffffff',.6+z*1.4);
    } else {
      const size=.5+z*z*1.35;
      c.fillStyle=i%3?palette:'#ffffff';
      c.fillRect(x,y,size,size*(s?1+2*z:1));
      if (!s && i%38===0) glow(c,x,y,6,palette);
    }
  }
  c.globalAlpha=1;
  if (warp) glow(c,w/2,h*.38,u*.86,palette,.8*warp**4);
  const vignette=c.createRadialGradient(w*.54,h*.4,u*.18,w*.5,h*.36,max(w,h)*.74);
  vignette.addColorStop(0,'#02081700'); vignette.addColorStop(1,'#010612ce');
  c.fillStyle=vignette; c.fillRect(0,0,w,h);
}

export function sky(canvas,images) {
  const c=canvas.getContext('2d',{alpha:false});
  let dx=0,dy=0;
  return function paint(s,time,x,y,low,still,box) {
    const w=canvas.clientWidth,h=canvas.clientHeight;
    const ratio=Math.min(devicePixelRatio,low ? .85 : 1.5,(low?1300:2100)/max(w,h));
    const pw=Math.round(w*ratio),ph=Math.round(h*ratio);
    if (!pw||!ph) return;
    if (pw!==canvas.width || ph!==canvas.height) {canvas.width=pw;canvas.height=ph;}
    c.setTransform(pw/w,0,0,ph/h,0,0);
    dx+=(x-dx)*.075; dy+=(y-dy)*.075;
    atmosphere(c,images,s,w,h,time,dx,dy,low,still,box);
  };
}
